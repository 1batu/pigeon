# Kablo modem: dik duran ince beyaz gövde. Coax0 ve eth0 arkada.
from parts import *

W, D, H = 54, 150, 196


def build():
    block(W + 10, D - 30, 5, 24, 1.2, 1.2, "alu", 0.8)
    block(W - 6, D - 40, 3, 16, 0.3, 5, "void", 0.3)
    o = block(W, D, H - 8, 22, 6, 8, "beyaz", 3)
    with pocket(o, 0, 58, 30, 84, D / 2, 2, [jack_hole(0, 24), circle(0, -30, 8)], r=4):
        rj45("eth0", 0, 0.3, 24)
        text("front", (0, 0, 13.6), "eth0", 2.6, "ink", "n")
        coax("Coax0", 0, -4)
        text("front", (0, 0, -14), "Coax0", 2.6, "ink", "n")
        dc(0, -30)
    yf = -D / 2
    for i in range(4):
        cyl(0, yf - 0.05, 170 - i * 9, 2.2, 0.5, "led", 0.1)
    power[:] = [world(i * 1.1, yf, 170 + j * 1.1) for i in (-1, 1) for j in (-1, 1)]
    text("front", (0, yf, 26), "Pigeon", 7, "inklid", "d")
    foot(0, 0, 1.4, 50, 1.4)
    return {"face": "back", "size": (W, D), "cable": world(W / 2, D / 2 - 8, 40), "label": world(0, yf - 14, 0)}
