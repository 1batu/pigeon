// Hazır alıştırmalar: bozuk ya da eksik bir ağ + ulaşılması gereken hedef.
// Başlık ve görev metinleri i18n.ts içinde, alıştırma kimliğiyle eşleşir.
import type { AclRule, Command, Device, Kind, Link } from "./engine";
import { newDevice, withIp, type Doc, type Goal } from "./model";

export type ExerciseId = "firstPing" | "wrongSubnet" | "missingGateway" | "switchLoop" | "staticRoute" | "dhcp" | "vlan" | "portDown" | "nat" | "web" | "interVlan" | "ipv6";
export type Exercise = { id: ExerciseId; doc: Doc; goal: Command };
export type PuzzleId = "mask" | "gateway" | "maintenance" | "newcomer" | "floors" | "branch" | "movedSite" | "noPage" | "twoBranches" | "ring" | "noAddress" | "outage";
/** `min`: ağı onaran en az hamle. `ref`: zor bulmacada bilinen çözümün hamlesi, daha kısası olmadığı kanıtlanmadı. */
export type Puzzle = { id: PuzzleId; doc: Doc; goals: Goal[]; min?: number; ref?: number };

/** Yerler düz bir plana göre yazılır, burada sahnenin perspektifine yatırılır: sağa giden aşağı, arkaya giden sağa kayar. */
export const at = (x: number, y: number, device: Device) => {
  const [right, back] = [(x - 320) * 2.35, (290 - y) * 3.6];
  return { x: Math.round(320 + (right * 0.9406 + back * 0.3075) * 0.28), y: Math.round(290 + (right * 0.2045 - back * 0.6333) * 0.28), device };
};
/** Sahnedeki yeriyle. Uçlar sağa ve aşağı sıralanıp switch sağ üstte durunca kablolar cihazların ardına ve üst yazıya girmez. */
export const put = (x: number, y: number, device: Device) => ({ x, y, device });
export const host = (kind: Kind, id: string, ip: string, gateway: string | null = null) => withIp(newDevice(kind, id, { gateway }), "eth0", ip);
export const pc = (id: string, ip: string, gateway: string | null = null) => host("pc", id, ip, gateway);
export const sw = (id: string, patch: Partial<Device> = {}) => newDevice("switch", id, patch);
/** Router, `ips` sırayla Gi0/0, Gi0/1 portlarına yazılır ("ip/önek"). */
export const router = (id: string, ips: string[], patch: Partial<Device> = {}) =>
  ips.reduce((d, cidr, i) => withIp(d, `Gi0/${i}`, cidr.split("/")[0], Number(cidr.split("/")[1] ?? 24)), newDevice("router", id, patch));
export const link = (a: string, aPort: string, b: string, bPort: string, cable = "cat6"): Link => ({ a, aPort, b, bPort, cable });
const ping = (to: string): Command => ({ type: "ping", from: "PC1", to });
export const ANY = "0.0.0.0/0";
export const rule = (permit: boolean, proto: AclRule["proto"], from: string, to: string, port: number | null = null): AclRule => {
  const [[src, a], [dst, b]] = [from.split("/"), to.split("/")];
  return { permit, proto, src, srcPrefix: Number(a), dst, dstPrefix: Number(b), port };
};
export const port = (d: Device, name: string, patch: Partial<Device["ports"][0]>): Device => ({ ...d, ports: d.ports.map((p) => (p.name === name ? { ...p, ...patch } : p)) });

/** İlk açılışta görülen ağ. Switch sağ üstte durur ki PC'lerin arkasından çıkan üç kablo da hiçbir cihazın ardına girmeden ulaşsın. */
export const defaultDoc: Doc = {
  version: 2,
  nodes: [
    { x: 440, y: 22, device: sw("SW1") },
    { x: 60, y: 98, device: pc("PC1", "10.0.0.1") },
    { x: 240, y: 170, device: pc("PC2", "10.0.0.2") },
    { x: 420, y: 242, device: pc("PC3", "10.0.0.3") },
  ],
  links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("PC3", "eth0", "SW1", "Fa0/3")],
};

export const exercises: Exercise[] = [
  { id: "firstPing", doc: defaultDoc, goal: ping("10.0.0.2") },
  {
    id: "wrongSubnet",
    doc: {
      version: 2,
      nodes: [at(320, 60, sw("SW1")), at(100, 290, pc("PC1", "10.0.0.1")), at(540, 290, pc("PC2", "10.0.1.2"))],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2")],
    },
    goal: ping("10.0.0.2"),
  },
  {
    id: "missingGateway",
    doc: {
      version: 2,
      nodes: [
        at(40, 260, pc("PC1", "10.0.0.1")),
        at(240, 100, sw("SW1")),
        at(460, 100, router("R1", ["10.0.0.254", "10.0.1.254"])),
        at(680, 350, pc("PC2", "10.0.1.2", "10.0.1.254")),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("SW1", "Gi0/1", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
    },
    goal: ping("10.0.1.2"),
  },
  {
    id: "switchLoop",
    doc: {
      version: 2,
      nodes: [
        at(40, 280, pc("PC1", "10.0.0.1")),
        at(220, 90, sw("SW1", { stp: false })),
        at(500, 90, sw("SW2", { stp: false })),
        at(680, 350, pc("PC2", "10.0.0.2")),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("SW1", "Fa0/7", "SW2", "Fa0/7"), link("SW1", "Fa0/8", "SW2", "Fa0/8"), link("SW2", "Fa0/1", "PC2", "eth0")],
    },
    goal: ping("10.0.0.2"),
  },
  {
    id: "staticRoute",
    doc: {
      version: 2,
      nodes: [
        at(20, 280, pc("PC1", "10.0.0.1", "10.0.0.254")),
        at(220, 90, router("R1", ["10.0.0.254", "10.0.1.1/30"])),
        at(500, 90, router("R2", ["10.0.1.2/30", "10.0.2.254"], { routes: [{ net: "10.0.0.0", prefix: 24, via: "10.0.1.1" }] })),
        at(700, 280, pc("PC2", "10.0.2.2", "10.0.2.254")),
      ],
      links: [link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "R2", "Gi0/0"), link("R2", "Gi0/1", "PC2", "eth0")],
    },
    goal: ping("10.0.2.2"),
  },
  {
    id: "dhcp",
    doc: {
      version: 2,
      nodes: [
        at(320, 60, sw("SW1")),
        at(60, 290, newDevice("pc", "PC1", { dhcpClient: true })),
        at(320, 330, newDevice("laptop", "LT1", { dhcpClient: true })),
        at(580, 290, host("server", "SRV1", "10.0.0.10")),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("LT1", "eth0", "SW1", "Fa0/2"), link("SRV1", "eth0", "SW1", "Fa0/3")],
    },
    goal: ping("10.0.0.10"),
  },
  {
    id: "vlan",
    doc: {
      version: 2,
      nodes: [
        at(320, 60, {
          ...sw("SW1"),
          ports: sw("SW1").ports.map((p) => (p.name === "Fa0/1" ? { ...p, vlan: 10 } : p.name === "Fa0/2" ? { ...p, vlan: 20 } : p)),
        }),
        at(100, 290, pc("PC1", "10.0.0.1")),
        at(540, 290, pc("PC2", "10.0.0.2")),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2")],
    },
    goal: ping("10.0.0.2"),
  },
  {
    id: "portDown",
    doc: {
      version: 2,
      nodes: [
        at(60, 270, pc("PC1", "10.0.0.1", "10.0.0.254")),
        at(340, 90, {
          ...router("R1", ["10.0.0.254", "10.0.1.254"]),
          ports: router("R1", ["10.0.0.254", "10.0.1.254"]).ports.map((p) => (p.name === "Gi0/1" ? { ...p, shutdown: true } : p)),
        }),
        at(620, 350, pc("PC2", "10.0.1.2", "10.0.1.254")),
      ],
      links: [link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
    },
    goal: ping("10.0.1.2"),
  },
  {
    id: "nat",
    doc: {
      version: 2,
      nodes: [
        at(60, 270, { ...pc("PC1", "10.0.0.1", "10.0.0.254"), dns: "8.8.8.8" }),
        at(340, 90, router("R1", ["10.0.0.254", "203.0.113.1"], { gateway: "203.0.113.2" })),
        at(620, 270, host("cloud", "NET1", "203.0.113.2", "203.0.113.1")),
      ],
      links: [link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "NET1", "eth0")],
    },
    goal: ping("8.8.8.8"),
  },
  {
    id: "web",
    doc: {
      version: 2,
      nodes: [
        at(320, 60, sw("SW1")),
        at(100, 290, pc("PC1", "10.0.0.1")),
        at(540, 290, { ...host("server", "SRV1", "10.0.0.10"), web: true, dnsRecords: [{ name: "okul.local", ip: "10.0.0.10" }] }),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("SRV1", "eth0", "SW1", "Fa0/2")],
    },
    goal: { type: "web", from: "PC1", host: "okul.local" },
  },
  {
    id: "interVlan",
    doc: {
      version: 2,
      nodes: [
        at(60, 300, pc("PC1", "10.0.10.1", "10.0.10.254")),
        at(620, 300, pc("PC2", "10.0.20.1", "10.0.20.254")),
        at(340, 250, port(port(port(sw("SW1"), "Fa0/1", { vlan: 10 }), "Fa0/2", { vlan: 20 }), "Gi0/1", { trunk: true })),
        at(340, 40, port(newDevice("router", "R1"), "Gi0/0", { subs: [{ vlan: 10, ip: "10.0.10.254", prefix: 24 }] })),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("SW1", "Gi0/1", "R1", "Gi0/0")],
    },
    goal: ping("10.0.20.1"),
  },
  {
    id: "ipv6",
    doc: {
      version: 2,
      nodes: [
        at(60, 270, port(newDevice("pc", "PC1"), "eth0", { ip6: "2001:db8:1::10" })),
        at(340, 90, port(port(newDevice("router", "R1"), "Gi0/0", { ip6: "2001:db8:1::1" }), "Gi0/1", { ip6: "2001:db8:2::1" })),
        at(620, 270, port(newDevice("pc", "PC2", { gateway6: "2001:db8:2::1" }), "eth0", { ip6: "2001:db8:2::10" })),
      ],
      links: [link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
    },
    goal: ping("2001:db8:2::10"),
  },
];

/** Tamir bulmacaları, kolaydan zora. `min` olanlarda tek, `ref` olanlarda birbirinden bağımsız birkaç kök neden vardır, metin bunları söylemez. */
export const puzzles: Puzzle[] = [
  {
    id: "mask",
    min: 1,
    doc: {
      version: 2,
      nodes: [put(440, 22, sw("SW1")), put(60, 98, withIp(newDevice("pc", "PC1"), "eth0", "10.0.0.20", 25)), put(240, 170, pc("PC2", "10.0.0.21")), put(430, 246, host("printer", "PRN1", "10.0.0.150"))],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("PRN1", "eth0", "SW1", "Fa0/3")],
    },
    goals: [ping("10.0.0.150")],
  },
  {
    id: "gateway",
    min: 1,
    doc: {
      version: 2,
      nodes: [
        put(60, 98, pc("PC1", "10.0.0.11", "10.0.0.1")),
        put(240, 170, pc("PC2", "10.0.0.12", "10.0.0.254")),
        put(440, 22, sw("SW1")),
        put(650, 80, router("R1", ["10.0.0.254", "10.0.1.254"])),
        put(600, 300, host("server", "SRV1", "10.0.1.10", "10.0.1.254")),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("SW1", "Gi0/1", "R1", "Gi0/0"), link("R1", "Gi0/1", "SRV1", "eth0")],
    },
    goals: [ping("10.0.1.10")],
  },
  {
    id: "maintenance",
    min: 1,
    doc: {
      version: 2,
      nodes: [put(440, 22, port(sw("SW1"), "Fa0/3", { shutdown: true })), put(60, 98, pc("PC1", "10.0.0.1")), put(240, 170, pc("PC2", "10.0.0.2")), put(430, 246, host("server", "SRV1", "10.0.0.10"))],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("SRV1", "eth0", "SW1", "Fa0/3")],
    },
    goals: [ping("10.0.0.10")],
  },
  {
    id: "newcomer",
    min: 1,
    doc: {
      version: 2,
      nodes: [
        put(540, 0, ["Fa0/1", "Fa0/2", "Fa0/4"].reduce((d, name) => port(d, name, { vlan: 10 }), port(sw("SW1"), "Fa0/3", { vlan: 20 }))),
        put(60, 98, pc("PC1", "10.0.0.1")),
        put(230, 166, pc("PC2", "10.0.0.2")),
        put(400, 234, pc("PC3", "10.0.0.3")),
        put(590, 310, host("server", "SRV1", "10.0.0.10")),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("PC3", "eth0", "SW1", "Fa0/3"), link("SRV1", "eth0", "SW1", "Fa0/4")],
    },
    goals: [{ type: "ping", from: "PC3", to: "10.0.0.10" }],
  },
  {
    id: "movedSite",
    min: 1,
    doc: {
      version: 2,
      nodes: [
        put(440, 22, sw("SW1")),
        put(60, 98, { ...pc("PC1", "10.0.0.1"), dns: "10.0.0.5" }),
        put(240, 180, { ...host("server", "DNS1", "10.0.0.5"), dnsRecords: [{ name: "www.okul.local", ip: "10.0.0.10" }] }),
        put(450, 264, { ...host("server", "WEB1", "10.0.0.20"), web: true }),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("DNS1", "eth0", "SW1", "Fa0/2"), link("WEB1", "eth0", "SW1", "Fa0/3")],
    },
    goals: [{ type: "web", from: "PC1", host: "www.okul.local" }],
  },
  {
    id: "noPage",
    min: 1,
    doc: {
      version: 2,
      nodes: [
        at(60, 270, pc("PC1", "10.0.0.1", "10.0.0.254")),
        at(340, 90, router("R1", ["10.0.0.254", "10.0.1.254"], { acl: [{ permit: false, proto: "tcp", src: "0.0.0.0", srcPrefix: 0, dst: "0.0.0.0", dstPrefix: 0, port: 80 }, { permit: true, proto: "any", src: "0.0.0.0", srcPrefix: 0, dst: "0.0.0.0", dstPrefix: 0 }] })),
        at(620, 290, { ...host("server", "SRV1", "10.0.1.10", "10.0.1.254"), web: true }),
      ],
      links: [link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "SRV1", "eth0")],
    },
    goals: [{ type: "web", from: "PC1", host: "10.0.1.10" }],
  },
  {
    id: "branch",
    min: 1,
    doc: {
      version: 2,
      nodes: [
        at(20, 280, pc("PC1", "10.0.0.1", "10.0.0.254")),
        at(220, 90, router("R1", ["10.0.0.254", "10.0.1.1/30"], { routes: [{ net: "10.0.2.0", prefix: 24, via: "10.0.1.2" }] })),
        at(500, 90, router("R2", ["10.0.1.2/30", "10.0.2.254"])),
        at(700, 280, host("server", "SRV1", "10.0.2.10", "10.0.2.254")),
      ],
      links: [link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "R2", "Gi0/0"), link("R2", "Gi0/1", "SRV1", "eth0")],
    },
    goals: [ping("10.0.2.10")],
  },
  {
    id: "floors",
    min: 2,
    doc: {
      version: 2,
      nodes: [
        put(300, -10, port(port(sw("SW1"), "Fa0/1", { vlan: 10 }), "Fa0/2", { vlan: 20 })),
        put(700, 110, port(port(sw("SW2"), "Fa0/1", { vlan: 10 }), "Fa0/2", { vlan: 20 })),
        put(20, 90, pc("PC1", "10.0.10.1")),
        put(190, 158, pc("PC2", "10.0.20.1")),
        put(400, 242, pc("PC3", "10.0.10.2")),
        put(570, 310, pc("PC4", "10.0.20.2")),
      ],
      links: [link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("SW1", "Gi0/1", "SW2", "Gi0/1"), link("PC3", "eth0", "SW2", "Fa0/1"), link("PC4", "eth0", "SW2", "Fa0/2")],
    },
    goals: [ping("10.0.10.2"), { type: "ping", from: "PC2", to: "10.0.20.2" }],
  },
  {
    id: "twoBranches",
    ref: 3,
    doc: {
      version: 2,
      nodes: [
        at(-190, 330, pc("PC1", "10.1.0.10", "10.1.0.1")),
        at(90, 330, host("server", "FS1", "10.1.0.5", "10.1.0.1")),
        at(-110, 10, sw("SW1")),
        at(140, 10, router("R1", ["10.1.0.1", "172.16.0.1/30"], { ospf: true, aclPorts: ["Gi0/1"], acl: [rule(false, "any", "10.2.0.0/24", "10.1.0.0/24"), rule(true, "any", ANY, ANY)] })),
        at(400, 10, router("R2", ["172.16.0.2/30", "172.16.0.5/30", "10.0.0.1"], { ospf: true })),
        at(350, 330, { ...host("server", "HQ1", "10.0.0.10", "10.0.0.1"), web: true }),
        at(660, 10, router("R3", ["172.16.0.6/29", "10.2.0.1"], { ospf: true })),
        at(920, 10, sw("SW2")),
        at(620, 330, { ...host("server", "SRV2", "10.2.0.10", "10.2.0.254"), web: true }),
        at(900, 330, pc("PC9", "10.2.0.200", "10.2.0.1")),
      ],
      links: [
        link("PC1", "eth0", "SW1", "Fa0/1"),
        link("FS1", "eth0", "SW1", "Fa0/2"),
        link("SW1", "Gi0/1", "R1", "Gi0/0"),
        link("R1", "Gi0/1", "R2", "Gi0/0"),
        link("R2", "Gi0/2", "HQ1", "eth0"),
        link("R2", "Gi0/1", "R3", "Gi0/0"),
        link("R3", "Gi0/1", "SW2", "Gi0/1"),
        link("SRV2", "eth0", "SW2", "Fa0/1"),
        link("PC9", "eth0", "SW2", "Fa0/2"),
      ],
    },
    goals: [{ type: "web", from: "PC1", host: "10.2.0.10" }, { type: "ping", from: "PC9", to: "10.0.0.10" }, { type: "ping", from: "PC9", to: "10.1.0.5", not: true }],
  },
  {
    id: "ring",
    ref: 4,
    doc: {
      version: 2,
      nodes: [
        at(60, -20, port(port(port(sw("SW1"), "Fa0/1", { vlan: 10 }), "Gi0/1", { trunk: true }), "Fa0/7", { trunk: true })),
        at(640, -20, port(port(port(port(sw("SW2"), "Fa0/1", { vlan: 10 }), "Fa0/2", { vlan: 20 }), "Gi0/1", { trunk: true }), "Fa0/8", { vlan: 10 })),
        at(350, 170, port(port(port(port(sw("SW3", { stp: false }), "Fa0/1", { vlan: 20 }), "Fa0/2", { vlan: 20 }), "Fa0/7", { trunk: true, shutdown: true }), "Fa0/8", { trunk: true })),
        at(-160, 260, pc("PC1", "10.0.10.1")),
        at(690, 330, pc("PC2", "10.0.10.2")),
        at(930, 240, pc("PC3", "10.0.10.50")),
        at(110, 420, host("server", "SRV1", "10.0.10.10")),
        at(420, 440, host("printer", "PRN1", "10.0.10.51")),
      ],
      links: [
        link("SW1", "Gi0/1", "SW2", "Gi0/1"),
        link("SW2", "Fa0/8", "SW3", "Fa0/8"),
        link("SW1", "Fa0/7", "SW3", "Fa0/7"),
        link("PC1", "eth0", "SW1", "Fa0/1"),
        link("PC2", "eth0", "SW2", "Fa0/1"),
        link("PC3", "eth0", "SW2", "Fa0/2"),
        link("SRV1", "eth0", "SW3", "Fa0/1"),
        link("PRN1", "eth0", "SW3", "Fa0/2"),
      ],
    },
    goals: [ping("10.0.10.10"), { ...ping("10.0.10.10"), without: "SW2" }, { type: "ping", from: "PC2", to: "10.0.10.10", without: "SW1" }, { ...ping("10.0.10.2"), without: "SW3" }, { type: "ping", from: "PC3", to: "10.0.10.51" }, { type: "ping", from: "PC3", to: "10.0.10.10", not: true }],
  },
  {
    id: "noAddress",
    ref: 4,
    doc: {
      version: 2,
      nodes: [
        at(700, 260, { ...host("server", "SRV1", "10.0.30.5", "10.0.30.254"), web: true, dnsRecords: [{ name: "www.okul.local", ip: "10.0.30.5" }], dhcpPool: { start: "10.0.20.100", end: "10.0.20.150" } }),
        at(430, 20, ["Gi0/2", "Gi0/8"].reduce((d, name) => port(d, name, { vlan: 10 }), port(newDevice("l3switch", "SW1", {
          ipRouting: true,
          svis: [{ vlan: 10, ip: "10.0.10.1", prefix: 24 }, { vlan: 20, ip: "10.0.20.1", prefix: 24 }, { vlan: 30, ip: "10.0.30.1", prefix: 24 }],
          acl: [rule(false, "any", "10.0.20.0/24", "10.0.10.0/24"), rule(true, "any", ANY, ANY)],
        }), "Gi0/1", { vlan: 30 }))),
        at(420, 300, host("printer", "PRN1", "10.0.10.20", "10.0.10.1")),
        at(-60, 20, port(port(port(port(sw("SW2"), "Gi0/1", { vlan: 10 }), "Fa0/1", { vlan: 10 }), "Fa0/2", { vlan: 20 }), "Fa0/3", { vlan: 20 })),
        at(-330, 300, pc("PC1", "10.0.10.11", "10.0.10.1")),
        at(-90, 300, newDevice("pc", "PC2", { dhcpClient: true })),
        at(150, 300, newDevice("pc", "PC3", { dhcpClient: true })),
      ],
      links: [
        link("SRV1", "eth0", "SW1", "Gi0/1"),
        link("PRN1", "eth0", "SW1", "Gi0/2"),
        link("SW2", "Gi0/1", "SW1", "Gi0/8"),
        link("PC1", "eth0", "SW2", "Fa0/1"),
        link("PC2", "eth0", "SW2", "Fa0/2"),
        link("PC3", "eth0", "SW2", "Fa0/3"),
      ],
    },
    goals: [{ type: "web", from: "PC2", host: "www.okul.local" }, { type: "web", from: "PC3", host: "www.okul.local" }, ping("10.0.10.20"), { type: "ping", from: "PC2", to: "10.0.10.20", not: true }],
  },
  {
    id: "outage",
    ref: 4,
    doc: {
      version: 2,
      nodes: [
        at(-120, 300, newDevice("pc", "PC1", { dhcpClient: true })),
        at(70, 300, newDevice("pc", "PC2", { dhcpClient: true })),
        at(260, 310, { ...host("server", "SRV1", "192.168.1.5", "192.168.1.254"), dns: "203.0.113.35", web: true, dhcpPool: { start: "192.168.1.100", end: "192.168.1.150" } }),
        at(60, 50, sw("SW1")),
        at(320, 50, withIp(withIp(newDevice("firewall", "FW1", { natOutside: "Gi0/0", aclPorts: ["Gi0/0"], acl: [rule(true, "tcp", "192.168.1.0/24", ANY, 80), rule(true, "tcp", "192.168.1.0/24", ANY, 53)] }), "Gi0/0", "192.168.1.1"), "Gi0/1", "203.0.113.2")),
        at(660, 50, sw("SW2")),
        at(500, 310, { ...host("server", "NS1", "203.0.113.53", "203.0.113.2"), dnsRecords: [{ name: "www.haber.com", ip: "203.0.113.80" }] }),
        at(710, 310, { ...host("server", "WEB1", "203.0.113.80", "203.0.113.2"), web: true }),
        at(960, 300, pc("PC9", "203.0.113.66", "203.0.113.2")),
      ],
      links: [
        link("PC1", "eth0", "SW1", "Fa0/1"),
        link("PC2", "eth0", "SW1", "Fa0/2"),
        link("SRV1", "eth0", "SW1", "Fa0/3"),
        link("SW1", "Gi0/1", "FW1", "Gi0/0"),
        link("FW1", "Gi0/1", "SW2", "Gi0/1"),
        link("NS1", "eth0", "SW2", "Fa0/1"),
        link("WEB1", "eth0", "SW2", "Fa0/2"),
        link("PC9", "eth0", "SW2", "Fa0/3"),
      ],
    },
    goals: [{ type: "web", from: "PC1", host: "www.haber.com" }, { type: "web", from: "PC2", host: "192.168.1.5" }, { type: "web", from: "PC9", host: "192.168.1.5", not: true }, { type: "ping", from: "PC1", to: "203.0.113.80", not: true }],
  },
];
