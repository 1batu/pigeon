// Belge (cihazlar + kablolar), port ve kablo kataloğu, dosya biçimi.
// Cihaz ayarı motorun Device tipiyle aynıdır: panel de konsol da aynı veriyi değiştirir.
import type { Command, Device, Kind, Link, Port, SimEvent, Topology } from "./engine";
import type { Why } from "./i18n";

export type DeviceNode = { id: string; position: { x: number; y: number }; data: Device };
export type WireData = { aPort: string; bPort: string; cable: string };
export type Wire = { id: string; source: string; target: string; data: WireData };

export type Media = "copper" | "fiber" | "serial" | "console" | "wireless" | "coax" | "power";

/** Kablo türleri, `mbps` kablonun taşıyabildiği en yüksek hız. */
export const CABLES: Record<string, { media: Media; mbps: number }> = {
  cat5: { media: "copper", mbps: 100 },
  cat5e: { media: "copper", mbps: 1000 },
  cat6: { media: "copper", mbps: 1000 },
  cat6a: { media: "copper", mbps: 10000 },
  crossover: { media: "copper", mbps: 1000 },
  fiberMulti: { media: "fiber", mbps: 10000 },
  fiberSingle: { media: "fiber", mbps: 10000 },
  coax: { media: "coax", mbps: 1000 },
  serial: { media: "serial", mbps: 2 },
  console: { media: "console", mbps: 0 },
  wireless: { media: "wireless", mbps: 300 },
  powerline: { media: "power", mbps: 500 },
};

const PORTS: Record<Kind, string[]> = {
  pc: ["eth0", "RS232"],
  laptop: ["eth0", "wlan0", "RS232"],
  server: ["eth0", "eth1"],
  cloud: ["eth0", "SFP0", "Se0", "Coax0"],
  router: ["Gi0/0", "Gi0/1", "Gi0/2", "SFP0", "Se0/0", "Se0/1", "Console"],
  switch: ["Fa0/1", "Fa0/2", "Fa0/3", "Fa0/4", "Fa0/5", "Fa0/6", "Fa0/7", "Fa0/8", "Gi0/1", "SFP1", "Console"],
  ap: ["eth0", "wlan0", "wlan1", "wlan2", "wlan3"],
  hub: ["P1", "P2", "P3", "P4"],
  modem: ["Coax0", "eth0"],
  phone: ["wlan0"],
  tablet: ["wlan0"],
  printer: ["eth0", "wlan0"],
  mesh: ["eth0", "eth1", "wlan0", "wlan1", "wlan2", "wlan3"],
  powerline: ["PLC0", "eth0"],
  repeater: ["P1", "P2"],
  bridge: ["P1", "P2"],
  l3switch: ["Gi0/1", "Gi0/2", "Gi0/3", "Gi0/4", "Gi0/5", "Gi0/6", "Gi0/7", "Gi0/8", "SFP1", "Console"],
  homerouter: ["Internet", "LAN1", "LAN2", "LAN3", "LAN4", "wlan0", "wlan1", "wlan2", "wlan3"],
  firewall: ["Gi0/0", "Gi0/1", "Gi0/2", "Console"],
  wlc: ["eth0"],
  lap: ["eth0", "wlan0", "wlan1", "wlan2", "wlan3"],
  ipphone: ["eth0"],
};

/** Türün kutudan çıktığı ayar: ev router'ı hazır ağla gelir, güvenlik duvarının dış portu bellidir. */
const PRESET: Partial<Record<Kind, Partial<Device>>> = {
  homerouter: { svis: [{ vlan: 1, ip: "192.168.1.1", prefix: 24 }], dhcpPool: { start: "192.168.1.100", end: "192.168.1.199" }, natOutside: "Internet" },
  firewall: { natOutside: "Gi0/1" },
};

/** Portun ortamı ve hızı adından anlaşılır. */
export const portMedia = (name: string): Media =>
  /^wlan/.test(name) ? "wireless" : /^PLC/.test(name) ? "power" : /^Coax/.test(name) ? "coax" : /^SFP/.test(name) ? "fiber" : /^Se/.test(name) ? "serial" : /^(Console|RS232)/.test(name) ? "console" : "copper";
export const portMbps = (name: string) => ({ wireless: 300, power: 500, fiber: 10000, serial: 2, console: 0, coax: 1000, copper: /^(Fa|P)/.test(name) ? 100 : 1000 })[portMedia(name)];

// Ev router'ının Internet portu köprüye katılmaz, kendi adresiyle yönlendirilir.
const newPort = (name: string): Port => ({ ...(name === "Internet" ? { routed: true } : {}), name, ip: null, prefix: 24, shutdown: false, vlan: 1, trunk: false, subs: [], cost: 10, ip6: null, prefix6: 64 });

/** Takılabilir modüller: her modül cihaza bir port ekler. Hangi cihaza hangisi takılır burada yazar. */
export const MODULES: Record<string, { name: (kind: Kind) => string; kinds: Kind[] }> = {
  copper: { name: (k) => (k === "router" || k === "switch" ? "Gi0/" : "eth"), kinds: ["router", "switch", "pc", "laptop", "server"] },
  fiber: { name: () => "SFP", kinds: ["router", "switch", "server"] },
  serial: { name: () => "Se0/", kinds: ["router"] },
  wireless: { name: () => "wlan", kinds: ["pc", "laptop"] },
};

/** Modül takar: o türden, adı boşta olan ilk portu ekler. */
export function addModule(d: Device, module: string): Device {
  const base = MODULES[module].name(d.kind);
  let n = 0;
  while (d.ports.some((p) => p.name === `${base}${n}`)) n++;
  return { ...d, ports: [...d.ports, newPort(`${base}${n}`)] };
}

const PASSIVE: Kind[] = ["ap", "hub", "modem", "mesh", "powerline", "repeater", "bridge", "lap", "homerouter"];
export const hasConsole = (kind: Kind) => !PASSIVE.includes(kind) && kind !== "printer";
export const isHost = (kind: Kind) => kind !== "switch" && kind !== "l3switch" && !PASSIVE.includes(kind);
/** Router gibi ayarlanan (rota, NAT, erişim listesi) cihazlar. */
export const isRouter = (kind: Kind) => kind === "router" || kind === "firewall";
/** Köprüleyip VLAN arayüzüyle yönlendiren cihazlar. */
export const isHybrid = (kind: Kind) => kind === "l3switch" || kind === "homerouter";

/** Cihazın gerçekten kullandığı adresler ("ip/önek"), önce IPv4. Motorun kuralıyla aynı: DHCP açıksa portta kalmış eski
 *  IPv4 adresi, otomatik IPv6 açıksa elle yazılmış IPv6 adresi sayılmaz, yalnız alınan adres sayılır. Adres okuyan her yer bunu kullanır. */
export function addressesOf(d: Device, events: SimEvent[]): string[] {
  const got = (type: "dhcpBound" | "slaac") => events.flatMap((e) => (e.type === type && e.device === d.id ? [`${e.ip}/${e.prefix}`] : []));
  const cidr = (x: { ip?: string | null; prefix: number }) => (x.ip ? [`${x.ip}/${x.prefix}`] : []);
  const own = isHost(d.kind);
  return [
    ...(d.dhcpClient ? got("dhcpBound") : d.ports.flatMap((p) => (own || p.routed ? cidr(p) : []))),
    ...(isHybrid(d.kind) ? (d.svis ?? []).flatMap(cidr) : []),
    ...(own && !d.dhcpClient ? d.ports.flatMap((p) => [...(p.secondary ?? []), ...(p.subs ?? [])].flatMap(cidr)) : []),
    ...(own ? (d.ip6Auto ? got("slaac") : d.ports.flatMap((p) => cidr({ ip: p.ip6, prefix: p.prefix6 ?? 64 }))) : []),
  ];
}

/** Kaynağın komutu neden hiç gönderemediği, adresi varsa null. `target` hangi tür adresin gerektiğini söyler. */
export function noAddress(d: Device, target: string, nodes: DeviceNode[], events: SimEvent[]): Why | null {
  if (!d.powered) return "off";
  const six = target.includes(":");
  const four = /^[\d.]+\.\d+$/.test(target);
  if (addressesOf(d, events).some((a) => (six ? a.includes(":") : !four || !a.includes(":")))) return null;
  if (six) return d.ip6Auto ? "slaac" : "none6";
  if (!d.dhcpClient) return four ? "none4" : "none";
  // İstek istemcinin MAC adresiyle izlenir, hangi cihaza vardığı böyle bilinir.
  const asks = events.flatMap((e) => (e.type === "transmit" && e.frame.payload.type === "dhcp" && e.frame.payload.op === "discover" ? [{ from: e.from, to: e.to, client: e.frame.payload.client }] : []));
  const mine = asks.find((a) => a.from === d.id)?.client;
  if (!mine) return "dhcpLink";
  if (!nodes.some((n) => n.data.dhcpPool && n.data.powered)) return "dhcpNone";
  const full = events.some((e) => e.type === "dropped" && e.reason === "poolEmpty" && asks.some((a) => a.client === mine && a.to === e.device));
  return full ? "dhcpFull" : "dhcpSilent";
}

export function newDevice(kind: Kind, id: string, patch: Partial<Device> = {}): Device {
  const base = {
    id,
    kind,
    powered: true,
    ports: PORTS[kind].map(newPort),
    gateway: null,
    routes: [],
    dhcpClient: false,
    dhcpPool: null,
    stp: true,
    dns: null,
    dnsRecords: [],
    web: false,
    natOutside: null,
    acl: [],
    rip: false,
    ospf: false,
    ftp: false,
    mail: false,
    dhcpRelay: null,
    aclPorts: [],
    gateway6: null,
    routes6: [],
    ip6Auto: false,
    wifi: null,
  };
  return { ...base, ...PRESET[kind], ...patch };
}

/** İlk portun IP'sini ayarlayan kısayol (alıştırmalar ve yeni cihazlar için). */
export const withIp = (d: Device, port: string, ip: string, prefix = 24): Device => ({
  ...d,
  ports: d.ports.map((p) => (p.name === port ? { ...p, ip, prefix } : p)),
});

export const wiresOf = (id: string, edges: Wire[]) => edges.filter((e) => e.source === id || e.target === id);
export const portOf = (id: string, e: Wire) => (e.source === id ? e.data.aPort : e.data.bPort);
/** Belirli ortamda, kablo takılmamış portlar. */
export const freePorts = (d: Device, edges: Wire[], media: Media) => {
  const used = new Set(wiresOf(d.id, edges).map((e) => portOf(d.id, e)));
  return d.ports.filter((p) => portMedia(p.name) === media && !used.has(p.name)).map((p) => p.name);
};

/** Kendiliğinden bağlarken denenen türler. Konsol kablosu veri taşımaz, ancak portu ya da türü seçilince takılır. */
const AUTO: Media[] = ["copper", "fiber", "wireless", "coax", "serial", "power"];
/** `port` verilmediyse iki cihazda da boş portu olan ilk tür kullanılır. `cableOf`: o türden hangi kablo. */
export function planWire(a: Device, b: Device, port: string | undefined, edges: Wire[], cableOf: (m: Media) => string): WireData | null {
  for (const m of port ? [portMedia(port)] : AUTO) {
    const free = freePorts(a, edges, m);
    const [aPort, bPort] = [port ? free.find((p) => p === port) : free[0], freePorts(b, edges, m)[0]];
    if (aPort && bPort) return { cable: cableOf(m), aPort, bPort };
  }
  return null;
}

export function toTopology(nodes: DeviceNode[], edges: Wire[]): Topology {
  return { devices: nodes.map((n) => n.data), links: edges.map((e) => ({ a: e.source, b: e.target, ...e.data })) };
}

/** Eğitmenin dosyaya koyduğu görev: metin + ulaşılması gereken hedefler. Her hedef ayrı puanlanır. */
/// `lock`: düzenleme parolasının özeti, varsa etkinlik parolasız değiştirilemez.
/// `puzzle`: çözerken hamle sayılan etkinlik. `id` hazır bulmacanın adıdır, metni okuyanın dilinde gösterilir.
/// Mühre girmez ki bulmacalar eski sürümlerde sıradan etkinlik olarak uyarısız açılsın.
/** Hedef: komut başarılı olmalı. `not`: ulaşılmamalı. `without`: bu cihaz kapalıyken de geçmeli. */
export type Goal = Command & { not?: true; without?: string };
export type Activity = { title: string; text: string; goals: Goal[]; lock?: { salt: string; hash: string }; puzzle?: { id?: string } };
/** Komutun hedefi: adres, ad ya da telefon numarası. */
export const goalTarget = (g: Command) => ("to" in g ? g.to : "host" in g ? g.host : "number" in g ? g.number : g.name);
export const goalText = (g: Goal) => `${g.from} ${g.not ? "no" : ""}${g.type} ${goalTarget(g)}${g.without ? ` without ${g.without}` : ""}`;
/** "PC1 ping 10.0.0.2", "PC1 web site.com", "PC1 noping 10.0.0.9" ya da "PC1 ping 10.0.0.2 without SW2", tanınmazsa null. */
export function parseGoal(line: string): Goal | null {
  const [from, word, target, extra, without, more] = line.trim().split(/\s+/);
  if (!target || (extra && (extra !== "without" || !without || more))) return null;
  const verb = word.replace(/^no/, "");
  const rest = { ...(verb !== word ? { not: true as const } : {}), ...(without ? { without } : {}) };
  const c = command(from, verb, target);
  return c && { ...c, ...rest };
}
function command(from: string, verb: string, target: string): Command | null {
  return verb === "ping" ? { type: "ping", from, to: target } : verb === "web" ? { type: "web", from, host: target } : verb === "call" ? { type: "call", from, number: target } : null;
}

// shortcut: mühür, uygulamaya gömülü anahtarlı basit bir sağlama toplamıdır. Dosyayı metin düzenleyiciyle değiştirmeyi yakalar,
// kaynak kodu okuyup mührü yeniden hesaplayan birini durdurmaz. Sınav güvencesi gerekirse sunucuda imzalamaya geç.
function seal(a: Activity) {
  const s = "pigeon-seal-1" + JSON.stringify([a.title, a.text, a.goals.map(goalText), a.lock?.salt ?? "", a.lock?.hash ?? ""]);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 2654435761);
    h2 = Math.imul(h2 ^ s.charCodeAt(i), 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return [h2, h1].map((h) => (h >>> 0).toString(16).padStart(8, "0")).join("");
}

/** `name`: ağın adı, eski dosyalarda yoktur. `places`: cihazın bulunduğu konum (fiziksel görünüm), `rooms`: konum adları, boş olanlar dahil. */
export type Doc = { version: 2; name?: string; nodes: { x: number; y: number; device: Device }[]; links: Link[]; places?: Record<string, string>; rooms?: string[]; activity?: Activity | null; seal?: string; areas?: Record<string, Area> };
/** Sahneye çizilmiş odanın dikdörtgeni, anahtar oda adıdır. İçine bırakılan cihaz o odaya yerleşir. */
export type Area = { x: number; y: number; w: number; h: number };
export const VERSION = 2;
export type Loaded = { name: string; nodes: DeviceNode[]; edges: Wire[]; places: Record<string, string>; rooms: string[]; activity: Activity | null; areas: Record<string, Area>; tampered: boolean };
/** Belgenin karşılaştırma anahtarı (geri al, otomatik kayıt ve birlikte çalışma aynı metni kullanır). */
export const keyOf = (l: Loaded) => JSON.stringify(toDoc(l.nodes, l.edges, l.places, l.rooms, l.activity, l.areas, l.tampered, l.name));

export function toDoc(nodes: DeviceNode[], edges: Wire[], places: Record<string, string> = {}, rooms: string[] = [], activity: Activity | null = null, areas: Record<string, Area> = {}, tampered = false, name = ""): Doc {
  return {
    ...(name ? { name } : {}),
    ...(Object.keys(areas).length ? { areas } : {}),
    // Dışarıda değiştirilmiş etkinlik yeniden mühürlenmez: uyarı sonraki açılışlarda da görünür.
    ...(activity ? { activity, seal: tampered ? "" : seal(activity) } : {}),
    places,
    rooms,
    version: 2,
    nodes: nodes.map((n) => ({ x: Math.round(n.position.x), y: Math.round(n.position.y), device: n.data })),
    links: toTopology(nodes, edges).links,
  };
}

/** Uygulamanın bu sürümünden yeni bir sürümle kaydedilmiş dosya. */
export class NewerFile extends Error {}

// v1 (port adı olmayan ilk biçim) → v2: cihazın adresi ilk porta, kablolar sırayla boş bakır portlara yazılır.
// v1'in bütün alanları taşınır (tür, adres, ağ geçidi, rota metni, kablodaki router adresi), yeni sürüm çıkınca buraya bir adım eklenir.
function upgrade(raw: any): unknown {
  if (raw?.version !== 1 || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) return raw;
  const devices = new Map<string, Device>();
  const nodes = raw.nodes.map((n: any) => {
    if (!(n?.kind in PORTS)) throw new Error("invalid file");
    // v1'de rotalar "10.0.2.0/24 via 10.0.1.2" satırlarından oluşan bir metindi.
    const routes = String(n.routes ?? "").split("\n").flatMap((line) => {
      const m = /^\s*(\d+\.\d+\.\d+\.\d+)\/(\d+)\s+(?:via\s+)?(\d+\.\d+\.\d+\.\d+)\s*$/.exec(line);
      return m ? [{ net: m[1], prefix: Number(m[2]), via: m[3] }] : [];
    });
    let device = newDevice(n.kind, n.id, { routes, ...(typeof n.gateway === "string" && n.gateway ? { gateway: n.gateway } : {}) });
    if (typeof n.ip === "string" && n.ip) device = withIp(device, device.ports[0].name, n.ip, Number(n.prefix ?? 24));
    devices.set(n.id, device);
    return { x: n.x, y: n.y, id: n.id };
  });
  const used = new Set<string>();
  const take = (id: string, iface?: { ip?: string; prefix?: number }) => {
    const d = devices.get(id);
    const port = d?.ports.find((p) => portMedia(p.name) === "copper" && !used.has(`${id} ${p.name}`));
    if (!d || !port) throw new Error("invalid file");
    used.add(`${id} ${port.name}`);
    if (iface?.ip) devices.set(id, withIp(d, port.name, iface.ip, Number(iface.prefix ?? 24)));
    return port.name;
  };
  const links = raw.edges.map((e: any) => ({ a: e.source, aPort: take(e.source, e.ifaces?.[e.source]), b: e.target, bPort: take(e.target, e.ifaces?.[e.target]), cable: "cat6" }));
  return { version: 2, nodes: nodes.map((n: any) => ({ x: n.x, y: n.y, device: devices.get(n.id) })), links };
}

/** Dışarıdan gelen dosya güvenilmez: biçimi doğrula, bozuksa hata fırlat. (IP ve VLAN değerlerini motor doğrular.) */
export function fromDoc(raw: unknown): Loaded {
  const bad = () => new Error("invalid file");
  if (Number((raw as Doc)?.version) > VERSION) throw new NewerFile();
  const doc = upgrade(raw) as Doc;
  if (!doc || doc.version !== 2 || !Array.isArray(doc.nodes) || !Array.isArray(doc.links)) throw bad();
  const ports = new Map<string, Set<string>>();
  const nodes = doc.nodes.map(({ x, y, device: d }) => {
    if (!d || typeof d.id !== "string" || ports.has(d.id) || !(d.kind in PORTS) || !Array.isArray(d.ports) || !Number.isFinite(x) || !Number.isFinite(y))
      throw bad();
    if (d.ports.some((p) => typeof p?.name !== "string")) throw bad();
    ports.set(d.id, new Set(d.ports.map((p) => p.name)));
    // Eksik alanlar varsayılanla tamamlanır, böylece elle yazılmış kısa dosyalar da açılır.
    const base = newDevice(d.kind, d.id);
    const device = { ...base, ...d, ports: d.ports.map((p) => ({ ...newPort(p.name), ...p })) };
    return { id: d.id, position: { x, y }, data: device } satisfies DeviceNode;
  });
  const used = new Set<string>();
  const edges = doc.links.map((l, i) => {
    const ends = [`${l.a} ${l.aPort}`, `${l.b} ${l.bPort}`];
    if (!ports.get(l.a)?.has(l.aPort) || !ports.get(l.b)?.has(l.bPort) || l.a === l.b || ends.some((e) => used.has(e))) throw bad();
    ends.forEach((e) => used.add(e));
    const cable = l.cable in CABLES ? l.cable : "cat6";
    return { id: `w${i}-${l.a}-${l.b}`, source: l.a, target: l.b, data: { aPort: l.aPort, bPort: l.bPort, cable } } satisfies Wire;
  });
  const text = (x: unknown): x is string => typeof x === "string";
  const places = Object.fromEntries(Object.entries(doc.places ?? {}).filter(([id, room]) => ports.has(id) && text(room)));
  const a = doc.activity;
  const goals = Array.isArray(a?.goals) ? a.goals.flatMap((g) => parseGoal(goalText(g)) ?? []) : [];
  const lock = text(a?.lock?.salt) && text(a?.lock?.hash) ? { lock: { salt: a.lock.salt, hash: a.lock.hash } } : {};
  const puzzle = a?.puzzle && typeof a.puzzle === "object" ? { puzzle: text(a.puzzle.id) ? { id: a.puzzle.id } : {} } : {};
  const activity: Activity | null = a && goals.length ? { title: text(a.title) ? a.title : "", text: text(a.text) ? a.text : "", goals, ...lock, ...puzzle } : null;
  // Mühür tutmuyorsa etkinlik uygulamanın dışında değiştirilmiştir.
  const tampered = !!activity && doc.seal !== seal(activity);
  const rooms = Array.isArray(doc.rooms) ? doc.rooms.filter(text) : [];
  const areas = Object.fromEntries(
    Object.entries(doc.areas ?? {}).flatMap(([name, a]) => {
      const box = [a?.x, a?.y, a?.w, a?.h].map(Math.round);
      return rooms.includes(name) && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0 ? [[name, { x: box[0], y: box[1], w: box[2], h: box[3] }]] : [];
    }),
  );
  return { name: text(doc.name) ? doc.name.trim().slice(0, 60) : "", nodes, edges, places, rooms, activity, areas, tampered };
}

/**
 * Gerçek ağdan belge üretir: ağ geçidi router, bu bilgisayar ve görülen her cihaz birer bilgisayar olur.
 * Gerçek kablolama bilinemez, cihazlar sekizerli switch'lere dizilir.
 */
export function lanDoc(lan: { me: string; gateway: string | null; hosts: [string, string][] }, meName: string): Doc {
  const num = (ip: string) => ip.split(".").reduce((n, o) => n * 256 + Number(o), 0);
  const gateway = lan.gateway ?? lan.me.replace(/\d+$/, "1");
  const ips = [lan.me, ...lan.hosts.map(([ip]) => ip).filter((ip) => ip !== gateway)];
  // Bütün adresleri kapsayan en dar ağ (en çok /24, en az /16).
  const spread = [gateway, ...ips].reduce((bits, ip) => bits | (num(ip) ^ num(gateway)), 0);
  const prefix = Math.max(16, Math.min(24, 32 - (spread ? Math.floor(Math.log2(spread)) + 1 : 0)));
  const nodes: Doc["nodes"] = [{ x: 120, y: -260, device: withIp(newDevice("router", "Modem"), "Gi0/0", gateway, prefix) }];
  const links: Link[] = [];
  ips.forEach((ip, i) => {
    const [group, slot] = [Math.floor(i / 7), i % 7];
    const sw = `SW${group + 1}`;
    if (slot === 0) {
      nodes.push({ x: group * 860, y: 0, device: newDevice("switch", sw) });
      links.push(group ? { a: `SW${group}`, aPort: "Fa0/8", b: sw, bPort: "Gi0/1", cable: "cat6" } : { a: "Modem", aPort: "Gi0/0", b: sw, bPort: "Gi0/1", cable: "cat6" });
    }
    const id = i === 0 ? meName : `PC-${ip.split(".").slice(2).join("-")}`;
    nodes.push({ x: group * 860 + (slot % 4) * 200 - 300, y: 200 + Math.floor(slot / 4) * 220, device: withIp(newDevice("pc", id, { gateway }), "eth0", ip, prefix) });
    links.push({ a: id, aPort: "eth0", b: sw, bPort: `Fa0/${slot + 1}`, cable: "cat6" });
  });
  return { version: 2, nodes, links };
}

/** Kablonun iki ucu da açık mı? (Motorun link_up kuralıyla aynı.) */
export function wireUp(byId: Map<string, DeviceNode>, e: Wire) {
  const end = (id: string) => {
    const d = byId.get(id)?.data;
    return !!d && d.powered && !d.ports.find((p) => p.name === portOf(id, e))?.shutdown;
  };
  return e.data.cable !== "console" && end(e.source) && end(e.target);
}

/** Bağlantı hızı: iki port ve kablodan en yavaş olan. */
export const wireMbps = (e: Wire) => Math.min(portMbps(e.data.aPort), portMbps(e.data.bPort), CABLES[e.data.cable]?.mbps ?? 0);
