# Mesh düğümü: dik saten beyaz gövde, altta alüminyum taban. eth0 ve eth1 arkada.
from parts import *

W, H = 108, 168


def build():
    block(W - 5, W - 5, 7, 29.5, 0.6, 1.4, "alu", 1)
    block(W - 9, W - 9, 2, 27, 0.2, 8, "void", 0.2)
    o = block(W, W, H - 9.4, 32, 9, 9.4, "beyaz", 1)
    top = H
    cut(o, prisms([rr(0, 0, 62, 62, 20)], "z", top - 0.8, top + 9))
    plate("top", (0, 0, top - 0.1), rr(0, 0, 61.2, 61.2, 19.6), [], 0.7, "beyaz", 0.2)
    with pocket(o, 0, 40, 50, 46, W / 2, 2, [jack_hole(-10, 6), jack_hole(10, 6), circle(0, -13, 8)], r=4):
        for i, x in enumerate((-10, 10)):
            rj45(f"eth{i}", x, 0.3, 6)
            text("front", (x, 0, 16), f"eth{i}", 2.6, "ink", "n")
        dc(0, -13)
    text("front", (0, -W / 2, 30), "Pigeon", 6, "inklid", "d")
    plate("front", (0, -W / 2 - 0.2, 20), rr(0, 0, 14, 2, 0.98), [], 0.6, "led", 0.1)
    power[:] = [world(i * 7, -W / 2, 20 + j) for i in (-1, 1) for j in (-1, 1)]
    foot(0, 0, 1.6, 80, 1.6)
    return {"face": "back", "size": (W, W), "cable": world(W / 2, W / 2 - 22, 20), "antenna": world(0, 0, H), "label": world(0, -W / 2 - 14, 0)}
