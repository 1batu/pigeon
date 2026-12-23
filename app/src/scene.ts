// Sahne: cihazlar, kablolar, odalar, kamera ve elle taşıma. React yalnız belgeyi verir, hareket burada yürür,
// böylece sürüklerken ve paket yürürken arayüzün tamamı yeniden çizilmez.
import { art, bench, benchOff, facing, isFresh, type Pt, type Rect } from "./devices";
import type { Kind, Transmit } from "./engine";
import { chip } from "./i18n";
import { CABLES, portOf, wireUp, type Area, type DeviceNode, type Wire, type WireData, type Loaded } from "./model";

export type Pick = { type: "device" | "wire" | "room"; id: string };
export type View = {
  nodes: DeviceNode[];
  edges: Wire[];
  areas: Record<string, Area>;
  /** Cihaz adının altındaki satır (adres ya da "Kapalı"). */
  lines: Map<string, string>;
  /** STP'nin kapattığı uçlar: "cihaz port". */
  blocked: Set<string>;
  /** Yaklaşılmış cihaz. */
  focus: string | null;
  /** Seçili kablo. */
  wire: string | null;
  /** Çekilen kablo: çıktığı uç ve bağlanabileceği cihazlarda kullanacağı portlar. `why`: bağlanamayacağı cihazlarda nedeni. */
  pull: { from: string; port: string; cable: string; plans: Map<string, WireData>; why: Map<string, string> } | null;
  text: { device: (n: DeviceNode) => string; wire: (e: Wire) => string; hint: string; end: (n: DeviceNode, port: string) => string };
};
export type Handlers = {
  open: (id: string) => void;
  console: (id: string) => void;
  leave: () => void;
  pickWire: (id: string | null, x: number, y: number) => void;
  menu: (what: Pick, x: number, y: number) => void;
  move: (at: Record<string, Pt>) => void;
  /** Kablo çekme ucu tutuldu. */
  pull: (id: string) => void;
  /** Çekilen kablo bu cihazın üstünde. */
  over: (id: string | null) => void;
  area: (name: string, a: Area) => void;
};
/** Bir adımda sahnede görünenler. */
export type Moment = { moving: Transmit[]; busy: Set<string>; bad: boolean };
export type Scene = ReturnType<typeof createScene>;

type Box = Rect;
type Body = Pt & { vx: number; vy: number; lift: number; vl: number; up: number; grip: Pt; dirty?: boolean };
type Run = { e: Wire; path: SVGPathElement; core: SVGPathElement; hit: SVGPathElement; shade: SVGPathElement; lamps: SVGCircleElement[]; caps: (SVGGElement | null)[]; bow: number; sway: Pt | null; vx: number; vy: number; live?: boolean; pts: Pt[] };
type Cam = { x: number; y: number; z: number };

/** Belgede cihaz görselinin kenarı ve konumun görsele göre yeri. Eski dosyaların yerleşimi bu iki sayıya bağlıdır, değişmez. */
export const SIZE = 190;
export const INSET = { x: 35, y: 53 };
/** Görselin sahnedeki kenarı, 680 mm'lik kare için. */
const F = 500;
const K = F / SIZE;
/** Belgedeki konum ile cihaz ortasının sahnedeki yeri arasındaki geçiş. */
export const toScene = (p: Pt): Pt => ({ x: (p.x - INSET.x + SIZE / 2) * K, y: (p.y - INSET.y + SIZE / 2) * K });
export const toDoc = (p: Pt): Pt => ({ x: Math.round(p.x / K + INSET.x - SIZE / 2), y: Math.round(p.y / K + INSET.y - SIZE / 2) });

/** Fiş biçimleri: bakır tırnaklı, fiber ikiz ve ince, seri geniş, koaksiyel yuvarlak, elektrik iki uçlu. */
const PLUGS: Record<string, string> = {
  copper: "M-3.6-3h7.2v9h-1.4l-.6 4h-3.2l-.6-4h-1.4z",
  fiber: "M-3.6-3h3v9h-3zM.6-3h3v9h-3z",
  serial: "M-7-3h14l-1.4 8h-11.2z",
  coax: "M0-4a4.4 4.4 0 1 1 0 8.8a4.4 4.4 0 0 1 0-8.8z",
  power: "M-4.6 0h9.2v7h-9.2zM-3-4h1.6v4h-1.6zM1.4-4h1.6v4h-1.6z",
};
const LIFT = 0.022;
const SLOP = 4;
const BACK = { x: 0.437, y: -0.9 };
const TURN = (Math.atan2(-BACK.x, -BACK.y) * -180) / Math.PI;
export const size = (kind: Kind) => F * ((art(kind).bench.frameMm ?? 680) / 680);

/** Eski dosyalardaki küçük görsellere göre sıkışık çizilmiş ağı yeni cihaz boylarına göre açar, biçimi korunur.
    Bu sahnede cihazlar üst üste bırakılamadığı için burada çizilmiş ağ değişmez. */
export function roomy(l: Loaded): Loaded {
  const boxes = l.nodes.map((n) => {
    const [c, z, f] = [toScene(n.position), size(n.data.kind), art(n.data.kind).bench.footprint];
    return { x: c.x + (f.x + f.w / 2 - 0.5) * z, y: c.y + (f.y + f.h / 2 - 0.5) * z, w: f.w * z, h: f.h * z };
  });
  const near = boxes.map((a) => Math.min(...boxes.map((b) => (a === b ? Infinity : Math.max((Math.abs(a.x - b.x) * 2) / (a.w + b.w), (Math.abs(a.y - b.y) * 2) / (a.h + b.h)))))).sort((a, b) => a - b);
  const typical = near[near.length >> 1] ?? 1;
  if (typical > 0.88 || typical < 0.05) return l;
  const k = Math.min(2, 1.08 / typical);
  const [cx, cy] = [SIZE / 2 - INSET.x, SIZE / 2 - INSET.y];
  return {
    ...l,
    nodes: l.nodes.map((n) => ({ ...n, position: { x: Math.round(n.position.x * k), y: Math.round(n.position.y * k) } })),
    areas: Object.fromEntries(Object.entries(l.areas).map(([name, a]) => [name, { x: Math.round((a.x - cx) * k + cx), y: Math.round((a.y - cy) * k + cy), w: Math.round(a.w * k), h: Math.round(a.h * k) }])),
  };
}
const mix = (a: Pt, b: Pt, t = 0.5): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const bend = (a: Pt, b: Pt, c: Pt, d: Pt, t: number) => mix(mix(mix(a, b, t), mix(b, c, t), t), mix(mix(b, c, t), mix(c, d, t), t), t);
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const around = (boxes: Box[]): Box => {
  let [x, y, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const o of boxes) {
    x = Math.min(x, o.x);
    y = Math.min(y, o.y);
    r = Math.max(r, o.x + o.w);
    b = Math.max(b, o.y + o.h);
  }
  return { x, y, w: r - x, h: b - y };
};
export const fit = (b: Box, r: Box, max = 9): Cam => {
  const z = Math.min(r.w / b.w, r.h / b.h, max);
  return { z, x: r.x + (r.w - b.w * z) / 2 - b.x * z, y: r.y + (r.h - b.h * z) / 2 - b.y * z };
};
export const way = (q: Pt[]) => `M${q[0].x} ${q[0].y}C${q.slice(1).map((v) => `${v.x} ${v.y}`).join(" ")}`;
/** Kablonun duran biçimi: iki uç, ortadan ikiye bölünmüş tek eğri. `dir`: kablo cihazın önünden (-1), arkasından (1) ya da havadan (0) çıkar. */
export function curve(a: Pt & { dir: number }, b: Pt & { dir: number }, bow: number): Pt[] {
  const len = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const far = Math.min(620, len * 0.42);
  const [nx, ny] = [((a.y - b.y) / len) * bow, ((b.x - a.x) / len) * bow];
  const [c, d] = [a, b].map((p, i) =>
    p.dir ? { x: p.x + BACK.x * p.dir * far + nx, y: p.y + BACK.y * p.dir * far + ny } : { ...mix(p, i ? a : b, 0.3), y: mix(p, i ? a : b, 0.3).y - len * 0.12 });
  const [ac, cd, db] = [mix(a, c), mix(c, d), mix(d, b)];
  const [l, r] = [mix(ac, cd), mix(cd, db)];
  return [a, ac, l, mix(l, r), r, db, b];
}
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
const el = <T extends Element = HTMLElement>(html: string) => Object.assign(document.createElement("template"), { innerHTML: html.trim() }).content.firstElementChild as T;
const svg = <T extends SVGElement>(html: string) => el(`<svg xmlns="http://www.w3.org/2000/svg">${html}</svg>`).firstElementChild as T;
const spring = <T extends Record<string, any>>(o: T, x: keyof T, v: keyof T, to: number, w: number, z: number, dt: number) => {
  (o as any)[v] += (w * w * (to - o[x]) - 2 * z * w * o[v]) * dt;
  (o as any)[x] += o[v] * dt;
};

/* Gövde ve gölge katmanları arka planda bir kez hazırlanır. Hazır olana kadar görselin tamamı kalkar. */
type Layers = { body: string; sharp: string; soft: string };
const layers = new Map<string, Layers | null>();
let worker: Worker | undefined;
function split(kind: Kind, off: boolean): Layers | undefined {
  if (!isFresh(kind)) return;
  const url = (off && benchOff(kind)) || bench(kind);
  const got = layers.get(url);
  if (got !== undefined) return got ?? undefined;
  layers.set(url, null);
  worker ??= Object.assign(new Worker(new URL("./layers.worker.ts", import.meta.url), { type: "module" }), {
    onmessage: ({ data }: MessageEvent<{ key: string; body: Blob; sharp: Blob; soft: Blob }>) => {
      const made = { body: URL.createObjectURL(data.body), sharp: URL.createObjectURL(data.sharp), soft: URL.createObjectURL(data.soft) };
      // Önceden çözülür, ilk kaldırışta takılma olmaz.
      const ready = Object.values(made).map((src) => Object.assign(new Image(), { src }).decode());
      Promise.all(ready).then(() => layers.set(data.key, made), () => {});
    },
  });
  worker.postMessage({ key: url, url: new URL(url, location.href).href });
}

/** `still`: sayfaya gömülü sahne. Düzenlenmez ve sayfanın kaydırmasını yakalamaz. */
export function createScene(root: HTMLElement, on: Handlers, still = false) {
  const $ = <T extends Element = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const [world, under, rooms, devices, over, labels] = [$("#world"), $("#under"), $("#rooms"), $("#devices"), $("#over"), $("#labels")];
  const page = document.body.classList;
  const quiet = matchMedia("(prefers-reduced-motion: reduce)");
  const stop = new AbortController();
  const listen = (t: EventTarget, type: string, fn: (e: any) => void, o: AddEventListenerOptions = {}) => t.addEventListener(type, fn, { signal: stop.signal, ...o });

  let view: View = { nodes: [], edges: [], areas: {}, lines: new Map(), blocked: new Set(), focus: null, wire: null, pull: null, text: { device: () => "", wire: () => "", hint: "", end: () => "" } };
  let byId = new Map<string, DeviceNode>();
  // at: cihazın duracağı yer. vis: o an göründüğü yer ve ne kadar kalktığı (0 yerde, 1 elde).
  const at: Record<string, Pt> = {};
  const vis: Record<string, Body> = {};
  const nodes = new Map<string, { el: HTMLElement; img: HTMLImageElement; plugs: SVGElement; key: string; lifted?: HTMLImageElement[] }>();
  const tags = new Map<string, HTMLElement>();
  let runs: Run[] = [];
  let wiresKey = "";
  let saidKey = "";
  let moment: Moment | null = null;
  let progress = 0;

  /* Yerler */
  const kindOf = (id: string) => byId.get(id)!.data.kind;
  const corner = (id: string, p: Pt = vis[id]) => {
    const z = size(kindOf(id));
    return { x: p.x - z / 2, y: p.y - z / 2, z };
  };
  const inside = (id: string, r: Pt & { w?: number; h?: number }, p?: Pt): Box => {
    const c = corner(id, p);
    return { x: c.x + r.x * c.z, y: c.y + r.y * c.z, w: (r.w ?? 0) * c.z, h: (r.h ?? 0) * c.z };
  };
  const bodyOf = (id: string, p?: Pt) => inside(id, art(kindOf(id)).bench.footprint, p);
  const front = (id: string) => facing(kindOf(id));
  /** Cihazın zemindeki yeri: aşağıda duran öndedir. */
  const depth = (id: string) => {
    const { ground, footprint: f } = art(kindOf(id)).bench;
    const y = ground ? ground.reduce((n, p) => n + p.y / ground.length, 0) : f.y + f.h * 0.75;
    return inside(id, { x: 0, y }).y;
  };
  /** Cihazın adıyla birlikte kapladığı alan. */
  const area = (id: string, p: Pt = at[id]) => {
    const b = bodyOf(id, p);
    return front(id) ? { ...b, w: b.w + 80 } : { ...b, h: b.h + 55 };
  };
  /** p noktasına en yakın, başka cihaza ve adına binmeyen yer. */
  function free(id: string, p: Pt): Pt {
    const rest = view.nodes.filter((n) => n.id !== id).map((n) => area(n.id));
    for (let r = 0; r < 4000; r += 15)
      for (let k = 0, n = r ? 24 : 1; k < n; k++) {
        const q = { x: p.x + r * Math.cos((k * 2 * Math.PI) / n), y: p.y + r * Math.sin((k * 2 * Math.PI) / n) };
        const b = area(id, q);
        if (!rest.some((o) => hits(o, b))) return q;
      }
    return p;
  }

  /* Belge değişince yalnız değişen parça yenilenir. */
  function update(next: View, fresh = false) {
    const was = view;
    view = next;
    byId = new Map(next.nodes.map((n) => [n.id, n]));
    if (fresh) for (const id in vis) delete vis[id];
    let moved = fresh;
    for (const n of next.nodes) {
      const p = toScene(n.position);
      const now = at[n.id] && toDoc(at[n.id]);
      if (!vis[n.id]) {
        at[n.id] = p;
        vis[n.id] = { ...p, vx: 0, vy: 0, lift: 0, vl: 0, up: 0, grip: { x: 0.5, y: 0.7 } };
        moved = true;
      } else if ((now.x !== n.position.x || now.y !== n.position.y) && held?.id !== n.id && burst?.id !== n.id) {
        at[n.id] = p;
        moved = true;
        wake();
      }
    }
    for (const [id, n] of nodes)
      if (!byId.has(id)) {
        n.el.remove();
        tags.get(id)?.remove();
        nodes.delete(id);
        tags.delete(id);
        delete at[id];
        delete vis[id];
        moved = true;
      }
    if (held && !byId.has(held.id)) held = null;
    for (const n of next.nodes) if (device(n, was.nodes.length > 0 && !fresh) || fresh) place(n.id);
    const wired = drawWires() || fresh;
    if (wired) for (const r of runs) hang(r);
    drawRooms();
    // Yazının boyu değiştiyse adlar yeniden yerleşir.
    const said = JSON.stringify([...next.lines]);
    if (said !== saidKey) [saidKey, moved] = [said, true];
    if (moved) (sizes.clear(), stack());
    for (const [id, n] of nodes) n.el.classList.toggle("front", id === next.focus);
    page.toggle("focus", !!next.focus);
    page.toggle("cabling", !!next.pull);
    targets();
    if (fresh) home = null;
    if (fresh || was.focus !== next.focus) {
      if (next.focus) settle();
      aim();
      if (fresh) film(false);
    } else if (was.nodes.length !== next.nodes.length) aim();
    else {
      if (moved || wired) arrange();
      relabel();
    }
    if (moment) paint();
    if (next.pull || was.pull) tug();
  }

  function device(n: DeviceNode, arriving: boolean) {
    const { kind, powered } = n.data;
    const f = art(kind).bench.footprint;
    const z = size(kind);
    let d = nodes.get(n.id);
    const made = !d || d.key !== kind;
    if (!d || made) {
      d?.el.remove();
      const e = el(`<div class="device ${isFresh(kind) ? "" : "plain"}" style="width:${z}px;height:${z}px">
        <div class="art"><img class="hull" alt="" draggable="false"></div><svg class="plugs" aria-hidden="true"></svg>
        <button type="button" style="left:${f.x * 100}%;top:${f.y * 100}%;width:${f.w * 100}%;height:${f.h * 100}%"></button></div>`);
      e.dataset.id = n.id;
      if (arriving && !d) e.classList.add("arrive");
      d = { el: e, img: e.querySelector("img")!, plugs: e.querySelector("svg")!, key: kind };
      nodes.set(n.id, d);
      devices.append(e);
      wiresKey = "";
      const tag = el(`<div class="label"><b></b><span></span></div>`);
      tag.dataset.id = n.id;
      tags.get(n.id)?.remove();
      tags.set(n.id, tag);
      labels.append(tag);
    }
    d.el.classList.toggle("off", !powered);
    d.el.classList.toggle("dim", !powered && !benchOff(kind));
    picture(n.id);
    split(kind, !powered);
    const b = d.el.lastElementChild!;
    b.setAttribute("aria-label", view.text.device(n));
    if (still) b.setAttribute("tabindex", "-1");
    else b.setAttribute("aria-description", view.text.hint);
    const [name, line] = tags.get(n.id)!.children;
    name.textContent = n.id;
    line.textContent = view.lines.get(n.id) ?? "";
    return made;
  }
  /** Yakınlaşınca büyük görsel yüklenir. */
  function picture(id: string) {
    const { kind, powered } = byId.get(id)!.data;
    const large = cam.z * size(kind) * devicePixelRatio > 1100;
    const src = (!powered && benchOff(kind, large)) || bench(kind, large);
    const { img } = nodes.get(id)!;
    if (img.getAttribute("src") !== src) img.setAttribute("src", src);
  }

  const sheathOf = (cable: string) => (cable === "crossover" ? "crossover" : (CABLES[cable]?.media ?? "copper"));
  const sheath = (e: Wire) => sheathOf(e.data.cable);
  const pair = (e: Wire) => [e.source, e.target].sort().join("\n");
  function drawWires() {
    const state = (e: Wire, id: string) => (!wireUp(byId, e) ? "down" : view.blocked.has(`${id} ${portOf(id, e)}`) ? "blocked" : "up");
    const key = JSON.stringify([view.edges.map((e) => [e.id, e.source, e.target, e.data, state(e, e.source), state(e, e.target), view.text.wire(e)]), view.wire]);
    if (key === wiresKey) return false;
    wiresKey = key;
    for (const n of nodes.values()) n.plugs.replaceChildren();
    const twins = new Map<string, number>();
    for (const e of view.edges) twins.set(pair(e), (twins.get(pair(e)) ?? 0) + 1);
    const seen = new Map<string, number>();
    const old = new Map(runs.map((r) => [r.e.id, r]));
    const focused = (document.activeElement as SVGElement | null)?.dataset?.wire;
    runs = view.edges.filter((e) => byId.has(e.source) && byId.has(e.target)).map((e) => {
      const ends = [e.source, e.target].map((id) => state(e, id));
      const cls = `wire s-${sheath(e)} ${ends.includes("down") ? "down" : ""} ${view.wire === e.id ? "picked" : ""}`;
      const g = svg<SVGGElement>(`<g><path class="wire-shade" transform="translate(3 5)"/><path class="${cls}"/><path class="core c-${sheath(e)}"/><path class="wire-hit" tabindex="${still ? -1 : 0}" role="button"/><circle class="lamp ${ends[0]}" r="4.2"/><circle class="lamp ${ends[1]}" r="4.2"/></g>`);
      const [shade, path, core, hit, ...lamps] = g.children as unknown as SVGPathElement[];
      hit.dataset.wire = e.id;
      hit.setAttribute("aria-label", view.text.wire(e));
      // Kablonun ilk parçası ve fişi cihazın üstünde görünür, cihazla birlikte öne ve arkaya geçer.
      const caps = [e.source, e.target].map((id) => {
        if (!front(id) || sheath(e) === "wireless") return null;
        const c = svg<SVGGElement>(`<g><path class="${cls}" stroke-dasharray="34 9999"/><path class="plug p-${sheath(e)}" d="${PLUGS[sheath(e)] ?? PLUGS.copper}"/></g>`);
        nodes.get(id)!.plugs.append(c);
        return c;
      });
      // Aynı iki cihaz arasındaki kablolar birbirinden açılır.
      const nth = seen.get(pair(e)) ?? 0;
      seen.set(pair(e), nth + 1);
      const bow = (nth - (twins.get(pair(e))! - 1) / 2) * 90 * (e.source < e.target ? 1 : -1);
      const { sway = null, vx = 0, vy = 0, live } = old.get(e.id) ?? {};
      return { e, path, core, hit, shade, lamps: lamps as unknown as SVGCircleElement[], caps, bow, sway, vx, vy, live, pts: [] };
    });
    under.replaceChildren(...runs.map((r) => r.path.parentElement!), svg(`<g id="pulses"/>`));
    if (focused) runs.find((r) => r.e.id === focused)?.hit.focus();
    over.replaceChildren(svg(`<path id="pull-line"/>`), svg(`<g id="cargo"/>`));
    return true;
  }

  function drawRooms() {
    const names = Object.keys(view.areas);
    if (rooms.dataset.key !== names.join("\n")) {
      rooms.dataset.key = names.join("\n");
      rooms.replaceChildren(...names.map((name) => Object.assign(el(`<i></i>`), { title: name })));
      for (const o of labels.querySelectorAll(".room")) o.remove();
      labels.prepend(
        ...names.map((name) => {
          const o = el(`<div class="room"><button type="button" class="room-name"></button><i class="room-grip"></i></div>`);
          o.dataset.room = name;
          o.firstElementChild!.textContent = name;
          return o;
        }),
      );
    }
    names.forEach((name, i) => {
      const a = view.areas[name];
      Object.assign((rooms.children[i] as HTMLElement).style, { transform: `translate(${a.x * K}px, ${a.y * K}px)`, width: `${a.w * K}px`, height: `${a.h * K}px` });
    });
    roomTags();
  }
  function roomTags() {
    for (const o of labels.querySelectorAll<HTMLElement>(".room")) {
      const a = view.areas[o.dataset.room!];
      if (!a) continue;
      o.style.transform = `translate(${cam.x + a.x * K * cam.z}px, ${cam.y + a.y * K * cam.z}px)`;
      (o.lastElementChild as HTMLElement).style.transform = `translate(${a.w * K * cam.z}px, ${a.h * K * cam.z}px)`;
    }
  }

  function stack() {
    const order = view.nodes.map((n) => [depth(n.id), n.id] as const).sort((a, b) => a[0] - b[0]);
    order.forEach(([, id], i) => (nodes.get(id)!.el.style.zIndex = String(vis[id].up || Math.abs(vis[id].lift) > 0.02 ? 9999 : i)));
  }
  /** Cihazı göründüğü yere koyar. Kalkınca gövde büyür, gölge uzaklaşıp yumuşar. */
  function place(id: string) {
    const v = vis[id];
    const d = nodes.get(id)!;
    const c = corner(id);
    const l = Math.max(0, v.lift);
    d.el.style.transform = `translate(${c.x}px, ${c.y}px)`;
    if (v.lift && !d.lifted) {
      const { kind, powered } = byId.get(id)!.data;
      const s = split(kind, !powered);
      if (s) {
        d.lifted = [["shade", s.sharp], ["shade", s.soft], ["hull", s.body]].map(([cls, src]) => el<HTMLImageElement>(`<img class="${cls}" src="${src}" alt="" draggable="false">`));
        d.img.parentElement!.append(...d.lifted);
        d.img.style.opacity = "0";
      }
    } else if (!v.lift && d.lifted) {
      for (const i of d.lifted) i.remove();
      d.lifted = undefined;
      d.img.style.opacity = "";
    }
    const hull = d.lifted?.[2] ?? d.img;
    hull.style.transformOrigin = `${v.grip.x * 100}% ${v.grip.y * 100}%`;
    hull.style.transform = v.lift ? `scale(${1 + LIFT * v.lift})` : "";
    if (!d.lifted) return;
    const [sharp, soft] = d.lifted;
    sharp.style.opacity = String(1 - Math.min(1, l));
    soft.style.opacity = String(Math.min(1, l));
    sharp.style.transform = soft.style.transform = `translate(${l * 13}px, ${l * 21}px)`;
  }

  /** Portun o anki yeri, kalkan gövdeyle birlikte. `final`: cihaz yerine oturunca olacağı yer. */
  function socket(id: string, port: string, final: boolean) {
    const { ports, cable, antenna } = art(kindOf(id)).bench;
    const air = /^wlan/.test(port);
    let r = ports?.[port] ?? (air ? antenna : undefined);
    if (!r) {
      // Port yeri bilinmeyen görselde kablolar port sırasıyla yan yana dizilir.
      const used = view.edges.filter((e) => e.source === id || e.target === id).map((e) => portOf(id, e)).sort();
      r = { x: cable.x + (used.indexOf(port) - (used.length - 1) / 2) * Math.min(0.055, 0.4 / used.length), y: cable.y };
    }
    const { grip, lift } = vis[id];
    const k = final ? 1 : 1 + LIFT * lift;
    return { ...inside(id, { x: grip.x + (r.x - grip.x) * k, y: grip.y + (r.y - grip.y) * k }, final ? at[id] : undefined), dir: air ? 0 : front(id) ? -1 : 1 };
  }
  const rest = (w: Run, final = false) => curve(socket(w.e.source, w.e.data.aPort, final), socket(w.e.target, w.e.data.bPort, final), w.bow);
  const along = (w: { pts: Pt[] }, t: number) => (t < 0.5 ? bend(w.pts[0], w.pts[1], w.pts[2], w.pts[3], t * 2) : bend(w.pts[3], w.pts[4], w.pts[5], w.pts[6], t * 2 - 1));
  const dots = (w: Run) => Array.from({ length: 24 }, (_, i) => along(w, i / 23));
  /** Kabloyu çizer. Yalnız ortası sallanır, uçların yönü değişmez, fiş portta düz durur. */
  function hang(w: Run, p = rest(w)) {
    w.sway ??= { x: p[3].x, y: p[3].y };
    const o = { x: w.sway.x - p[3].x, y: w.sway.y - p[3].y };
    w.pts = p.map((q, i) => (i > 1 && i < 5 ? { x: q.x + o.x, y: q.y + o.y } : q));
    const d = way(w.pts);
    for (const n of [w.path, w.core, w.shade, w.hit]) n.setAttribute("d", d);
    w.caps.forEach((g, i) => {
      if (!g) return;
      const c = corner(i ? w.e.target : w.e.source);
      const q = i ? w.pts[6] : w.pts[0];
      g.setAttribute("transform", `translate(${-c.x} ${-c.y})`);
      g.firstElementChild!.setAttribute("d", i ? way([...w.pts].reverse()) : d);
      g.lastElementChild!.setAttribute("transform", `translate(${q.x} ${q.y}) rotate(${TURN})`);
    });
    // Bağlantı ışığı, kablonun cihazın arkasından çıktığı yerde durur.
    w.lamps.forEach((lamp, i) => {
      const b = bodyOf(i ? w.e.target : w.e.source);
      let t = 0;
      let q = along(w, i ? 1 : 0);
      while (t < 0.45 && q.x > b.x - 6 && q.x < b.x + b.w + 6 && q.y > b.y - 6 && q.y < b.y + b.h + 6) q = along(w, i ? 1 - (t += 0.025) : (t += 0.025));
      lamp.setAttribute("cx", String(q.x));
      lamp.setAttribute("cy", String(q.y));
    });
  }

  /* Hareket: yalnız bir şey kıpırdarken çalışır. */
  let motion = 0;
  let before = 0;
  function wake() {
    if (motion) return;
    before = performance.now();
    motion = requestAnimationFrame(tick);
  }
  function tick(ts: number) {
    const span = Math.min(0.034, Math.max(0, (ts - before) / 1000));
    before = ts;
    const still = quiet.matches;
    let busy = false;
    const moved = new Set<string>();
    for (const { id } of view.nodes) {
      const [v, to] = [vis[id], at[id]];
      if (v.lift === v.up && v.x === to.x && v.y === to.y && !v.dirty) continue;
      v.dirty = false;
      moved.add(id);
      if (still) Object.assign(v, { ...to, vx: 0, vy: 0, lift: v.up, vl: 0 });
      else
        for (let t = 0; t < span; t += 0.004) {
          spring(v, "lift", "vl", v.up, v.up ? 20 : 17, v.up ? 0.85 : 0.5, 0.004);
          if (held?.id === id) continue;
          spring(v, "x", "vx", to.x, 15, 0.86, 0.004);
          spring(v, "y", "vy", to.y, 15, 0.86, 0.004);
        }
      if (Math.abs(v.lift - v.up) + Math.abs(v.vl) / 20 < 0.004) Object.assign(v, { lift: v.up, vl: 0 });
      if (Math.hypot(v.x - to.x, v.y - to.y) + Math.hypot(v.vx, v.vy) / 20 < 0.1) Object.assign(v, { ...to, vx: 0, vy: 0 });
      place(id);
      label(id);
      busy = true;
    }
    for (const w of runs) {
      if (!moved.has(w.e.source) && !moved.has(w.e.target) && !w.live) continue;
      const p = rest(w);
      if (still || !w.sway) w.sway = null;
      else {
        const o = Object.assign(w.sway, { vx: w.vx, vy: w.vy });
        for (let t = 0; t < span; t += 0.004) {
          spring(o, "x", "vx", p[3].x, 13, 0.24, 0.004);
          spring(o, "y", "vy", p[3].y, 13, 0.24, 0.004);
        }
        // Kablo en çok bu kadar savrulur.
        const [dx, dy] = [o.x - p[3].x, o.y - p[3].y];
        const far = Math.hypot(dx, dy);
        if (far > 70) Object.assign(o, { x: p[3].x + (dx / far) * 70, y: p[3].y + (dy / far) * 70 });
        [w.vx, w.vy] = [o.vx, o.vy];
        w.live = far + Math.hypot(o.vx, o.vy) / 13 > 0.25;
        if (!w.live) [w.sway, w.vx, w.vy] = [null, 0, 0];
        busy ||= w.live;
      }
      hang(w, p);
    }
    if (moved.size) stack();
    if (moved.size && hot) pullAt();
    // Çalıştırma sürerken paket kablonun yeni biçiminde kalır.
    if (moment) paint();
    motion = busy ? requestAnimationFrame(tick) : 0;
    // Kablolar durunca adlar onların son yerine göre yeniden yerleşir.
    if (!busy && !view.focus && !held) {
      arrange();
      relabel();
    } else if (!view.focus) cover();
  }

  /* Kamera: sahne ile yazılar aynı yayla hareket eder, yazı büyümez. */
  // İlk kadraj hesaplanana kadar küçük sayılır, yoksa büyük görseller boşuna iner.
  let cam: Cam = { x: 0, y: 0, z: 0.1 };
  // Elle kaydırılan ya da cihaz taşınan sahnede kadraj sabit kalır. auto: yalnız cihaz taşındı, düzen değişince yeniden sığdırılır.
  let home: (Cam & { auto: boolean }) | null = null;
  const face = document.getElementById("face")!;
  /** Yaklaşınca cihazın üstünde kalan başlık: geri bağlantısı, ad ve bulmacada görev satırı. */
  const heading = () => {
    const task = document.querySelector<HTMLElement>("#task.puzzle");
    return document.getElementById("top")!.offsetTop + document.querySelector<HTMLElement>(".focused")!.offsetHeight + (task ? task.offsetHeight + 0.35 * rem() : 0);
  };
  const height = (q: string) => document.querySelector<HTMLElement>(q)?.offsetHeight ?? 0;
  const narrow = () => innerWidth < 768;
  function rect(): { view: Box; face?: Box } {
    const r = rem();
    const [W, H, e] = [innerWidth, innerHeight, narrow() ? 1.25 * r : 2.5 * r];
    const top = (document.querySelector("header")?.getBoundingClientRect().bottom ?? 0) + 0.6 * r;
    const foot = height("footer");
    if (view.focus) {
      const ratio = Number(face.dataset.ratio) || 0.2;
      if (narrow()) {
        const w = W - e * 2;
        const h = Math.min(w * ratio, H * 0.27);
        const under = heading() + 0.7 * r;
        // Bulmacanın görev satırı da yer kaplıyorsa cihaz küçülür ki ayarlara yer kalsın.
        const tight = !!document.querySelector("#task.puzzle");
        const tall = H * (tight ? 0.11 : 0.15);
        const y = under + tall + H * 0.02;
        // Portlar parmakla seçilsin diye fotoğraf ekrandan geniştir ve yana kayar. Yüksek ön yüz, altındaki port satırlarıyla birlikte ayarlara binmesin.
        const rest = face.offsetHeight - (face.querySelector<HTMLElement>(".photo img")?.offsetHeight ?? 0);
        face.style.setProperty("--photo", `${Math.min((tight ? 30 : 44) * r, Math.max(5 * r, H * 0.66 - y - rest - r) / ratio)}px`);
        face.style.width = `${h / ratio}px`;
        document.documentElement.style.setProperty("--face-end", `${Math.min(H * 0.66, y + face.offsetHeight + r)}px`);
        return { view: { x: e, y: under, w, h: tall }, face: { x: e + (w - h / ratio) / 2, y, w: h / ratio, h } };
      }
      const wide = document.getElementById("settings")!.offsetLeft - e - 3 * r;
      // Yüksek arka yüz cihazın kendisini ezmesin.
      const w = Math.min(wide, (H * 0.32) / ratio);
      // Kablo adları ve ek portlar ön yüzün altında yer ister, ne kadar olduğu çizilince bilinir.
      face.style.width = `${w}px`;
      const y = H - Math.max(5 * r + w * ratio, face.offsetHeight + 1.6 * r);
      return { face: { x: e + (wide - w) / 2, y, w, h: w * ratio }, view: { x: e, y: heading() + 0.5 * r, w: wide, h: Math.max(6 * r, y - heading() - 2.5 * r) } };
    }
    const bottom = page.contains("adding") ? height("#drawer") : foot;
    return { view: { x: e, y: top, w: W - e * 2, h: H - bottom - top - r } };
  }
  const everything = () => [...view.nodes.map((n) => bodyOf(n.id, at[n.id])), ...Object.values(view.areas).map((a) => ({ x: a.x * K, y: a.y * K, w: a.w * K, h: a.h * K }))];
  /** Hikâyenin o adımda gösterdiği cihazlar. Aralarındaki kablo da kadraja girer. */
  let tour: Set<string> | null = null;
  const toured = () => [...view.nodes.filter((n) => tour!.has(n.id)).map((n) => bodyOf(n.id, at[n.id])), ...runs.filter((r) => tour!.has(r.e.source) && tour!.has(r.e.target)).flatMap((r) => dots({ ...r, pts: rest(r, true) })).map((q) => ({ ...q, w: 0, h: 0 }))];
  const whole = (): Cam => {
    const { view: v } = rect();
    const all = tour ? toured() : everything();
    if (!all.length) return { x: innerWidth / 2, y: innerHeight / 2, z: 0.7 };
    // Alttaki adlar da kadraja girsin.
    return fit(around(all), { ...v, h: Math.max(80, v.h - 3.6 * rem()) }, narrow() ? 0.8 : 1.15);
  };
  /** En az bir cihazın ortası hep ekranda kalır. */
  function bound(c: Cam): Cam {
    const { view: v } = rect();
    const m = 60;
    let best: Pt | null = null;
    for (const b of everything()) {
      const [x, y] = [c.x + (b.x + b.w / 2) * c.z, c.y + (b.y + b.h / 2) * c.z];
      const d = { x: Math.max(0, v.x + m - x) - Math.max(0, x - v.x - v.w + m), y: Math.max(0, v.y + m - y) - Math.max(0, y - v.y - v.h + m) };
      if (!best || Math.hypot(d.x, d.y) < Math.hypot(best.x, best.y)) best = d;
    }
    return { z: c.z, x: c.x + (best?.x ?? 0), y: c.y + (best?.y ?? 0) };
  }

  /* Adların yeri: cihazın yanında, başka cihaza, ada ve kabloya binmeyen ilk yer. Kablosuz yer yoksa yazı zeminli çizilir. Yer bulamayan yazı çoğalırsa adresler
     yazılmaz, yalnız adlar kalır. Üstüne gelinen ya da adımda işi olan cihazın adresi yine görünür. */
  const spots = new Map<string, { kx: number; dx: number; ky: number; dy: number; up: boolean; over: boolean; w: number; h: number }>();
  const sizes = new Map<string, { w: number; h: number; name: number; one: number }>();
  /** Kabloları ekranda sık aralıklı noktalara çevirir, kutu denemede uzaktakileri eler. */
  const strung = (shapes: Pt[][]) =>
    shapes.flatMap((pts) => {
      if (!pts.length) return [];
      const n = Math.max(12, Math.ceil((Math.hypot(pts[0].x - pts[6].x, pts[0].y - pts[6].y) * cam.z) / 7));
      const on = Array.from({ length: n + 1 }, (_, i) => along({ pts }, i / n)).map((q) => ({ x: cam.x + q.x * cam.z, y: cam.y + q.y * cam.z }));
      return [{ pts: on, box: around(on.map((q) => ({ ...q, w: 0, h: 0 }))) }];
    });
  const crossed = (ropes: ReturnType<typeof strung>, r: Box) => {
    const b = { x: r.x - 5, y: r.y - 4, w: r.w + 10, h: r.h + 8 };
    return ropes.some((o) => hits(b, o.box) && o.pts.some((q) => q.x > b.x && q.x < b.x + b.w && q.y > b.y && q.y < b.y + b.h));
  };
  /** Cihaz taşınırken ya da kablo sallanırken yazının üstünden geçen kablo, geçtiği sürece zeminle kesilir. */
  function cover() {
    const ropes = strung(runs.map((r) => r.pts));
    for (const [id, s] of spots) {
      if (!tags.has(id)) continue;
      const { x, y } = where(id, s);
      tags.get(id)!.classList.toggle("over", s.over || crossed(ropes, { x, y: s.up ? y - s.h : y, w: s.w, h: s.h }));
    }
  }
  function arrange() {
    page.remove("few");
    for (const [id, n] of tags)
      if (!sizes.has(id)) {
        const b = n.firstElementChild as HTMLElement;
        sizes.set(id, { w: n.offsetWidth, h: n.offsetHeight, name: b.offsetWidth, one: b.offsetHeight });
      }
    const body = new Map(view.nodes.map(({ id }) => {
      const b = bodyOf(id, at[id]);
      return [id, { x: cam.x + (b.x + b.w * 0.04) * cam.z, y: cam.y + (b.y + b.h * 0.05) * cam.z, w: b.w * 0.92 * cam.z, h: b.h * 0.9 * cam.z }] as const;
    }));
    // Cihazlar gibi kablolar da oturacakları yerle hesaba girer, sallanırkenki biçimleriyle değil.
    const ropes = strung(runs.map((r) => rest(r, true)));
    const { view: v } = rect();
    const base = v.y + v.h + rem();
    // Yer azsa önce ağ cihazlarının adı yazılır.
    const ranked = [...view.nodes].sort((a, b) => Number(front(b.id)) - Number(front(a.id)));
    const pass = (full: boolean) => {
      const put: Box[] = [];
      let miss = 0;
      for (const { id } of ranked) {
        const [b, m] = [body.get(id)!, sizes.get(id)!];
        const [w, h] = full ? [m.w, m.h] : [m.name, m.one];
        const down = b.h * 1.03 + 4;
        const side = [b.w * 1.04 + 12, b.h * 0.3];
        const first = [0.04 * b.w, down];
        const list = [...(front(id) ? [side, first] : [first, side]), [b.w * 0.5, down], [b.w * 1.04 + 8, b.h - h], [-w - 10, b.h * 0.5], [-w - 10, b.h * 0.1], [-w - 10, b.h - h], [b.w * 0.1, -h - 2], [b.w - w, down], [b.w * 1.04 + 8, 0], [b.w - w, -h - 2]];
        const open = list.filter(([x, y]) => {
          const r = { x: b.x + x, y: b.y + y, w, h };
          // Ekrandaki cihazın adı ekrandan taşmasın.
          if (b.x + b.w < innerWidth && r.x + w > innerWidth - 6) return false;
          if (b.x > 0 && r.x < 6) return false;
          if (b.y < base && r.y + h > base) return false;
          if (b.y > 0 && r.y < 6) return false;
          for (const [o, q] of body) if (o !== id && hits(r, q)) return false;
          return !put.some((o) => hits(r, o));
        });
        const clear = open.find(([x, y]) => !crossed(ropes, { x: b.x + x, y: b.y + y, w, h }));
        const good = clear ?? open[0];
        if (!good) miss++;
        tags.get(id)!.classList.toggle("over", !clear);
        const [x, y] = good ?? list[0];
        // Çok kalabalık ağda yer bulamayan ad yazılmaz, cihazın üstüne gelince görünür.
        tags.get(id)!.classList.toggle("lost", !good && !full);
        if (good || full) put.push({ x: b.x + x, y: b.y + y, w, h });
        const right = x > b.w / 2;
        const up = y < 0;
        // Yer cihazın kenarına göre ekran pikseli olarak saklanır, kamera yürürken bozulmaz.
        spots.set(id, { kx: right ? 1 : 0, dx: right ? x - b.w : x, ky: up ? 0 : y > b.h ? 1 : y / b.h, dy: up ? -2 : y > b.h ? y - b.h : 0, up, over: !clear, w, h });
      }
      return miss;
    };
    const few = pass(true) * 12 > view.nodes.length;
    if (few) pass(false);
    page.toggle("few", few);
  }
  const where = (id: string, s: { kx: number; dx: number; ky: number; dy: number }): Pt => {
    const b = bodyOf(id);
    return { x: cam.x + (b.x + b.w * (0.04 + s.kx * 0.92)) * cam.z + s.dx, y: cam.y + (b.y + b.h * (0.05 + s.ky * 0.9)) * cam.z + s.dy };
  };
  function label(id: string) {
    const n = tags.get(id)!;
    const s = spots.get(id);
    if (!s) return;
    const { x, y } = where(id, s);
    n.classList.toggle("direct", motion > 0 && !gliding());
    n.classList.toggle("above", s.up);
    n.style.transform = `translate(${x}px, ${y}px)`;
  }
  const relabel = () => view.nodes.forEach((n) => label(n.id));
  let later = 0;
  /** Kamera elle hareket ederken adlar yerinde kalır, durunca yeniden yerleşir. */
  const soon = () => {
    clearTimeout(later);
    later = window.setTimeout(() => {
      page.remove("direct", "gliding");
      if (!view.focus) arrange();
      relabel();
      for (const n of view.nodes) picture(n.id);
    }, 140);
  };

  let until = 0;
  const gliding = () => performance.now() < until;
  function film(glide = true) {
    page.toggle("direct", !glide);
    page.toggle("gliding", true);
    until = glide ? performance.now() + 450 : 0;
    world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`;
    // Uzaktan bakınca kablo ekranda 1,8 pikselden ince olmaz.
    world.style.setProperty("--thick", Math.max(1, 1.8 / 3.4 / cam.z).toFixed(3));
    if (glide && !view.focus) arrange();
    relabel();
    if (view.pull) tug();
    roomTags();
    drop(null);
    wireTags();
    if (glide) {
      clearTimeout(later);
      later = window.setTimeout(() => {
        page.remove("gliding");
        for (const n of view.nodes) picture(n.id);
      }, 500);
    } else soon();
  }
  function aim(refit = false) {
    document.documentElement.style.setProperty("--foot", `${height("footer")}px`);
    if (refit && home?.auto) home = null;
    if (view.focus && byId.has(view.focus)) {
      document.documentElement.style.setProperty("--drop", `${height(".focused") - height(".net")}px`);
      const r = rect();
      cam = fit(bodyOf(view.focus, at[view.focus]), r.view);
      Object.assign(face.style, { left: `${r.face!.x}px`, top: `${r.face!.y}px`, width: `${r.face!.w}px` });
    } else {
      if (home) Object.assign(home, bound(home));
      const { x, y, z } = home ?? whole();
      cam = { x, y, z };
    }
    film();
  }
  /** Ön yüz cihazın sahnedeki yerinden çıkar ve kapanınca oraya döner. Yaklaşmadan hemen önce çağrılır. */
  function launch(id: string) {
    const box = bodyOf(id);
    const now = { ...cam };
    const was = view;
    view = { ...view, focus: id };
    const r = rect().face!;
    view = was;
    face.style.transition = "none";
    face.style.transform = `translate(${now.x + (box.x + box.w * 0.4) * now.z - r.x - r.w / 2}px, ${now.y + (box.y + box.h * 0.7) * now.z - r.y}px) scale(${(box.w * now.z * 0.8) / r.w})`;
    face.offsetWidth;
    face.style.transition = "";
  }
  /** Kamera yoldayken tutulursa olduğu yerde durur, sahne sıçramaz. */
  function hold() {
    const m = new DOMMatrix(getComputedStyle(world).transform);
    cam = { x: m.e, y: m.f, z: m.a };
    film(false);
  }
  function look(c: Cam) {
    home = { ...bound(c), auto: false };
    cam = { x: home.x, y: home.y, z: home.z };
    film(false);
    if (held?.on) carry();
    if (moment) paint();
  }
  function zoom(x: number, y: number, k: number) {
    const all = whole().z;
    const z = Math.min(2.6, Math.max(Math.min(all * 0.5, cam.z), cam.z * k));
    look({ z, x: x - ((x - cam.x) * z) / cam.z, y: y - ((y - cam.y) * z) / cam.z });
  }

  /* Elle taşıma, kaydırma, yakınlaştırma */
  const fingers = new Map<number, Pt>();
  let held: { id: string; p: Pt; from: Pt; on: boolean; off: Pt } | null = null;
  let pan: { p: Pt; from: Pt; on: boolean } | null = null;
  let pinch: { d: number; c: Pt } | null = null;
  let roomDrag: { name: string; grip: boolean; from: Pt; a: Area; on: boolean } | null = null;
  /** Kablo basılı tutularak çekiliyor, düğme bırakılınca altındaki cihaza bağlanır. */
  let towing = false;
  /** Farenin son yeri, dokunmatikte yoktur. */
  let mouse: Pt | null = null;
  /** Çekilen kablonun üstüne geldiği ya da odaktaki cihaz. */
  let aimed: string | null = null;
  let dragged = false;
  let press = 0;
  let opened = 0;
  const inWorld = (p: Pt): Pt => ({ x: (p.x - cam.x) / cam.z, y: (p.y - cam.y) / cam.z });
  const raise = (id: string, up: number) => {
    if (!vis[id]) return;
    vis[id].up = up;
    wake();
  };
  function carry() {
    const h = held!;
    const p = inWorld({ x: Math.min(innerWidth, Math.max(0, h.p.x)), y: Math.min(innerHeight, Math.max(0, h.p.y)) });
    at[h.id] = { x: p.x + h.off.x, y: p.y + h.off.y };
    Object.assign(vis[h.id], at[h.id], { vx: 0, vy: 0, dirty: true });
    wake();
  }
  /** Cihaz bırakılır. Yer doluysa yakındaki boşluğa kayar. */
  function land(id: string) {
    const p = toDoc(free(id, at[id]));
    at[id] = toScene(p);
    raise(id, 0);
    arrange();
    relabel();
    on.move({ [id]: p });
  }
  function release() {
    const h = held;
    held = null;
    page.remove("moving");
    if (!h) return;
    if (h.on) {
      land(h.id);
      show(h.id);
    } else raise(h.id, 0);
  }

  /* Kablo çekme ucu: üstüne gelinen cihazın kenarında durur, sürüklenince kablo uzar. */
  const handle = $("#pull");
  let hot: string | null = null;
  function drop(id: string | null) {
    hot = id;
    handle.classList.toggle("on", !!id);
    if (id) pullAt();
  }
  function pullAt() {
    if (!hot || !byId.has(hot)) return;
    const b = bodyOf(hot);
    const p = front(hot) ? { x: b.x + b.w * 0.42, y: b.y + b.h } : { x: b.x + b.w, y: b.y + b.h * 0.42 };
    // Uç cihazın dışında durur ki uzaktan küçük görünen cihazın kendisi de tıklanabilsin.
    const [dx, dy] = front(hot) ? [0, 12] : [12, 0];
    handle.style.transform = `translate(${cam.x + p.x * cam.z + dx}px, ${cam.y + p.y * cam.z + dy}px)`;
  }
  const deviceAt = (p: Pt) => (document.elementsFromPoint(p.x, p.y).find((e) => e.closest(".device")) as HTMLElement | undefined)?.closest<HTMLElement>(".device")?.dataset.id ?? null;
  /** Çekilen kablo: porttan çıkar, farenin ucunu izler. Bağlanabileceği cihazın üstünde takılacağı porta oturur. */
  let chase = 0;
  function tug() {
    cancelAnimationFrame(chase);
    const line = $("#pull-line");
    const l = view.pull;
    if (!line || !l || !vis[l.from]) return line?.removeAttribute("d");
    const plan = aimed ? l.plans.get(aimed) : undefined;
    const a = socket(l.from, plan?.aPort ?? l.port, false);
    // Kamera yoldayken sahnenin o anki yeri okunur ki kablo farenin ucundan kopmasın.
    const m = gliding() ? new DOMMatrix(getComputedStyle(world).transform) : { e: cam.x, f: cam.y, a: cam.z };
    const b = bodyOf(l.from);
    const tip = mouse ? { x: (mouse.x - m.e) / m.a, y: (mouse.y - m.f) / m.a } : { x: b.x + b.w + 60, y: b.y + b.h + 40 };
    line.setAttribute("class", `wire s-${sheathOf(plan?.cable ?? l.cable)}`);
    line.setAttribute("d", way(curve(a, plan ? socket(aimed!, plan.bPort, false) : { ...tip, dir: 0 }, 0)));
    if (gliding()) chase = requestAnimationFrame(tug);
  }
  function hover(id: string | null) {
    if (id === aimed) return;
    aimed = id;
    on.over(id);
    for (const [x, n] of nodes) n.el.classList.toggle("target", x === id && !!view.pull?.plans.has(x));
    for (const o of labels.querySelectorAll(".end")) o.remove();
    const why = id && view.pull?.why.get(id);
    if (why) {
      const [b, o] = [bodyOf(id), el(`<span class="end"></span>`)];
      o.textContent = why;
      labels.append(o);
      const x = Math.min(innerWidth - o.offsetWidth - 8, Math.max(8, cam.x + (b.x + b.w / 2) * cam.z - o.offsetWidth / 2));
      o.style.transform = `translate(${x}px, ${cam.y + b.y * cam.z}px) translateY(-110%)`;
    }
    tug();
  }
  const focusDevice = (id: string) => (nodes.get(id)?.el.lastElementChild as HTMLElement | null)?.focus({ preventScroll: true });
  /** Odağın tek kuralı: cihaz ekranında yalnız o cihaza, kablo çekilirken yalnız bağlanabileceklere uğranır. */
  function targets() {
    const l = view.pull;
    if (!l) hover(null);
    for (const [id, n] of nodes) {
      const no = !!l && id !== l.from && !l.plans.has(id);
      n.el.classList.toggle("unfit", no);
      n.el.inert = !!view.focus && id !== view.focus;
      n.el.querySelector("button")!.tabIndex = still || no || id === l?.from ? -1 : 0;
    }
    for (const r of runs) r.hit.setAttribute("tabindex", still || l || view.focus ? "-1" : "0");
    // SVG `inert` tanımaz.
    under.setAttribute("aria-hidden", String(!!view.focus));
  }
  listen(window, "pointermove", (e: PointerEvent) => {
    mouse = e.pointerType === "touch" ? null : { x: e.clientX, y: e.clientY };
    if (view.pull) tug();
  });
  listen(window, "pointerup", (e: PointerEvent) => {
    if (!towing) return;
    towing = false;
    const id = deviceAt({ x: e.clientX, y: e.clientY });
    if (id && view.pull?.plans.has(id)) on.open(id);
  });

  listen(root, "pointerdown", (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button) return;
    dragged = false;
    if (view.focus) return;
    const p = { x: e.clientX, y: e.clientY };
    fingers.set(e.pointerId, p);
    clearTimeout(press);
    if (fingers.size === 2) {
      release();
      pan = roomDrag = null;
      dragged = true;
      hold();
      const [a, b] = [...fingers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), c: mix(a, b) };
      return;
    }
    if (fingers.size > 2) return;
    // Gömülü sahnede tek parmak sayfanındır, fare yalnız kadrajı kaydırır.
    if (still) return void (e.pointerType !== "touch" && (pan = { p, from: p, on: false }));
    const t = e.target as HTMLElement;
    const id = t.closest<HTMLElement>(".device")?.dataset.id;
    const room = t.closest<HTMLElement>(".room")?.dataset.room;
    const wire = (t as unknown as SVGElement).dataset?.wire;
    // Parmakla uzun basmak sağ tıkın karşılığıdır.
    if (e.pointerType === "touch" && (id || wire || room))
      press = window.setTimeout(() => {
        dragged = true;
        fingers.delete(e.pointerId);
        release();
        pan = roomDrag = null;
        on.menu(id ? { type: "device", id } : wire ? { type: "wire", id: wire } : { type: "room", id: room! }, p.x, p.y);
      }, 550);
    if (t.closest("#pull") && hot) {
      // Düğme bırakılınca gelen tıklama kabloyu bıraktırmasın.
      dragged = towing = true;
      on.pull(hot);
      return drop(null);
    }
    if (room) {
      t.setPointerCapture(e.pointerId);
      roomDrag = { name: room, grip: t.classList.contains("room-grip"), from: p, a: view.areas[room], on: false };
      return;
    }
    if (!id || view.pull) return void (pan = { p, from: p, on: false });
    settle();
    t.setPointerCapture(e.pointerId);
    held = { id, p, from: p, on: false, off: { x: 0, y: 0 } };
    const [c, w] = [corner(id), inWorld(p)];
    if (Math.abs(vis[id].lift) < 0.05) vis[id].grip = { x: (w.x - c.x) / c.z, y: (w.y - c.y) / c.z };
    raise(id, 1);
  });
  listen(root, "pointermove", (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return;
    const p = { x: e.clientX, y: e.clientY };
    fingers.set(e.pointerId, p);
    const past = (from: Pt) => {
      if (Math.hypot(p.x - from.x, p.y - from.y) <= SLOP) return false;
      clearTimeout(press);
      return (dragged = true);
    };
    if (pinch) {
      if (fingers.size < 2) return;
      const [a, b] = [...fingers.values()];
      const [d, c] = [Math.hypot(a.x - b.x, a.y - b.y), mix(a, b)];
      cam = { ...cam, x: cam.x + c.x - pinch.c.x, y: cam.y + c.y - pinch.c.y };
      zoom(c.x, c.y, d / pinch.d);
      pinch = { d, c };
    } else if (roomDrag) {
      const r = roomDrag;
      if (!r.on && !past(r.from)) return;
      r.on = true;
      const [dx, dy] = [(p.x - r.from.x) / cam.z / K, (p.y - r.from.y) / cam.z / K];
      on.area(r.name, r.grip ? { ...r.a, w: Math.round(Math.max(160, r.a.w + dx)), h: Math.round(Math.max(120, r.a.h + dy)) } : { ...r.a, x: Math.round(r.a.x + dx), y: Math.round(r.a.y + dy) });
    } else if (held) {
      held.p = p;
      if (!held.on) {
        if (!past(held.from)) return;
        drop(null);
        hold();
        home ??= { ...cam, auto: true };
        const w = inWorld(held.from);
        const v = vis[held.id];
        Object.assign(held, { on: true, off: { x: v.x - w.x, y: v.y - w.y } });
        page.add("moving");
      }
      carry();
    } else if (pan) {
      if (!pan.on) {
        if (!past(pan.from)) return;
        hold();
        root.setPointerCapture(e.pointerId);
        pan.on = true;
        page.add("moving");
      }
      look({ ...cam, x: cam.x + p.x - pan.p.x, y: cam.y + p.y - pan.p.y });
      pan.p = p;
    }
  });
  for (const t of ["pointerup", "pointercancel"])
    listen(root, t, (e: PointerEvent) => {
      clearTimeout(press);
      if (!fingers.delete(e.pointerId)) return;
      if (pinch) {
        if (!fingers.size) pinch = null;
        return;
      }
      pan = roomDrag = null;
      release();
    });
  // Sürüklemenin sonundaki tıklama yaklaşmayı açmaz. Klavye tıklaması (detail 0) etkilenmez.
  listen(root, "click", (e: MouseEvent) => dragged && e.detail && (e.stopPropagation(), (dragged = false)), { capture: true });
  if (!still) listen(root, "click", (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    const id = t.closest<HTMLElement>(".device")?.dataset.id;
    const wire = (t as unknown as SVGElement).dataset?.wire;
    const room = t.closest<HTMLElement>(".room")?.dataset.room;
    if (view.focus) {
      // Çift tıklamanın ikinci tıklaması konsolu açar, yaklaşmayı kapatmaz.
      if (performance.now() - opened < 450) return void (e.detail === 2 && on.console(view.focus));
      return on.leave();
    }
    if (id) {
      opened = performance.now();
      return on.open(id);
    }
    if (room) {
      const r = t.closest(".room")!.getBoundingClientRect();
      return on.menu({ type: "room", id: room }, r.x, r.y);
    }
    if (view.pull) return on.leave();
    on.pickWire(wire ?? null, e.clientX, e.clientY);
  });
  if (!still) listen(root, "contextmenu", (e: MouseEvent) => {
    e.preventDefault();
    if (view.focus || (e as PointerEvent).pointerType === "touch") return;
    release();
    const t = e.target as HTMLElement;
    const id = t.closest<HTMLElement>(".device")?.dataset.id;
    const wire = (t as unknown as SVGElement).dataset?.wire;
    const room = t.closest<HTMLElement>(".room")?.dataset.room;
    // Klavyeden açılan menüde imleç yeri yoktur, cihazın yanı kullanılır.
    const r = t.getBoundingClientRect();
    const [x, y] = e.clientX || e.clientY ? [e.clientX, e.clientY] : [r.x + r.width / 2, r.y + r.height / 2];
    if (id) on.menu({ type: "device", id }, x, y);
    else if (wire) on.menu({ type: "wire", id: wire }, x, y);
    else if (room) on.menu({ type: "room", id: room }, x, y);
  });
  listen(
    root,
    "wheel",
    (e: WheelEvent) => {
      if (still && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (view.focus) return;
      if (gliding()) hold();
      const line = e.deltaMode ? 16 : 1;
      if (e.ctrlKey || e.metaKey) zoom(e.clientX, e.clientY, Math.exp(-Math.min(30, Math.max(-30, e.deltaY * line)) * 0.01));
      else look({ ...cam, x: cam.x - e.deltaX * line, y: cam.y - e.deltaY * line });
    },
    { passive: false },
  );
  // Safari dokunmatik yüzeyde pinch'i teker olarak değil bu olaylarla bildirir.
  let grow = 1;
  listen(root, "gesturestart", (e) => (e.preventDefault(), (grow = 1)));
  listen(root, "gesturechange", (e) => {
    e.preventDefault();
    if (view.focus || fingers.size) return;
    if (gliding()) hold();
    zoom(e.clientX, e.clientY, e.scale / grow);
    grow = e.scale;
  });

  /* Üstüne gelme ve odak: adres, kablo uçlarının adı ve kablo çekme ucu. */
  let near: string | null = null;
  function wireTags() {
    for (const o of labels.querySelectorAll(".end")) o.remove();
    const w = runs.find((r) => r.e.id === (near ?? view.wire));
    // Yeni çizilen kablonun yeri henüz hesaplanmamış olabilir.
    if (!w?.pts.length || view.focus || view.pull) return;
    ([[w.e.source, w.e.data.aPort, 0], [w.e.target, w.e.data.bPort, 1]] as const).forEach(([id, port, i]) => {
      const o = el(`<span class="end"></span>`);
      o.textContent = view.text.end(byId.get(id)!, port);
      const q = { x: w.lamps[i].cx.baseVal.value, y: w.lamps[i].cy.baseVal.value };
      const r = along(w, i ? 0.6 : 0.4);
      const right = r.x >= q.x;
      o.style.transform = `translate(${cam.x + q.x * cam.z + (right ? 10 : -10)}px, ${cam.y + q.y * cam.z}px) translate(${right ? 0 : -100}%, -50%)`;
      labels.append(o);
    });
  }
  for (const [type, yes] of [["pointerover", true], ["pointerout", false], ["focusin", true], ["focusout", false]] as const)
    listen(root, type, (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      const id = t.closest<HTMLElement>(".device")?.dataset.id;
      const wire = (t as unknown as SVGElement).dataset?.wire;
      if (id) tags.get(id)?.classList.toggle("near", yes);
      if (wire) {
        near = yes ? wire : null;
        runs.find((r) => r.e.id === wire)?.path.classList.toggle("near", yes);
        wireTags();
      }
      if (!still && type === "pointerover" && e.pointerType === "mouse" && !held && !pan && !view.focus && !moment && !view.pull) {
        if (id) drop(id);
        else if (!t.closest("#pull")) drop(null);
      }
      if (moment && yes) drop(null);
      // Parmak kalkınca yazı kaybolmaz, okunabilsin diye başka yere dokunana kadar kalır.
      if (view.pull && id && id !== view.pull.from && (yes || e.pointerType !== "touch")) hover(yes ? id : null);
    });

  /* Klavyeyle taşıma: arka arkaya basışlar tek taşımadır. */
  let burst: { id: string; timer?: number } | null = null;
  function settle() {
    if (!burst) return;
    const { id } = burst;
    clearTimeout(burst.timer);
    burst = null;
    if (!byId.has(id)) return;
    land(id);
    show(id);
  }
  /** Taşınan ya da yeni eklenen cihaz tam görünmüyorsa kamera kayar, o an görünen cihazlar da sığmıyorsa biraz uzaklaşır. */
  function show(id: string) {
    const { view: v } = rect();
    const r = rem();
    const seen = (n: string) => {
      const b = bodyOf(n, at[n]);
      const [x, y] = [cam.x + b.x * cam.z, cam.y + b.y * cam.z];
      return x >= 0 && x + b.w * cam.z <= innerWidth && y >= v.y - 0.6 * r && y + b.h * cam.z <= v.y + v.h + r;
    };
    if (seen(id)) return;
    const all = around([area(id), ...view.nodes.filter((n) => n.id !== id && seen(n.id)).map((n) => area(n.id))]);
    const fits = Math.min(v.w / all.w, v.h / all.h);
    // Ötekileri de sığdırmak çok uzaklaştıracaksa yalnız bu cihaz gösterilir.
    const b = fits >= cam.z * 0.6 ? all : area(id);
    let to = cam;
    if (b.w * cam.z > v.w || b.h * cam.z > v.h) to = fit(b, v);
    const [x, y] = [to.x + b.x * to.z, to.y + b.y * to.z];
    const dx = Math.max(0, v.x - x) - Math.max(0, x + b.w * to.z - v.x - v.w);
    const dy = Math.max(0, v.y - y) - Math.max(0, y + b.h * to.z - v.y - v.h);
    home = { z: to.z, x: to.x + dx, y: to.y + dy, auto: home?.auto ?? true };
    aim();
  }
  if (!still) listen(root, "keydown", (e: KeyboardEvent) => {
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    const t = e.target as HTMLElement;
    const wire = (t as unknown as SVGElement).dataset?.wire;
    if (wire && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      const r = t.getBoundingClientRect();
      return on.pickWire(wire, r.x + r.width / 2, r.y + r.height / 2);
    }
    if (step && view.pull) {
      e.preventDefault();
      const all = view.nodes.filter((n) => view.pull!.plans.has(n.id)).sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
      const i = all.findIndex((n) => n.id === t.closest<HTMLElement>(".device")?.dataset.id);
      const next = all[(Math.max(i, step[0] + step[1] < 0 ? 0 : -1) + step[0] + step[1] + all.length) % all.length];
      return void (next && focusDevice(next.id));
    }
    if (!step || view.focus || held || e.metaKey || e.ctrlKey || e.altKey) return;
    const far = e.shiftKey ? 80 : 16;
    const room = t.closest<HTMLElement>(".room")?.dataset.room;
    if (room) {
      e.preventDefault();
      const a = view.areas[room];
      // Shift ile oda büyür ya da küçülür.
      return on.area(room, e.shiftKey ? { ...a, w: Math.max(160, a.w + step[0] * 20), h: Math.max(120, a.h + step[1] * 20) } : { ...a, x: a.x + step[0] * 10, y: a.y + step[1] * 10 });
    }
    const id = t.closest<HTMLElement>(".device")?.dataset.id;
    if (!id) return;
    e.preventDefault();
    if (burst?.id !== id) {
      settle();
      home ??= { ...cam, auto: true };
      burst = { id };
    }
    at[id] = { x: at[id].x + step[0] * far, y: at[id].y + step[1] * far };
    clearTimeout(burst!.timer);
    burst!.timer = window.setTimeout(settle, 400);
    raise(id, 0.6);
  });
  listen(window, "resize", () => aim(true));

  /* Yeni cihazın yeri: cihaza, adına ve kabloya binmeyen, kadrajı en az küçülten nokta. */
  function room(kind: Kind): Pt {
    const f = art(kind).bench.footprint;
    const z = size(kind);
    const boxAt = (p: Pt) => ({ x: p.x + (f.x - 0.5) * z, y: p.y + (f.y - 0.5) * z, w: f.w * z, h: f.h * z });
    const tall = (b: Box) => ({ x: b.x - 20, y: b.y - 20, w: b.w + 60, h: b.h + 110 });
    if (!view.nodes.length) return toDoc({ x: 0, y: 0 });
    const others = view.nodes.map((n) => tall(bodyOf(n.id, at[n.id])));
    const all = around(others);
    const wires = runs.flatMap(dots);
    const { view: v } = rect();
    let best = { s: -Infinity, p: { x: all.x + all.w / 2, y: all.y + all.h + z } };
    const pace = Math.max(110, Math.sqrt((all.w + 2 * z) * (all.h + 2 * z)) / 36);
    for (let x = all.x - z / 2; x <= all.x + all.w + z / 2; x += pace)
      for (let y = all.y - z / 2; y <= all.y + all.h + z / 2; y += pace) {
        const b = tall(boxAt({ x, y }));
        if (others.some((o) => hits(o, b))) continue;
        const s = fit(around([all, b]), v).z - Math.hypot(b.x + b.w / 2 - all.x - all.w / 2, b.y + b.h / 2 - all.y - all.h / 2) / 6000;
        if (s > best.s && !wires.some((q) => hits(b, { ...q, w: 1, h: 1 }))) best = { s, p: { x, y } };
      }
    return toDoc(best.p);
  }
  /** Ekran noktasına bırakılan cihazın belgedeki yeri. */
  const pointToDoc = (x: number, y: number) => toDoc(inWorld({ x, y }));

  /* Çalıştırma: paket kablonun üstünde yürür, adımda işi olmayan cihaz geri çekilir. */
  /** Paketin adı için pakete en yakın boş yer. Yer yoksa yazılmaz, cümle zaten söyler. */
  function beside(w: Run, t: number, word: string, taken: Box[], solid: Box[]): Pt | null {
    const z = cam.z;
    const [bw, bh] = [((word.length * 0.62 + 0.5) * 1.125 * rem()) / z, (1.3 * rem()) / z];
    const px = cam.x + along(w, t).x * z;
    const onScreen = px >= 0 && px <= innerWidth;
    const others = [...solid, ...runs.filter((o) => o !== w).flatMap(dots).map((q) => ({ x: q.x - 6, y: q.y - 6, w: 12, h: 12 }))];
    for (const u of [t, ...Array.from({ length: 24 }, (_, i) => (i + 1) / 25)].sort((a, b) => Math.abs(a - t) - Math.abs(b - t))) {
      const [q, a, b] = [along(w, u), along(w, Math.max(0, u - 0.02)), along(w, Math.min(1, u + 0.02))];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const [nx, ny] = [(b.y - a.y) / len, (a.x - b.x) / len];
      const off = Math.abs(nx) * (bw / 2) + Math.abs(ny) * (bh / 2) + (0.5 * rem()) / z;
      for (const side of ny > 0 ? [-1, 1] : [1, -1]) {
        const c = { x: q.x + nx * off * side, y: q.y + ny * off * side };
        const own = { x: c.x - bw / 2, y: c.y - bh / 2, w: bw, h: bh };
        // Paket ekrandaysa yazısı kenarda kesilmesin.
        const [l, r] = [cam.x + own.x * z, cam.x + (own.x + bw) * z];
        if (onScreen && (l < 0 || r > innerWidth)) continue;
        if (![...taken, ...others].some((o) => hits(own, o))) return taken.push(own), c;
      }
    }
    return null;
  }
  /** Cihaz adının sahnede kapladığı yer. */
  const named = (id: string): Box[] => {
    const s = spots.get(id);
    if (!s) return [];
    const { x, y } = where(id, s);
    return [{ x: (x - cam.x) / cam.z, y: ((s.up ? y - s.h : y) - cam.y) / cam.z, w: s.w / cam.z, h: s.h / cam.z }];
  };
  function paint() {
    const [pulses, cargo] = [under.querySelector("#pulses"), over.querySelector("#cargo")];
    if (!pulses || !cargo) return;
    let lines = "";
    let words = "";
    const k = quiet.matches ? 0.5 : progress;
    if (moment && k < 1) {
      const taken: Box[] = [];
      // Çok sayıda paket aynı anda yürürken her birine yer aranmaz.
      const solid = moment.moving.length <= 8 ? [...view.nodes.map((n) => bodyOf(n.id)), ...view.nodes.flatMap((n) => named(n.id))] : null;
      for (const e of moment.moving) {
        const w = runs.find((r) => r.e === view.edges[e.link]);
        if (!w) continue;
        const L = w.path.getTotalLength();
        const ease = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
        const p = w.e.source === e.from ? ease : 1 - ease;
        lines += `<path class="pulse" d="${w.path.getAttribute("d")}" stroke-dasharray="30 ${L + 60}" stroke-dashoffset="${15 - p * L}"/>`;
        const word = chip(e.frame.payload) === "ICMP" ? "ping" : chip(e.frame.payload);
        const c = solid && beside(w, p, word, taken, solid);
        if (c) words += `<text class="cargo" x="${c.x}" y="${c.y + (0.35 * rem()) / cam.z}" font-size="${(1.125 * rem()) / cam.z}">${word}</text>`;
      }
    }
    pulses.innerHTML = lines;
    cargo.innerHTML = words;
  }
  /** Gösterilen anı değiştirir, null çalıştırmayı kapatır. `k` adımın içindeki ilerleme (0 ile 1). */
  function play(next: Moment | null, k = 0) {
    progress = k;
    if (next !== moment) {
      moment = next;
      if (next) drop(null);
      const links = new Set(next?.moving.map((e) => view.edges[e.link]?.id));
      for (const r of runs) for (const p of [r.path, ...r.caps.map((c) => c?.firstElementChild)]) p?.classList.toggle("live", links.has(r.e.id));
      // Yayında bütün ağın işi olur, o zaman adresler açılmaz.
      page.toggle("crowd", !!next && next.busy.size > 8);
      for (const [id, n] of nodes)
        for (const x of [n.el, tags.get(id)!]) {
          x.classList.toggle("quiet", !!next && !next.busy.has(id));
          x.classList.toggle("busy", !!next && next.busy.has(id));
          x.classList.toggle("bad", !!next?.bad && next.busy.has(id));
        }
    }
    // Bir şey kıpırdarken çizimi hareket döngüsü yapar, paket kablonun gerisinde kalmaz.
    if (!motion) paint();
  }

  return {
    update,
    aim,
    launch,
    play,
    room,
    show,
    pointToDoc,
    middle: () => pointToDoc(innerWidth / 2, innerHeight / 2),
    /** Bütün ağı yeniden kadraja alır. */
    whole: () => ((home = null), aim()),
    /** Yalnız bu cihazları kadraja alır, null bütün ağa döner. */
    tour: (ids: string[] | null) => {
      if (!ids && !tour) return;
      tour = ids && new Set(ids);
      home = null;
      aim();
    },
    zoom: (k: number) => zoom(innerWidth / 2, innerHeight / 2, k),
    finish: settle,
    focusDevice,
    /** Portta basılı tutularak başlandı, düğme bırakılınca altındaki cihaza bağlanır. */
    tow: () => void (towing = true),
    destroy: () => {
      stop.abort();
      cancelAnimationFrame(motion);
      clearTimeout(later);
      clearTimeout(press);
      for (const n of [under, rooms, devices, over]) n.replaceChildren();
      for (const n of labels.querySelectorAll(".label, .room, .end")) n.remove();
      delete rooms.dataset.key;
    },
  };
}
