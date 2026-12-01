"""Keep only what one animation needs from a .spr/.act pair (same format, so the costume renderer reads it).

trim(spr_bytes, act_bytes, actions=[0]) -> (spr_bytes, act_bytes): the act keeps only the listed actions,
the spr only the images those frames use (indexed images keep their RLE data, palette kept)."""
import struct

def _spr_blocks(b):
    ver = struct.unpack_from('<H', b, 2)[0]
    npal = struct.unpack_from('<H', b, 4)[0]
    nrgba = struct.unpack_from('<H', b, 6)[0] if ver >= 0x200 else 0
    off = 8 if ver >= 0x200 else 6
    pal, rgba = [], []
    for _ in range(npal):
        w, h = struct.unpack_from('<HH', b, off)
        if ver >= 0x201:
            n = 4 + 2 + struct.unpack_from('<H', b, off + 4)[0]
        else:
            n = 4 + w * h
        pal.append(b[off:off + n]); off += n
    for _ in range(nrgba):
        w, h = struct.unpack_from('<HH', b, off)
        n = 4 + w * h * 4
        rgba.append(b[off:off + n]); off += n
    return ver, pal, rgba, b[-1024:]

def _act(b):
    ver = struct.unpack_from('<H', b, 2)[0]
    nact = struct.unpack_from('<H', b, 4)[0]
    off = 16; actions = []
    for _ in range(nact):
        nf = struct.unpack_from('<I', b, off)[0]; off += 4
        frames = []
        for _ in range(nf):
            off += 32
            ns = struct.unpack_from('<I', b, off)[0]; off += 4
            layers = []
            for _ in range(ns):
                x, y, sid, flags = struct.unpack_from('<iiiI', b, off); off += 16
                tint = b[off:off + 4]; off += 4
                xs = struct.unpack_from('<f', b, off)[0]; off += 4
                ys = xs
                if ver >= 0x204:
                    ys = struct.unpack_from('<f', b, off)[0]; off += 4
                rot, typ = struct.unpack_from('<ii', b, off); off += 8
                if ver >= 0x205: off += 8
                layers.append([x, y, sid, flags, tint, xs, ys, rot, typ])
            if ver >= 0x200: off += 4
            if ver >= 0x203:
                na = struct.unpack_from('<I', b, off)[0]; off += 4 + na * 16
            frames.append(layers)
        actions.append(frames)
    intervals = [4.0] * nact
    if ver >= 0x201:
        ne = struct.unpack_from('<I', b, off)[0]; off += 4 + ne * 40
        if ver >= 0x202:
            for i in range(nact):
                if off + 4 <= len(b): intervals[i] = struct.unpack_from('<f', b, off)[0]; off += 4
    return actions, intervals

def trim(spr, act, keep=(0,)):
    ver, pal, rgba, palette = _spr_blocks(spr)
    actions, intervals = _act(act)
    keep = [a for a in keep if a < len(actions)] or [0]
    used = {0: {}, 1: {}}
    out_actions = []
    for a in keep:
        frames = []
        for layers in actions[a]:
            nl = []
            for L in layers:
                x, y, sid, flags, tint, xs, ys, rot, typ = L
                if sid < 0: continue
                t = 1 if typ == 1 else 0
                src = rgba if t else pal
                if sid >= len(src): continue
                m = used[t]
                if sid not in m: m[sid] = len(m)
                nl.append([x, y, m[sid], flags, tint, xs, ys, rot, t])
            frames.append(nl)
        out_actions.append(frames)
    pal_keep = sorted(used[0], key=used[0].get); rgba_keep = sorted(used[1], key=used[1].get)
    sv = max(ver, 0x200) if rgba_keep else ver
    sb = b'SP' + struct.pack('<HH', sv, len(pal_keep))
    if sv >= 0x200: sb += struct.pack('<H', len(rgba_keep))
    sb += b''.join(pal[i] for i in pal_keep) + b''.join(rgba[i] for i in rgba_keep) + palette
    ab = b'AC' + struct.pack('<HH', 0x204, len(out_actions)) + b'\0' * 10
    for frames in out_actions:
        ab += struct.pack('<I', len(frames))
        for layers in frames:
            ab += b'\0' * 32 + struct.pack('<I', len(layers))
            for x, y, sid, flags, tint, xs, ys, rot, typ in layers:
                ab += struct.pack('<iiiI', x, y, sid, flags) + bytes(tint) + struct.pack('<ffii', xs, ys, rot, typ)
            ab += struct.pack('<i', -1) + struct.pack('<I', 0)
    ab += struct.pack('<I', 0) + b''.join(struct.pack('<f', intervals[a]) for a in keep)
    return sb, ab
