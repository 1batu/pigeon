# Masaüstü: ince ekran, yanında avuç içi kadar alüminyum kasa, önünde Türkçe Q klavye ve fare.
# Portlar kasanın arkasında olduğu için front görseli kasanın arka yüzüdür.
from parts import *

W, D, H, Z0 = 130, 130, 43, 2
BOX = (270, -14, 0)
MOUSE = (158, -132, 0)

# (basılı yazı, genişlik) 18,6 mm birimle, 15 birimlik sıralar
ROWS = [
    [("Esc", 1)] + [(f"F{i}", 1) for i in range(1, 13)] + [("PrtSc", 1), ("Del", 1)],
    [('"', 1)] + [(c, 1) for c in "1234567890*-"] + [("Backspace", 2)],
    [("Tab", 1.5)] + [(c, 1) for c in "QWERTYUIOPĞÜ"] + [("Enter", 1.5)],
    [("Caps", 1.75)] + [(c, 1) for c in "ASDFGHJKLŞİ,"] + [("Enter", 1.25)],
    [("Shift", 1.25)] + [(c, 1) for c in "<ZXCVBNMÖÇ."] + [("Shift", 1.75), ("Up", 1)],
    [("Ctrl", 1.25), ("Fn", 1.25), ("Alt", 1.25), ("", 6.25), ("AltGr", 1), ("Ctrl", 1), ("Left", 1), ("Down", 1), ("Right", 1)],
]
U = 18.6


def key(x, y, w, d, s):
    box(x, y, 0.6, w, d, 1.6, "key", 0.45, seg=3)
    if s in ("Up", "Down", "Left", "Right"):
        a = {"Right": 0, "Up": 90, "Left": 180, "Down": 270}[s]
        shape("top", (x, y, 1.4), circle(0, 0, 3.2, 3, math.radians(a)))
    elif s:
        text("top", (x, y, 1.4), s, 3.3 if len(s) == 1 else 1.8, "ink", "r")


def keyboard():
    w, d = 15 * U + 9, 6 * U + 9
    with frame(at(-24, -132, 2) @ Matrix.Rotation(math.radians(3), 4, "X")):
        block(w, d, 7, 9, 0.8, 2, "alu", 0.8)
        plate("top", (0, 0, 9.05), rr(0, 0, w - 7, d - 7, 5.5), [], 0.4, "key", 0.1)
        with frame(at(0, 0, 9.2)):
            for r, row in enumerate(ROWS):
                x = -15 * U / 2
                for s, u in row:
                    key(x + u * U / 2, (2.5 - r) * U, u * U - 2.2, U - 2.2, s)
                    x += u * U


def mouse():
    # Üstelipsoit gövde, altı düz
    v, f, n, m = [], [], 64, 24
    p = lambda a, e: math.copysign(abs(a) ** e, a)
    for j in range(m + 1):
        b = math.pi / 2 * j / m
        for i in range(n):
            a = 2 * math.pi * i / n
            y = 53 * p(math.cos(b), 0.55) * p(math.sin(a), 0.8)
            v.append((31 * p(math.cos(b), 0.55) * p(math.cos(a), 0.8), y, 1 + 34 * p(math.sin(b), 0.9) * (1 - 0.0045 * y)))
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(m) for i in range(n)]
    f.append(tuple(range(n))[::-1])
    with frame(at(*MOUSE) @ Matrix.Rotation(math.radians(-6), 4, "Z")):
        o = mesh("fare", v, f[:-n - 1] + [tuple(range((m - 1) * n, m * n)), f[-1]], "white", smooth=60)
        for groove in (rr(0, 34, 0.7, 60), rr(0, 4, 90, 0.7), rr(0, 28, 8.5, 25, 4)):
            cut(o, prisms([groove], "z", 21, 60))
        with frame(at(0, 28, 23.5) @ Matrix.Rotation(R90, 4, "Y")):
            cyl(0, 0, 0, 21, 6, "rubber", 1.2, "z")


def clock(sw, sh):
    text("front", (-sw / 2 + 26, -0.1, sh / 2 - 38), "10:42", 26, "win", "r", "LEFT")
    for i in range(4):
        shape("front", (0, -0.1, 0), rr(-27 + i * 18, -sh / 2 + 16, 11, 11, 2.4), "win" if i == 0 else "winbar")


def monitor():
    with frame(at(0, 60, 0)):
        block(156, 136, 5, 14, 1, 0.6, "alu", 0.6)
        box(0, 34, 98, 54, 9, 190, "alu", 2)
        with frame(at(0, 14, 74) @ Matrix.Rotation(math.radians(-5), 4, "X")):
            box(0, 14, 128, 110, 16, 110, "alu", 3)
            slate(452, 266, 7, 9, "alu", 7, True, clock)


def tower():
    """Mini kasa. Port yuvası DB9 konnektörün gövdesi sığacak kadar geniş."""
    with frame(at(*BOX)):
        o = block(W, D, H, 18, 3, Z0, "alu", 1.5)
        eth, com, us, pw = -34, -5, 21.5, 38
        zc = Z0 + H / 2 - 0.5
        d9 = [(p[0] + com, p[1] - 2) for p in dshape(18.6, 10, 0.17, 2.1)]
        with pocket(o, 0, zc, 94, 30, D / 2, 1.5, [jack_hole(eth, -2), d9, rr(us, -2, 14.6, 7.1, 0.6), circle(pw, -2, 8)], r=4):
            rj45("eth0", eth, 0.3, -2)
            db9("RS232", com, 0, -2)
            usb(us, 0, -2)
            dc(pw, -2)
            for x, s in ((eth, "eth0"), (com, "RS232"), (us, "USB"), (pw, "DC")):
                text("front", (x, 0, 8.4), s, 2.8, "ink", "n")
        text("top", (0, 0, Z0 + H), "Pigeon", 13, "inkdark", "d")
        cyl(W / 2 - 24, -D / 2 - 0.05, zc, 2.4, 0.5, "led", 0.1)
        power[:] = [world(W / 2 - 24 + i * 1.2, -D / 2, zc + j * 1.2) for i in (-1, 1) for j in (-1, 1)]
        foot(0, 0, Z0 + 0.3, 96, 2.3)
        return world(W / 2 - 4, D / 2 - 14, 18)


def build():
    cable = tower()
    before = set(bpy.data.objects)
    monitor()
    keyboard()
    mouse()
    for o in set(bpy.data.objects) - before:
        o["aksesuar"] = True
    return {"screen": True, "face": "back", "size": (561, 322), "center": world(54.5, -32, 0), "cable": cable, "label": world(40, -215, 0)}
