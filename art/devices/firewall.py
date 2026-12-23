# Güvenlik duvarı: masa üstü 300 x 220, eloksallı ön yüz, koyu gövde.
from parts import *

W, D, H, Z0 = 300, 220, 43.6, 4


def bricks(z):
    """Kapaktaki simge: üç sıra tuğla."""
    for row in range(4):
        w, x0 = 34, -51
        cells = [(x0 + i * w, w) for i in range(3)] if row % 2 == 0 else [(x0, w / 2), (x0 + w / 2, w), (x0 + 1.5 * w, w), (x0 + 2.5 * w, w / 2)]
        for x, cw in cells:
            shape("top", (0, -10, z), rr(x + cw / 2, (1.5 - row) * 17, cw - 3, 14, 1.6), "inkdim")


def build():
    zc, yf, pz = Z0 + H / 2, -D / 2, -2.2
    chassis(W, D, H, Z0, "graphite", hexfield(0, 82, 246, 24), hexfield(6, 22, 130, 20, 3, 4.4))
    bricks(Z0 + H)
    gi, con = [34 + i * 24 for i in range(3)], 122
    holes = [jack_hole(x, pz) for x in (*gi, con)] + [circle(-134 + i * 11, -5, 2.2) for i in range(4)]
    with frame(at(0, yf, zc)):
        plate("front", (0, -1.4, 0), rr(0, 0, W, H, 3), holes, 3, "alu", 0.7)
        box(0, 24, 0, W - 10, 1, H - 8, "void")
        with frame(at(0, -1.4, 0)):
            text("front", (-138, 0, 10), "Pigeon", 6.5, "inkdark", "d", "LEFT")
            for i, s in enumerate(("PWR", "SYS", "VPN", "ALM")):
                lamp(-134 + i * 11, 0, -5, "power" if s == "PWR" else None)
                text("front", (-134 + i * 11, 0, -9.4), s, 1.9, "inkdark", "n")
            for i, x in enumerate(gi):
                rj45(f"Gi0/{i}", x, 0.5, pz)
                text("front", (x, 0, 8.4), f"Gi0/{i}", 2.6, "inkdark", "n")
            rj45("Console", con, 0.5, pz, leds=False)
            text("front", (con, 0, 8.4), "Console", 2.6, "blue", "n")
    return {"face": "front", "size": (W, D), "cable": world(gi[1], yf, zc + pz), "label": world(0, yf - 18, 0)}
