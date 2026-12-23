# Powerline adaptörü: prize takılan beyaz gövde. Önde geçiş prizi (elektrik hattı, PLC0) ve altında eth0, arkada fiş.
from parts import *

W, D, H = 66, 40, 128


def build():
    with frame(at(0, D / 2, H / 2) @ Matrix.Rotation(R90, 4, "X")):
        o = block(W, H, D, 15, 5, 0, "beyaz", 3)
    apply_world(o)
    yf, cz = -D / 2, 82
    cut(o, prisms([circle(0, cz, 40, 96)], "y", yf - 5, yf + 17))
    for x in (-9.5, 9.5):
        cut(o, prisms([circle(x, cz, 5.4, 32)], "y", yf + 10, yf + 30))
        cyl(x, yf + 29, cz, 5.2, 1, "void")
    # Priz içi topraklama yayları
    for s in (-1, 1):
        box(0, yf + 9, cz + s * 19.2, 5, 14, 1, "nickel", 0.3)
    mark("PLC0", "port", 0, yf, cz, 40, 40)
    cut(o, prisms([jack_hole(0, 28)], "y", yf - 5, yf + 17))
    with frame(at(0, yf, 28)):
        rj45("eth0", 0, 0.3, 0)
        text("front", (0, 0, 11), "eth0", 3, "inklid", "n")
    for i in range(3):
        cyl(-6 + i * 6, yf - 0.05, 53, 1.8, 0.5, "led", 0.1)
    power[:] = [world(-6 + i, yf, 53 + j) for i in (-1, 1) for j in (-1, 1)]
    mark("PLC0", "light", 0, yf, 53, 1.8, 1.8)
    text("front", (0, yf, 111), "Pigeon", 5, "inklid", "d")
    # Arkadaki fiş
    with rear(D / 2):
        cyl(0, -9, cz, 37, 19, "beyaz", 2)
        for x in (-9.5, 9.5):
            cyl(x, -27, cz, 4.8, 19, "nickel", 1.6)
    return {"face": "front", "size": (W, D), "cable": world(0, yf, 28), "label": world(0, yf - 11, 0)}
