# 19 inç raf router'ı: 440 x 270 x 1U, raf kulaklarıyla 482 mm.
from parts import *

W, D, H, Z0 = 440, 270, 43.6, 4


def symbol(z):
    """Şema işareti: halka, iki içeri iki dışarı ok."""
    plate("top", (0, 0, z + 0.03), circle(0, 0, 112, 96), [circle(0, 0, 105, 96)], 0.03, "inklid", 0.005)
    for ang, a, b in ((0, 45, 12), (180, 45, 12), (90, 12, 45), (270, 12, 45)):
        s = 1 if b > a else -1
        n = b - s * 11
        pts = [(a, -2), (n, -2), (n, -6.5), (b, 0), (n, 6.5), (n, 2), (a, 2)]
        c, q = math.cos(math.radians(ang)), math.sin(math.radians(ang))
        pts = [(x * c - y * q, x * q + y * c) for x, y in (pts if s > 0 else pts[::-1])]
        shape("top", (0, 0, z), pts, "inklid")


def bay(x, w=116):
    """Modül yuvasının ön sacı ve iki tırtıllı vidası."""
    for i in (-1, 1):
        thumbscrew(x + i * (w / 2 - 7), -0.6, -10.5)


def build():
    zc, yf = Z0 + H / 2, -D / 2
    vents = hexfield(-150, 40, 84, 130) + hexfield(150, 40, 84, 130)
    sides = [rr(y, z, 2.6, 13, 1.1) for y in range(-60, 118, 6) for z in (15, 30)]
    with frame(at(0, 1.6, Z0)):
        lid(W, D - 3.2, H, "bone", vents, sides)
        box(0, 0, 0.6, W - 2.6, D - 4, 1.2, "bone", 0.3)
        box(0, 0, H / 2 - 1, W - 8, D - 34, H - 12, "void")
        plate("back", (0, D / 2 - 2.6, H / 2), rr(0, 0, W - 2.6, H - 2.4, 0.5), [], 1, "bone")
        with frame(at(0, -8)):
            symbol(H)
        for x in (-205, 205):
            for y in (-122, 122):
                screw("top", x, y, H, 5)

    pz = -3
    con, gis, sf, b1, b2 = -128, (-101, -84.8, -68.6), -45, 33, 155
    mw, mh = 116, 37
    holes = [rr(con, pz, 16.4, 13.8, 0.5), rr(gis[1], pz, 16.2 * 3 + 0.2, 13.8, 0.5), rr(sf, pz, 15.8, 10.8, 0.6),
             rr(b1, 0, mw + 0.8, mh + 0.8, 0.8), rr(b2, 0, mw + 0.8, mh + 0.8, 0.8), rr(-154, pz, 14.6, 7.1, 0.6),
             fillet([(sf - 1.7, 9.2), (sf, 6.2), (sf + 1.7, 9.2)], 0.3, 3)]
    leds = [(-207 + i * 11, s) for i, s in enumerate(("PWR", "SYS", "ACT", "ALM"))]
    holes += [circle(x, -5, 2.2) for x, _ in leds]
    with frame(at(0, yf, zc)):
        plate("front", (0, 0, 0), rr(0, 0, W, H, 1.0), holes, 1.6, "fascia", 0.6)
        box(0, 26, 0, W - 10, 1, H - 8, "void")
        text("front", (-211, 0, 10), "Pigeon", 7, "ink", "d", "LEFT")
        for x, s in leds:
            lamp(x, 0, -5, "power" if s == "PWR" else None)
            text("front", (x, 0, -9.4), s, 1.9, "ink", "n")
        usb(-154, 0.2, pz)
        text("front", (-154, 0, 12.6), "USB", 2.5, "ink", "n")
        rj45("Console", con, 0.5, pz, leds=False)
        text("front", (con, 0, 12.6), "Console", 2.5, "inkblue", "n")
        shape("front", (0, 0, 0), rr(con, 9.6, 16, 0.6), "inkblue")
        for i, x in enumerate(gis):
            rj45(f"Gi0/{i}", x, 0.5, pz)
            text("front", (x, 0, 7), str(i), 2.7)
        shape("front", (0, 0, 0), rr(gis[1], 10, 48, 0.3))
        text("front", (gis[1], 0, 12.8), "Gi0/0-2", 2.5, "ink", "n")
        sfp("SFP0", sf, 0.2, pz, (0, 11.1))
        text("front", (sf, 0, 12.8), "SFP0", 2.5, "ink", "n")
        # Seri modül
        ser = [b1 - 24.5, b1 + 24.5]
        plate("front", (0, -0.6, 0), rr(b1, 0, mw, mh, 0.6), [[(p[0] + x, p[1] + 2.5) for p in dshape(29, 10.6)] for x in ser], 1.4, "bone", 0.25)
        for i, x in enumerate(ser):
            serial26(f"Se0/{i}", x, -0.6, 2.5, (-19.5, 0, 9.8))
            text("front", (x, -0.6, 12.6), f"Se0/{i}", 2.7, "inkdark", "n")
        text("front", (b1, -0.6, -12), "2 x WAN serial", 2.3, "inkdark", "n")
        bay(b1)
        # Boş yuva kapağı
        plate("front", (0, -0.6, 0), rr(b2, 0, mw, mh, 0.6), hexfield(b2, 2.5, 92, 20, 3.2, 4.4), 1.4, "bone", 0.25)
        text("front", (b2, -0.6, -12), "Slot 1", 2.3, "inkdark", "n")
        bay(b2)
        # Raf kulakları: kıvrık sac, oval delikler 31,75 mm aralıklı
        for s in (-1, 1):
            oval = [rr(s * 231.5, z, 10.4, 6.8, 3.39) for z in (-15.87, 15.87)]
            plate("front", (0, 0.6, 0), rr(s * 230.8, 0, 20.8, H - 0.6, 1.2), oval, 2, "graphite", 0.3)
            box(s * 221.1, 21, 0, 2, 40, H - 0.6, "graphite", 0.5)
            for y in (14, 32):
                for z in (-12, 12):
                    screw("right" if s > 0 else "left", s * 222.1, y, z, 6)
    for x in (-190, 190):
        for y in (-108, 108):
            foot(x, y, Z0 + 0.2)
    return {"frame": (0.68, (0, 0, 0.19)), "face": "front", "size": (482, D), "cable": world(gis[1], yf, zc + pz), "label": world(0, yf - 22, 0)}
