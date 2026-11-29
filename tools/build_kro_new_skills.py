"""kRO skills the server's skill_db does not have yet (new jobs / new 4th-job skills), from the Divine Pride cache
(.cache/divine-pride/skill/<id>.json, server kROM). Item bonuses from the user's item list name these skills; with this
table build_ext_items.py writes them as normal bonuses so they are ready once the server gets the skills.
English names: the item list's names (matched on the Aegis name) plus tools/kro_new_skills_names.json for the rest.
usage: python build_kro_new_skills.py <server root>  -> tools/kro_new_skills.json"""
import glob
import json
import os
import re
import sys

root = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
cache = os.path.join(here, '..', '.cache', 'divine-pride', 'skill')
have = set()
for f in ('re/skill_db.yml', 'import/skill_db.yml'):
    p = os.path.join(root, 'db', f)
    if os.path.exists(p):
        for l in open(p, encoding='utf-8', errors='replace'):
            m = re.match(r'\s+Name:\s*([A-Z0-9_]+)\s*$', l)
            if m:
                have.add(m.group(1))
names = json.load(open(os.path.join(here, 'kro_new_skills_names.json'), encoding='utf-8'))
# English names used by the item list (keys of bonuses), matched on the Aegis name without its job prefix
src = json.load(open(os.path.join(here, 'ext_new_items.json'), encoding='utf-8'))['items']
listnames = set()
for x in src.values():
    for k in (x.get('script') or {}):
        listnames.add(re.sub(r'^(?:chance|cd|vct)__', '', k))
    for v in (x.get('script') or {}).values():
        for s in v:
            listnames.update(re.findall(r'LEARN_SKILL\[([^=\]]+)==', str(s)))
norm = lambda s: re.sub(r'[^A-Z0-9]', '', s.upper())
byn = {norm(n): n for n in listnames}
out = {}
for f in glob.glob(os.path.join(cache, '*.json')):
    try:
        d = json.load(open(f, encoding='utf-8'))
    except ValueError:
        continue
    a = d.get('databaseName')
    if not a or a in have or a.endswith(('_BEGIN', '_END')) or a in ('SKILL_DUMMY', 'NEXT_SKILL_ADD'):
        continue
    en = names.get(a) or byn.get(norm(a.split('_', 1)[1]))
    out[a] = {'id': d['id'], 'name': en or a.split('_', 1)[1].replace('_', ' ').title(), 'ko': d.get('name'), 'maxLv': d.get('maxLevel')}
    if not en:
        out[a]['nameGuessed'] = True
json.dump(dict(sorted(out.items(), key=lambda t: t[1]['id'])), open(os.path.join(here, 'kro_new_skills.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, indent=1)
print('new skills', len(out), 'English name from the list / by hand', sum(1 for v in out.values() if not v.get('nameGuessed')))
