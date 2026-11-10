// Hazır alıştırmalar: bozuk ya da eksik bir ağ + ulaşılması gereken hedef.
// Başlık ve görev metinleri i18n.ts içinde, alıştırma kimliğiyle eşleşir.
import type { Command, Device, Kind, Link } from "./engine";
import { newDevice, withIp, type Doc } from "./model";

export type ExerciseId = "firstPing" | "wrongSubnet" | "missingGateway" | "switchLoop" | "staticRoute" | "dhcp" | "vlan" | "portDown" | "nat" | "web" | "interVlan" | "ipv6";
export type Exercise = { id: ExerciseId; doc: Doc; goal: Command };

const at = (x: number, y: number, device: Device) => ({ x, y, device });
const host = (kind: Kind, id: string, ip: string, gateway: string | null = null) => withIp(newDevice(kind, id, { gateway }), "eth0", ip);
const pc = (id: string, ip: string, gateway: string | null = null) => host("pc", id, ip, gateway);
const sw = (id: string, patch: Partial<Device> = {}) => newDevice("switch", id, patch);
/** Router; `ips` sırayla Gi0/0, Gi0/1 portlarına yazılır ("ip/önek"). */
const router = (id: string, ips: string[], patch: Partial<Device> = {}) =>
  ips.reduce((d, cidr, i) => withIp(d, `Gi0/${i}`, cidr.split("/")[0], Number(cidr.split("/")[1] ?? 24)), newDevice("router", id, patch));
const link = (a: string, aPort: string, b: string, bPort: string, cable = "cat6"): Link => ({ a, aPort, b, bPort, cable });
const ping = (to: string): Command => ({ type: "ping", from: "PC1", to });
const port = (d: Device, name: string, patch: Partial<Device["ports"][0]>): Device => ({ ...d, ports: d.ports.map((p) => (p.name === name ? { ...p, ...patch } : p)) });

export const defaultDoc: Doc = {
  version: 2,
  nodes: [at(320, 60, sw("SW1")), at(60, 290, pc("PC1", "10.0.0.1")), at(320, 330, pc("PC2", "10.0.0.2")), at(580, 290, pc("PC3", "10.0.0.3"))],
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
        at(680, 260, pc("PC2", "10.0.1.2", "10.0.1.254")),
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
        at(680, 280, pc("PC2", "10.0.0.2")),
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
        at(620, 270, pc("PC2", "10.0.1.2", "10.0.1.254")),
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
