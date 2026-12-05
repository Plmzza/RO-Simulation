"""Check the monsters the picker can show against Divine Pride and fill what the server lacks.

Reads data/mobs.json, data/mobspawn.json and the Divine Pride cache (.cache/divine-pride/mob/<id>.json, made by
fetch_mob_dp.py with the ids in .cache/mob-candidates.txt). Writes
  tools/mob_dp_fill.json  Divine Pride values for the picker's monsters (user, 2026-11-29: Divine Pride wins):
                          a whole entry for stubs (HP 1, all stats 1 ...), else only the fields that differ
                          -> laid over the server data by build_battle_data.py, and written for the server by
                          build_mob_db_import.py (db/import/mob_db_dp.yml)
  data/mobpick.json       ids the monster picker lists. Rules (user, 2026-11-28):
                          1. spawns somewhere  2. not a 1-damage monster  3. on a field, dungeon or memorial dungeon map
                          4. complete data from Divine Pride (else the server's values when complete: priority 2)
  <out csv>               server vs Divine Pride differences, for review
Usage: python build_mob_dp_fill.py [<out csv>]"""
import csv, json, os, re, sys

here = os.path.dirname(os.path.abspath(__file__))
data = os.path.join(here, '..', 'data')
cache = os.path.join(here, '..', '.cache', 'divine-pride', 'mob')
mobs = json.load(open(os.path.join(data, 'mobs.json'), encoding='utf-8'))
spawn = json.load(open(os.path.join(data, 'mobspawn.json'), encoding='utf-8'))
NAMES = {   # English names for stubs whose server name is the aegis name (from the scripts)
    22177: 'Floral Pegasus', 22178: 'Coral Marine', 22179: 'Maple Tree', 22180: 'Monarch Penguin',
    22174: 'Dimensional Criminal Rigel',
}
STATS = ('str', 'agi', 'vit', 'int', 'dex', 'luk')
EXT = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ext_monsters.json'), encoding='utf-8'))['mobs']
RACE = {r.lower(): r for r in ('Formless', 'Undead', 'Brute', 'Plant', 'Insect', 'Fish', 'Demon', 'Demihuman', 'Angel', 'Dragon')}
CHECK = ('lv', 'hp', 'def', 'mdef', 'res', 'mres', *STATS, 'race', 'ele', 'eleLv', 'size')
num = lambda s: int(str(s).replace('.', '').replace(',', '')) if s not in (None, '') else 0


def dp(mid):
    p = os.path.join(cache, f'{mid}.json')
    if not os.path.exists(p) or os.path.getsize(p) < 3:
        return None
    d = json.load(open(p, encoding='utf-8'))
    if not d.get('level') or not d.get('health') or d.get('str') is None:     # no stats on Divine Pride (NPC objects, not yet listed)
        return None
    lo, _, hi = (d.get('attackRange') or '0 - 0').partition(' - ')
    mlo, _, mhi = (d.get('magicAttackRange') or '0 - 0').partition(' - ')
    attr = ' '.join(d.get('attributes') or [])
    m = re.search(r'Taking only ([\d.]+)% of the damage', attr)
    ign = [k for k, w in (('Melee', 'melee'), ('Ranged', 'range'), ('Magic', 'spell')) if f'one damage from {w}' in attr]
    return {
        'lv': d['level'], 'hp': d['health'], 'atk': num(lo), 'atk2': num(hi), 'matk': num(mlo), 'matk2': num(mhi), 'def': d.get('def') or 0, 'mdef': d.get('mDef') or 0,
        'res': d.get('res') or 0, 'mres': d.get('mRes') or 0, **{k: d.get(k) or 0 for k in STATS},
        'size': d.get('size') or 'Medium', 'race': RACE.get((d.get('race') or 'Formless').lower().replace('-', ''), 'Formless'),
        'ele': (d.get('element') or 'Neutral').split()[0], 'eleLv': d.get('elementLevel') or 1,
        'type': d.get('type'), 'range': d.get('range') or 1,
        'adelay': round(1000 / d['attackSpeed']) if d.get('attackSpeed') else 0,
        **({'dmgRate': float(m.group(1)) / 100} if m else {}), 'ignoreDP': ign, 'sprite': d.get('spriteName'),
    }


def stub(s, d):
    return (s['hp'] <= 1 or (all(s[k] <= 1 for k in STATS) and any(d[k] > 1 for k in STATS))
            or (s['lv'] <= 1 and d['lv'] > 1))


fill, pick, diff, why = {}, [], [], {'no spawn': 0, 'other map': 0, '1 damage': 0, 'no Divine Pride data': 0}
VAR = spawn.get('variants') or {}             # memorial dungeon mode entries (build_mob_spawns.py): checked through their base monster
own = {}                                      # monster -> its own spawn maps / its mode entries
for k, lst in spawn['mobs'].items():
    base = VAR[k]['base'] if k in VAR else int(k)
    o = own.setdefault(base, {'maps': [], 'vars': [], 'self': False})
    o['maps'] += [mp for mp, _ in lst]
    if k in VAR:
        o['vars'].append(int(k))
    else:
        o['self'] = True
# monsters that only spawn on quest maps but are real fights: listed anyway (user, 2026-12-05)
QUEST_PICK = {1423, 1428, 1435, 1446, 1479, 1480, 1522, 1566, 1580, 1887, 1888, 1933, 3451, 3452, 3490}
cands = sorted(own)
for mid in cands:
    s = mobs.get(str(mid)) or {'name': NAMES.get(mid, str(mid)), 'hp': 0, 'lv': 0, **{k: 0 for k in STATS}}   # not in the server mob_db
    maps = own[mid]['maps']
    if not maps:
        why['no spawn'] += 1; continue
    if mid not in QUEST_PICK and not any(spawn['zones'][mp][1] in ('field', 'dungeon', 'memorial') for mp in maps):
        why['other map'] += 1; continue
    d = dp(mid)
    ign = set(s.get('ignore') or []) | set((d or {}).get('ignoreDP') or [])
    if {'Melee', 'Ranged', 'Magic'} <= ign:
        why['1 damage'] += 1; continue
    if not d and str(mid) in EXT:                 # priority 2: the monster list the user sent (tools/ext_monsters.json)
        x = EXT[str(mid)]
        ign = set(s.get('ignore') or [])
        fill[str(mid)] = {**{k: v for k, v in x.items() if k != 'spawn'}, 'raceGroups': s.get('raceGroups') or [], 'amotion': 0,
                          'ignore': sorted(ign), 'full': True, 'srcExt': True}
        why['list values (no Divine Pride data)'] = why.get('list values (no Divine Pride data)', 0) + 1
        pick += ([mid] if own[mid]['self'] else []) + own[mid]['vars']
        continue
    if not d:                                     # priority 3 (user, 2026-11-29): the server's own values when they are complete
        if s.get('hp', 0) > 1 and s.get('lv', 0) > 1 and not all(s.get(k, 0) <= 1 for k in STATS):
            fill[str(mid)] = {'srcServer': True}
            why['server values (no Divine Pride data)'] = why.get('server values (no Divine Pride data)', 0) + 1
            pick += ([mid] if own[mid]['self'] else []) + own[mid]['vars']
            continue
        why['no Divine Pride data'] += 1; continue
    if (s.get('dp') and not s.get('server') and not s.get('srcExt')) or stub(s, d):        # stub (or filled whole on an earlier run)
        name = NAMES.get(mid) or (s['name'] if s['name'] != str(mid) else None) or EXT.get(str(mid), {}).get('name') or s['name']
        fill[str(mid)] = {
            'name': name, 'aegis': s.get('aegis') or d['sprite'], 'atk': min(65535, (d['atk'] + d['atk2']) // 2), 'atk2': min(65535, (d['matk'] + d['matk2']) // 2),   # renewal mob_db: Attack = ATK, Attack2 = MATK (middle of Divine Pride's ranges)
            **{k: d[k] for k in ('lv', 'hp', 'def', 'mdef', 'res', 'mres', *STATS, 'size', 'race', 'ele', 'eleLv', 'range', 'adelay')},
            'class': 'Boss' if d['type'] in ('MVP', 'Boss') else 'Normal', 'mvp': d['type'] == 'MVP', 'raceGroups': s.get('raceGroups') or [],
            'amotion': 0, 'ignore': sorted(ign), **({'dmgRate': d['dmgRate']} if 'dmgRate' in d else {}), 'full': True,
        }
    else:
        srv = {**s, **(s.get('server') or {})}     # the server's own values (kept by build_battle_data.py when a fill is laid over)
        ch = {k: d[k] for k in CHECK if str(srv[k]).lower() != str(d[k]).lower()}
        for k in ch:
            diff.append([mid, s['name'], k, srv[k], d[k]])
        if ch:
            fill[str(mid)] = ch
    pick += ([mid] if own[mid]['self'] else []) + own[mid]['vars']
json.dump(fill, open(os.path.join(here, 'mob_dp_fill.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(pick, open(os.path.join(data, 'mobpick.json'), 'w', encoding='utf-8'), separators=(',', ':'))
if len(sys.argv) > 1:
    with open(sys.argv[1], 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f); w.writerow(['id', 'monster', 'field', 'server', 'divine pride', 'Remark']); w.writerows(diff)
print('candidates', len(cands), '| picker', len(pick), '| filled from Divine Pride', len(fill), '| left out', why, '| differences', len(diff))
