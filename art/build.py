# Cihaz görsellerini üretir.
# Deneme: nice -n 15 blender -b -P art/build.py -- switch --out /tmp/x [--view bench|front] [--px 960] [--samples 48] [--crop x0,y0,x1,y1]
# Son kare: nice -n 15 blender -b -P art/build.py -- switch --final
import argparse, importlib, json, os, subprocess, sys, time
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import shadow
import studio

ap = argparse.ArgumentParser()
ap.add_argument("devices")
ap.add_argument("--out")
ap.add_argument("--view", default="bench,front,bench-off")
ap.add_argument("--px", type=int, default=960)
ap.add_argument("--samples", type=int, default=48)
ap.add_argument("--crop", help="yakın deneme: 0..1 oranında x0,y0,x1,y1")
ap.add_argument("--final", action="store_true")
ap.add_argument("--shadow", action="store_true", help="ham kare hazır: yalnız gölgeyi yeniden işle, web dosyalarını yaz")
ap.add_argument("--measure", action="store_true", help="render yok, yalnız manifest ölçüsü")
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
if a.final or a.shadow:
    a.final = True
    a.out, a.px, a.samples, a.crop = os.path.join(HERE, "master"), 3840, 160, None
elif a.measure:
    a.out = HERE
elif not a.out:
    ap.error("--out, --final ya da --measure gerekli")
WEB = os.path.join(HERE, "..", "app", "src", "assets", "devices")
os.makedirs(a.out, exist_ok=True)


def device_mask():
    """Gölgesiz, ışıksız hızlı kare: yalnız cihazın örtüsü."""
    path = os.path.join(a.out, "raw", f"{kind}-mask.png")
    s = bpy.context.scene
    bpy.data.objects["zemin"].hide_render = True
    s.cycles.max_bounces, s.cycles.samples, s.cycles.use_denoising = 0, 64, False
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


bekleyen = []  # (geçici, asıl): cihazın bütün görselleri bitince birlikte yerine taşınır


def webp(src, name, w, q):
    tmp = os.path.join(a.out, "_web.png")
    subprocess.run(["magick", src, "-filter", "Lanczos", "-resize", f"{w}x", tmp], check=True)
    subprocess.run(["cwebp", "-quiet", "-q", str(q), "-alpha_q", "90", "-m", "6", tmp, "-o", os.path.join(a.out, "_" + name)], check=True)
    bekleyen.append((os.path.join(a.out, "_" + name), os.path.join(WEB, name)))
    os.remove(tmp)


path = os.path.join(WEB if a.final or a.measure else a.out, "manifest.json")
os.makedirs(os.path.dirname(path), exist_ok=True)
for kind in a.devices.split(","):
    entry = {}
    for view in a.view.split(","):
        studio.reset()
        studio.view = view
        info = importlib.import_module(f"devices.{kind}").build()
        if view == "bench-off" and not info.get("screen"):
            continue
        pts = studio.corners()
        proj, ratio, width = studio.camera(info["face"], info.get("frame"))
        r = bpy.context.scene.render
        # Dik yüzlerde uzun kenar sabit kalır.
        long, web = (a.px, 2048) if ratio <= 1 else (round(a.px / ratio), round(2048 / ratio))
        r.resolution_x, r.resolution_y = long, round(long * ratio)
        bpy.context.scene.cycles.samples = a.samples
        if a.crop:
            x0, y0, x1, y1 = map(float, a.crop.split(","))
            r.use_border = r.use_crop_to_border = True
            r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0, x1, 1 - y1, 1 - y0
        png = os.path.join(a.out, f"{kind}-{view}{'-crop' if a.crop else ''}.png")
        if not a.measure:
            # Tezgâh karesinin hamı raw/ içinde kalır, gölge ondan her zaman yeniden işlenebilir.
            layered = view != "front" and not a.crop
            raw = os.path.join(a.out, "raw", f"{kind}-{view}.png") if layered else png
            t = time.time()
            if not a.shadow or not os.path.exists(raw):
                r.filepath = raw
                bpy.ops.render.render(write_still=True)
            print(f"SURE {kind} {view} {a.px}px {a.samples} örnek: {time.time() - t:.0f} sn")
            if layered:
                shadow.soften(raw, device_mask(), png)
        power = studio.rect(proj, studio.power) if studio.power else None
        if view == "bench":
            w, d = (v / 2 * studio.MM for v in info["size"])
            c = info.get("center", Vector((0, 0, 0)))
            size = [round((max(p[i] for p in pts) - min(p[i] for p in pts)) * 1000) for i in range(3)]
            entry["bench"] = {
                "src": f"{kind}-bench.webp", "src2x": f"{kind}-bench@2x.webp", "width": 1024, "height": 1024,
                **({"srcOff": f"{kind}-bench-off.webp", "srcOff2x": f"{kind}-bench-off@2x.webp"} if info.get("screen") else {}),
                "frameMm": round(width * 1000), "sizeMm": dict(zip("wdh", size)),
                "footprint": studio.rect(proj, pts),
                "ground": [studio.point(proj, c + Vector((i * w, j * d, 0))) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                "label": studio.point(proj, info["label"]), "cable": studio.point(proj, info["cable"]), "power": power,
                **({"antenna": studio.point(proj, info["antenna"])} if "antenna" in info else {}),
                "ports": {n: studio.point(proj, sum(m["port"], Vector()) / 4) for n, m in studio.marks.items()},
            }
        elif view == "front":
            entry["front"] = {
                "src": f"{kind}-front.webp", "width": web, "height": round(web * r.resolution_y / r.resolution_x), "face": info["face"],
                "power": power if info["face"] == info.get("powerFace", "front") else None,
                **({"antenna": studio.point(proj, info["antenna"])} if "antenna" in info else {}),
                "ports": {n: {"port": studio.rect(proj, m["port"]), "light": studio.rect(proj, m["light"]) if "light" in m else None}
                          for n, m in studio.marks.items()},
            }
        if a.final:
            if view == "front":
                webp(png, f"{kind}-front.webp", web, 86)
            else:
                webp(png, f"{kind}-{view}.webp", 1024, 86)
                webp(png, f"{kind}-{view}@2x.webp", 2048, 84)
    data = json.load(open(path)) if os.path.exists(path) else {}
    data.setdefault(kind, {}).update(entry)
    gecici = os.path.join(a.out, "_manifest.json")
    with open(gecici, "w") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    for g, asil in bekleyen + [(gecici, path)]:
        os.replace(g, asil)
    bekleyen.clear()
