# Köprü: iki portlu alüminyum kutu.
from parts import *

W, D, H, Z0 = 112, 88, 31, 1.6


def build():
    xs = (-20, 20)
    zc = pod(W, D, H, Z0, 14, "alu", [jack_hole(x, -2) for x in xs], face="graphite")
    with frame(at(0, -D / 2 + 0.5, zc)):
        for i, x in enumerate(xs):
            rj45(f"P{i + 1}", x, 0.3, -2)
            text("front", (x, 0, 8), f"P{i + 1}", 2.8, "ink", "n")
    # Simge: kemerli köprü
    z = Z0 + H
    shape("top", (0, 6, z), rr(0, -8, 54, 3, 0.6), "inkdark")
    shape("top", (0, 6, z), arc(0, -13, 23, 3, 14, 166), "inkdark")
    for x in (-12, 0, 12):
        t = math.sqrt(23 ** 2 - x * x) - 13
        shape("top", (0, 6, z), rr(x, (t - 8) / 2, 2.2, t + 8, 0.2), "inkdark")
    text("top", (0, -D / 2 + 12, z), "Pigeon", 5, "inkdark", "d")
    lamp_top(43, -D / 2 + 12, z)
    feet(W / 2 - 18, D / 2 - 18, Z0)
    return {"face": "front", "powerFace": None, "size": (W, D), "cable": world(0, -D / 2, zc), "label": world(0, -D / 2 - 10, 0)}
