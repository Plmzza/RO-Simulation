"""Read table assignments from compiled Lua 5.1 (.lub) files of the client (jobname.lub, npcidentity.lub).

assignments(b) -> {key: value} for every `t[K] = V` whose key and value are constants or a constant
fetched just before (jobtbl.JT_X). consts(b) -> flat list of constants (old helper)."""
import struct

class _R:
    def __init__(s, b): s.b, s.o = b, 12
    def u8(s): v = s.b[s.o]; s.o += 1; return v
    def i32(s): v = struct.unpack_from('<i', s.b, s.o)[0]; s.o += 4; return v
    def sz(s): v = struct.unpack_from('<I', s.b, s.o)[0]; s.o += 4; return v
    def d(s): v = struct.unpack_from('<d', s.b, s.o)[0]; s.o += 8; return v
    def str(s):
        n = s.sz()
        if not n: return None
        v = s.b[s.o:s.o + n - 1]; s.o += n
        return v.decode('cp949', 'replace')

def _func(r, out):
    r.str(); r.i32(); r.i32(); r.u8(); r.u8(); r.u8(); r.u8()
    code = [struct.unpack_from('<I', r.b, r.o + 4 * i)[0] for i in range(r.i32() if False else 0)]
    n = r.i32(); code = list(struct.unpack_from('<%dI' % n, r.b, r.o)); r.o += 4 * n
    K = []
    for _ in range(r.i32()):
        t = r.u8()
        K.append(None if t == 0 else bool(r.u8()) if t == 1 else r.d() if t == 3 else r.str())
    for _ in range(r.i32()): _func(r, out)
    for _ in range(r.i32()): r.i32()
    for _ in range(r.i32()): r.str(); r.i32(); r.i32()
    for _ in range(r.i32()): r.str()
    reg = {}
    rk = lambda x: K[x - 256] if x >= 256 else reg.get(x)
    for ins in code:
        op, A, C, B = ins & 0x3F, (ins >> 6) & 0xFF, (ins >> 14) & 0x1FF, (ins >> 23) & 0x1FF
        if op == 1: reg[A] = K[ins >> 14]                     # LOADK
        elif op == 6: reg[A] = rk(C)                          # GETTABLE (jobtbl.JT_X -> "JT_X")
        elif op == 9:                                         # SETTABLE
            k, v = rk(B), rk(C)
            if k is not None and v is not None: out.setdefault(k, v)
        elif op in (0, 5): reg.pop(A, None)
    return out

def assignments(b):
    return _func(_R(b), {})

def consts(b):
    out = []; i = 0; n = len(b)
    while i < n - 5:
        t = b[i]
        if t == 4:
            L = struct.unpack_from('<I', b, i + 1)[0]
            if 1 <= L < 300 and i + 5 + L <= n and b[i + 5 + L - 1] == 0:
                try: out.append(b[i + 5:i + 4 + L].decode('cp949')); i += 5 + L; continue
                except Exception: pass
        elif t == 3 and i + 9 <= n:
            v = struct.unpack_from('<d', b, i + 1)[0]
            if v == int(v) and 0 <= v < 5000000 and (i + 9 >= n or b[i + 9] in (3, 4)):
                out.append(int(v)); i += 9; continue
        i += 1
    return out
