# 2U raf sunucu: önde 12 disk kızağı, arkada iki ağ portu ve çift güç kaynağı.
from parts import *

W, D, H, Z0 = 440, 580, 87, 4


def sled(x, z, w=104, h=25.4):
    with frame(at(x, 0, z)):
        plate("front", (0, -1, 0), rr(0, 0, w, h, 1.4), hexfield(8, 0, w - 34, h - 8, 3, 4.1), 2.4, "graphite", 0.4)
        box(0, 6, 0, w - 4, 1, h - 3, "void")
        # Basmalı mandal
        box(-w / 2 + 9.5, -1.9, 0, 9, 2.4, h - 7, "alu", 0.7)
        cyl(w / 2 - 5, -1.1, 5, 1.8, 0.8, "led", 0.2)
        cyl(w / 2 - 5, -1.1, -1, 1.8, 0.8, "led", 0.2)


def psu(x):
    """Tak çıkar güç kaynağı: ızgara, giriş, tutamak."""
    with frame(at(x, 0, 0)):
        plate("front", (0, -1, 0), rr(0, 0, 80, 38, 1), [rr(-22, 0, 28, 15.5, 1.5), *hexfield(17, 4, 38, 24, 3.6, 4.6)], 1.6, "steel", 0.3)
        box(0, 12, 0, 78, 0.5, 36, "void")
        c14(-22, -0.8, 0)
        wire([(2, -1, -14), (2, -16, -14), (32, -16, -14), (32, -1, -14)], 4, "abs")
        cyl(36.5, -1.1, 14, 2, 0.8, "led", 0.2)


def build():
    zc = Z0 + H / 2
    chassis(W, D, H, Z0, "graphite", (), hexfield(20, 44, 380, 40, 4, 6), rear=False)
    # Kapak ortadan ikiye bölünür, arkada bakım mandalı
    top = Z0 + H
    box(0, -70, top, W - 4, 0.8, 0.3, "void")
    box(0, 60, top + 0.6, 96, 26, 1.6, "alu", 0.7)
    box(0, 54, top + 1.5, 60, 7, 0.4, "void", 0.1)
    with frame(at(0, -D / 2, zc)):
        plate("front", (0, 0, 0), rr(0, 0, W, H, 1), [rr(0, 0, 425, 80, 1)], 2, "fascia", 0.5)
        box(0, 8, 0, 430, 1, H - 4, "void")
        for c in range(4):
            for r in range(3):
                if (c, r) != (3, 2):
                    sled(-159 + c * 106, 26.6 - r * 26.6)
        # On ikinci göz: marka, güç düğmesi
        with frame(at(159, -1, -26.6)):
            plate("front", (0, 0, 0), rr(0, 0, 104, 25.4, 1.4), [circle(40, 0, 13), circle(24, 0, 2.2)], 2.4, "graphite", 0.4)
            text("front", (-44, 0, 0), "Pigeon", 7, "ink", "d", "LEFT")
            cyl(40, 0.6, 0, 12, 3, "alu", 0.7)
            lamp(24, 0, 0, "power")
        ears(W, H, "graphite")
    with rear(D / 2):
        with frame(at(0, 0, zc)):
            eths = (-52, -28)
            slots = [rr(112, 24 - i * 17, 84, 13, 0.6) for i in range(4)]
            holes = [rr(-172, 20.4, 82, 39, 1), rr(-172, -20.4, 82, 39, 1), *[jack_hole(x, -26) for x in eths], *[rr(x, -26, 14.6, 7.1, 0.6) for x in (0, 20)]]
            holes += slots + hexfield(-40, 14, 160, 44, 4.6, 5.8)
            plate("front", (0, 0, 0), rr(0, 0, W - 2.6, H - 2.4, 0.6), holes, 1.2, "steel", 0.2)
            box(0, 26, 0, W - 10, 1, H - 8, "void")
            with frame(at(0, 0, 20.4)):
                psu(-172)
            with frame(at(0, 0, -20.4)):
                psu(-172)
            for i, x in enumerate(eths):
                rj45(f"eth{i}", x, 0.3, -26)
                text("front", (x, 0, -15.4), f"eth{i}", 3.2, "inkdark", "b")
            for x in (0, 20):
                usb(x, 0, -26, "blue")
            for i in range(4):
                plate("front", (112, 0.2, 24 - i * 17), rr(0, 0, 83, 12.4, 0.6), [rr(-24 + j * 7, 0, 3, 7, 1.2) for j in range(7)], 1, "nickel", 0.2)
                screw("front", 148, -0.1, 24 - i * 17, 4.6)
            for x in (176, 208):
                screw("front", x, -0.1, 34, 5)
    return {"face": "back", "size": (482, D), "cable": world(W / 2, D / 2 - 30, zc), "label": world(0, -D / 2 - 26, 0)}
