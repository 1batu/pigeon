# Cihaz görsellerini üretir: blender -b -P art/render.py
# Çıktı: app/src/assets/<cihaz>.png (saydam zemin, izometrik).
import bpy, math, os, sys
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "src", "assets")


def reset(target_z=0.45, scale=3.7):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 128
    s.cycles.use_denoising = True
    s.render.film_transparent = True
    s.render.resolution_x = s.render.resolution_y = 512
    s.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.6, 0.7, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.22
    s.world = world

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = scale
    cam.location = Vector((4.2, -5.6, 4.4))
    cam.location.z += target_z
    cam.rotation_euler = (Vector((0, 0, target_z)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(cam)
    s.camera = cam

    for loc, energy, size in [((-3, -4, 6), 420, 5), ((5, -2, 3), 110, 4), ((0, 5, 4), 160, 4)]:
        light = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
        light.data.energy, light.data.size = energy, size
        light.location = loc
        light.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        s.collection.objects.link(light)


def mat(name, color, rough=0.4, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emit
    return m


def finish(obj, material, bevel=0.0):
    obj.data.materials.append(material)
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments = bevel, 6
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def box(size, loc, material, bevel=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, material, bevel)


def cyl(r, h, loc, material, bevel=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=loc, rotation=rot, vertices=96)
    return finish(bpy.context.object, material, bevel)


def render(name):
    bpy.context.scene.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


def palette():
    return {
        "shell": mat("shell", (0.8, 0.82, 0.85), rough=0.38, metal=0.35),
        "port": mat("port", (0.1, 0.11, 0.13), rough=0.5),
        "dark": mat("dark", (0.03, 0.035, 0.045), rough=0.25),
        "blue": mat("blue", (0.1, 0.32, 1.0), emit=6),
        "green": mat("green", (0.1, 0.9, 0.5), emit=5),
        "screen": mat("screen", (0.02, 0.07, 0.24), rough=0.15, emit=0.9),
    }


def pc():
    reset(target_z=1.0, scale=3.5)
    m = palette()
    box((2.3, 0.1, 1.45), (0, 0, 1.25), m["shell"], bevel=0.045)
    box((2.14, 0.02, 1.29), (0, -0.05, 1.25), m["screen"])
    box((0.42, 0.06, 0.7), (0, 0.1, 0.36), m["shell"], bevel=0.02, rot=(math.radians(-12), 0, 0))
    box((1.0, 0.62, 0.05), (0, 0.06, 0.03), m["shell"], bevel=0.02)
    render("pc")


def switch():
    reset()
    m = palette()
    box((2.9, 1.5, 0.46), (0, 0, 0.5), m["shell"], bevel=0.07)
    box((2.6, 0.03, 0.24), (0, -0.75, 0.5), m["dark"], bevel=0.01)
    for i in range(8):
        x = -1.1 + i * 0.314
        box((0.2, 0.03, 0.12), (x, -0.76, 0.46), m["port"], bevel=0.005)
        box((0.05, 0.03, 0.03), (x, -0.765, 0.58), m["green"])
    render("switch")


def router():
    reset()
    m = palette()
    cyl(1.3, 0.46, (0, 0, 0.5), m["shell"], bevel=0.09)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.78, minor_radius=0.04, location=(0, 0, 0.745), major_segments=96)
    finish(bpy.context.object, m["blue"])
    cyl(0.13, 0.04, (0, 0, 0.74), m["blue"])
    render("router")


def laptop():
    reset(target_z=0.6, scale=3.3)
    m = palette()
    box((2.2, 1.5, 0.09), (0, 0, 0.05), m["shell"], bevel=0.035)
    box((1.9, 0.75, 0.01), (0, 0.18, 0.098), m["dark"])
    box((0.7, 0.42, 0.01), (0, -0.45, 0.098), m["port"])
    tilt = math.radians(-18)
    box((2.2, 0.07, 1.45), (0, 0.98, 0.76), m["shell"], bevel=0.03, rot=(tilt, 0, 0))
    box((2.06, 0.02, 1.3), (0, 0.935, 0.775), m["screen"], rot=(tilt, 0, 0))
    render("laptop")


def server():
    reset(target_z=1.05, scale=3.6)
    m = palette()
    box((1.15, 1.7, 2.1), (0, 0, 1.05), m["shell"], bevel=0.06)
    box((0.95, 0.03, 1.9), (0, -0.85, 1.05), m["dark"], bevel=0.01)
    for i in range(6):
        z = 0.3 + i * 0.3
        box((0.8, 0.03, 0.2), (0, -0.86, z), m["port"], bevel=0.005)
        box((0.05, 0.03, 0.05), (0.3, -0.87, z), m["green"])
        box((0.05, 0.03, 0.05), (0.2, -0.87, z), m["blue"])
    render("server")


def hub():
    reset()
    m = palette()
    box((1.9, 1.3, 0.5), (0, 0, 0.5), m["shell"], bevel=0.07)
    box((1.6, 0.03, 0.26), (0, -0.65, 0.5), m["dark"], bevel=0.01)
    for i in range(4):
        x = -0.54 + i * 0.36
        box((0.24, 0.03, 0.14), (x, -0.66, 0.46), m["port"], bevel=0.005)
        box((0.06, 0.03, 0.03), (x, -0.665, 0.59), m["blue"])
    render("hub")


def ap():
    reset(target_z=0.75, scale=3.4)
    m = palette()
    box((1.7, 1.7, 0.36), (0, 0, 0.45), m["shell"], bevel=0.16)
    cyl(0.16, 0.03, (0, 0, 0.64), m["green"])
    for x in (-0.6, 0.6):
        cyl(0.05, 1.2, (x, 0.7, 1.15), m["port"], bevel=0.02)
    render("ap")


def cloud():
    reset(target_z=0.8, scale=3.6)
    m = palette()
    soft = mat("cloud", (0.92, 0.94, 0.97), rough=0.6)
    for x, y, z, r in [(-0.85, 0, 0.6, 0.6), (-0.2, 0.1, 0.95, 0.85), (0.6, 0, 0.75, 0.7), (1.15, 0, 0.5, 0.48), (0.1, -0.35, 0.55, 0.55)]:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=64, ring_count=32)
        o = bpy.context.object
        for p in o.data.polygons:
            p.use_smooth = True
        o.data.materials.append(soft)
    render("cloud")


def modem():
    reset(target_z=0.75, scale=3.3)
    m = palette()
    box((0.55, 1.4, 1.5), (0, 0, 0.78), m["shell"], bevel=0.09)
    box((0.03, 1.1, 1.2), (0.28, 0, 0.8), m["dark"], bevel=0.01)
    for i in range(4):
        box((0.03, 0.09, 0.09), (0.29, -0.3, 0.45 + i * 0.25), m["green"] if i else m["blue"])
    render("modem")


def phone():
    reset(target_z=0.85, scale=4.8)
    m = palette()
    tilt = (math.radians(-10), 0, 0)
    box((0.82, 0.09, 1.6), (0, 0, 0.86), m["shell"], bevel=0.04, rot=tilt)
    box((0.72, 0.02, 1.46), (0, -0.05, 0.86), m["screen"], rot=tilt)
    render("phone")


def tablet():
    reset(target_z=0.8, scale=4.0)
    m = palette()
    tilt = (math.radians(-18), 0, 0)
    box((2.0, 0.09, 1.42), (0, 0, 0.8), m["shell"], bevel=0.04, rot=tilt)
    box((1.84, 0.02, 1.26), (0, -0.05, 0.8), m["screen"], rot=tilt)
    render("tablet")


def printer():
    reset(target_z=0.7, scale=3.6)
    m = palette()
    paper = mat("paper", (0.95, 0.95, 0.93), rough=0.7)
    box((2.2, 1.5, 0.8), (0, 0, 0.5), m["shell"], bevel=0.08)
    box((1.5, 0.03, 0.14), (0, -0.75, 0.42), m["dark"], bevel=0.01)
    box((1.3, 0.6, 0.02), (0, -0.95, 0.38), paper)
    box((1.3, 0.04, 0.8), (0, 0.55, 1.15), paper, rot=(math.radians(-14), 0, 0))
    box((0.08, 0.03, 0.05), (0.85, -0.76, 0.72), m["green"])
    render("printer")


def mesh():
    reset(target_z=0.75, scale=4.1)
    m = palette()
    white = mat("white", (0.93, 0.94, 0.96), rough=0.45)
    cyl(0.78, 1.25, (0, 0, 0.7), white, bevel=0.08)
    cyl(0.5, 0.02, (0, 0, 1.33), m["shell"])
    box((0.07, 0.03, 0.07), (0.3, -0.72, 0.25), m["green"])
    render("mesh")


def powerline():
    reset(target_z=0.8, scale=4.6)
    m = palette()
    white = mat("white", (0.93, 0.94, 0.96), rough=0.45)
    box((1.0, 0.5, 1.5), (0, 0, 0.82), white, bevel=0.07)
    cyl(0.33, 0.04, (0, -0.25, 1.05), m["port"], rot=(math.radians(90), 0, 0))
    for x in (-0.11, 0.11):
        cyl(0.04, 0.05, (x, -0.26, 1.05), m["dark"], rot=(math.radians(90), 0, 0))
    for i in range(3):
        box((0.07, 0.03, 0.07), (-0.2 + i * 0.2, -0.255, 0.42), m["green"] if i else m["blue"])
    render("powerline")


def repeater():
    reset(target_z=0.4, scale=3.0)
    m = palette()
    box((1.3, 1.0, 0.42), (0, 0, 0.45), m["shell"], bevel=0.07)
    box((1.0, 0.03, 0.24), (0, -0.5, 0.45), m["dark"], bevel=0.01)
    for x in (-0.25, 0.25):
        box((0.26, 0.03, 0.14), (x, -0.51, 0.42), m["port"], bevel=0.005)
    box((0.06, 0.03, 0.03), (0, -0.515, 0.55), m["blue"])
    render("repeater")


def bridge():
    reset(target_z=0.4, scale=3.2)
    m = palette()
    box((1.8, 1.1, 0.42), (0, 0, 0.45), m["shell"], bevel=0.07)
    box((1.5, 0.03, 0.24), (0, -0.55, 0.45), m["dark"], bevel=0.01)
    box((0.9, 0.5, 0.02), (0, 0, 0.67), m["dark"], bevel=0.005)
    for x in (-0.45, 0.45):
        box((0.26, 0.03, 0.14), (x, -0.56, 0.42), m["port"], bevel=0.005)
        box((0.06, 0.03, 0.03), (x, -0.565, 0.55), m["green"])
    render("bridge")


def l3switch():
    reset()
    m = palette()
    box((2.9, 1.5, 0.46), (0, 0, 0.5), m["shell"], bevel=0.07)
    box((2.6, 0.03, 0.24), (0, -0.75, 0.5), m["dark"], bevel=0.01)
    for i in range(8):
        x = -1.1 + i * 0.314
        box((0.2, 0.03, 0.12), (x, -0.76, 0.46), m["port"], bevel=0.005)
        box((0.05, 0.03, 0.03), (x, -0.765, 0.58), m["blue"])
    bpy.ops.mesh.primitive_torus_add(major_radius=0.42, minor_radius=0.035, location=(0, 0, 0.745), major_segments=96)
    finish(bpy.context.object, m["blue"])
    cyl(0.09, 0.04, (0, 0, 0.74), m["blue"])
    render("l3switch")


def homerouter():
    reset(target_z=0.7, scale=3.6)
    m = palette()
    box((2.3, 1.5, 0.34), (0, 0, 0.4), m["dark"], bevel=0.08)
    for x in (-0.85, 0, 0.85):
        cyl(0.05, 1.25, (x, 0.68, 1.1), m["port"], bevel=0.02)
    for i in range(5):
        box((0.07, 0.03, 0.04), (-0.5 + i * 0.25, -0.755, 0.42), m["blue"] if i else m["green"])
    render("homerouter")


def firewall():
    reset()
    m = palette()
    red = mat("red", (1.0, 0.25, 0.12), emit=3)
    box((2.6, 1.5, 0.5), (0, 0, 0.5), m["shell"], bevel=0.07)
    box((2.3, 0.03, 0.28), (0, -0.75, 0.5), m["dark"], bevel=0.01)
    for row in range(2):
        for i in range(5):
            box((0.36, 0.03, 0.1), (-0.86 + i * 0.43 + row * 0.1, -0.765, 0.43 + row * 0.14), red, bevel=0.005)
    render("firewall")


def wlc():
    reset()
    m = palette()
    box((2.6, 1.5, 0.42), (0, 0, 0.48), m["shell"], bevel=0.07)
    box((2.3, 0.03, 0.22), (0, -0.75, 0.48), m["dark"], bevel=0.01)
    for x in (-0.9, -0.6):
        box((0.2, 0.03, 0.12), (x, -0.76, 0.46), m["port"], bevel=0.005)
    for r in (0.2, 0.42, 0.64):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.03, location=(0.35, 0, 0.7), major_segments=96)
        finish(bpy.context.object, m["green"])
    render("wlc")


def lap():
    reset(target_z=0.45, scale=3.4)
    m = palette()
    white = mat("white", (0.93, 0.94, 0.96), rough=0.45)
    cyl(1.05, 0.3, (0, 0, 0.45), white, bevel=0.1)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.45, minor_radius=0.03, location=(0, 0, 0.61), major_segments=96)
    finish(bpy.context.object, m["green"])
    render("lap")


def ipphone():
    reset(target_z=0.55, scale=3.9)
    m = palette()
    tilt = (math.radians(18), 0, 0)
    box((2.1, 1.6, 0.34), (0, 0, 0.45), m["shell"], bevel=0.08, rot=tilt)
    box((0.48, 1.45, 0.24), (-0.72, 0, 0.72), m["dark"], bevel=0.1, rot=tilt)
    box((1.0, 0.5, 0.03), (0.35, 0.36, 0.76), m["screen"], rot=tilt)
    for r in range(3):
        for c in range(3):
            box((0.2, 0.16, 0.04), (0.08 + c * 0.28, -0.1 - r * 0.24, 0.59 - r * 0.075), m["port"], bevel=0.01, rot=tilt)
    render("ipphone")


MODELS = {f.__name__: f for f in (pc, switch, router, laptop, server, hub, ap, cloud, modem, phone, tablet, printer, mesh, powerline, repeater, bridge, l3switch, homerouter, firewall, wlc, lap, ipphone)}
# Yalnız bazılarını üretmek için: blender -b -P art/render.py -- --only phone,mesh
only = next((a.split("=", 1)[-1] for a in sys.argv if a.startswith("--only=")), None)
if "--only" in sys.argv:
    only = sys.argv[sys.argv.index("--only") + 1]
for name in only.split(",") if only else MODELS:
    MODELS[name]()
