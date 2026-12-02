"""Client item descriptions (Thai, GGT) for the right-click item window of /sim/.

usage: build_item_desc.py <items_all.json from the GGT client> <data dir>
Writes data/itemdesc/<id % 64>.json: { "<item id>": [description lines with the client's ^RRGGBB colour codes] }
for the items in items.json and consumables.json only (64 small files, loaded when an item is right-clicked).
"""
import json, os, sys

src, data = sys.argv[1:3]
allitems = json.load(open(src, encoding='utf-8'))
ids = set(json.load(open(os.path.join(data, 'items.json'), encoding='utf-8'))) | \
      set(json.load(open(os.path.join(data, 'consumables.json'), encoding='utf-8')))
out = {}
for i in ids:
    d = (allitems.get(i) or {}).get('identifiedDescriptionName')
    if d:
        lines = [d[k] for k in sorted(d, key=lambda x: int(x))] if isinstance(d, dict) else list(d)
        out[i] = lines
extra = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'extra_items.json')   # server-only items: description from the list the user sent
if os.path.exists(extra):
    for i, x in json.load(open(extra, encoding='utf-8'))['items'].items():
        if i in ids and i not in out and x.get('desc'):
            out[i] = x['desc']
extra_c = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'consumables_extra_info.json')
if os.path.exists(extra_c):
    for i, x in json.load(open(extra_c, encoding='utf-8'))['items'].items():
        if i in ids and i not in out and x.get('desc'):
            out[i] = x['desc']
ext_new = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ext_new_items.json')   # items only in the list the user sent
if os.path.exists(ext_new):
    for i, x in json.load(open(ext_new, encoding='utf-8'))['items'].items():
        if i in ids and i not in out and x.get('description'):
            out[i] = [l for l in x['description'].split('\n')]
th = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ext_desc_th.json')   # Thai (GGT wording) for those items: tools/ext_desc_th.py
if os.path.exists(th) and os.path.exists(ext_new):
    ext_items = json.load(open(ext_new, encoding='utf-8'))['items']
    for i, lines in json.load(open(th, encoding='utf-8')).items():
        x = ext_items.get(i) or {}
        if i in ids and lines and out.get(i) == x.get('description', '').split('\n'):   # only where the list's English text was used
            out[i] = lines
th_x = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'extra_desc_th.json')   # same for the server-only items (extra_items.json)
if os.path.exists(th_x) and os.path.exists(extra):
    extra_items = json.load(open(extra, encoding='utf-8'))['items']
    for i, lines in json.load(open(th_x, encoding='utf-8')).items():
        if i in ids and lines and out.get(i) == (extra_items.get(i) or {}).get('desc'):
            out[i] = lines
_here = os.path.dirname(os.path.abspath(__file__))
dp_x = os.path.join(_here, 'dp_throg_items.json')     # thROG items the client list lacks (Divine Pride item pages)
if os.path.exists(dp_x):
    for i, x in json.load(open(dp_x, encoding='utf-8')).items():
        if i in ids and i not in out and isinstance(x, dict) and x.get('desc'):
            out[i] = x['desc']
ko = os.path.join(_here, 'ko_th.json')                 # Korean client texts translated to Thai
if os.path.exists(ko):
    for i, x in json.load(open(ko, encoding='utf-8'))['items'].items():
        if i not in ids:
            continue
        if x.get('desc'):
            out[i] = x['desc']
        for a, b in x.get('replace', []):
            if i in out:
                out[i] = [l.replace(a, b) for l in out[i]]
d = os.path.join(data, 'itemdesc')
os.makedirs(d, exist_ok=True)
buckets = {}
for i, lines in out.items():
    buckets.setdefault(int(i) % 64, {})[i] = lines
total = 0
for b in range(64):
    p = os.path.join(d, f'{b}.json')
    json.dump(buckets.get(b, {}), open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    total += os.path.getsize(p)
print('items', len(out), 'bytes', total)
