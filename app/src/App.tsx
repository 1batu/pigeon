import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ConnectionMode,
  ViewportPortal,
  NodeResizer,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type FitViewOptions,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { simulate, type Command, type Device, type Kind, type SimEvent, type Transmit } from "./engine";
import { defaultDoc, exercises, type Exercise } from "./exercises";
import { ActivityEditor } from "./Activity";
import { CollabCard, type CollabState } from "./Collab";
import { collab, desktop, onCollab, openFile, saveFile, scanLan, setZoom } from "./files";
import { chip, strings, type Lang } from "./i18n";
import { CablePicker } from "./CablePicker";
import { Console } from "./Console";
import { Inspector } from "./Inspector";
import { Physical } from "./Physical";
import { fromDoc, goalTarget, goalText, keyOf, lanDoc, hasConsole, isHost, isRouter, NewerFile, newDevice, toDoc, toTopology, wireUp, withIp, type Activity, type Area, type DeviceNode, type Loaded, type Wire, type WireData } from "./model";
import { Timeline } from "./Timeline";
import { WireEdge, type WireView } from "./Wire";
import pc from "./assets/pc.png";
import laptop from "./assets/laptop.png";
import server from "./assets/server.png";
import cloud from "./assets/cloud.png";
import router from "./assets/router.png";
import switchImg from "./assets/switch.png";
import ap from "./assets/ap.png";
import hub from "./assets/hub.png";
import modem from "./assets/modem.png";
import phone from "./assets/phone.png";
import tablet from "./assets/tablet.png";
import printer from "./assets/printer.png";
import mesh from "./assets/mesh.png";
import powerline from "./assets/powerline.png";
import repeater from "./assets/repeater.png";
import bridge from "./assets/bridge.png";
import l3switch from "./assets/l3switch.png";
import homerouter from "./assets/homerouter.png";
import firewall from "./assets/firewall.png";
import wlc from "./assets/wlc.png";
import lap from "./assets/lap.png";
import ipphone from "./assets/ipphone.png";

const images: Record<Kind, string> = { pc, laptop, server, cloud, router, switch: switchImg, ap, hub, modem, phone, tablet, printer, mesh, powerline, repeater, bridge, l3switch, homerouter, firewall, wlc, lap, ipphone };
const prefixes: Record<Kind, string> = {
  pc: "PC", laptop: "LT", server: "SRV", cloud: "NET", router: "R", switch: "SW", ap: "AP", hub: "HUB", modem: "MDM",
  phone: "TEL", tablet: "TAB", printer: "YZC", mesh: "MESH", powerline: "PLC", repeater: "REP", bridge: "BR",
  l3switch: "MLS", homerouter: "WR", firewall: "FW", wlc: "WLC", lap: "LAP", ipphone: "IPT",
};
const KINDS = Object.keys(images) as Kind[];
/** Araç çubuğunda doğrudan duran cihazlar; gerisi "Diğer cihazlar" kutusundadır. */
const MAIN = 9;
// Animasyonda bir tik (kabloda bir atlama) kaç ms sürsün.
const TICK_MS = 900;
// Tuval tam ekran, paneller üstünde yüzer; sığdırırken panellerin kapladığı alan boş bırakılır.
const fit = (): FitViewOptions => ({
  padding: {
    // Üst çubuklar alt satıra indiyse tuval onların altından başlar.
    top: `${(parseInt(getComputedStyle(document.documentElement).getPropertyValue("--top")) || 70) + 20}px`,
    right: `${Math.round(Math.min(370, window.innerWidth * 0.29))}px`,
    bottom: `${Math.round(Math.min(270, window.innerHeight * 0.34))}px`,
    left: "50px",
  },
  maxZoom: 1.15,
});

// Tarayıcı depolaması kapalı olabilir (gizli pencere); uygulama onsuz da çalışmalı.
const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

function initialDoc() {
  try {
    return fromDoc(JSON.parse(stored("pigeon.doc") ?? ""));
  } catch {
    return fromDoc(defaultDoc);
  }
}

/** DHCP'den alınan adresler (cihaz adı → "ip/önek"); cihaz etiketinde gösterilir. */
const Leases = createContext(new Map<string, string>());

function DeviceView({ id, data, selected }: NodeProps<DeviceNode>) {
  const lease = useContext(Leases).get(id);
  // Güç açılınca kısa bir "açılıyor" animasyonu (yalnızca görsel; simülasyonu bekletmez).
  const [booting, setBooting] = useState(false);
  const wasOn = useRef(data.powered);
  useEffect(() => {
    const turnedOn = data.powered && !wasOn.current;
    wasOn.current = data.powered;
    if (!turnedOn) return;
    setBooting(true);
    const timer = setTimeout(() => setBooting(false), 1600);
    return () => clearTimeout(timer);
  }, [data.powered]);
  const fixed = data.ports.find((p) => p.ip);
  const fixed6 = data.ports.find((p) => p.ip6);
  // IPv4 adresi yoksa IPv6 adresi (elle yazılan ya da otomatik üretilen) gösterilir.
  const v6 = data.ip6Auto ? (lease ?? "SLAAC") : fixed6 ? `${fixed6.ip6}/${fixed6.prefix6}` : "—";
  const address = !isHost(data.kind) ? null : data.dhcpClient ? (lease ?? "DHCP") : fixed ? `${fixed.ip}/${fixed.prefix}` : v6;
  return (
    <div className={`device ${selected ? "selected" : ""} ${data.powered ? "" : "off"} ${booting ? "booting" : ""}`}>
      <img src={images[data.kind]} alt="" draggable={false} />
      <div className="device-name">{id}</div>
      {address && !isRouter(data.kind) && <div className="device-ip">{address}</div>}
      {/* Tek tutamaç ortada: kablolar merkezden merkeze çizilir. */}
      <Handle type="source" position={Position.Top} className="center-handle" />
    </div>
  );
}
/** Tuvale çizilmiş oda: adından tutulup taşınır, köşelerinden boyutlanır; gövdesi tıklamayı alttaki kablolara bırakır. */
type RoomNode = Node<{ name: string }, "room">;
const ROOM = "room:";
const RenameRoom = createContext((_old: string, _next: string) => {});
function RoomView({ data, selected }: NodeProps<RoomNode>) {
  const rename = useContext(RenameRoom);
  const [editing, setEditing] = useState(false);
  return (
    <div className={`room-area ${selected ? "selected" : ""}`}>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={120} />
      {editing ? (
        <input
          className="room-label nodrag"
          autoFocus
          defaultValue={data.name}
          onBlur={(e) => {
            rename(data.name, e.target.value.trim());
            setEditing(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      ) : (
        <span className="room-label" onDoubleClick={() => setEditing(true)}>
          {data.name}
        </span>
      )}
    </div>
  );
}
const nodeTypes = { device: DeviceView, room: RoomView };
const edgeTypes = { wire: WireEdge };

function center(n: DeviceNode) {
  // Kablo, görselin ortasındaki tutamaca bağlanır; paket de aynı noktadan yürür.
  return { x: n.position.x + (n.measured?.width ?? 0) / 2, y: n.position.y + 42 };
}

function nextId(nodes: DeviceNode[], prefix: string) {
  const used = nodes.flatMap((n) => (n.id.startsWith(prefix) && /^\d+$/.test(n.id.slice(prefix.length)) ? [Number(n.id.slice(prefix.length))] : []));
  return `${prefix}${Math.max(0, ...used) + 1}`;
}

export default function App() {
  const initial = useMemo(initialDoc, []);
  const [nodes, setNodes, onNodesChange] = useNodesState<DeviceNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Wire>(initial.edges);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const [lang, setLang] = useState<Lang>(() => (stored("pigeon.lang") as Lang) ?? (navigator.language.startsWith("tr") ? "tr" : "en"));
  const s = strings[lang];

  const [selected, setSelected] = useState<string | null>(null);
  const [physical, setPhysical] = useState(false);
  const [more, setMore] = useState(false);
  // Üst çubuklar dar pencerede ya da büyük yazıda alt satıra iner; paneller onların bittiği yerden başlar.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = top.current!;
    const fit = () => document.documentElement.style.setProperty("--top", `${el.offsetHeight + 28}px`);
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const [places, setPlaces] = useState(initial.places);
  const [rooms, setRooms] = useState(initial.rooms);
  const [areas, setAreas] = useState(initial.areas);
  const [areaSel, setAreaSel] = useState<string | null>(null);
  const [consoleOf, setConsoleOf] = useState<string | null>(null);
  const [cabling, setCabling] = useState<{ a: string; b: string } | null>(null);
  const [chosenFrom, setFrom] = useState("PC1");
  const [to, setTo] = useState("10.0.0.2");
  const [history, setHistory] = useState<Command[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  /** Açılış olaylarının (STP, DHCP) bittiği an; komutlar bundan sonra başlar. */
  const [bootEnd, setBootEnd] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exercise, setExercise] = useState<Exercise | null>(null);
  /** Eğitmenin dosyaya koyduğu görev; hazır alıştırma seçiliyken o gösterilir. */
  const [activity, setActivity] = useState<Activity | null>(initial.activity);
  const [editing, setEditing] = useState(false);
  /** Etkinlik uygulamanın dışında (metin düzenleyiciyle) değiştirilmiş. */
  const [tampered, setTampered] = useState(initial.tampered);
  const [sharing, setSharing] = useState(false);
  const [session, setSession] = useState<CollabState>({ status: "off", addr: "", peers: 0 });
  const [collabError, setCollabError] = useState<string | null>(null);
  /** Son kontrolün sonucu: hedef başına geçti / kaldı. */
  const [results, setResults] = useState<boolean[] | null>(null);
  const [zoom, setZoomLevel] = useState(() => Number(stored("pigeon.zoom")) || 1);
  const task = exercise ? { title: s.exercise[exercise.id].title, text: s.exercise[exercise.id].task, goals: [exercise.goal] } : activity;

  // Seçili kaynak silinmiş ya da hiç seçilmemişse listedeki ilk cihaz kaynak olur (açılır liste de onu gösterir).
  const from = nodes.some((n) => n.id === chosenFrom && isHost(n.data.kind)) ? chosenFrom : (nodes.find((n) => isHost(n.data.kind))?.id ?? "");
  const topology = useMemo(() => toTopology(nodes, edges), [nodes, edges]);
  const topoKey = JSON.stringify(topology);
  const endT = events.length ? events[events.length - 1].t + 1 : 0;
  // Hızlı ardışık değişikliklerde yalnızca son simülasyonun sonucu kullanılır.
  const generation = useRef(0);
  // Bir alanı düzenleyip hemen düğmeye basınca alanın kaydı (blur) ile tıklama aynı anda gelir;
  // komutlar en güncel topolojiyle çalışsın diye ref'ten okunur ve bir tur beklenir.
  const latest = useRef(topology);
  latest.current = topology;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  /** Komut listesini baştan çalıştırır; `startAt` verilirse o andan oynatır, verilmezse sona konumlanır. */
  const run = async (commands: Command[], startAt?: number) => {
    const mine = ++generation.current;
    try {
      const ev = await simulate(latest.current, commands);
      if (mine !== generation.current) return null;
      const end = ev.length ? ev[ev.length - 1].t + 1 : 0;
      setError(null);
      setHistory(commands);
      setEvents(ev);
      setPicked(null);
      if (!commands.length) setBootEnd(end);
      setNow(startAt ?? end);
      setPlaying(startAt !== undefined);
      return ev;
    } catch (e) {
      if (mine !== generation.current) return null;
      setError(e instanceof Error ? e.message : String(e));
      setEvents([]);
      setHistory([]);
      setPlaying(false);
      return null;
    }
  };

  // Topoloji değişince ağ yeniden açılır: tablolar sıfırlanır, STP ve DHCP baştan çalışır.
  // (Sürükleme topolojiyi değiştirmez.)
  const boot = () => {
    setResults(null);
    run([]);
  };
  useEffect(boot, [topoKey]);

  const docKey = useMemo(() => keyOf({ nodes, edges, places, rooms, activity, areas, tampered }), [nodes, edges, places, rooms, activity, areas, tampered]);
  useEffect(() => store("pigeon.doc", docKey), [docKey]);
  useEffect(() => {
    store("pigeon.zoom", String(zoom));
    setZoom(zoom).catch(() => {});
  }, [zoom]);
  const zoomBy = (d: number) => setZoomLevel((z) => (d ? Math.min(2, Math.max(0.7, Math.round((z + d) * 10) / 10)) : 1));

  // Geri al / yinele: belgenin anlık görüntüleri saklanır. Sürükleme gibi ardışık değişiklikler tek adım sayılır.
  const hist = useRef({ past: [] as string[], future: [] as string[], current: docKey, skip: false });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const record = (key: string) => {
    const h = hist.current;
    if (key === h.current) return;
    h.past = [...h.past.slice(-99), h.current];
    h.current = key;
    h.future = [];
    redraw();
  };
  useEffect(() => {
    const h = hist.current;
    // Geri alma ile gelen değişiklik yeni bir adım değildir.
    if (h.skip) {
      h.skip = false;
      h.current = docKey;
      return;
    }
    const timer = setTimeout(() => record(docKey), 400);
    return () => clearTimeout(timer);
  }, [docKey]);
  const apply = (next: Loaded) => {
    setNodes(next.nodes);
    setEdges(next.edges);
    setPlaces(next.places);
    setRooms(next.rooms);
    setAreas(next.areas);
    setActivity(next.activity);
    setTampered(next.tampered);
  };

  // Çizilmiş odalar: tuvalde düğüm olarak görünür ama cihaz listesine karışmaz.
  const live = useRef({ nodes, areas, places });
  live.current = { nodes, areas, places };
  const roomNodes = useMemo(
    () =>
      Object.entries(areas).map(
        ([name, a]): RoomNode => ({
          id: ROOM + name,
          type: "room",
          position: { x: a.x, y: a.y },
          width: a.w,
          height: a.h,
          zIndex: -1,
          selected: areaSel === name,
          dragHandle: ".room-label",
          style: { pointerEvents: "none" },
          data: { name },
        }),
      ),
    [areas, areaSel],
  );
  /** Cihazları, ortalarının düştüğü odaya yerleştirir; çizili bir odadan çıkan cihaz ana odaya döner. */
  const assign = () =>
    setTimeout(() => {
      const { nodes, areas } = live.current;
      setPlaces((p) => {
        const next = { ...p };
        for (const n of nodes) {
          const c = center(n);
          const hit = Object.entries(areas).find(([, a]) => c.x >= a.x && c.x <= a.x + a.w && c.y >= a.y && c.y <= a.y + a.h)?.[0];
          if (hit) next[n.id] = hit;
          else if (next[n.id] in areas) delete next[n.id];
        }
        return JSON.stringify(next) === JSON.stringify(p) ? p : next;
      });
    });
  const setArea = (name: string, patch: Partial<Area>) => {
    const a = live.current.areas[name];
    if (!a) return;
    live.current.areas = { ...live.current.areas, [name]: { ...a, ...patch } };
    setAreas(live.current.areas);
  };
  const removeRoom = (name: string) => {
    setAreas(({ [name]: _, ...rest }) => rest);
    setRooms((rs) => rs.filter((r) => r !== name));
    setPlaces((p) => Object.fromEntries(Object.entries(p).filter(([, room]) => room !== name)));
  };
  const renameRoom = (old: string, next: string) => {
    if (!next || next === old || rooms.includes(next)) return;
    const swap = (x: string) => (x === old ? next : x);
    setRooms((rs) => rs.map(swap));
    setPlaces((p) => Object.fromEntries(Object.entries(p).map(([id, room]) => [id, swap(room)])));
    setAreas((a) => Object.fromEntries(Object.entries(a).map(([name, box]) => [swap(name), box])));
    setAreaSel((cur) => cur && swap(cur));
  };
  const drawRoom = () => {
    let n = 1;
    while (rooms.includes(`${s.room} ${n}`)) n++;
    const at = screenToFlowPosition({ x: window.innerWidth / 2 - 330, y: window.innerHeight / 2 - 250 });
    setRooms((rs) => [...rs, `${s.room} ${n}`]);
    setAreas((a) => ({ ...a, [`${s.room} ${n}`]: { x: Math.round(at.x), y: Math.round(at.y), w: 320, h: 240 } }));
    assign();
  };
  const onChanges = (changes: NodeChange<DeviceNode | RoomNode>[]) => {
    const isRoom = (c: NodeChange<DeviceNode | RoomNode>) => "id" in c && c.id.startsWith(ROOM);
    onNodesChange(changes.filter((c) => !isRoom(c)) as NodeChange<DeviceNode>[]);
    // Boyutlandırırken oda konumu da değişebilir; o sırada içindeki cihazlar yerinde kalır.
    const resizing = changes.some((c) => c.type === "dimensions" && c.resizing !== undefined);
    for (const c of changes.filter(isRoom)) {
      if (!("id" in c)) continue;
      const name = c.id.slice(ROOM.length);
      if (c.type === "select") setAreaSel((cur) => (c.selected ? name : cur === name ? null : cur));
      if (c.type === "remove") removeRoom(name);
      if (c.type === "dimensions" && c.dimensions && c.resizing !== undefined) {
        setArea(name, { w: Math.round(c.dimensions.width), h: Math.round(c.dimensions.height) });
        if (!c.resizing) assign();
      }
      if (c.type === "position" && c.position) {
        const a = live.current.areas[name];
        const [dx, dy] = [Math.round(c.position.x) - (a?.x ?? 0), Math.round(c.position.y) - (a?.y ?? 0)];
        setArea(name, { x: Math.round(c.position.x), y: Math.round(c.position.y) });
        // Oda taşınınca içindeki cihazlar da onunla gider.
        const inside = live.current.places;
        if (!resizing && a) setNodes((ns) => ns.map((n) => (inside[n.id] === name ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n)));
      }
    }
  };

  const rename = (old: string, id: string) => {
    if (!/^[^\s:]{1,20}$/.test(id) || byId.has(id)) return setError(s.badName);
    const swap = (x: string) => (x === old ? id : x);
    setNodes((ns) => ns.map((n) => (n.id === old ? { ...n, id, data: { ...n.data, id } } : n)));
    setEdges((es) => es.map((e) => ({ ...e, source: swap(e.source), target: swap(e.target) })));
    setPlaces((p) => Object.fromEntries(Object.entries(p).map(([k, room]) => [swap(k), room])));
    setActivity((a) => a && { ...a, goals: a.goals.map((g) => ({ ...g, from: swap(g.from) })) });
    setFrom(swap);
    setSelected((cur) => cur && swap(cur));
    setConsoleOf((cur) => cur && swap(cur));
    setError(null);
  };

  // Birlikte çalışma: belge değişince karşıya gider, karşıdan gelen belge dosya açar gibi doğrulanıp uygulanır.
  /** Karşıdan gelen son belge; aynısını geri göndermemek için. */
  const remote = useRef("");
  const onRemote = useRef((_kind: string, _payload: string) => {});
  onRemote.current = (kind, payload) => {
    if (kind === "peers") setSession((c) => ({ ...c, peers: Number(payload) }));
    if (kind === "closed") {
      setSession({ status: "off", addr: "", peers: 0 });
      setCollabError(s.collabClosed);
    }
    if (kind !== "doc") return;
    try {
      const next = fromDoc(JSON.parse(payload));
      remote.current = keyOf(next);
      if (remote.current !== docKey) apply(next);
    } catch {
      // Bozuk belge yok sayılır.
    }
  };
  useEffect(() => {
    if (!desktop) return;
    const stop = onCollab((kind, payload) => onRemote.current(kind, payload));
    return () => void stop.then((off) => off());
  }, []);
  useEffect(() => {
    if (session.status === "off" || docKey === remote.current) return;
    const timer = setTimeout(() => collab("send", docKey).catch(() => {}), 150);
    return () => clearTimeout(timer);
  }, [docKey, session.status]);
  const share = async (join?: string) => {
    setCollabError(null);
    try {
      // Katılan, oturumdaki belgeyi alana kadar kendi belgesini göndermez.
      remote.current = join ? docKey : "";
      const addr = (await collab(join ? "join" : "host", join)) ?? join!.trim();
      setSession({ status: join ? "joined" : "host", addr, peers: 0 });
    } catch {
      setCollabError(s.collabFailed);
    }
  };
  const unshare = () => {
    collab("stop").catch(() => {});
    setSession({ status: "off", addr: "", peers: 0 });
  };
  const step = (back: boolean) => {
    const h = hist.current;
    record(docKey); // bekleyen son değişikliği önce kaydet
    const [from, to] = back ? [h.past, h.future] : [h.future, h.past];
    const target = from.pop();
    if (!target) return;
    to.push(h.current);
    const next = fromDoc(JSON.parse(target));
    // Yükleme alanları varsayılanla tamamlar; karşılaştırma tamamlanmış hâliyle yapılır.
    h.current = keyOf(next);
    h.skip = h.current !== docKey;
    apply(next);
    redraw();
  };
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    const k = e.key.toLowerCase();
    if (!(e.metaKey || e.ctrlKey)) return;
    if (desktop && ["=", "+", "-", "0"].includes(k)) {
      e.preventDefault();
      zoomBy(k === "0" ? 0 : k === "-" ? -0.1 : 0.1);
    }
    // Yazı alanında tarayıcının kendi geri alması çalışır.
    if ((k !== "z" && k !== "y") || (e.target as HTMLElement).closest("input, textarea, select")) return;
    e.preventDefault();
    step(k === "z" && !e.shiftKey);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  useEffect(() => {
    store("pigeon.lang", lang);
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (ts: number) => {
      const dt = (ts - last) / TICK_MS;
      last = ts;
      setNow((n) => Math.min(endT, n + dt));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, endT]);
  useEffect(() => {
    if (playing && now >= endT) setPlaying(false);
  }, [playing, now, endT]);

  const send = async (cmd: Command) => {
    await settle();
    return run([...history, cmd], endT);
  };

  const check = async () => {
    if (!task) return;
    await settle();
    const reached = (e: SimEvent) => e.type === "pingSucceeded" || ((e.type === "webDone" || e.type === "callDone") && e.ok);
    const passed = (ev: SimEvent[]) => ev.some(reached) && !ev.some((e) => e.type === "dropped" && e.reason === "transmitLimit");
    // Her hedef temiz bir ağda ayrı denenir: biri kalsa da ötekilerin puanı sayılır.
    const res: boolean[] = [];
    for (const goal of task.goals) res.push(passed(await simulate(latest.current, [goal]).catch(() => [])));
    // Topoloji az önce değiştiyse açılış yeniden hesaplanır; komut onun bittiği andan oynar.
    const boot = await simulate(latest.current, []).catch(() => []);
    // Tuvalde ilk kalan hedef oynatılır (hepsi geçtiyse sonuncusu).
    const shown = task.goals[res.includes(false) ? res.indexOf(false) : res.length - 1];
    if (await run([shown], boot.length ? boot[boot.length - 1].t + 1 : 0)) setResults(res);
  };

  const load = (doc: unknown) => {
    const next = fromDoc(doc);
    apply(next);
    setEditing(false);
    setSelected(null);
    setConsoleOf(null);
    setFrom(next.nodes.find((n) => isHost(n.data.kind))?.id ?? "");
    setTimeout(() => fitView({ ...fit(), duration: 300 }));
  };

  const pickExercise = (id: string) => {
    const ex = exercises.find((e) => e.id === id) ?? null;
    setExercise(ex);
    if (!ex) setActivity(null);
    if (ex) {
      load(ex.doc);
      setFrom(ex.goal.from);
      setTo(goalTarget(ex.goal));
    }
  };

  const open = async () => {
    try {
      const text = await openFile();
      if (text === null) return;
      load(JSON.parse(text));
      setExercise(null);
    } catch (e) {
      setError(e instanceof NewerFile ? s.newerFile : s.invalidFile);
    }
  };

  // Kablo çekilince hemen bağlanmaz: kablo türü ve portlar kullanıcıya sorulur.
  const onConnect = useCallback((c: Connection) => {
    if (c.source !== c.target) setCabling({ a: c.source, b: c.target });
  }, []);
  const connect = (data: WireData) => {
    const { a, b } = cabling!;
    setEdges((es) => [...es, { id: `w-${a}-${b}-${Date.now()}`, source: a, target: b, type: "wire", data }]);
    setCabling(null);
  };

  const add = (kind: Kind) => {
    const jitter = () => (Math.random() - 0.5) * 160;
    const position = screenToFlowPosition({ x: window.innerWidth / 2 - 180 + jitter(), y: window.innerHeight / 2 - 140 + jitter() });
    setNodes((ns) => {
      const id = nextId(ns, prefixes[kind]);
      const n = Number(id.slice(prefixes[kind].length));
      // Yeni uç cihazlar çakışmayan bir adresle gelir; kullanıcı isterse değiştirir.
      const base = { pc: 0, laptop: 50, server: 100, printer: 150, wlc: 200 }[kind as string];
      // Telefon ve tablet gerçekte olduğu gibi adresini DHCP'den ister.
      const wifiOnly = kind === "phone" || kind === "tablet";
      // IP telefon adresini DHCP'den ister; numarası sırayla verilir (101, 102...).
      const auto = kind === "ipphone" ? { dhcpClient: true, number: String(100 + n) } : wifiOnly ? { dhcpClient: true } : {};
      const data = base === undefined ? newDevice(kind, id, auto) : withIp(newDevice(kind, id), "eth0", `10.0.0.${base + n}`);
      return [...ns, { id, type: "device", position, data }];
    });
  };

  const setDevice = (d: Device) => setNodes((ns) => ns.map((n) => (n.id === d.id ? { ...n, data: d } : n)));

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const past = events.filter((e) => e.t <= now);
  const inFlight = events.filter((e): e is Transmit => e.type === "transmit" && e.t <= now && now < e.t + 1);
  const pickedEvent = picked !== null && events[picked]?.type === "transmit" ? (events[picked] as Transmit) : undefined;
  const hosts = nodes.filter((n) => isHost(n.data.kind));
  const consoleNode = consoleOf ? byId.get(consoleOf) : undefined;

  const leases = useMemo(
    // DHCP adresi önceliklidir; yoksa SLAAC ile üretilen IPv6 adresi gösterilir.
    () =>
      new Map([
        ...events.flatMap((e) => (e.type === "slaac" ? [[e.device, `${e.ip}/${e.prefix}`] as const] : [])),
        ...events.flatMap((e) => (e.type === "dhcpBound" ? [[e.device, `${e.ip}/${e.prefix}`] as const] : [])),
      ]),
    [events],
  );

  // Kablo görünümü: uç ışıkları (açık / kapalı / STP kapattı) ve router IP etiketi.
  const viewEdges = useMemo(() => {
    const blocked = new Set(events.flatMap((e) => (e.type === "stpBlocked" ? [`${e.device} ${e.port}`] : [])));
    return edges.map((e) => {
      const up = wireUp(byId, e);
      const state = (id: string, port: string) => (!up ? "down" : blocked.has(`${id} ${port}`) ? "blocked" : "up");
      const ip = (id: string, port: string) => {
        const d = byId.get(id)?.data;
        // Yönlendirilen portların adresi kablonun üstünde görünür.
        const p = d?.ports.find((x) => x.name === port && (isRouter(d.kind) || x.routed));
        return p?.ip ? [`${p.ip}/${p.prefix}`] : [];
      };
      const view: WireView = {
        a: state(e.source, e.data!.aPort),
        b: state(e.target, e.data!.bPort),
        label: [...ip(e.source, e.data!.aPort), ...ip(e.target, e.data!.bPort)].join("  ·  "),
      };
      return { ...e, data: { ...e.data!, ...view } };
    });
  }, [edges, byId, events]);

  return (
    <div className="app">
      <RenameRoom.Provider value={renameRoom}>
      <Leases.Provider value={leases}>
        <ReactFlow
          nodes={[...roomNodes, ...nodes]}
          edges={viewEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onChanges}
          onNodeDragStop={(_, n) => n.type === "device" && assign()}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onSelectionChange={({ nodes }) => setSelected(nodes.find((n) => n.type === "device")?.id ?? null)}
          onNodeDoubleClick={(_, n) => n.type === "device" && hasConsole(n.data.kind) && setConsoleOf(n.id)}
          connectionMode={ConnectionMode.Loose}
          zoomOnDoubleClick={false}
          colorMode="dark"
          fitView
          fitViewOptions={fit()}
        >
          <Background variant={BackgroundVariant.Dots} gap={28} size={1} color="rgba(255,255,255,0.07)" />
          <Controls showInteractive={false} position="bottom-left" />
          <ViewportPortal>
            {inFlight.map((e) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b) return null;
              const p = now - e.t;
              const ca = center(a);
              const cb = center(b);
              const kind = chip(e.frame.payload);
              return (
                <div
                  key={`${e.t}-${e.link}-${e.from}`}
                  className={`packet ${kind.toLowerCase()}`}
                  style={{ transform: `translate(${ca.x + (cb.x - ca.x) * p}px, ${ca.y + (cb.y - ca.y) * p}px) translate(-50%, -50%)` }}
                >
                  <span>{kind}</span>
                </div>
              );
            })}
          </ViewportPortal>
        </ReactFlow>
      </Leases.Provider>
      </RenameRoom.Provider>

      <div className="top" ref={top}>
      <header className="glass bar left">
        <strong className="brand">Pigeon</strong>
        <span className="sep" />
        {KINDS.slice(0, MAIN).map((k) => (
          <button key={k} className="tool" onClick={() => add(k)} title={`${s.add}: ${s.kind[k]}`} aria-label={`${s.add}: ${s.kind[k]}`}>
            <img src={images[k]} alt="" />
          </button>
        ))}
        <button className="icon" onClick={() => setMore(!more)} aria-pressed={more} title={s.moreDevices} aria-label={s.moreDevices}>
          ＋
        </button>
        <span className="sep" />
        <button
          onClick={() => {
            setExercise(null);
            load({ version: 2, nodes: [], links: [] });
          }}
        >
          {s.newFile}
        </button>
        <button onClick={open}>{s.open}</button>
        <button onClick={() => saveFile(JSON.stringify(JSON.parse(docKey), null, 2)).catch((e) => setError(String(e)))}>{s.save}</button>
        <button className="icon" onClick={() => step(true)} disabled={!hist.current.past.length && hist.current.current === docKey} title={s.undo} aria-label={s.undo}>
          ↶
        </button>
        <button className="icon" onClick={() => step(false)} disabled={!hist.current.future.length} title={s.redo} aria-label={s.redo}>
          ↷
        </button>
        <select value={exercise?.id ?? ""} onChange={(e) => pickExercise(e.target.value)} aria-label={s.exercises}>
          <option value="">{exercise ? s.freePlay : s.exercises}</option>
          {exercises.map((e, i) => (
            <option key={e.id} value={e.id}>
              {i + 1}. {s.exercise[e.id].title}
            </option>
          ))}
        </select>
        <button onClick={drawRoom} title={s.drawRoomHint}>
          {s.drawRoom}
        </button>
        <button onClick={() => setPhysical(!physical)} aria-pressed={physical}>
          {physical ? s.logical : s.physical}
        </button>
        <button onClick={() => setEditing(!editing)} aria-pressed={editing} title={s.activityHint}>
          {s.activity}
        </button>
        {desktop && (
          <button
            title={s.lanHint}
            onClick={() =>
              scanLan()
                .then((lan) => {
                  setExercise(null);
                  load(lanDoc(lan, s.me));
                  setTo(lan.gateway ?? "");
                  setError(lan.hosts.length ? null : s.lanEmpty);
                })
                .catch(() => setError(s.lanFailed))
            }
          >
            {s.lan}
          </button>
        )}
        {desktop && (
          <button onClick={() => setSharing(!sharing)} aria-pressed={sharing} className={session.status === "off" ? "" : "live"} title={s.collabHint}>
            {s.collab}
          </button>
        )}
      </header>

      {more && (
        <div className="glass palette">
          {KINDS.slice(MAIN).map((k) => (
            <button key={k} className="tool" onClick={() => add(k)} aria-label={`${s.add}: ${s.kind[k]}`}>
              <img src={images[k]} alt="" />
              {s.kind[k]}
            </button>
          ))}
        </div>
      )}

      <div className="glass bar right">
        <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label={s.from} title={s.from}>
          {hosts.map((n) => (
            <option key={n.id}>{n.id}</option>
          ))}
        </select>
        <input
          value={to}
          onChange={(e) => setTo(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send({ type: "ping", from, to: to.trim() })}
          size={14}
          aria-label={s.to}
          title={s.to}
          placeholder={s.to}
        />
        <button className="primary" onClick={() => send({ type: "ping", from, to: to.trim() })} disabled={!from}>
          {s.ping}
        </button>
        <button onClick={() => send({ type: "trace", from, to: to.trim() })} disabled={!from}>
          {s.trace}
        </button>
        <button onClick={() => send({ type: "web", from, host: to.trim() })} disabled={!from}>
          {s.web}
        </button>
        {byId.get(from)?.data.kind === "ipphone" && (
          <button onClick={() => send({ type: "call", from, number: to.trim() })} title={s.callHint}>
            {s.call}
          </button>
        )}
        <button onClick={boot} disabled={!history.length}>
          {s.reset}
        </button>
        <span className="sep" />
        {desktop && (
          <>
            <button className="icon" onClick={() => zoomBy(-0.1)} title={s.smaller} aria-label={s.smaller}>
              A−
            </button>
            <button className="icon" onClick={() => zoomBy(0.1)} title={s.larger} aria-label={s.larger}>
              A+
            </button>
          </>
        )}
        <button onClick={() => setLang(lang === "tr" ? "en" : "tr")} aria-label="Language">
          {lang === "tr" ? "EN" : "TR"}
        </button>
      </div>
      </div>

      <div className="left-col">
        {sharing && <CollabCard s={s} state={session} error={collabError} onHost={() => share()} onJoin={share} onStop={unshare} />}
        {editing && (
          <ActivityEditor
            s={s}
            activity={activity}
            hosts={hosts.map((n) => n.id)}
            onApply={(a) => {
              setActivity(a);
              setTampered(false);
              setExercise(null);
              setResults(null);
              setEditing(false);
            }}
          />
        )}
        {task && !editing && (
          <section className="glass card exercise">
            <h3>{task.title}</h3>
            <p>{task.text}</p>
            {tampered && !exercise && <p className="bad small">{s.tampered}</p>}
            {results && task.goals.length > 1 && (
              <ul className="goals">
                {task.goals.map((g, i) => (
                  <li key={i} className={results[i] ? "ok" : "bad"}>
                    {results[i] ? "✓" : "✗"} {goalText(g)}
                  </li>
                ))}
              </ul>
            )}
            <div className="row">
              <button className="primary" onClick={check}>
                {s.check}
              </button>
              {results && task.goals.length > 1 && <span className={results.every(Boolean) ? "ok" : "bad"}>{s.score(results.filter(Boolean).length, results.length)}</span>}
              {results && task.goals.length === 1 && <span className={results[0] ? "ok" : "bad"}>{results[0] ? s.solved : s.notYet}</span>}
            </div>
          </section>
        )}
        {consoleNode && (
          <Console
            key={consoleNode.id}
            s={s}
            device={consoleNode.data}
            topology={topology}
            history={history}
            onDevice={setDevice}
            onRun={send}
            onClose={() => setConsoleOf(null)}
            lang={lang}
          />
        )}
      </div>

      {physical && (
        <Physical
          s={s}
          nodes={nodes}
          edges={edges}
          byId={byId}
          images={images}
          places={places}
          rooms={rooms}
          selected={selected}
          onSelect={(id) => setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })))}
          onPlace={(id, room) => {
            setPlaces((p) => ({ ...p, [id]: room }));
            // Çizili bir odaya taşınan cihaz tuvalde de o odanın içine konur.
            const box = areas[room];
            const k = nodes.filter((n) => places[n.id] === room).length;
            if (box) setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, position: { x: box.x + 24 + (k % 3) * 96, y: box.y + 44 + Math.floor(k / 3) * 110 } } : n)));
          }}
          onRooms={(next, renamed) => (renamed ? renameRoom(...renamed) : setRooms(next))}
        />
      )}

      <aside className="glass card inspector">
        <Inspector
          s={s}
          node={selected ? byId.get(selected) : undefined}
          byId={byId}
          edges={edges}
          past={past}
          picked={pickedEvent}
          onChange={setDevice}
          onRename={rename}
          onConsole={() => setConsoleOf(selected)}
        />
      </aside>

      <Timeline
        s={s}
        events={events}
        now={now}
        endT={endT}
        playing={playing}
        picked={picked}
        error={error}
        onSeek={(t) => {
          setPlaying(false);
          setNow(t);
        }}
        onToggle={() => {
          if (now >= endT) setNow(0);
          setPlaying(!playing);
        }}
        onPick={(i) => {
          setPlaying(false);
          setPicked(i);
          // Paketi kablonun ortasında göster.
          setNow(events[i].t + (events[i].type === "transmit" ? 0.5 : 0));
        }}
      />

      {cabling && byId.get(cabling.a) && byId.get(cabling.b) && (
        <CablePicker s={s} a={byId.get(cabling.a)!.data} b={byId.get(cabling.b)!.data} edges={edges} onConnect={connect} onCancel={() => setCabling(null)} />
      )}
    </div>
  );
}
