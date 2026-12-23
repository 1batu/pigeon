// Rust motorunun (WASM) TS tarafı. Tipler engine/src/lib.rs ile birebir aynı tutulmalı.
import init, { complete as wasmComplete, console as wasmConsole, export_pcap, simulate as wasmSimulate } from "../engine-pkg/engine.js";

export type Kind = "pc" | "laptop" | "server" | "cloud" | "router" | "switch" | "ap" | "hub" | "modem" | "phone" | "tablet" | "printer" | "mesh" | "powerline" | "repeater" | "bridge" | "l3switch" | "homerouter" | "firewall" | "wlc" | "lap" | "ipphone";
export type SubIf = { vlan: number; ip: string; prefix: number };
export type Port = { name: string; ip?: string | null; prefix: number; shutdown: boolean; vlan: number; trunk: boolean; subs?: SubIf[]; secondary?: { ip: string; prefix: number }[]; routed?: boolean; cost: number; ip6?: string | null; prefix6: number };
export type Wifi = { ssid: string; key: string };
export type DnsRecord = { name: string; ip: string };
export type AclRule = { permit: boolean; proto: "any" | "icmp" | "tcp" | "udp"; src: string; srcPrefix: number; dst: string; dstPrefix: number; port?: number | null };
export type Route = { net: string; prefix: number; via: string };
export type DhcpPool = { start: string; end: string };
export type Device = {
  id: string;
  kind: Kind;
  powered: boolean;
  ports: Port[];
  gateway?: string | null;
  routes: Route[];
  dhcpClient: boolean;
  dhcpPool?: DhcpPool | null;
  stp: boolean;
  dns?: string | null;
  dnsRecords: DnsRecord[];
  web: boolean;
  natOutside?: string | null;
  acl: AclRule[];
  rip: boolean;
  ospf: boolean;
  ftp: boolean;
  mail: boolean;
  ntp?: boolean;
  tftp?: boolean;
  /** Çağrı yöneticisi (sunucu) ve IP telefonun numarası / yöneticisinin adresi. */
  telephony?: boolean;
  number?: string | null;
  callManager?: string | null;
  /** VLAN arayüzleri (çok katmanlı switch, ev router'ı). */
  svis?: SubIf[];
  ipRouting?: boolean;
  dhcpRelay?: string | null;
  aclPorts: string[];
  gateway6?: string | null;
  routes6: Route[];
  ip6Auto: boolean;
  wifi?: Wifi | null;
};
export type Link = { a: string; aPort: string; b: string; bPort: string; cable: string };
export type Topology = { devices: Device[]; links: Link[] };
export type Command =
  | { type: "ping" | "trace"; from: string; to: string }
  | { type: "dns"; from: string; name: string }
  | { type: "web"; from: string; host: string; service?: Service }
  | { type: "call"; from: string; number: string };
export type Service = "web" | "ftp" | "mail" | "ntp" | "tftp";

export type App =
  | { type: "dnsQuery"; name: string }
  | { type: "dnsAnswer"; name: string; ip: string | null }
  | { type: "syn" | "synAck" | "rst" | "httpOk" }
  | { type: "httpGet"; host: string }
  | { type: "hello" | "ready"; service: Service }
  | { type: "sip"; op: "register" | "registered" | "invite" | "ok" | "notFound"; number: string; caller: string | null };
export type Body =
  | { type: "echoRequest" | "echoReply"; seq: number }
  | { type: "timeExceeded" }
  | { type: "udp" | "tcp"; sport: number; dport: number; app: App };
export type Payload =
  | { type: "arpRequest"; senderIp: string; targetIp: string }
  | { type: "arpReply"; senderIp: string; targetIp: string }
  | { type: "ip"; src: string; dst: string; ttl: number; body: Body }
  | { type: "dhcp"; op: "discover" | "offer" | "request" | "ack"; client: string; ip: string | null; prefix: number; gateway: string | null; dns: string | null; server: string | null; relay: string | null }
  | { type: "ndSolicit"; sender: string; target: string }
  | { type: "ndAdvert"; sender: string; target: string }
  | { type: "routerAdvert"; prefix: string; prefixLen: number; router: string }
  | { type: "bpdu"; root: string }
  | { type: "routeUpdate"; proto: "rip" | "ospf"; routes: number }
  | { type: "capwap"; join: boolean };

export type Frame = { src: string; dst: string; vlan?: number; payload: Payload };
export type DropReason =
  | "notForMe"
  | "samePort"
  | "noIp"
  | "noRoute"
  | "ttlExpired"
  | "transmitLimit"
  | "linkDown"
  | "poweredOff"
  | "vlanMismatch"
  | "poolEmpty"
  | "aclDenied"
  | "privateSource"
  | "noDns"
  | "portClosed"
  | "firewall";

export type Transmit = { type: "transmit"; t: number; link: number; from: string; to: string; frame: Frame };
export type SimEvent =
  | Transmit
  | { type: "macLearned"; t: number; device: string; mac: string; port: string; vlan: number }
  | { type: "arpCached"; t: number; device: string; ip: string; mac: string }
  | { type: "forwarded"; t: number; device: string; dst: string; ttl: number }
  | { type: "dropped"; t: number; device: string; reason: DropReason }
  | { type: "pingSucceeded"; t: number; device: string; from: string }
  | { type: "pingFailed"; t: number; device: string; to: string }
  | { type: "dhcpBound"; t: number; device: string; ip: string; prefix: number; gateway: string | null; dns: string | null }
  | { type: "routeLearned"; t: number; device: string; proto: "rip" | "ospf"; net: string; prefix: number; via: string; metric: number }
  | { type: "natTranslated"; t: number; device: string; from: string; to: string }
  | { type: "slaac"; t: number; device: string; ip: string; prefix: number; gateway: string }
  | { type: "dnsResolved"; t: number; device: string; name: string; ip: string | null }
  | { type: "webDone"; t: number; device: string; host: string; service: Service; ok: boolean }
  | { type: "stpRoot"; t: number; device: string }
  | { type: "stpBlocked"; t: number; device: string; port: string }
  | { type: "apJoined"; t: number; device: string; controller: string | null }
  | { type: "phoneRegistered"; t: number; device: string; number: string; ok: boolean }
  | { type: "callDone"; t: number; device: string; number: string; ok: boolean }
  | { type: "traceHop"; t: number; device: string; hop: number; from: string | null }
  | { type: "traceDone"; t: number; device: string; reached: boolean };

export type Mode = "user" | "priv" | "config" | "if" | "vlan";
export type Session = { mode: Mode; port?: string | null; lang?: string };
export type Reply = { output: string[]; session: Session; prompt: string; device: Device | null; run: Command | null };

const ready = init();

/** Önce açılış (STP, DHCP), sonra komutlar sırayla, tablolar komutlar arasında korunur. */
export async function simulate(topology: Topology, commands: Command[]): Promise<SimEvent[]> {
  await ready;
  return JSON.parse(wasmSimulate(JSON.stringify(topology), JSON.stringify(commands)));
}

/** Bir kablodan geçen kareleri Wireshark dosyasına çevirir. `link`: kablonun belgedeki sırası. */
export async function pcap(events: SimEvent[], link: number) {
  await ready;
  return new Blob([new Uint8Array(export_pcap(JSON.stringify(events), link))], { type: "application/vnd.tcpdump.pcap" });
}

/** Cihaz konsoluna bir satır yazar. */
export async function consoleExec(topology: Topology, commands: Command[], device: string, session: Session, line: string): Promise<Reply> {
  await ready;
  return JSON.parse(wasmConsole(JSON.stringify(topology), JSON.stringify(commands), device, JSON.stringify(session), line));
}

/** Tab tamamlama, motor hazır olduktan sonra çağrılır (konsol açıkken hazırdır). */
export const complete = (kind: Kind, mode: Mode, line: string): string => wasmComplete(JSON.stringify(kind), JSON.stringify(mode), line);
