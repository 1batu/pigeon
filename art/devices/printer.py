# Lazer yazıcı: saten beyaz gövde, üstte kâğıt çıkışı, önde çekmece. eth0 arkada.
from parts import *

W, D, H, Z0 = 390, 340, 226, 5


def ready(sw, sh):
    shape("front", (0, -0.1, 0), rr(-sw / 2 + 14, 0, 9, 12, 1), "win")
    for i, w in enumerate((26, 18)):
        shape("front", (0, -0.1, 0), rr(-sw / 2 + 26 + w / 2, 3 - i * 6, w, 1.6, 0.7), "winbar")


def build():
    y, top = D / 2, Z0 + H
    o = box(0, 0, Z0 + H / 2, W, D, H, "beyaz", 16, seg=10)
    apply_world(o)
    # Kâğıt çıkışı: öne doğru yükselen eğimli çukur
    v, f = prisms([[(-84, top - 3), (96, top - 34), (96, top + 20), (-84, top + 20)]], "x", -118, 118)
    cut(o, (v, f))
    cut(o, prisms([rr(110, 42, 130, 60, 5)], "y", y - 24, y + 10))
    cut(o, prisms([rr(0, 34, 92, 13, 6)], "y", -y - 10, -y + 14))
    # Çekmece ve ön kapak birleşim aralığı
    cut(o, prisms([rr(0, 66, W + 10, 0.9)], "y", -y - 5, -y + 120))
    box(0, -y + 15, 34, 90, 1, 12, "graphite")
    # Çıkış ağzı ve kâğıt
    box(0, 95.4, top - 17, 226, 0.6, 15, "void")
    ang = math.atan2(31, 180)
    with frame(at(0, 6, top - 18.4) @ Matrix.Rotation(-ang, 4, "X")):
        box(0, -1, -0.2, 235, 180, 0.8, "inklid")
        for i in range(5):
            box(0.6 * (i % 2), 1.0 * i - 4, 0.6 + i * 0.25, 210, 168, 0.18, "paper")
    # Kumanda: ön üst kenarda koyu cam
    with frame(at(-W / 2 + 74, -y + 44, top) @ Matrix.Rotation(-R90, 4, "X")):
        plate("front", (0, -0.4, 0), rr(0, 0, 104, 44, 6), [], 1.4, "glass", 0.4)
        with frame(at(-12, -0.5, 0)):
            if wallpaper(66, 34, 1.5):
                ready(66, 34)
        cyl(38, -1, 0, 13, 1.6, "alu", 0.5)
        power[:] = [world(38 + i * 6.5, -1.8, j * 6.5) for i in (-1, 1) for j in (-1, 1)]
    text("front", (W / 2 - 30, -y, top - 30), "Pigeon", 9, "inklid", "d", "RIGHT")
    # Arka yüz
    with rear(y):
        with frame(at(-110, 4, 42)):
            plate("front", (0, 0, 0), rr(0, 0, 129.4, 59.4, 4.6), [jack_hole(-36, 4), rr(-4, 4, 14.6, 7.1, 0.6), rr(36, 4, 28, 15.5, 1.5)], 1.4, "graphite", 0.3)
            box(0, 19, 0, 128, 0.5, 58, "void")
            rj45("eth0", -36, 0.3, 4)
            usb(-4, 0, 4)
            c14(36, 0.3, 4)
            for x, s in ((-36, "eth0"), (-4, "USB")):
                text("front", (x, 0, -10), s, 3.4, "ink", "n")
        for i in range(9):
            shape("front", (0, 0, 0), rr(90, 60 + i * 9, 130, 3.4, 1.6), "void")
    for i in (-1, 1):
        for j in (-1, 1):
            foot(i * 150, j * 125, Z0 + 0.4, 26, 5.4)
    return {"screen": True, "face": "back", "size": (W, D), "antenna": world(0, y - 40, top), "cable": world(W / 2, y - 30, 30), "label": world(0, -y - 26, 0)}
