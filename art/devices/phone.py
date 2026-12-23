# Telefon: 72 x 150 levha, masada yatar. Front görselinde dik durur.
import studio
from parts import *

T = 4.8  # gövde kalınlığı


def lock(sw, sh):
    text("front", (0, -0.1, sh / 2 - 34), "10:42", 15, "win", "r")
    shape("front", (0, -0.1, 0), rr(0, -sh / 2 + 4, 24, 1.1, 0.54), "winbar")


def build():
    up = studio.view == "front"
    with frame(Matrix() if up else at(0, -75, T + 0.2) @ Matrix.Rotation(-R90, 4, "X")):
        slate(72, 150, T, 11, "graphite", 2.6, True, lock)
        # Yatan cam ışığı doğrudan yansıtır, parlaklığı kısılır.
        for n in ("glass", "wall", "wall2", "wall3"):
            if n in studio.MATS:
                studio.MATS[n].node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.04 if n == "glass" else 0.2
        cyl(0, -0.75, 142, 3.4, 0.3, "void")
        box(36, T / 2, 108, 1.2, 1.8, 17, "graphite", 0.5)
        for z in (100, 114):
            box(-36, T / 2, z, 1.2, 1.8, 11, "graphite", 0.5)
        ant = world(0, 0, 148)
    return {"screen": True, "face": "front", "size": (72, 150), "cable": ant, "antenna": ant, "label": world(0, -86, 0)}
