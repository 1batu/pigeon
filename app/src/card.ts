// Bulmaca sonuç kartı (1200x630). Bozuk ağın ilk hâli çizilir ki kart çözümü göstermesin.
import { art, bench, benchOff, facing, type Pt } from "./devices";
import type { Loaded } from "./model";
import { around, curve, fit, size, toScene, way } from "./scene";
import { SITE } from "./site";

const [W, H] = [1200, 630];

export async function drawCard(l: Loaded, big: string, small: string): Promise<Blob> {
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const g = canvas.getContext("2d")!;
  await Promise.all(["640 64px Hanken", "400 30px Hanken"].map((f) => document.fonts.load(f, big + small)));
  const devices = await Promise.all(
    l.nodes.map(async (n) => {
      const { kind, powered } = n.data;
      const img = Object.assign(new Image(), { src: (!powered && benchOff(kind)) || bench(kind) });
      await img.decode();
      const [c, z, f] = [toScene(n.position), size(kind), art(kind).bench.footprint];
      const at = { x: c.x - z / 2, y: c.y - z / 2 };
      return { n, img, z, at, box: { x: at.x + f.x * z, y: at.y + f.y * z, w: f.w * z, h: f.h * z } };
    }),
  );
  g.fillStyle = "#f6f6f6";
  g.fillRect(0, 0, W, H);
  const line = (text: string, font: string, color: string, y: number, x = 64) => {
    g.font = font;
    g.fillStyle = color;
    let t = text;
    while (t && g.measureText(t === text ? t : `${t}…`).width > W - x - 64) t = t.slice(0, -1);
    g.fillText(t === text ? t : `${t}…`, x, y);
  };
  line(big, "640 64px Hanken, sans-serif", "#161617", 112);
  line(small, "400 30px Hanken, sans-serif", "#6b6b70", 160);
  g.font = "640 26px Hanken, sans-serif";
  const own = g.measureText("Pigeon").width;
  line("Pigeon", g.font, "#161617", H - 44);
  line(SITE.replace(/^https:\/\/|\/$/g, ""), "400 26px Hanken, sans-serif", "#6b6b70", H - 44, 64 + own + 16);

  const cam = fit(around(devices.map((d) => d.box)), { x: 64, y: 200, w: W - 128, h: H - 200 - 100 }, 1.15);
  g.setTransform(cam.z, 0, 0, cam.z, cam.x, cam.y);
  const byId = new Map(devices.map((d) => [d.n.id, d]));
  const end = (id: string, port: string): Pt & { dir: number } => {
    const d = byId.get(id)!;
    const { ports, cable, antenna } = art(d.n.data.kind).bench;
    const air = /^wlan/.test(port);
    const p = ports?.[port] ?? (air && antenna ? antenna : cable);
    return { x: d.at.x + p.x * d.z, y: d.at.y + p.y * d.z, dir: air ? 0 : facing(d.n.data.kind) ? -1 : 1 };
  };
  const ropes = l.edges.map((e) => curve(end(e.source, e.data.aPort), end(e.target, e.data.bPort), 0));
  Object.assign(g, { strokeStyle: "#3b3b3f", lineWidth: 4.5, lineCap: "round" });
  for (const r of ropes) g.stroke(new Path2D(way(r)));
  for (const d of [...devices].sort((a, b) => a.box.y + a.box.h - b.box.y - b.box.h)) g.drawImage(d.img, d.at.x, d.at.y, d.z, d.z);
  // Önden takılan kablonun ilk parçası cihazın üstünde görünür.
  g.setLineDash([34, 9999]);
  l.edges.forEach((e, i) => {
    if (facing(byId.get(e.source)!.n.data.kind)) g.stroke(new Path2D(way(ropes[i])));
    if (facing(byId.get(e.target)!.n.data.kind)) g.stroke(new Path2D(way([...ropes[i]].reverse())));
  });
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), "image/png"));
}
