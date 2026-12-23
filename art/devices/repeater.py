# Tekrarlayıcı: iki portlu en küçük kutu, saten beyaz.
from parts import *

W, D, H, Z0 = 92, 72, 31, 1.6


def build():
    xs = (-15, 15)
    zc = pod(W, D, H, Z0, 14, "beyaz", [jack_hole(x, -2) for x in xs], face="graphite")
    with frame(at(0, -D / 2 + 0.5, zc)):
        for i, x in enumerate(xs):
            rj45(f"P{i + 1}", x, 0.3, -2)
            text("front", (x, 0, 8), f"P{i + 1}", 2.8, "ink", "n")
    # Simge: zayıf giren işaret güçlenip çıkar
    z = Z0 + H
    for i, h in enumerate((6, 12, 20, 28)):
        shape("top", (0, 6, z), rr(-13.5 + i * 9, 0, 3.4, h, 1.6), "inklid")
    text("top", (0, -D / 2 + 11, z), "Pigeon", 4.6, "inklid", "d")
    lamp_top(34, -D / 2 + 11, z)
    feet(W / 2 - 16, D / 2 - 16, Z0)
    return {"face": "front", "powerFace": None, "size": (W, D), "cable": world(0, -D / 2, zc), "label": world(0, -D / 2 - 9, 0)}
