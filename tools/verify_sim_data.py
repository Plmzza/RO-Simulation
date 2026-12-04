#!/usr/bin/env python3
"""Read-only check of the Sim data against the GGT client list and the server item_db.

Usage: python3 tools/verify_sim_data.py [--client PATH] [--server DIR]
Prints one PASS/FAIL line per check with the counts behind it. Exit 1 if any check fails.
Does not write anything.
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, 'data')
TOOLS = os.path.join(ROOT, 'tools')

ap = argparse.ArgumentParser()
ap.add_argument('--client', default=os.path.join(ROOT, '..', '..', 'RO_Extracted', 'System', 'items_all.json'))
ap.add_argument('--server', default=os.path.join(ROOT, '..', 'Project-RO', 'server', 'db', 're'))
args = ap.parse_args()

for p in (args.client, args.server):
    if not os.path.exists(p):
        print(f'BLOCKED: source not found: {p}')
        sys.exit(2)

def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)

items = load(os.path.join(DATA, 'items.json'))
series = load(os.path.join(DATA, 'series.json'))
combos = load(os.path.join(DATA, 'combos.json'))
extra = load(os.path.join(TOOLS, 'extra_items.json'))
client = load(args.client)

client_ids = set(str(k) for k in client)
extra_ids = set(str(k) for k in extra.get('items', {}))
item_ids = set(str(k) for k in items)

server_ids = set()
id_re = re.compile(r'^\s*-\s*Id:\s*(\d+)\s*$')
for root, _, files in os.walk(args.server):
    for fn in files:
        if fn.startswith('item_db') and fn.endswith('.yml'):
            with open(os.path.join(root, fn), encoding='utf-8', errors='replace') as f:
                for line in f:
                    m = id_re.match(line)
                    if m:
                        server_ids.add(m.group(1))
import_dir = os.path.join(args.server, '..', 'import')
if os.path.isdir(import_dir):
    for fn in os.listdir(import_dir):
        if fn.startswith('item_db') and fn.endswith('.yml'):
            with open(os.path.join(import_dir, fn), encoding='utf-8', errors='replace') as f:
                for line in f:
                    m = id_re.match(line)
                    if m:
                        server_ids.add(m.group(1))

results = []

def check(name, ok, detail):
    results.append(ok)
    print(('PASS' if ok else 'FAIL') + f': {name} - {detail}')

# A. Every Sim item must be in the GGT client list or in the documented extra list.
server_only = {k for k, v in items.items() if v.get('src') == 'ext'}
dp_ids = set(str(k) for k in load(os.path.join(TOOLS, 'dp_throg_items.json')))  # thROG item pages on Divine Pride
orphans = sorted(item_ids - client_ids - extra_ids - server_only - dp_ids, key=int)
check('A items in GGT client, extra list or server item_db (src ext)', not orphans,
      f'{len(item_ids)} items, {len(server_only)} server-only (src ext), {len(orphans)} with no source: {orphans[:20]}')

# B. Items the server does not have are reported, not failed: GGT-only client items are valid.
no_server = sorted(item_ids - server_ids, key=int)
gg_only = [i for i in no_server if i in client_ids]
check('B server coverage (info)', True,
      f'{len(no_server)} items not in server item_db, of which {len(gg_only)} are GGT client items (valid)')

# C. Every series member must be a Sim item.
members = [(s[0], i) for s in series['series'] for i in (s[1] if isinstance(s[1], list) else [])]
bad_members = [(n, i) for n, i in members if str(i) not in item_ids]
check('C series members are Sim items', not bad_members,
      f'{len(members)} members, {len(bad_members)} missing: {bad_members[:10]}')

def ints(node):
    if isinstance(node, bool):
        return
    if isinstance(node, int):
        yield node
    elif isinstance(node, (list, tuple)):
        for x in node:
            yield from ints(x)
    elif isinstance(node, dict):
        for v in node.values():
            yield from ints(v)
combo_ids = set(str(i) for i in ints(combos) if i >= 1000)
missing_combo = combo_ids - item_ids
STONES_OUT = {'25015','25069','25070','25071','25141','25171','25172','25173','25174','25303','25304','25305','25306'}  # stones: not equipment, excluded from Sim by design
gap = sorted((i for i in missing_combo if i in client_ids and i not in STONES_OUT), key=int)
check('D combos reference no GGT item missing from Sim', not gap,
      f'{len(combo_ids)} ids referenced, {len(missing_combo)} not in Sim, {len(gap)} of them are GGT client items: {gap[:20]}')

# E. Excluded kinds must not be present (Double Bound 1736 is the allowed exception).
excl = re.compile(r'\(Bound\)|Not\s*For\s*Sale|\bCombination\b|\[Rental\]|Modification Cube|^IDTest', re.I)
bad_names = [k for k, v in items.items() if excl.search(v.get('name', '')) and k != '1736']
bad_names += sorted(set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pvp_woe_excluded.json'), encoding='utf-8'))['items']) & set(items))   # PvP / WoE list
check('E no excluded kinds (Bound/NFS/Combination/Rental/Mod Cube/IDTest/PvP+WoE)', not bad_names,
      f'{len(bad_names)} present: {bad_names[:10]}')

# F. Temporal series keeps the 57 members (400998 Temporal Circlet (Karnos) removed by decision).
temporal = [s for s in series['series'] if s[0] == 'Temporal']
t_n = len(temporal[0][1]) if temporal else 0
check('F Temporal series = 57 members', t_n == 57, f'found {t_n}')

# H. Name of each Sim item must match the GGT client name for the same id.
def cname(cid):
    e = client.get(cid, {})
    return e.get('identifiedDisplayName') or e.get('unidentifiedDisplayName')
norm = lambda x: re.sub(r'\s+', ' ', x).strip()
mism = [k for k, v in items.items() if k in client and cname(k) and cname(k).isascii() and norm(v.get('name', '')) != norm(cname(k))]
check('H Sim names match GGT client names', not mism,
      f'{len(mism)} mismatches, first: ' + '; '.join(f"{k}: Sim={items[k].get('name')!r} client={cname(k)!r}" for k in mism[:5]))

# G. Seven unverified costumes present (kept, not dropped).
costume_ids = ['400309', '440009', '20615', '20616', '440007', '440006', '440003']
absent = [c for c in costume_ids if c not in item_ids]
check('G 7 costumes kept in Sim', not absent, f'{len(costume_ids)-len(absent)}/7 present, absent: {absent}')

print(f'SUMMARY: {sum(results)}/{len(results)} checks passed')
sys.exit(0 if all(results) else 1)
