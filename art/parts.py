# Ortak parçalar. Ölçüler mm. Yüzey parçaları önden bakışla (x sağ, z yukarı, y içeri) yazılır.
import bpy, math
from contextlib import contextmanager
from mathutils import Matrix, Vector
from studio import M, MM, marks, power

R90 = math.radians(90)
_frame = [Matrix()]
FACE = {
    "front": Matrix.Rotation(R90, 4, "X"),
    "back": Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(R90, 4, "X"),
    "right": Matrix.Rotation(R90, 4, "Z") @ Matrix.Rotation(R90, 4, "X"),
    "left": Matrix.Rotation(-R90, 4, "Z") @ Matrix.Rotation(R90, 4, "X"),
    "top": Matrix(),
}
FONT = {"r": "/System/Library/Fonts/Supplemental/Arial.ttf", "b": "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "n": "/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf", "d": "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf",
        "m": "/System/Library/Fonts/Menlo.ttc"}


def at(x=0, y=0, z=0):
    return Matrix.Translation(Vector((x, y, z)) * MM)


@contextmanager
def frame(m):
    """İçinde kurulan her parça bu dönüşümün altında yer alır."""
    _frame.append(_frame[-1] @ m)
    try:
        yield
    finally:
        _frame.pop()


def world(x, y, z):
    return _frame[-1] @ (Vector((x, y, z)) * MM)


def mark(name, key, x, y, z, w, h):
    marks.setdefault(name, {})[key] = [world(x + i * w / 2, y, z + j * h / 2) for i in (-1, 1) for j in (-1, 1)]


def add(name, data, mat, m=Matrix()):
    o = bpy.data.objects.new(name, data)
    if mat and not data.materials:
        data.materials.append(M(mat) if isinstance(mat, str) else mat)
    o.matrix_world = _frame[-1] @ m
    bpy.context.collection.objects.link(o)
    return o


def mesh(name, verts, faces, mat, m=Matrix(), smooth=None):
    d = bpy.data.meshes.new(name)
    d.from_pydata([Vector(v) * MM for v in verts], [], faces)
    d.validate()
    d.update()
    if smooth:
        d.polygons.foreach_set("use_smooth", [True] * len(d.polygons))
        d.set_sharp_from_angle(angle=math.radians(smooth))
    return add(name, d, mat, m)


def bevel(o, w, seg=4):
    b = o.modifiers.new("bevel", "BEVEL")
    b.width, b.segments, b.limit_method, b.harden_normals = w * MM, seg, "ANGLE", True
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    return o


def box(x, y, z, w, d, h, mat, r=0.0, rot=None, seg=4):
    v = [(i * w / 2, j * d / 2, k * h / 2) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = mesh("box", v, f, mat, at(x, y, z) @ (rot or Matrix()))
    return bevel(o, r, seg) if r else o


def fillet(pts, r, n=6):
    """Köşe yuvarlama; r tek sayı ya da köşe başına liste."""
    if not r:
        return pts
    rs, out = r if isinstance(r, list) else [r] * len(pts), []
    for i, p in enumerate(pts):
        r = rs[i]
        if not r:
            out.append(tuple(p))
            continue
        p, a, b = Vector(p), Vector(pts[i - 1]), Vector(pts[(i + 1) % len(pts)])
        u, v = (a - p).normalized(), (b - p).normalized()
        ang = u.angle(v)
        t = min(r / math.tan(ang / 2), (a - p).length * 0.499, (b - p).length * 0.499)
        s, e = p + u * t, p + v * t
        for k in range(n + 1):
            k /= n
            out.append(tuple(s * (1 - k) ** 2 + p * 2 * k * (1 - k) + e * k ** 2))
    return out


def rr(x, y, w, h, r=0.0):
    return fillet([(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)], r, 6 if r < 4 else 20)


def circle(x, y, d, n=24, phase=0.0):
    return [(x + d / 2 * math.cos(phase + 2 * math.pi * k / n), y + d / 2 * math.sin(phase + 2 * math.pi * k / n)) for k in range(n)]


def hexfield(x, y, w, h, d=3.4, pitch=4.4):
    """Petek delik alanı."""
    out, row, dy = [], 0, pitch * 0.866
    rows = int((h - d) / dy) + 1
    for row in range(rows):
        off = pitch / 2 if row % 2 else 0
        cols = int((w - d - off) / pitch) + 1
        for c in range(cols):
            out.append(circle(x - w / 2 + d / 2 + off + c * pitch, y - (rows - 1) * dy / 2 + row * dy, d, 6, math.pi / 6))
    return out


def plate(face, pos, outline, holes, t, mat, edge=0.15):
    """Delikli sac. Dış yüzü pos noktasında, kalınlığı içeri doğru. Bütün kenarlar hafif kırık."""
    c = bpy.data.curves.new("sac", "CURVE")
    c.dimensions, c.fill_mode = "2D", "BOTH"
    c.extrude, c.bevel_depth, c.bevel_resolution, c.offset = (t / 2 - edge) * MM, edge * MM, 2 if edge < 1 else 8, -edge * MM
    for pts in [outline, *holes]:
        s = c.splines.new("POLY")
        s.points.add(len(pts) - 1)
        for p, q in zip(s.points, pts):
            p.co = (q[0] * MM, q[1] * MM, 0, 1)
        s.use_cyclic_u = True
    return add("sac", c, mat, at(*pos) @ FACE[face] @ at(0, 0, -t / 2))


def tube(x, y, z, pts, depth, mat, back=True):
    """Yuva: önden görünen iç duvarlar ve arka duvar."""
    n = len(pts)
    v = [(p[0], 0, p[1]) for p in pts] + [(p[0], depth, p[1]) for p in pts]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mesh("yuva", v, f + ([tuple(range(n, 2 * n))] if back else []), mat, at(x, y, z), smooth=30)


def cyl(x, y, z, d, h, mat, r=0.0, axis="y", n=48):
    """Ekseni y (yüzeyden dışarı) ya da z olan silindir; merkez noktası verilir."""
    p = circle(0, 0, d, n)
    v = [(a, b, -h / 2) for a, b in p] + [(a, b, h / 2) for a, b in p]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    o = mesh("silindir", v, f, mat, at(x, y, z) @ (Matrix.Rotation(R90, 4, "X") if axis == "y" else Matrix()), smooth=40)
    return bevel(o, r, 3) if r else o


def wire(pts, d, mat, smooth=False):
    c = bpy.data.curves.new("tel", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = "3D", d / 2 * MM, 3, True
    s = c.splines.new("NURBS" if smooth else "POLY")
    s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts):
        p.co = (*(v * MM for v in q), 1)
    if smooth:
        s.use_endpoint_u, s.order_u = True, 3
    return add("tel", c, mat)


def text(face, pos, s, size, mat="ink", font="b", align="CENTER", spacing=1.0):
    """Serigrafi baskı: gerçek yazı, yüzeyin 0,03 mm üstünde."""
    c = bpy.data.curves.new("yazi", "FONT")
    c.body, c.size, c.align_x, c.align_y, c.space_character = s, size * MM * 1.38, align, "CENTER", spacing
    c.font = bpy.data.fonts.load(FONT[font], check_existing=True)
    return add("yazi", c, mat, at(*pos) @ FACE[face] @ at(0, 0, 0.03))


def shape(face, pos, pts, mat="ink"):
    """Baskı lekesi (çizgi, ok, çerçeve parçası)."""
    return mesh("baski", [(x, y, 0) for x, y in pts], [tuple(range(len(pts)))], mat, at(*pos) @ FACE[face] @ at(0, 0, 0.03))


def cut(o, cutters):
    """Gerçek delik: kesiciler tek mesh, boolean uygulanır."""
    c = mesh("kesici", *cutters, None)
    c.matrix_world = o.matrix_world
    b = o.modifiers.new("kes", "BOOLEAN")
    b.operation, b.solver, b.object = "DIFFERENCE", "MANIFOLD", c
    dg = bpy.context.evaluated_depsgraph_get()
    d = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data = d
    bpy.data.objects.remove(c)
    # Yuvarlatmadan kalan özel normaller yeni yüzlere uymaz.
    if "custom_normal" in d.attributes:
        d.attributes.remove(d.attributes["custom_normal"])
    # Düz yüzler düz kalır, yoksa kıvrımın normali delik kenarlarına sızıp leke yapar.
    d.polygons.foreach_set("use_smooth", [max(map(abs, p.normal)) < 0.9999 for p in d.polygons])
    d.set_sharp_from_angle(angle=math.radians(35))
    return o


def prisms(polys, axis, lo, hi):
    """Çokgenleri verilen eksende uzatıp tek kesici mesh yapar."""
    v, f = [], []
    put = {"z": lambda q, t: (q[0], q[1], t), "x": lambda q, t: (t, q[0], q[1]), "y": lambda q, t: (q[0], t, q[1])}[axis]
    for p in polys:
        p = p[::-1] if axis == "y" else p
        n, b = len(p), len(v)
        for t in (lo, hi):
            v += [put(q, t) for q in p]
        f += [tuple(range(b, b + n))[::-1], tuple(range(b + n, b + 2 * n))]
        f += [(b + i, b + (i + 1) % n, b + n + (i + 1) % n, b + n + i) for i in range(n)]
    return v, f


def lid(w, d, h, mat, top=(), side=(), t=1.0, r=1.6):
    """U biçiminde kıvrılmış kapak: üst sac ve iki yan, kıvrım yarıçapı gerçek."""
    outer = [(-w / 2, 0), (-w / 2, h), (w / 2, h), (w / 2, 0)]
    inner = [(w / 2 - t, 0), (w / 2 - t, h - t), (-w / 2 + t, h - t), (-w / 2 + t, 0)]

    def bend(p, rad):
        f = fillet(p, rad)
        k = 7
        return [p[0]] + f[k:3 * k] + [p[3]]

    prof = bend(outer, r) + bend(inner, r - t if r > t else 0.3)
    n = len(prof)
    m = n // 2
    v = [(x, y, z) for y in (-d / 2, d / 2) for x, z in prof]
    f = [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    for i in range(m - 1):
        a, b = i, n - 1 - i
        f += [(a, a + 1, b - 1, b), (n + a, n + b, n + b - 1, n + a + 1)]
    o = mesh("kapak", v, f, mat, smooth=35)
    if top:
        cut(o, prisms(top, "z", h - t - 2, h + 2))
    if side:
        cut(o, prisms(side, "x", -w, w))
    return o


_screw = {}


def screw(face, x, y, z, d=5.4, mat="nickel"):
    """Yıldız yuvalı bombe başlı vida."""
    with frame(at(x, y, z) @ FACE[face]):
        h, n, rings = d * 0.36, 40, 6
        v, f = [], []
        for k in range(rings + 1):
            a = k / rings * math.pi / 2
            v += [(d / 2 * math.cos(a) * q[0] + 0, d / 2 * math.cos(a) * q[1], h * math.sin(a) * 0.8 + 0.1) for q in circle(0, 0, 2, n)] if k < rings else [(0, 0, h * 0.8 + 0.1)]
        v += [(d / 2 * q[0], d / 2 * q[1], -0.6) for q in circle(0, 0, 2, n)]
        top, b = rings * n, rings * n + 1
        for k in range(rings - 1):
            f += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
        f += [((rings - 1) * n + i, (rings - 1) * n + (i + 1) % n, top) for i in range(n)]
        f += [(b + i, b + (i + 1) % n, (i + 1) % n, i) for i in range(n)] + [tuple(range(b, b + n))[::-1]]
        o = mesh("vida", v, f, mat, smooth=50)
        s, q = d * 0.27, d * 0.065
        cross = [(-s, -q), (-q, -q), (-q, -s), (q, -s), (q, -q), (s, -q), (s, q), (q, q), (q, s), (-q, s), (-q, q), (-s, q)]
        return cut(o, prisms([cross], "z", h * 0.25, h + 2))


def rj45(name, x, y, z, leds=True):
    """Mandalı üstte RJ45 yuvası: nikel ekran, kademeli çentik, 8 altın temas, iki ışık borusu."""
    op = [(-5.95, -5.5), (5.95, -5.5), (5.95, 1.5), (3.2, 1.5), (3.2, 2.9), (1.95, 2.9), (1.95, 4.6),
          (-1.95, 4.6), (-1.95, 2.9), (-3.2, 2.9), (-3.2, 1.5), (-5.95, 1.5)]
    holes = [fillet(op, 0.25, 3)]
    if leds:
        holes += [rr(i * 5.6, 4.35, 3.0, 2.0, 0.3) for i in (-1, 1)]
    with frame(at(x, y, z)):
        plate("front", (0, 0, 0), rr(0, 0, 16, 13.4, 0.4), holes, 0.35, "nickel", 0.08)
        tube(0, 0.34, 0, fillet(op, 0.25, 3), 14, "jack")
        for i in range(8):
            px = (i - 3.5) * 1.02
            wire([(px, 0.9, -5.2), (px, 1.6, -4.8), (px, 8.5, -0.9), (px, 11, -0.6), (px, 14, -0.6)], 0.5, "gold")
        for i in range(9):
            box((i - 4) * 1.02, 2.6, -5.25, 0.26, 4.2, 0.6, "jack")
        # Ekranın yan yayları fişin gövdesine basar.
        for i in (-1, 1):
            box(i * 5.75, 3.2, -2.2, 0.18, 5.2, 2.6, "nickel", rot=Matrix.Rotation(i * math.radians(7), 4, "Z"))
            if leds:
                box(i * 5.6, 0.5, 4.35, 2.9, 1.3, 1.9, "led", 0.25)
        mark(name, "port", 0, 0, 0, 16, 13.4)
        if leds:
            mark(name, "light", -5.6, 0, 4.35, 3, 2)


def sfp(name, x, y, z, light=None):
    """SFP kafesi: ince nikel tüp, yaylı topraklama parmakları, dipte kart konektörü."""
    with frame(at(x, y, z)):
        plate("front", (0, -0.9, 0), rr(0, 0, 14.9, 9.9, 0.5), [rr(0, 0, 14.0, 8.9, 0.4)], 5, "nickel", 0.1)
        tube(0, -0.6, 0, rr(0, 0, 14.0, 8.9, 0.4), 20, "cage")
        box(0, 17, -0.6, 11.4, 6, 5.4, "jack", 0.3)
        box(0, 13.9, -0.6, 9.4, 0.4, 1.3, "void")
        for i in range(7):
            for k in (-1, 1):
                box((i - 3) * 1.95, 0.05, k * 5.12, 1.45, 1.5, 0.22, "nickel", 0.08, Matrix.Rotation(k * math.radians(9), 4, "X"))
        for i in range(4):
            for k in (-1, 1):
                box(k * 7.62, 0.05, (i - 1.5) * 1.95, 0.22, 1.5, 1.45, "nickel", 0.08, Matrix.Rotation(-k * math.radians(9), 4, "Z"))
        mark(name, "port", 0, 0, 0, 15.6, 10.6)
        if light:
            lx, lz = light
            shape_pts = fillet([(lx - 1.5, lz + 1.2), (lx + 1.5, lz + 1.2), (lx, lz - 1.4)][::-1], 0.3, 3)
            plate("front", (0, -0.12, 0), shape_pts, [], 1.0, "led", 0.1)
            mark(name, "light", lx, 0, lz, 3, 2.6)


def lamp(x, y, z, name=None, d=2.0):
    """Işık borusu. Sönük çizilir, yakmak arayüzün işi: yeri manifest'e yazılır."""
    cyl(x, y, z, d + 0.9, 0.12, "void")
    cyl(x, y - 0.05, z, d, 1.4, "led", 0.3)
    if name == "power":
        power[:] = [world(x + i * d / 2, y, z + j * d / 2) for i in (-1, 1) for j in (-1, 1)]
    elif name:
        mark(name, "light", x, y, z, d, d)


def dshape(w, h, slope=0.18, r=1.6):
    s = h * slope
    return fillet([(-w / 2 + s, -h / 2), (w / 2 - s, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], r, 6)


def foot(x, y, z, d=13, h=4):
    cyl(x, y, z - h / 2, d, h, "rubber", 0.9, "z")


def usb(x, y, z, tongue="jack"):
    plate("front", (x, y - 0.3, z), rr(0, 0, 14.4, 6.9, 0.6), [rr(0, 0, 13.1, 5.6, 0.3)], 1, "nickel", 0.1)
    tube(x, y, z, rr(0, 0, 13.1, 5.6, 0.3), 14, "cage")
    box(x, y + 7, z + 1.1, 11.4, 11, 1.9, tongue, 0.2)


def hexpost(x, y, z):
    """Seri konektörün altıgen vida yuvası."""
    cyl(x, y - 2, z, 5.4, 4, "nickel", 0.3, n=6)
    cyl(x, y - 4.05, z, 2.9, 0.1, "void")


def serial26(name, x, y, z, led):
    """26 temaslı seri soket: D kabuk, iki sıra dar temas yuvası."""
    d = dshape(27, 8.6)
    with frame(at(x, y, z)):
        plate("front", (0, -4.2, 0), dshape(28.4, 10), [d], 5, "nickel", 0.12)
        tube(0, -3.4, 0, d, 6, "cage")
        box(0, 1.4, 0, 23, 6, 3.4, "jack", 0.3)
        for i in range(13):
            for k in (-1, 1):
                box((i - 6) * 1.62, -1.62, k * 0.95, 0.75, 0.1, 0.8, "gold")
        for i in (-1, 1):
            hexpost(i * 19.5, 0, 0)
        mark(name, "port", 0, 0, 0, 44, 11)
        lamp(*led, name=name)


def db9(name, x, y, z):
    """9 iğneli RS232, erkek."""
    d = dshape(16.9, 8.3, 0.17, 1.8)
    with frame(at(x, y, z)):
        plate("front", (0, -0.8, 0), rr(0, 0, 30.8, 12.5, 1), [d], 0.8, "nickel", 0.1)
        plate("front", (0, -6, 0), dshape(18, 9.4, 0.17, 2.1), [d], 5.6, "nickel", 0.12)
        tube(0, -5.4, 0, d, 7, "cage")
        shape("front", (0, 0.6, 0), d, "teal")
        for n, zz in ((5, 1.42), (4, -1.42)):
            for i in range(n):
                cyl((i - (n - 1) / 2) * 2.77, -2.2, zz, 1.05, 6, "gold", 0.35, n=16)
        for i in (-1, 1):
            hexpost(i * 12.5, -0.8, 0)
        mark(name, "port", 0, 0, 0, 31, 12.5)


def thumbscrew(x, y, z, d=8):
    """Elle sıkılan tırtıllı modül vidası."""
    v = [(r * math.cos(a), r * math.sin(a)) for k in range(48) for a in [2 * math.pi * k / 48] for r in [d / 2 - (0.35 if k % 2 else 0)]]
    plate("front", (x, y - 5, z), v, [], 5, "nickel", 0.3)
    box(x, y - 5.02, z, d * 0.62, 0.1, 0.9, "void")


# --- Kasa ailesi: 1U ve 2U cihazların ortak gövdesi ---
def chassis(W, D, H, Z0, mat, vents=(), sides=(), rear=True):
    """Kıvrık kapak, birleşim aralığı bırakan alt tekne, koyu iç, arka sac."""
    with frame(at(0, 1.6, Z0)):
        lid(W, D - 3.2, H, mat, vents, sides)
        box(0, 0, 0.6, W - 2.6, D - 4, 1.2, mat, 0.3)
        box(0, 0, H / 2 - 1, W - 8, D - 60, H - 12, "void")
        if rear:
            plate("back", (0, D / 2 - 2.6, H / 2), rr(0, 0, W - 2.6, H - 2.4, 0.5), [], 1, mat)
    for x in (-1, 1):
        for y in (-1, 1):
            foot(x * (W / 2 - 24), y * (D / 2 - 24), Z0 + 0.2)


def ears(W, H, mat):
    """Raf kulakları: kıvrık sac, oval delikler. Ön yüz çerçevesinde çağrılır."""
    zs = (-15.87, 15.87) if H < 60 else (-H / 2 + 6, H / 2 - 6)
    for s in (-1, 1):
        x = s * (W / 2 + 10.8)
        plate("front", (0, 0.6, 0), rr(x, 0, 20.8, H - 0.6, 1.2), [rr(x, z, 10.4, 6.8, 3.39) for z in zs], 2, mat, 0.3)
        box(s * (W / 2 + 1.1), 21, 0, 2, 40, H - 0.6, mat, 0.5)
        for y in (14, 32):
            for z in (-12, 12):
                screw("right" if s > 0 else "left", s * (W / 2 + 2.1), y, z, 6)


def leds(x, z, names, pitch=11):
    for i, s in enumerate(names):
        lamp(x + i * pitch, 0, z, "power" if s == "PWR" else None)
        text("front", (x + i * pitch, 0, z - 4.4), s, 1.9, "ink", "n")


def jack_hole(x, z, n=1):
    return rr(x, z, 16.2 * n + 0.2, 13.8, 0.5)


def tri_hole(x, z):
    """SFP ışığının üçgen deliği; sfp(..., light=) ile aynı yerde."""
    return fillet([(x - 1.7, z + 1.4), (x, z - 1.6), (x + 1.7, z + 1.4)], 0.3, 3)


def arrow(x0, y0, x1, y1, t=4, head=11):
    d = Vector((x1 - x0, y1 - y0))
    L, u = d.length, d.normalized()
    pts = [(0, -t / 2), (L - head, -t / 2), (L - head, -t * 1.6), (L, 0), (L - head, t * 1.6), (L - head, t / 2), (0, t / 2)]
    return [(x0 + px * u.x - py * u.y, y0 + px * u.y + py * u.x) for px, py in pts]


def ring(x, y, z, r, t, mat):
    plate("top", (x, y, z + 0.03), circle(0, 0, r * 2, 96), [circle(0, 0, (r - t) * 2, 96)], 0.03, mat, 0.005)


def arc(x, y, r, t, a0, a1, n=32):
    """Yay şeridi; dalga simgeleri için."""
    a = [math.radians(a0 + (a1 - a0) * k / n) for k in range(n + 1)]
    return [(x + (r + t / 2) * math.cos(q), y + (r + t / 2) * math.sin(q)) for q in a] + [(x + (r - t / 2) * math.cos(q), y + (r - t / 2) * math.sin(q)) for q in reversed(a)]


def c14(x, y, z):
    """Şebeke girişi. Çevresindeki sacda rr(x, z, 28, 15.5, 1.5) deliği ister."""
    p = fillet([(-12, -6), (12, -6), (12, 2.5), (8, 6), (-8, 6), (-12, 2.5)], 0.8, 3)
    with frame(at(x, y, z)):
        plate("front", (0, -1.4, 0), rr(0, 0, 27.4, 15, 1.4), [p], 2.4, "abs", 0.3)
        tube(0, -0.6, 0, p, 16, "jack")
        for px, pz in ((-7, -1.4), (0, 1.8), (7, -1.4)):
            box(px, 8, pz, 2, 14, 4, "nickel", 0.3)


def rear(y):
    """Arka yüz çerçevesi: x arkadan bakışla sağa, z tabandan."""
    return frame(at(0, y, 0) @ Matrix.Rotation(math.pi, 4, "Z"))


def wallpaper(w, h, r=0.5):
    """Kapalıysa koyu cam; açıksa nötr duvar kâğıdı: üç ton gri geniş bant."""
    import studio
    if studio.view == "bench-off":
        shape("front", (0, 0, 0), rr(0, 0, w, h, r), "glass")
        return False
    shape("front", (0, 0, 0), rr(0, 0, w, h, r), "wall")
    # İki geniş eğik bant, sağ alttan sol üste açılır.
    for k, m in ((0.62, "wall2"), (0.24, "wall3")):
        shape("front", (0, -0.03 if m == "wall2" else -0.06, 0), fillet([(w / 2 - w * k, -h / 2), (w / 2, -h / 2), (w / 2, -h / 2 + h * k)], [0, r, 0], 12), m)
    return True


# --- Kalıp gövdeler ---
def pod(W, D, H, z0, r, mat, holes, lid=5.0, top=None, edge=1.6, face=None, t=2.4):
    """Yuvarlak köşeli gövde, port yüzü (-Y) açık ve ayrı sac. Üst kapak dar bir aralıkla oturur.
    Yüz sacının deliği holes: x, z (z gövde ortasından). lid=0 ise üst açık kalır."""
    g, h = W / 2 - r - 0.6, H - lid - (0.5 if lid else 0)
    x, y, a, b = W / 2, D / 2, W / 2 - t, D / 2 - t
    q = max(r - t, 0.6)
    pts = [(g, -y), (x, -y), (x, y), (-x, y), (-x, -y), (-g, -y), (-g, -b), (-a, -b), (-a, b), (a, b), (a, -b), (g, -b)]
    plate("top", (0, 0, z0 + h), fillet(pts, [0, r, r, r, r, 0, 0, q, q, q, q, 0], 20), [], h, mat, 0.35)
    if lid:
        plate("top", (0, 0, z0 + H), rr(0, 0, W, D, r), [], lid, top or mat, edge)
        # Alt pah köşede aralığı büyütmesin diye kapağın dibi düz iner.
        plate("top", (0, 0, z0 + H - 2), rr(0, 0, W - 0.04, D - 0.04, r), [], lid - 2, top or mat, 0.2)
        plate("top", (0, 0, z0 + H - lid + 0.2), rr(0, 0, W - 2, D - 2, r - 1), [], 1, "void")
    plate("top", (0, 0, z0 + 1), rr(0, 0, W - 1.5, D - 1.5, r - 0.7), [], 1, mat, 0.2)
    zc = z0 + h / 2
    plate("front", (0, -y + 0.5, zc), rr(0, 0, 2 * g - 0.5, h - 0.6, 0.4), holes, 1.6, face or mat, 0.25)
    if D > 60:
        box(0, -y + 30, zc, W - 2 * t - 1, 1, h - 3, "void")
    return zc


def feet(W, D, z, d=9, h=1.6):
    for i in (-1, 1):
        for j in (-1, 1):
            foot(i * W, j * D, z + 0.3, d, h + 0.3)


def slate(w, h, t, r, mat, bezel, screen, draw=None):
    """İnce ekranlı levha: arkası metal, önü tek parça koyu cam. Alt orta nokta kökte, önü -Y."""
    plate("front", (0, 0, h / 2), rr(0, 0, w, h, r), [], t, mat, min(1.4, t * 0.3))
    plate("front", (0, -0.25, h / 2), rr(0, 0, w - 1.6, h - 1.6, r - 0.8), [], 0.6, "glass", 0.2)
    l, b, top = bezel if isinstance(bezel, tuple) else (bezel,) * 3
    sw, sh = w - 2 * l, h - b - top
    if screen:
        with frame(at(0, -0.3, b + sh / 2)):
            if wallpaper(sw, sh, max(0.5, r - l)) and draw:
                draw(sw, sh)


def loft(rings, mat, m=Matrix()):
    """Aynı sayıda noktalı halkaları üst üste bağlar: [(noktalar, z)]. Kapalı ve kesilebilir gövde."""
    n = len(rings[0][0])
    v = [(x, y, z) for p, z in rings for x, y in p]
    f = [tuple(range(n))[::-1], tuple(range((len(rings) - 1) * n, len(rings) * n))]
    f += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(rings) - 1) for i in range(n)]
    return mesh("govde", v, f, mat, m, smooth=30)


def block(w, d, h, r, edge, z0, mat, bottom=1.2):
    """Yuvarlak köşeli dolu gövde; üst kenar edge, alt kenar bottom yarıçaplı."""
    def ring(i, z):
        return fillet([(-w / 2 + i, -d / 2 + i), (w / 2 - i, -d / 2 + i), (w / 2 - i, d / 2 - i), (-w / 2 + i, d / 2 - i)], r - i, 20), z
    lo = [ring(bottom * (1 - math.sin(a)), z0 + bottom * (1 - math.cos(a))) for a in [k * R90 / 5 for k in range(6)]]
    hi = [ring(edge * (1 - math.cos(a)), z0 + h - edge * (1 - math.sin(a))) for a in [k * R90 / 12 for k in range(13)]]
    return loft(lo + hi, mat)


def lathe(profile, mat, n=160):
    """Döner gövde: [(yarıçap, z)] alttan üste."""
    return loft([(circle(0, 0, 2 * r, n), z) for r, z in profile], mat)


def pocket(o, x, z, w, h, y, depth, holes, mat="graphite", r=3):
    """Gövdenin arkasına (y yüzü) açılan yuva ve içindeki port sacı. Döner: sacın çerçevesi."""
    cut(o, prisms([rr(-x, z, w, h, r)], "y", y - depth - 18, y + 20))
    f = at(0, y, 0) @ Matrix.Rotation(math.pi, 4, "Z") @ at(x, depth, z)
    with frame(f):
        plate("front", (0, 0, 0), rr(0, 0, w - 0.5, h - 0.5, r - 0.3), holes, 1.4, mat, 0.25)
        box(0, 17.4, 0, w - 1, 0.4, h - 1, "void")
    return frame(f)


def dc(x, z):
    """Adaptör girişi; sacda 8 mm delik ister."""
    tube(x, 0.4, z, circle(0, 0, 7.4), 10, "void")
    cyl(x, 5, z, 2, 9, "nickel", 0.4)


def coax(name, x, z):
    """F tipi koaksiyel: altıgen taban, dişli gövde, orta iletken yuvası."""
    cyl(x, -0.8, z, 13, 2, "nickel", 0.3, n=6)
    for i in range(9):
        cyl(x, -2.4 - i * 1.0, z, 9.5 if i % 2 else 8.9, 1.0, "nickel", 0.12)
    cyl(x, -11.0, z, 7.4, 0.3, "white")
    cyl(x, -11.2, z, 1.6, 0.2, "void")
    mark(name, "port", x, 0, z, 13, 13)


def apply_world(o):
    """Nesnenin dönüşümünü noktalarına işler ki kesiciler dünya eksenlerinde çalışsın."""
    m = _frame[-1].inverted() @ o.matrix_world
    o.data.transform(m)
    o.matrix_world = _frame[-1]


def lamp_top(x, y, z, d=2.4):
    """Üst yüzde güç ışığı."""
    cyl(x, y, z + 0.05, d, 0.4, "led", 0.1, "z")
    power[:] = [world(x + i * d / 2, y + j * d / 2, z) for i in (-1, 1) for j in (-1, 1)]
