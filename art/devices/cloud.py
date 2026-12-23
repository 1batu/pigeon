# İnternet: sağlayıcının duvar tipi sonlandırma kutusu. Üstünde kabartma bulut, altta port şeridi.
from parts import *

W, D, H = 236, 56, 190


def cloud(s=1.0):
    """Dairelerin birleşiminin dış çizgisi, alttan düz."""
    cs = [(-36, -6, 21), (-12, 12, 29), (22, 5, 25), (41, -9, 18)]
    out = []
    for k in range(180):
        a = 2 * math.pi * k / 180
        ux, uy, best = math.cos(a), math.sin(a), 0
        for x, y, r in cs:
            b = x * ux + y * uy
            q = b * b - (x * x + y * y - r * r)
            if q >= 0:
                best = max(best, b + math.sqrt(q))
        if uy < 0:
            t = 27 / -uy
            best = t if -36 <= t * ux <= 41 else min(best, t)
        out.append((best * ux * s, best * uy * s))
    return out


def build():
    with frame(at(0, D / 2, H / 2) @ Matrix.Rotation(R90, 4, "X")):
        o = block(W, H, D, 22, 7, 0, "beyaz", 3)
    apply_world(o)
    yf, pz = -D / 2, 36
    cut(o, prisms([rr(0, pz, 190, 36, 6)], "y", yf - 5, yf + 21))
    plate("front", (0, yf - 3, 122), cloud(1.18), [], 6, "graphite", 1.6)
    eth, sf, se, cx = -74, -38, 14, 72
    with frame(at(0, yf + 2.5, pz)):
        plate("front", (0, 0, 0), rr(0, 0, 189.4, 35.4, 5.7), [jack_hole(eth, -2), rr(sf, -2.6, 15.8, 10.8, 0.6), tri_hole(sf, 7.5), [(p[0] + se, p[1] - 2) for p in dshape(29, 10.6)]], 1.4, "graphite", 0.25)
        box(0, 18, 0, 189, 0.4, 35, "void")
        rj45("eth0", eth, 0.3, -2)
        sfp("SFP0", sf, 0.2, -2.6, (0, 10.1))
        serial26("Se0", se, 0, -2, (-19.5, 0, 9.4))
        coax("Coax0", cx, -2)
        for x, s in ((eth, "eth0"), (sf + 13, "SFP0"), (se, "Se0"), (cx, "Coax0")):
            text("front", (x, 0, 10.4), s, 3, "ink", "n")
    text("front", (0, yf, 66), "Pigeon", 7, "inklid", "d")
    cyl(W / 2 - 22, yf - 0.05, H - 22, 2.4, 0.5, "led", 0.1)
    power[:] = [world(W / 2 - 22 + i * 1.2, yf, H - 22 + j * 1.2) for i in (-1, 1) for j in (-1, 1)]
    return {"face": "front", "size": (W, D), "cable": world(0, yf, pz), "label": world(0, yf - 18, 0)}
