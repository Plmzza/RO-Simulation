"""Monster standing animations for the damage window, the same way as the character sprites: client .spr/.act
cut down to the standing action (tools/trim_sprite.py), gzipped -> sim/mobspr/<key>.spr.gz + .act.gz, index data/mobani.json.
The page draws them with the costume renderer (costume/src).

usage: build_mob_ani.py <data.grf> [folder with extracted monster .spr/.act] [seconds]
  - sprite names: datainfo/jobname.lub + npcidentity.lub from the GRF (else the JT_ name / Aegis name)
  - .spr/.act are read from the folder first, then from the GRF (only entries stored without DES)
  - runs until the time limit (default 150 s) and skips files already made: run again to continue
"""
import json, zlib, os, sys, re, hashlib, time, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from trim_sprite import trim
import gzip
from lub_consts import assignments

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'sim', 'mobspr'); os.makedirs(OUT, exist_ok=True)
grf_path = sys.argv[1]; folder = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != '-' else None
deadline = time.time() + float(sys.argv[3] if len(sys.argv) > 3 else 150)

# GRF 0x300 file table
f = open(grf_path, 'rb'); h = f.read(46)
toff, = struct.unpack('<Q', h[30:38])
f.seek(toff + 46 + 4); clen, ulen = struct.unpack('<II', f.read(8)); tab = zlib.decompress(f.read(clen))
ents = {}; i = 0
while i < len(tab):
    j = tab.index(b'\0', i); name = tab[i:j].decode('cp949', 'replace'); i = j + 1
    c, a, r, fl, off = struct.unpack('<IIIBQ', tab[i:i + 21]); i += 21
    ents[name.lower()] = (c, a, r, fl, off)
def grf_get(path):
    e = ents.get(path.lower())
    if not e or e[3] != 1: return None            # DES-encoded entries are not read
    f.seek(e[4] + 46); return zlib.decompress(f.read(e[1]))[:e[2]]

# monster id -> sprite name
spr = {k: v for k, v in assignments(grf_get('data\\luafiles514\\lua files\\datainfo\\jobname.lub')).items()
       if isinstance(k, str) and isinstance(v, str)}
idjt = {}
for k, v in assignments(grf_get('data\\luafiles514\\lua files\\datainfo\\npcidentity.lub')).items():
    if isinstance(k, str) and k.startswith('JT_') and isinstance(v, float): idjt.setdefault(int(v), k)
have = {k.split('\\')[-1][:-4] for k in ents if '\\몬스터\\' in k and k.endswith('.spr')}
idx = {}
if folder:
    for r_, _, files in os.walk(folder):
        for fn in files: idx[fn.lower()] = os.path.join(r_, fn)
    have |= {k[:-4] for k in idx if k.endswith('.spr')}
mobs = json.load(open(os.path.join(ROOT, 'data', 'mobs.json'), encoding='utf-8'))
pick = set(json.load(open(os.path.join(ROOT, 'data', 'mobpick.json'))))   # only monsters the page lets you pick
def _bases(o):                                   # MD mode entries (ids 9xxxxxxx, data/mobspawn.json) are drawn with their base monster
    if isinstance(o, dict):
        for k, v in o.items():
            if isinstance(v, dict) and 'base' in v and k.isdigit() and int(k) in pick: pick.add(int(v['base']))
            else: _bases(v)
_bases(json.load(open(os.path.join(ROOT, 'data', 'mobspawn.json'), encoding='utf-8')))
mobspr = {}
strip = lambda n: n[2:] if n[:2] in ('G_', 'B_', 'I_') else n[3:] if n.startswith('MD_') else n
for k, m in mobs.items():
    if int(k) not in pick: continue
    bid = int(m.get('base') or k); jt = idjt.get(bid)
    cands = ([spr[jt]] if jt in spr else []) + ([jt[3:]] if jt else []) + ([m['aegis']] if m.get('aegis') else [])
    cands += [strip(c) for c in cands]
    n = next((c.lower() for c in cands if c.lower() in have), None)
    if n: mobspr[str(bid)] = n
for k, n in json.load(open(os.path.join(ROOT, 'tools', 'mob_sprite_map.json'), encoding='utf-8'))['map'].items():   # monsters the client lub does not list
    if k not in mobspr and n.lower() in have: mobspr[k] = n.lower()

key = lambda n: n if re.fullmatch(r'[a-z0-9_\-]+', n) else 'k' + hashlib.md5(n.encode('utf-8')).hexdigest()[:10]
def get(n, ext):
    p = idx.get(n + ext)
    if p: return open(p, 'rb').read()
    return grf_get('data\\sprite\\몬스터\\' + n + ext)
done = fail = 0
for n in sorted(set(mobspr.values())):
    out = os.path.join(OUT, key(n))
    if os.path.exists(out + '.act.gz') or time.time() > deadline: continue
    s, a = get(n, '.spr'), get(n, '.act')
    if not s or not a: continue
    try:
        ts, ta = trim(s, a)                       # action 0 = standing, facing south
        open(out + '.spr.gz', 'wb').write(gzip.compress(ts, 9, mtime=0))
        open(out + '.act.gz', 'wb').write(gzip.compress(ta, 9, mtime=0)); done += 1
    except Exception as ex:
        fail += 1; print('FAIL', n, ex)
index = {k: key(n) for k, n in mobspr.items() if os.path.exists(os.path.join(OUT, key(n) + '.act.gz'))}
wanted = set(index.values())
for fn in os.listdir(OUT):                       # sprites of monsters the page does not offer
    if fn.split('.')[0] not in wanted: os.remove(os.path.join(OUT, fn))
json.dump(index, open(os.path.join(ROOT, 'data', 'mobani.json'), 'w'), separators=(',', ':'), sort_keys=True)
print('sprites', len(set(mobspr.values())), 'made now', done, 'failed', fail, 'monsters with animation', len(index), 'of', len(mobs))
