"""Monsters whose mob_db Modes make them status immune although their class is not Boss / Guardian / Battlefield
(mob.cpp gives those classes MD_STATUSIMMUNE itself). Used by the page / calc to tell which debuffs a monster takes.

usage: build_mob_modes.py <server root (with db/)> <data dir>   ->  data/mobmodes.json {"statusImmune": [ids]}
"""
import glob, json, os, sys
import yaml
L = getattr(yaml, 'CSafeLoader', yaml.SafeLoader)
root, data = sys.argv[1:3]
files = [os.path.join(root, 'db', 're', 'mob_db.yml')] + sorted(glob.glob(os.path.join(root, 'db', 'import', '**', '*.yml'), recursive=True))
modes = {}
for f in files:
    t = open(f, encoding='utf-8', errors='replace').read()
    if 'Type: MOB_DB' not in t:
        continue
    d = yaml.load(t, Loader=L) or {}
    if (d.get('Header') or {}).get('Type') != 'MOB_DB':
        continue
    for m in d.get('Body') or []:
        if 'Modes' in m:                      # an import entry replaces the modes of the same id
            modes[m['Id']] = {k for k, v in (m['Modes'] or {}).items() if v}
out = {'statusImmune': sorted(i for i, s in modes.items() if 'StatusImmune' in s)}
json.dump(out, open(os.path.join(data, 'mobmodes.json'), 'w'), separators=(',', ':'))
print('status immune by Modes', len(out['statusImmune']))
