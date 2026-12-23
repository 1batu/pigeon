# Ortak stüdyo: sahne, ışık, kameralar, malzemeler ve manifest ölçümü.
# Modeller milimetre ile yazılır, sahneye metre olarak girer. Ön yüz -Y yönüne bakar.
import bpy, math
from mathutils import Vector

MM = 0.001
FRAME = 0.68  # ışık düzeninin kurulduğu kare kenarı (metre); başka karede düzen orantılı büyür, küçülür
FILL = 0.74  # cihazın kendi karesinde kapladığı oran
YAW, ELEV = math.radians(18), math.radians(42)
view = "bench"  # o an üretilen görünüm: bench, bench-off, front
power = []  # güç ışığının köşeleri
marks = {}  # port adı -> {"port": [köşeler], "light": [köşeler]}


def reset():
    marks.clear()
    power.clear()
    MATS.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    s.cycles.device = "GPU"
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 8
    s.cycles.sample_clamp_indirect = 6
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - High Contrast"
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    # Nötr ortam: üstte açık, altta koyu. Matın yeşili cihaza bulaşmaz.
    n, l = s.world.node_tree.nodes, s.world.node_tree.links
    ramp, sep, tc = n.new("ShaderNodeValToRGB"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeTexCoord")
    ramp.color_ramp.elements[0].color = (0.22, 0.22, 0.22, 1)
    ramp.color_ramp.elements[1].color = (0.75, 0.75, 0.75, 1)
    mr = n.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -0.4
    l.new(tc.outputs["Generated"], sep.inputs[0])
    l.new(sep.outputs["Z"], mr.inputs["Value"])
    l.new(mr.outputs[0], ramp.inputs[0])
    l.new(ramp.outputs[0], n["Background"].inputs[0])
    n["Background"].inputs[1].default_value = 0.26


def softbox(loc, aim, w, h, power, color=(1, 1, 1)):
    d = bpy.data.lights.new("softbox", "AREA")
    d.shape, d.size, d.size_y, d.energy, d.color = "RECTANGLE", w, h, power, color
    o = bpy.data.objects.new("softbox", d)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o)
    return o


def camera(face="front", frame=None):
    """Kamerayı, ışığı ve kare oranını kurar. frame: (kenar, hedef) metre; yoksa cihaza göre seçilir.
    Döner: dünya noktasını 0..1 görsel oranına çeviren işlev, yükseklik/genişlik, kare genişliği."""
    s = bpy.context.scene
    if view != "front":
        d = Vector((math.sin(YAW) * math.cos(ELEV), -math.cos(YAW) * math.cos(ELEV), math.sin(ELEV)))
        dik = False
        if frame:
            w, target = frame[0], Vector(frame[1])
        else:
            R = (-d).to_track_quat("-Z", "Y").to_matrix()
            uv = [(p.dot(R.col[0]), p.dot(R.col[1])) for p in corners()]
            lo, hi = [min(q[i] for q in uv) for i in (0, 1)], [max(q[i] for q in uv) for i in (0, 1)]
            w = max(hi[0] - lo[0], hi[1] - lo[1]) / FILL
            pts = corners()
            z = max(p.z for p in pts)
            dik = z > 0.75 * max(max(p[i] for p in pts) - min(p[i] for p in pts) for i in (0, 1))
            if dik:
                # Dik cihaz karede ortalanır, gölgesine iki yanda eşit pay kalır.
                w = max((hi[1] - lo[1]) / 0.8, hi[0] - lo[0] + 0.6 * z)
            elif z > 0.1:
                # Dik cihazın gölgesi sağa öne uzar, kare onu da içine alacak kadar kayar.
                uv += [(q.dot(R.col[0]), q.dot(R.col[1])) for q in (Vector((p.x + 0.55 * p.z, p.y - 0.18 * p.z, 0)) for p in pts)]
                lo, hi = [min(q[i] for q in uv) for i in (0, 1)], [max(q[i] for q in uv) for i in (0, 1)]
                w = max(w, (hi[0] - lo[0]) / 0.84, (hi[1] - lo[1]) / 0.84)
            target = R.col[0] * (lo[0] + hi[0]) / 2 + R.col[1] * (lo[1] + hi[1]) / 2
        h, k = w, w / FRAME

        def rig(loc, aim, a, b, power):
            return softbox(Vector(loc) * k, Vector(aim) * k, a * k, b * k, power * k * k)

        # Dik cihazda ışık tepeye yaklaşır ki gölge kısalsın.
        rig((-0.32, 0.12, 1.72) if dik else (-0.6, 0.2, 1.65), (0, 0, 0), 1.0, 0.8, 27)  # ana ışık, gölgeyi bu kurar
        on = rig((0.35, -1.3, 1.25), (0, 0, 0.05), 1.3, 0.22, 24)  # ön yüz ve ön üst kenar
        yan = rig((1.2, 0.1, 0.95), (0, 0, 0.05), 0.3, 1.1, 12)  # sağ kıvrımda ince parlama
        # Kameranın üst kapaktaki aynası: yansıma arka soldan öne sağa söner.
        ayna = rig((-0.32, 0.52, 0.42), (-0.1, 0.06, 0.04), 0.3, 0.2, 2.2)
        ayna.visible_diffuse = ayna.visible_camera = False  # yalnız yansır, mata ışık ve ters gölge düşürmez
        bpy.ops.mesh.primitive_plane_add(size=6)
        bpy.context.object.name = "zemin"
        bpy.context.object.is_shadow_catcher = True
        # Zemine yalnız ana ışık düşer: tek yönlü, temiz gölge.
        haric = bpy.data.collections.new("zemin_haric")
        haric.objects.link(bpy.context.object)
        haric.collection_objects[0].light_linking.link_state = "EXCLUDE"
        for o in (on, yan):
            o.light_linking.receiver_collection = haric
        bpy.context.object.data.materials.append(plain("zemin", (0.45, 0.45, 0.45), 0.8))
    else:
        f = -1 if face == "front" else 1
        d = Vector((0, f, 0))
        for o in list(bpy.data.objects):
            if o.get("aksesuar"):
                bpy.data.objects.remove(o)
        pts = corners()
        lo = Vector([min(p[i] for p in pts) for i in range(3)])
        hi = Vector([max(p[i] for p in pts) for i in range(3)])
        target = (lo + hi) / 2
        pad = 0.012 * (hi.x - lo.x)
        w, h = hi.x - lo.x + pad, hi.z - lo.z + pad
        k = min(1, max(w, h) / 0.27)  # küçük cihazda düzen küçülür

        def rig(loc, a, b, power):
            return softbox(target + Vector((loc[0] * -f, loc[1] * f, loc[2])) * k, target, a * k, b * k, power * k * k)

        rig((-0.35, 1.1, 0.8), 1.2, 0.4, 17)
        rig((-0.62, 0.95, 0.12), 0.45, 0.4, 4)  # yüzeyde yatay geçiş
        rig((0, 3.3, 0), 1.6, 1.0, 3.2)  # düz metal yüzlerin aynasında görünen soluk pano
        rig((0, 0.12, 0.8), 1.2, 0.2, 9)  # üst kenar çizgisi
        rig((0.1, 1.8, 0.5), 0.5, 0.5, 18).visible_glossy = False  # yuvaların içine bakan dolgu, yüzeyde parlamaz
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type, cam.data.ortho_scale, cam.data.clip_end = "ORTHO", max(w, h), 20
    cam.location = target + d * 4
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(cam)
    s.camera = cam
    R = cam.rotation_euler.to_matrix()
    right, up = R @ Vector((1, 0, 0)), R @ Vector((0, 1, 0))
    return (lambda p: ((p - target).dot(right) / w + 0.5, 0.5 - (p - target).dot(up) / h)), h / w, w


def corners():
    bpy.context.view_layer.update()
    return [o.matrix_world @ Vector(c) for o in bpy.data.objects
            if o.type in {"MESH", "CURVE", "FONT"} and o.name != "zemin" for c in o.bound_box]


def rect(proj, pts):
    uv = [proj(p) for p in pts]
    x, y = min(u for u, _ in uv), min(v for _, v in uv)
    return {"x": round(x, 5), "y": round(y, 5), "w": round(max(u for u, _ in uv) - x, 5), "h": round(max(v for _, v in uv) - y, 5)}


def point(proj, p):
    u, v = proj(Vector(p))
    return {"x": round(u, 5), "y": round(v, 5)}


# --- Malzemeler ---
MATS = {}


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def plain(name, color, rough=0.4, metal=0.0, emit=0.0, **extra):
    if name in MATS:
        return MATS[name]
    m = MATS[name] = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    color = srgb(color) if isinstance(color, str) else color
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emit
    for k, v in extra.items():
        b.inputs[k.replace("_", " ")].default_value = v
    return m


def beyaz():
    """Saten beyaz plastik. Bakışa eğik yüzler ve dış kenar koyulaşır, açık zeminde siluet ayrılır."""
    if "beyaz" in MATS:
        return MATS["beyaz"]
    m = coated("beyaz", "#C8C9CA", 0.38, grain=0.6, bump=0.04, wear=0)
    n, l = m.node_tree.nodes, m.node_tree.links
    renk = n["Principled BSDF"].inputs["Base Color"]
    lw, mr, mix = n.new("ShaderNodeLayerWeight"), n.new("ShaderNodeMapRange"), n.new("ShaderNodeMix")
    for k, v in (("From Min", 0.4), ("From Max", 0.9), ("To Max", 0.7)):
        mr.inputs[k].default_value = v
    mix.data_type = "RGBA"
    l.new(lw.outputs["Facing"], mr.inputs["Value"])
    l.new(mr.outputs[0], mix.inputs["Factor"])
    l.new(renk.links[0].from_socket, mix.inputs["A"])
    mix.inputs["B"].default_value = (0.12, 0.122, 0.126, 1)
    l.new(mix.outputs["Result"], renk)
    return m


def coated(name, color, rough=0.5, grain=0.45, bump=0.12, wear=0.25, metal=0.0):
    """Toz boya ya da kalıp plastiği: ince tane (mm), el değmiş pürüzlülük, kenarda hafif aşınma."""
    if name in MATS:
        return MATS[name]
    m = plain(name, color, rough, metal)
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    base = tuple(b.inputs["Base Color"].default_value)
    tc = n.new("ShaderNodeTexCoord")

    def noise(scale, detail):
        t = n.new("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value, t.inputs["Detail"].default_value = scale, detail
        l.new(tc.outputs["Object"], t.inputs["Vector"])
        return t.outputs["Fac"]

    bp = n.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = bump, 0.0001
    l.new(noise(1 / (grain * MM), 2), bp.inputs["Height"])
    l.new(bp.outputs[0], b.inputs["Normal"])
    mr = n.new("ShaderNodeMapRange")
    # Eloksallı yüzey tekdüze olmalı, pürüz oynaması metalde bulut gibi görünür.
    lo, hi = (0.002, 0.002) if name == "alu" else (0.015, 0.025) if metal else (0.01, 0.012)
    for k, v in (("From Min", 0.35), ("From Max", 0.65), ("To Min", rough - lo), ("To Max", rough + hi)):
        mr.inputs[k].default_value = v
    l.new(noise(28, 7), mr.inputs["Value"])
    l.new(mr.outputs[0], b.inputs["Roughness"])
    # Aşınma: yuvarlatılmış normal gerçek normalden ayrıldığı yer kenardır.
    bev, geo, dot = n.new("ShaderNodeBevel"), n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeVectorMath")
    bev.inputs["Radius"].default_value = 0.0005
    dot.operation = "DOT_PRODUCT"
    l.new(bev.outputs[0], dot.inputs[0])
    l.new(geo.outputs["Normal"], dot.inputs[1])
    edge = n.new("ShaderNodeMapRange")
    for k, v in (("From Min", 0.995), ("From Max", 0.85), ("To Max", wear)):
        edge.inputs[k].default_value = v
    l.new(dot.outputs["Value"], edge.inputs["Value"])
    mul = n.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    l.new(edge.outputs[0], mul.inputs[0])
    l.new(noise(120, 5), mul.inputs[1])
    mix = n.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = base
    mix.inputs["B"].default_value = (*(min(1, c * 1.6 + 0.12) for c in base[:3]), 1)
    l.new(mul.outputs[0], mix.inputs["Factor"])
    l.new(mix.outputs["Result"], b.inputs["Base Color"])
    return m


def M(name):
    """Bütün cihazların paylaştığı malzemeler."""
    return {
        "graphite": lambda: coated("graphite", "#2B2D2F", 0.36),
        "fascia": lambda: coated("fascia", "#1C1D1E", 0.42),
        "bone": lambda: coated("bone", "#BABABA", 0.42),
        "abs": lambda: coated("abs", "#191A1B", 0.42, grain=0.7, bump=0.2, wear=0.12),
        "steel": lambda: coated("steel", (0.55, 0.56, 0.56), 0.34, grain=1.5, bump=0.03, wear=0, metal=1),
        "nickel": lambda: coated("nickel", (0.8, 0.8, 0.79), 0.21, grain=2.2, bump=0.05, wear=0, metal=1),
        "cage": lambda: plain("cage", (0.7, 0.69, 0.67), 0.42, 1),
        "gold": lambda: plain("gold", (1.0, 0.66, 0.24), 0.28, 0.65),
        "jack": lambda: plain("jack", (0.018, 0.019, 0.02), 0.38),
        "void": lambda: plain("void", (0.004, 0.004, 0.004), 0.9),
        "rubber": lambda: plain("rubber", (0.02, 0.02, 0.02), 0.75),
        "ink": lambda: plain("ink", "#CFCFCD", 0.6),
        "inkdim": lambda: plain("inkdim", "#989A9B", 0.6),
        "inkdark": lambda: plain("inkdark", "#303233", 0.6),
        "inklid": lambda: plain("inklid", "#6A6C6E", 0.6),
        "inkblue": lambda: plain("inkblue", "#7FB4DC", 0.6),
        "key": lambda: coated("key", "#2A2B2C", 0.5, grain=0.5, bump=0.12, wear=0.1),
        "shellpc": lambda: coated("shellpc", "#252627", 0.36),
        "lime": lambda: plain("lime", "#8DBF5A", 0.45),
        "pink": lambda: plain("pink", "#D98A9B", 0.45),
        "wall": lambda: plain("wall", "#3A3A3A", 0.25, emit=0.9),
        "wall2": lambda: plain("wall2", "#4A4A4A", 0.25, emit=0.9),
        "wall3": lambda: plain("wall3", "#5F5F5F", 0.25, emit=0.9),
        "glass": lambda: plain("glass", (0.006, 0.006, 0.007), 0.17),
        "alu": lambda: coated("alu", (0.66, 0.66, 0.67), 0.36, grain=0.25, bump=0.05, wear=0, metal=1),
        "paper": lambda: plain("paper", "#F2F2F0", 0.75),
        "white": lambda: coated("white", "#DCDCDB", 0.38, grain=0.6, bump=0.04, wear=0),
        "beyaz": beyaz,
        "win": lambda: plain("win", "#EEF1EF", 0.3, emit=0.9),
        "winbar": lambda: plain("winbar", "#C3CCC8", 0.3, emit=0.9),
        "winink": lambda: plain("winink", "#16211E", 0.3, emit=0.9),
        "teal": lambda: plain("teal", "#1D6E70", 0.45),
        "blue": lambda: plain("blue", "#1E5FB8", 0.4),
        "led": lambda: plain("led", (0.64, 0.66, 0.63), 0.28, Subsurface_Weight=0.6, Subsurface_Scale=0.001),
    }[name]()
