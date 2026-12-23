# Çok katmanlı switch: switch ailesinden, 19 inç raf boyu 440 x 300 x 1U.
from parts import *

W, D, H, Z0 = 440, 300, 43.6, 4


def build():
    zc, yf, pz = Z0 + H / 2, -D / 2, -2.2
    chassis(W, D, H, Z0, "graphite", hexfield(0, 116, 380, 28), hexfield(10, 22, 190, 20, 3, 4.4))
    # Simge: router halkası içinde switch okları
    z = Z0 + H
    ring(0, -16, z, 62, 3.6, "inkdim")
    for i, s in enumerate((1, -1, 1, -1)):
        shape("top", (0, -16, z), arrow(-s * 27 + s * 8, 24 - i * 16, s * 27 + s * 8, 24 - i * 16, 3.8), "inkdim")
    ports = [20 + i * 16.2 for i in range(8)]
    mid, sf, con = sum(ports) / 8, 160, 190
    holes = [jack_hole(mid, pz, 8), jack_hole(con, pz), rr(sf, pz - 0.6, 15.8, 10.8, 0.6), tri_hole(sf, 7.2)]
    holes += [circle(-206 + i * 11, -5, 2.2) for i in range(4)]
    with frame(at(0, yf, zc)):
        plate("front", (0, 0, 0), rr(0, 0, W, H, 1), holes, 1.6, "fascia", 0.6)
        box(0, 24, 0, W - 10, 1, H - 8, "void")
        text("front", (-210, 0, 10), "Pigeon", 7, "ink", "d", "LEFT")
        leds(-206, -5, ("PWR", "SYS", "STP", "L3"))
        for i, x in enumerate(ports):
            rj45(f"Gi0/{i + 1}", x, 0.5, pz)
            text("front", (x, 0, 7.6), str(i + 1), 2.7)
        a, b = ports[0] - 7.8, ports[-1] + 7.8
        shape("front", (0, 0, 0), rr(mid, 11.2, b - a, 0.3))
        text("front", (a, 0, 14), "10/100/1000BASE-T", 2.4, "ink", "n", "LEFT")
        text("front", (b, 0, 14), "Gi0/1-8", 2.4, "ink", "n", "RIGHT")
        sfp("SFP1", sf, 0.2, pz - 0.6, (0, 9.9))
        text("front", (sf, 0, 14), "SFP1", 2.4, "ink", "n")
        rj45("Console", con, 0.5, pz, leds=False)
        text("front", (con, 0, 14), "Console", 2.4, "inkblue", "n")
        shape("front", (0, 0, 0), rr(con, 11.2, 16, 0.6), "inkblue")
        ears(W, H, "graphite")
    return {"face": "front", "size": (482, D), "cable": world(mid, yf, zc + pz), "label": world(0, yf - 22, 0)}
