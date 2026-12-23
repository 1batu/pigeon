# IP telefon: eğimli antrasit gövde, solda ahize, sağda ekran ve tuş takımı. eth0 arkada.
import studio
from parts import *

W, D = 208, 190
TILT = math.atan2(58 - 16, D)


def face_draw(sw, sh):
    text("front", (0, -0.1, 4), "10:42", 15, "win", "r")
    for i in range(4):
        shape("front", (0, -0.1, 0), rr(-sw / 2 + sw / 8 + i * sw / 4, -sh / 2 + 5, sw / 4 - 5, 1.2, 0.5), "winbar")


def build():
    y = D / 2
    prof = fillet([(-y, 2), (y, 2), (y, 58), (-y, 16)], [3, 4, 9, 6], 10)
    o = bevel(mesh("govde", *prisms([prof], "x", -W / 2, W / 2), "graphite"), 5, 6)
    cut(o, prisms([rr(20, 26, 70, 30, 4)], "y", y - 22, y + 10))
    with rear(y):
        with frame(at(-20, 3, 26)):
            plate("front", (0, 0, 0), rr(0, 0, 69.4, 29.4, 3.6), [jack_hole(-15, 1), circle(16, 1, 8)], 1.4, "abs", 0.3)
            box(0, 18.4, 0, 68, 0.5, 28, "void")
            rj45("eth0", -15, 0.3, 1)
            dc(16, 1)
            for x, s in ((-15, "eth0"), (16, "DC 5V")):
                text("front", (x, 0, -10), s, 2.8, "ink", "n")
    # Eğimli üst yüz: x sağa, y arkaya, z yüzeyden dışarı
    with frame(at(0, -y, 16) @ Matrix.Rotation(TILT, 4, "X")):
        L = D / math.cos(TILT)
        # Ekran
        with frame(at(32, L - 52, 0) @ Matrix.Rotation(-R90, 4, "X")):
            plate("front", (0, -0.5, 0), rr(0, 0, 116, 68, 5), [], 1.4, "glass", 0.4)
            with frame(at(0, -0.6, 0)):
                if wallpaper(106, 58, 1.5):
                    face_draw(106, 58)
        # Tuşlar
        for r, row in enumerate(("123", "456", "789", "*0#")):
            for c, s in enumerate(row):
                kx, ky = 6 + c * 21, 82 - r * 17
                box(kx, ky, 0.6, 18, 13.4, 3, "key", 1.1)
                text("top", (kx, ky, 2.1), s, 4.6, "ink", "r")
        for i in range(4):
            box(76, 82 - i * 17, 0.6, 24, 13.4, 3, "key", 1.1)
        text("top", (76, 82, 2.1), "+", 5, "ink", "r")
        text("top", (76, 65, 2.1), "-", 5, "ink", "r")
        shape("top", (76, 48, 2.1), circle(0, 0, 5, 24), "ink")
        shape("top", (76, 31, 2.1), rr(0, 0, 7, 1.2, 0.5), "ink")
        text("top", (32, 14, 0), "Pigeon", 5, "inkdim", "d")
        cyl(98, L - 12, 0, 3, 0.8, "led", 0.2, "z")
        power[:] = [world(98 + i * 1.5, L - 12 + j * 1.5, 0.4) for i in (-1, 1) for j in (-1, 1)]
        # Ahize
        with frame(at(-68, L / 2, 0)):
            plate("top", (0, 0, 0.4), rr(0, 0, 56, 186, 12), [], 1, "abs", 0.3)
            slab = lambda yy, l, z, h, w=46: plate("top", (0, yy, z), rr(0, 0, w, l, 14), [], h, "abs", 4)
            slab(0, 180, 25, 12, 42)
            slab(64, 50, 23, 21)
            slab(-64, 50, 23, 21)
    feet(W / 2 - 22, D / 2 - 22, 2, 12)
    return {"screen": True, "face": "back", "size": (W, D), "cable": world(W / 2, y - 14, 14), "label": world(0, -y - 14, 0)}
