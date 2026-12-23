# 8 portlu küçük masa üstü switch: 270 x 210 x 1U.
from parts import *

W, D, H, Z0 = 270, 210, 43.6, 4
PITCH = 16.2


def arrow(x, y, sx, length=46, t=5):
    """Üst kapaktaki şema işareti için yatay ok."""
    a = length / 2
    pts = [(-a, -t / 2), (a - 11, -t / 2), (a - 11, -t * 1.5), (a, 0), (a - 11, t * 1.5), (a - 11, t / 2), (-a, t / 2)]
    return [(x + sx * px, y + py) for px, py in (pts if sx > 0 else pts[::-1])]


def build():
    zc = Z0 + H / 2
    yf = -D / 2
    vents = hexfield(0, 78, 216, 28)
    sides = [rr(y, z, 2.6, 13, 1.1) for y in range(-60, 85, 6) for z in (15, 30)]
    with frame(at(0, 1.6, Z0)):
        lid(W, D - 3.2, H, "graphite", vents, sides)
        # Alt tekne, kapakla arasında birleşim aralığı bırakır.
        box(0, 0, 0.6, W - 2.6, D - 4, 1.2, "graphite", 0.3)
        box(0, 0, H / 2 - 1, W - 8, D - 34, H - 12, "void")
        plate("back", (0, D / 2 - 2.6, H / 2), rr(0, 0, W - 2.6, H - 2.4, 0.5), [], 1, "graphite")
        for y in (-70, 0, 70):
            for f, sx in (("right", 1), ("left", -1)):
                screw(f, sx * W / 2, y, 6.5)
        # Şema işareti: switch simgesi, kapağa serigrafi.
        for i, sx in enumerate((1, -1, 1, -1)):
            shape("top", (0, -14, H), arrow(sx * 10, 21 - i * 15, sx, 54, 3.6), "inkdim")

    # Ön panel
    x0 = -66
    ports = [x0 + i * PITCH for i in range(8)]
    pz = -2.2
    gi, sf, con = 74, 95.5, 117
    holes = [rr(sum(ports) / 8, pz, PITCH * 8 + 0.2, 13.8, 0.5), rr(gi, pz, 16.4, 13.8, 0.5), rr(con, pz, 16.4, 13.8, 0.5),
             rr(sf, pz - 0.6, 15.8, 10.8, 0.6)]
    leds = [(-122 + i * 10.5, s) for i, s in enumerate(("SYS", "PWR", "STP"))]
    holes += [circle(x, -4, 2.2) for x, _ in leds] + [circle(-88, -4, 5.4)]
    holes.append(fillet([(sf - 1.7, 8.6), (sf, 5.6), (sf + 1.7, 8.6)], 0.3, 3))
    with frame(at(0, yf, zc)):
        plate("front", (0, 0, 0), rr(0, 0, W, H, 1.2), holes, 1.6, "fascia", 0.6)
        box(0, 24, 0, W - 10, 1, H - 8, "void")
        for i, x in enumerate(ports):
            rj45(f"Fa0/{i + 1}", x, 0.5, pz)
            text("front", (x, 0, 7.6), str(i + 1), 2.7)
        a, b = ports[0] - 7.8, ports[-1] + 7.8
        shape("front", (0, 0, 0), rr((a + b) / 2, 11.2, b - a, 0.3))
        text("front", (a, 0, 14), "10/100BASE-T", 2.4, "ink", "n", "LEFT")
        text("front", (b, 0, 14), "Fa0/1-8", 2.4, "ink", "n", "RIGHT")
        rj45("Gi0/1", gi, 0.5, pz)
        text("front", (gi, 0, 14), "Gi0/1", 2.4, "ink", "n")
        sfp("SFP1", sf, 0.2, pz - 0.6, (0, 9.9))
        text("front", (sf, 0, 14), "SFP1", 2.4, "ink", "n")
        rj45("Console", con, 0.5, pz, leds=False)
        text("front", (con, 0, 14), "Console", 2.4, "inkblue", "n")
        shape("front", (0, 0, 0), rr(con, 11.2, 16, 0.6), "inkblue")
        for x, s in leds:
            lamp(x, 0, -4, "power" if s == "PWR" else None)
            text("front", (x, 0, -8.2), s, 1.8, "ink", "n")
        cyl(-88, 0, -4, 5, 2.4, "abs", 0.4)
        text("front", (-88, 0, -9.4), "MODE", 1.8, "ink", "n")
        text("front", (-126, 0, 11), "Pigeon", 6, "ink", "d", "LEFT")
    for x in (-112, 112):
        for y in (-82, 82):
            foot(x, y, Z0 + 0.2)
    return {"frame": (0.68, (0, 0, 0.19)), "face": "front", "size": (W, D), "cable": world(sum(ports) / 8, yf, zc + pz), "label": world(0, yf - 22, 0)}
