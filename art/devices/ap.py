# Erişim noktası: alüminyum ayakta duran saten beyaz levha. eth0 arkada.
from parts import *

W, D, H = 176, 30, 200


def build():
    plate("top", (0, 6, 5), rr(0, 0, 120, 92, 16), [], 5, "alu", 1.4)
    with frame(at(0, 0, 4)):
        with frame(at(0, D / 2, H / 2) @ Matrix.Rotation(R90, 4, "X")):
            o = block(W, H, D, 26, 6, 0, "beyaz", 6)
        apply_world(o)
        with pocket(o, 0, 34, 74, 34, D / 2, 2.5, [jack_hole(-16, 2), circle(16, 2, 8)]):
            rj45("eth0", -16, 0.3, 2)
            dc(16, 2)
            text("front", (-16, 0, -9.6), "eth0", 2.8, "ink", "n")
            text("front", (16, 0, -9.6), "DC 12V", 2.8, "ink", "n")
        yf = -D / 2
        shape("front", (0, yf, H / 2 + 6), circle(0, -16, 9, 40), "inklid")
        for r in (20, 34, 48):
            shape("front", (0, yf, H / 2 + 6), arc(0, -16, r, 3.4, 48, 132), "inklid")
        text("front", (0, yf, 26), "Pigeon", 6.5, "inklid", "d")
        plate("front", (0, yf - 0.2, 12), rr(0, 0, 22, 2, 0.98), [], 0.6, "led", 0.1)
        power[:] = [world(i * 11, yf, 12 + j) for i in (-1, 1) for j in (-1, 1)]
        ant = world(0, 0, H)
    return {"face": "back", "size": (W, 92), "cable": world(W / 2 - 20, D / 2, 20), "antenna": ant, "label": world(0, -62, 0)}
