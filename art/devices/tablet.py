# Tablet: 250 x 180 levha, ince alüminyum ayakta.
import studio
from parts import *


def home(sw, sh):
    text("front", (0, -0.1, sh / 2 - 44), "10:42", 27, "win", "r")
    shape("front", (0, -0.1, 0), rr(0, -sh / 2 + 5, 66, 1.4, 0.69), "winbar")


def build():
    up = studio.view == "front"
    if not up:
        plate("top", (0, 14, 4.2), rr(0, 0, 120, 120, 14), [], 4, "alu", 1.2)
        with frame(at(0, 34, 4) @ Matrix.Rotation(math.radians(-24), 4, "X")):
            plate("front", (0, 6, 50), rr(0, 0, 58, 110, 6), [], 4, "alu", 1.2)
        with frame(at(0, -14, 9) @ Matrix.Rotation(math.radians(-24), 4, "X")):
            box(0, -1, -2, 58, 14, 3, "alu", 1.2)
    with frame(Matrix() if up else at(0, -14, 9) @ Matrix.Rotation(math.radians(-24), 4, "X")):
        slate(250, 180, 6.2, 13, "alu", 9, True, home)
        cyl(0, -0.75, 175.5, 2.6, 0.3, "void")
        # Sağ kenarda güç düğmesi
        box(125, 3, 150, 1.2, 2.4, 16, "alu", 0.5)
        ant = world(0, 0, 178)
    return {"screen": True, "face": "front", "size": (250, 130), "cable": ant, "antenna": ant, "label": world(0, -66, 0)}
