# Dizüstü: alüminyum gövde 320 x 232. eth0 ve RS232 menteşenin arkasındaki kenarda.
import studio
from devices.pc import ROWS, U, key
from parts import *

W, D, H, Z0 = 320, 232, 15.4, 1.6


def clock(sw, sh):
    text("front", (-sw / 2 + 18, -0.1, sh / 2 - 24), "10:42", 17, "win", "r", "LEFT")
    for i in range(4):
        shape("front", (0, -0.1, 0), rr(-18 + i * 12, -sh / 2 + 10, 7.4, 7.4, 1.6), "win" if i == 0 else "winbar")


def build():
    eth, com = -66, -18
    with rear(0):
        zc = pod(W, D, H, Z0, 13, "alu", [jack_hole(eth, 0), [(p[0] + com, p[1]) for p in dshape(18.6, 10, 0.17, 2.1)], rr(60, 0, 9.6, 3.9, 1.9), rr(80, 0, 14.6, 7.1, 0.6)], lid=0, t=3)
        with frame(at(0, -D / 2 + 0.5, zc)):
            rj45("eth0", eth, 0.3, 0)
            text("front", (eth + 11, 0, 0), "eth0", 4.6, "inkdark", "n", "LEFT")
            db9("RS232", com, 0, 0)
            text("front", (com + 18, 0, 0), "RS232", 4.6, "inkdark", "n", "LEFT")
            tube(60, 0.4, 0, rr(0, 0, 9.2, 3.5, 1.7), 8, "cage")
            box(60, 4, 0, 6.8, 6, 0.8, "jack")
            usb(80, 0, 0)
    # Üst yüz: tuş yuvası ve dokunmatik alan
    top = Z0 + H
    ky, pw, ph = 26, 122, 62
    py = -D / 2 + 11 + ph / 2
    plate("top", (0, 0, top - 0.1), rr(0, 0, W - 6.6, D - 6.6, 10), [rr(0, ky, 15 * U + 4, 6 * U + 4, 3), rr(0, py, pw, ph, 5)], 1.2, "alu", 0.25)
    box(0, ky, top - 2.2, 15 * U + 10, 6 * U + 10, 0.6, "void")
    plate("top", (0, py, top - 0.35), rr(0, 0, pw - 1.8, ph - 1.8, 4.1), [], 1.2, "alu", 0.2)
    box(0, py, top - 2.2, pw + 4, ph + 4, 0.6, "void")
    with frame(at(0, ky, top - 1.6)):
        for r, row in enumerate(ROWS):
            x = -15 * U / 2
            for s, u in row:
                key(x + u * U / 2, (2.5 - r) * U, u * U - 2.6, U - 2.6, s)
                x += u * U
    # Menteşe ve ekran
    hy = D / 2 - 17
    with frame(at(0, hy, top + 3.4)):
        with frame(Matrix.Rotation(R90, 4, "Z")):
            cyl(0, 0, 0, 6.4, 210, "graphite", 0.6)
        with frame(Matrix.Rotation(R90 if studio.view == "front" else math.radians(-17), 4, "X")):
            with frame(at(0, 0, 1)):
                slate(W, 212, 4.2, 11, "alu", (6, 13, 7), studio.view != "front", clock)
                if studio.view != "front":
                    text("front", (0, -0.25, 6.6), "Pigeon", 4, "inkdim", "d")
    feet(W / 2 - 24, D / 2 - 24, Z0, 12)
    return {"screen": True, "face": "back", "size": (W, D), "cable": world(W / 2 - 6, D / 2 - 8, zc), "label": world(0, -D / 2 - 16, 0),
            "antenna": world(0, hy + 60, top + 200)}
