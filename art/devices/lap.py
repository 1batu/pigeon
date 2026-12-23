# Hafif erişim noktası: ince tavan diski, masada kubbesi yukarı durur. eth0 arkadaki kenarda.
from parts import *

R, H = 112, 33


def build():
    prof = [(R - 8, 1), (R - 3, 1.6), (R - 0.6, 4), (R, 8), (R, 17)]
    prof += [(R - 26 * (1 - math.cos(a)), 17 + 13 * math.sin(a)) for a in [k * R90 / 14 for k in range(1, 14)]]
    prof += [(R - 40, 30.7), (R - 56, 31.4), (R - 80, 31.9), (R - 100, 32)]
    o = lathe(prof, "beyaz")
    cut(o, prisms([circle(0, 0, 60.8, 96)], "z", 31.0, 40))
    # Ortada ince ışık halkası
    plate("top", (0, 0, 31.75), circle(0, 0, 60, 96), [circle(0, 0, 57.6, 96)], 0.8, "led", 0.1)
    plate("top", (0, 0, 31.9), circle(0, 0, 57, 96), [], 0.9, "beyaz", 0.2)
    text("top", (0, 0, 31.9), "Pigeon", 7, "inklid", "d")
    power[:] = [world(i * 30, j * 30, 32) for i in (-1, 1) for j in (-1, 1)]
    with pocket(o, 0, 12.5, 56, 18, R - 2, 5, [jack_hole(-10, 0), circle(14, 0, 8)], r=2):
        rj45("eth0", -10, 0.3, 0)
        dc(14, 0)
        text("front", (3, 0, 0), "eth0", 2.2, "ink", "n")
    foot(0, 0, 1.4, 150, 1.4)
    return {"face": "back", "powerFace": None, "size": (2 * R, 2 * R), "cable": world(R * 0.8, R * 0.6, 12), "antenna": world(0, 0, 60), "label": world(0, -R - 14, 0)}
