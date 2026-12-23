# Hub: dört portlu küçük antrasit kutu.
from parts import *

W, D, H, Z0 = 138, 96, 31, 1.6


def build():
    xs = [-31.5 + i * 21 for i in range(4)]
    zc = pod(W, D, H, Z0, 14, "graphite", [jack_hole(x, -2) for x in xs])
    with frame(at(0, -D / 2 + 0.5, zc)):
        for i, x in enumerate(xs):
            rj45(f"P{i + 1}", x, 0.3, -2)
            text("front", (x, 0, 8), f"P{i + 1}", 2.8, "ink", "n")
    # Simge: gelen her yöne gider
    z = Z0 + H
    for a in range(4):
        q = math.radians(45 + a * 90)
        shape("top", (0, 6, z), arrow(8 * math.cos(q), 8 * math.sin(q), 25 * math.cos(q), 25 * math.sin(q), 2.6, 7), "inkdim")
    shape("top", (0, 6, z), circle(0, 0, 7, 40), "inkdim")
    text("top", (0, -D / 2 + 13, z), "Pigeon", 5, "inkdim", "d")
    lamp_top(54, -D / 2 + 13, z)
    feet(W / 2 - 18, D / 2 - 18, Z0)
    return {"face": "front", "powerFace": None, "size": (W, D), "cable": world(0, -D / 2, zc), "label": world(0, -D / 2 - 11, 0)}
