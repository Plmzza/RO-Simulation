"""Where each monster spawns, from the server's NPC scripts (the files the server loads: npc/re/scripts_main.conf and
its imports). Lines: "map[,x,y[,xs,ys]]\tmonster|boss_monster|miniboss_monster\tName[,lv]\tID,amount[,...]".
Usage: python build_mob_spawns.py <server root> <out data/mobspawn.json>
Memorial dungeons come from tools/md_spawns.py as maps "md:<name>" with zone type 'memorial'.
Out: { "mobs": { id: [[map, amount], ...] }, "maps": { map: area }, "zones": { map: [zone name, field|dungeon|other] } } (zones from tools/zones.json)  (area = the spawn file with most of the map's monsters, e.g. glastheim)"""
import json, os, re, sys

root, out_p = sys.argv[1:3]
seen, files = set(), []


def conf(path):
    if path in seen or not os.path.exists(os.path.join(root, path)):
        return
    seen.add(path)
    for l in open(os.path.join(root, path), encoding='utf-8', errors='replace'):
        l = l.split('//')[0].strip()
        m = re.match(r'(npc|import)\s*:\s*(\S+)', l)
        if not m:
            continue
        if m.group(1) == 'import':
            conf(m.group(2))
        else:
            files.append(m.group(2))


for c in ('npc/re/scripts_main.conf', 'npc/scripts_custom.conf', 'conf/import/npc_conf.txt', 'npc/scripts_athena.conf'):
    conf(c)
SPAWN = re.compile(r'^([\w@\-]+)(?:,\d+,\d+(?:,\d+,\d+)?)?\t(?:boss_|miniboss_)?monster\t[^\t]*\t(\d+),(\d+)')
mobs, maps, area_n = {}, {}, {}
for f in dict.fromkeys(files):
    p = os.path.join(root, f)
    if not os.path.exists(p):
        continue
    area = re.sub(r'_(re|pre)$', '', os.path.splitext(os.path.basename(f))[0])
    for l in open(p, encoding='utf-8', errors='replace'):
        if l.lstrip().startswith('//'):
            continue
        m = SPAWN.match(l.strip('\n'))
        if not m:
            continue
        mp, mid, n = m.group(1), m.group(2), int(m.group(3))
        area_n.setdefault(mp, {})[area] = area_n.setdefault(mp, {}).get(area, 0) + n
        lst = mobs.setdefault(mid, {})
        lst[mp] = lst.get(mp, 0) + n
# spawn maps from the monster list the user sent (tools/ext_monsters.json) that the server scripts lack
_ext = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ext_monsters.json'), encoding='utf-8'))['mobs']
_skip = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'zones.json'), encoding='utf-8')).get('ext_spawn_skip', []))
for mid, x in _ext.items():
    for mp in x.get('spawn', []):
        if mp in _skip or mp in mobs.get(mid, {}):
            continue
        mobs.setdefault(mid, {})[mp] = 1                 # amount not in the list
        area_n.setdefault(mp, {}).setdefault('ext', 0)
        area_n[mp]['ext'] += 1
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from md_spawns import md_spawns
mobdb = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'mobs.json'), encoding='utf-8'))
md = md_spawns(root, list(dict.fromkeys(files)), mobdb)
zcfg = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'zones.json'), encoding='utf-8'))
# modes of one memorial dungeon (tools/md_modes.json): split its monsters; a mode that changes a monster's values
# gets its own monster entry (id 90000000 + id * 10 + mode number) listed in out['variants']
variants = {}
mcfg = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'md_modes.json'), encoding='utf-8'))['modes']
for mdname, modes in mcfg.items():
    if mdname not in md:
        print('!! md_modes: no memorial dungeon', mdname)
        continue
    cnt = md.pop(mdname)
    claimed = {str(i) for m in modes.values() for i in m.get('ids', [])}
    for k, (mode, m) in enumerate(modes.items()):
        ids = [str(i) for i in m.get('ids', [])] + [str(i) for i in m.get('also', [])]
        if m.get('rest'):
            ids += [i for i in cnt if i not in claimed]
        out_cnt = {}
        for i in dict.fromkeys(ids):
            if i not in mobdb:
                print('!! md_modes: unknown monster', i, 'in', mode)
                continue
            sid = i
            spec = next((x for x in m.get('levelSpec', []) if int(i) in x['ids']), None)
            if str(i) in (m.get('stats') or {}) or str(i) in (m.get('levels') or {}) or str(i) in (m.get('mech') or {}) or spec:
                sid = str(90000000 + int(i) * 10 + k)
                variants[sid] = {'base': int(i), 'mode': mode, 'stats': (m.get('stats') or {}).get(str(i), {})}
                if str(i) in (m.get('levels') or {}):
                    variants[sid]['levels'] = m['levels'][str(i)]
                if str(i) in (m.get('mech') or {}):
                    variants[sid]['mech'] = m['mech'][str(i)]
                if spec:
                    variants[sid]['levelSpec'] = {k: x for k, x in spec.items() if k not in ('ids', '_doc')}
            out_cnt[sid] = cnt.get(i, 1)
        md[mode] = out_cnt
normal = set(mobs)                               # monsters with a field / dungeon spawn line
for name, cnt in md.items():                     # memorial dungeons: one pseudo map per instance
    if name in zcfg.get('md_drop', []):
        continue
    mp = 'md:' + name
    added = 0
    for mid, n in cnt.items():
        if name in zcfg.get('md_unique_only', []) and mid in normal:
            continue
        mobs.setdefault(mid, {})[mp] = n
        added += 1
    if added:
        area_n[mp] = {'memorial': 1}
maps = {mp: max(c, key=c.get) for mp, c in area_n.items()}         # area = the file with most of the map's spawns
zr = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'zones.json'), encoding='utf-8'))['zones']
zr = sorted(zr, key=lambda z: -len(z[0]))
zones = {}
for mp in area_n:
    z = [None, mp[3:], 'memorial'] if mp.startswith('md:') else next((z for z in zr if mp.startswith(z[0])), None)
    zones[mp] = [z[1], z[2]] if z else [maps[mp].replace('_', ' ').title(), 'other']
out = {'zones': zones, 'mobs': {k: sorted(v.items(), key=lambda x: -x[1]) for k, v in mobs.items()}, 'maps': maps, 'variants': variants}
json.dump(out, open(out_p, 'w', encoding='utf-8'), separators=(',', ':'))
print('files', len(files), '| monsters that spawn', len(mobs), '| maps', len(maps))
