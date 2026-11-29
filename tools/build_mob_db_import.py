"""Write the Divine Pride values chosen by build_mob_dp_fill.py (tools/mob_dp_fill.json) as an rAthena mob_db
import for the server: <server>/db/import/mob_db_dp.yml (loaded after db/import/mob_db.yml, see db/mob_db.yml
Footer). rAthena YAML imports only change the fields they name, so drops, skills and modes stay as they are.
Sim-only fields (damage rate, 1-damage kinds) are not written: the server does those with scripts / modes.
Usage: python build_mob_db_import.py <server root>"""
import json, os, sys

root = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
fill = json.load(open(os.path.join(here, 'mob_dp_fill.json'), encoding='utf-8'))
KEY = {'lv': 'Level', 'hp': 'Hp', 'def': 'Defense', 'mdef': 'MagicDefense',
       'res': 'Resistance', 'mres': 'MagicResistance', 'str': 'Str', 'agi': 'Agi', 'vit': 'Vit', 'int': 'Int', 'dex': 'Dex',
       'luk': 'Luk', 'range': 'AttackRange', 'size': 'Size', 'race': 'Race', 'ele': 'Element', 'eleLv': 'ElementLevel',
       'adelay': 'AttackDelay'}
known = set()          # ids the server mob_db already has
for f in ('db/re/mob_db.yml', 'db/import/mob_db.yml'):
    p = os.path.join(root, f)
    if os.path.exists(p):
        known |= {int(l.split(':')[1]) for l in open(p, encoding='utf-8', errors='replace') if l.startswith('  - Id:')}
keep_hp = set(json.load(open(os.path.join(here, 'md_modes.json'), encoding='utf-8')).get('server_keep_hp', {}).get('ids', []))
out = ['# Monster values from Divine Pride (https://www.divine-pride.net), chosen by the RO-Simulation tools',
       '# (tools/build_mob_dp_fill.py + tools/build_mob_db_import.py). Generated: edit tools/mob_dp_fill.json, not this file.',
       '# Only the fields named here change; everything else comes from db/re/mob_db.yml and db/import/mob_db.yml.',
       '', 'Header:', '  Type: MOB_DB', '  Version: 5', '', 'Body:']
for k in sorted(fill, key=int):
    v = fill[k]
    if v.get('srcServer') or v.get('srcExt'):          # the server's own values / the list's: nothing from Divine Pride
        continue
    out.append(f'  - Id: {k}')
    if int(k) not in known:                       # new monster: the fields rAthena needs
        out += [f"    AegisName: {v['aegis']}", f"    Name: {v['name']}"]
    elif v.get('full') and v.get('name'):
        out.append(f"    Name: {v['name']}")
    if 'atk' in v:                                # renewal mob_db: Attack = ATK, Attack2 = MATK (already the middle of Divine Pride's ranges)
        out += [f"    Attack: {v['atk']}", f"    Attack2: {v['atk2']}"]
    for f, key in KEY.items():
        if f in v and not (f == 'adelay' and not v[f]) and not (f == 'hp' and int(k) in keep_hp):
            out.append(f'    {key}: {v[f]}')
    if int(k) not in known:
        out += ['    WalkSpeed: 150', '    AttackMotion: 576', '    DamageMotion: 360', '    Ai: 21',
                f"    Class: {'Boss' if v.get('class') == 'Boss' else 'Normal'}"]
        if v.get('mvp'):
            out += ['    Modes:', '      Mvp: true']
out = [l for n, l in enumerate(out) if not (l.startswith('  - Id:') and (n + 1 == len(out) or out[n + 1].startswith('  - Id:')))]   # nothing to change
p = os.path.join(root, 'db', 'import', 'mob_db_dp.yml')
open(p, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
# make db/mob_db.yml load it (after db/import/mob_db.yml)
mp = os.path.join(root, 'db', 'mob_db.yml')
t = open(mp, encoding='utf-8').read()
if 'db/import/mob_db_dp.yml' not in t:
    t = t.rstrip('\n') + '\n  - Path: db/import/mob_db_dp.yml\n'
    open(mp, 'w', encoding='utf-8', newline='').write(t)
print('entries', len(fill), '| new monsters', sum(1 for k in fill if int(k) not in known), '->', p)
