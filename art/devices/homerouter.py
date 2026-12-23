# Ev router'ı: alçak saten beyaz gövde, antenler içeride. Internet ve LAN portları arkada.
from parts import *

W, D, H, Z0 = 236, 150, 38, 2


def build():
    o = block(W, D, H, 34, 7, Z0, "beyaz", 3)
    top = Z0 + H
    # Arka boyunca tek havalandırma aralığı ve kapağı saran ince çizgi
    cut(o, prisms([rr(0, D / 2 - 26, 130, 3.4, 1.6)], "z", top - 6, top + 5))
    xs = {"Internet": -48, "LAN1": -20, "LAN2": -3.8, "LAN3": 12.4, "LAN4": 28.6}
    with pocket(o, 0, 20, 140, 27, D / 2, 2.5, [jack_hole(-48, -2), jack_hole(4.3, -2, 4), circle(55, -2, 8)]):
        for n, x in xs.items():
            rj45(n, x, 0.3, -2)
            text("front", (x, 0, 8.4), n if n == "Internet" else n[-1], 2.8, "inkblue" if n == "Internet" else "ink", "n")
        text("front", (42, 0, 8.4), "LAN", 2.4, "ink", "n")
        dc(55, -2)
    shape("top", (0, -4, top), circle(0, -14, 7, 40), "inklid")
    for r in (15, 25, 35):
        shape("top", (0, -4, top), arc(0, -14, r, 2.8, 48, 132), "inklid")
    text("front", (0, -D / 2, Z0 + 16), "Pigeon", 6, "inklid", "d")
    for i in range(3):
        cyl(66 + i * 7, -D / 2 - 0.05, Z0 + 16, 1.8, 0.5, "led", 0.1)
    power[:] = [world(66 + i, -D / 2, Z0 + 16 + j) for i in (-1, 1) for j in (-1, 1)]
    feet(W / 2 - 34, D / 2 - 30, Z0, 14, 2)
    return {"face": "back", "size": (W, D), "cable": world(W / 2 - 14, D / 2 - 4, 18), "antenna": world(0, 0, top + 6), "label": world(0, -D / 2 - 16, 0)}
