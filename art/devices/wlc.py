# Kablosuz denetleyici: açık gri 1U, tek ağ portu, büyük sade yüz.
from parts import *

W, D, H, Z0 = 440, 260, 43.6, 4


def build():
    zc, yf, pz = Z0 + H / 2, -D / 2, -1
    chassis(W, D, H, Z0, "bone", hexfield(0, 98, 380, 24), hexfield(10, 22, 160, 20, 3, 4.4))
    z = Z0 + H
    # Simge: iki yana yayılan dalga
    shape("top", (0, -14, z), circle(0, 0, 13, 48), "inklid")
    for r in (22, 37, 52):
        for a in (0, 180):
            shape("top", (0, -14, z), arc(0, 0, r, 4, a - 42, a + 42), "inklid")
    eth = 194
    holes = [jack_hole(eth, pz), *[circle(-206 + i * 11, -5, 2.2) for i in range(4)], *hexfield(20, 0, 260, 24, 2.6, 3.8)]
    with frame(at(0, yf, zc)):
        plate("front", (0, 0, 0), rr(0, 0, W, H, 1), holes, 1.6, "bone", 0.6)
        box(0, 24, 0, W - 10, 1, H - 8, "void")
        text("front", (-210, 0, 10), "Pigeon", 7, "inkdark", "d", "LEFT")
        for i, s in enumerate(("PWR", "SYS", "WLAN", "HA")):
            lamp(-206 + i * 11, 0, -5, "power" if s == "PWR" else None)
            text("front", (-206 + i * 11, 0, -9.4), s, 1.9, "inkdark", "n")
        rj45("eth0", eth, 0.5, pz)
        text("front", (eth, 0, 10), "eth0", 2.8, "inkdark", "n")
        ears(W, H, "bone")
    return {"face": "front", "size": (482, D), "cable": world(eth, yf, zc + pz), "label": world(0, yf - 22, 0)}
