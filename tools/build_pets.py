"""Pets for /sim/: the bonus each pet gives by intimacy (server db/re/pet_db.yml + db/import/pet_db.yml, merged by Mob).

usage: build_pets.py <server root> <data dir> <client items_all.json>
Writes data/pets.json: { "<mob id>": { "name", "egg", "eggName", "eggRes", "script" } }. The script is rAthena's: it reads
getpetinfo(PETINFO_INTIMATE) and compares it with PET_INTIMATE_* (src/map/pet.hpp: awkward 1, shy 100, neutral 250,
cordial 750, loyal 910); calc/index.js puts in the intimacy the user picks.
"""
import glob, json, os, sys
import yaml
try:
    from yaml import CSafeLoader as Loader
except ImportError:
    from yaml import SafeLoader as Loader

root, data, client_path = sys.argv[1:4]
body = lambda p: ((yaml.load(open(p, encoding='utf-8'), Loader=Loader) or {}).get('Body') or []) if os.path.exists(p) else []
pets = {}
for p in (os.path.join(root, 'db', 're', 'pet_db.yml'), os.path.join(root, 'db', 'import', 'pet_db.yml')):
    for e in body(p):
        pets[e['Mob']] = {**pets.get(e['Mob'], {}), **e}
items = {}
for f in glob.glob(os.path.join(root, 'db', 're', 'item_db*.yml')) + glob.glob(os.path.join(root, 'db', 'import', 'item_db*.yml')):
    for it in body(f):
        if it.get('AegisName'):
            items[it['AegisName']] = it
mobs = json.load(open(os.path.join(data, 'mobs.json'), encoding='utf-8'))
mob_id = {m['aegis']: int(k) for k, m in mobs.items() if m.get('aegis') and int(k) < 90000000}
client = json.load(open(client_path, encoding='utf-8'))
out, skipped = {}, []
for aegis, e in pets.items():
    script = (e.get('Script') or '').strip()
    mid, egg = mob_id.get(aegis), items.get(e.get('EggItem') or '')
    if not script or mid is None or egg is None:          # (pets_manual.json fills some of these)
        skipped.append(aegis)
        continue
    c = client.get(str(egg['Id'])) or {}
    out[str(mid)] = {'name': mobs[str(mid)]['name'], 'egg': egg['Id'],
                     'eggName': c.get('identifiedDisplayName') or egg.get('Name'), 'eggRes': c.get('identifiedResourceName') or '',
                     'script': script}
man = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pets_manual.json'), encoding='utf-8'))['pets']
for k, m in man.items():
    if k in out and out[k].get('script'):
        continue
    c = client.get(str(m['egg'])) or {}
    out[k] = {'name': m['name'], 'egg': m['egg'], 'eggName': c.get('identifiedDisplayName') or m['name'] + ' Egg',
              'eggRes': c.get('identifiedResourceName') or '', 'script': m.get('script', ''), **({'note': m['note']} if m.get('note') else {})}
json.dump(dict(sorted(out.items(), key=lambda x: x[1]['name'])), open(os.path.join(data, 'pets.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))
print('pets with a bonus', len(out), '| skipped (no script / unknown mob or egg)', len(skipped))
