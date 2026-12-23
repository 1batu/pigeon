// Uygulama iskeleti: belge, simülasyon ve seçim burada yaşar. Hareketli sahne scene.ts içindedir.
import { Fragment, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { ActivityEditor } from "./Activity";
import { WireCard } from "./CablePicker";
import { CollabCard, type CollabState } from "./Collab";
import { Console } from "./Console";
import { KINDS } from "./devices";
import { DRAG, Drawer } from "./Drawer";
import { pcap, simulate, type Command, type Device, type Kind, type SimEvent } from "./engine";
import { drawCard } from "./card";
import { defaultDoc, exercises, puzzles, type Exercise, type Puzzle } from "./exercises";
import { faceRatio, Faceplate } from "./Faceplate";
import { collab, desktop, onCollab, openFile, saveBlob, saveFile, scanLan, setZoom } from "./files";
import { strings, type Lang, type Verb } from "./i18n";
import { Icon } from "./Icon";
import { Field, Inspector, type Tab } from "./Inspector";
import { LinkDialog } from "./LinkDialog";
import { addressesOf, CABLES, freePorts, fromDoc, goalTarget, goalText, hasConsole, isHost, isRouter, keyOf, lanDoc, NewerFile, newDevice, noAddress, planWire, portMedia, portOf, toDoc, toTopology, withIp, type Activity, type Area, type DeviceNode, type Loaded, type Media, type Wire, type WireData } from "./model";
import { Physical } from "./Physical";
import { Pop, spotOf, type Spot } from "./Pop";
import { judge, commandOf } from "./judge";
import { bests, keepBest, leastOf, markOf, PuzzleIntro, told, type Play } from "./Puzzle";
import { Story, toSteps, type Step } from "./Run";
import { createScene, INSET, roomy, SIZE, type Handlers, type Pick, type Scene, type View } from "./scene";
import { embed, fullPage, hasLink, hasSecret, linkedStory, makeLink, readLink, storyLink, withoutSecret } from "./share";
import { ShareCard } from "./ShareCard";
import { PUBLISHED, REPO } from "./site";
import { docAt, localized, stories, type Story as StoryData } from "./stories";
import { GROUPS, TaleBar, type Tale } from "./Tale";

// Tarayıcı depolaması kapalı olabilir (gizli pencere), uygulama onsuz da çalışmalı.
const stored = (key: string) => {
  if (embed) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  if (embed) return;
  try {
    localStorage.setItem(key, value);
  } catch {}
};

function initialDoc() {
  // Gömülü görünümde linkteki ağ gelene kadar örnek ağ görünüp kaybolmasın.
  if (embed && hasLink()) return fromDoc({ version: 2, nodes: [], links: [] });
  try {
    return roomy(fromDoc(JSON.parse(stored("pigeon.doc") ?? "")));
  } catch {
    return fromDoc(defaultDoc);
  }
}

/** Yarım kalan bulmaca, sayfa yenilenince hamle sayısı sıfırlanmasın diye saklanır. */
function initialPlay(): Play | null {
  try {
    const p = JSON.parse(stored("pigeon.play") ?? "") as Play;
    fromDoc(JSON.parse(p.start));
    return Number.isFinite(p.moves) && Number.isFinite(p.began) ? p : null;
  } catch {
    return null;
  }
}

/** Son seçilen kablo türleri. Tanınmayan kayıt yok sayılır. */
function initialCables(): Partial<Record<Media, string>> {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(stored("pigeon.cable") ?? "{}")).filter(([m, c]) => CABLES[c as string]?.media === m));
  } catch {
    return {};
  }
}

const goalOf = (a: Activity | null) => (a?.puzzle && a.goals[0]) || null;
const verbOf = (c: Command | null): Verb => (!c || c.type === "dns" ? "ping" : c.type === "web" && c.service === "mail" ? "mail" : c.type);

/** Odaya yerleşimde cihazın yeri olarak görselin ortası sayılır. */
const center = (n: DeviceNode) => ({ x: n.position.x - INSET.x + SIZE / 2, y: n.position.y - INSET.y + SIZE / 2 });

/** Yönlendirilen portun adresi. */
const routedIp = (n: DeviceNode, port: string) => {
  const p = n.data.ports.find((x) => x.name === port && (isRouter(n.data.kind) || x.routed));
  return p?.ip && !n.data.dhcpClient ? `${p.ip}/${p.prefix}` : undefined;
};

function nextId(nodes: DeviceNode[], prefix: string) {
  const used = nodes.flatMap((n) => (n.id.startsWith(prefix) && /^\d+$/.test(n.id.slice(prefix.length)) ? [Number(n.id.slice(prefix.length))] : []));
  return `${prefix}${Math.max(0, ...used) + 1}`;
}

/** Gösterilen çalıştırma. `since`: anlatımın başladığı olay, öncesi ağın açılışı ve eski komutlardır. */
type Shown = { id: number; since: number; cmd: Command | null };
/** Ağ adı menüsünün sayfaları. */
type Page = "main" | "stories" | "puzzles" | "labs" | "help";

export default function App() {
  // Kayıtlı belge yoksa ilk açılıştır: örnek ağda ilk ping bir kez kendiliğinden oynar.
  // Gömülü ağ da bir kez kendiliğinden oynar.
  const demo = useRef((embed || (stored("pigeon.doc") === null && !hasLink() && !linkedStory())) && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const initial = useMemo(initialDoc, []);
  const [nodes, setNodes] = useState<DeviceNode[]>(initial.nodes);
  const [edges, setEdges] = useState<Wire[]>(initial.edges);
  /** Belge bütünüyle değişince artar, kamera ağı yeniden kadraja alır. */
  const [epoch, setEpoch] = useState(0);

  const [lang, setLang] = useState<Lang>(() => (stored("pigeon.lang") as Lang) ?? "en");
  const s = strings[lang];

  const [name, setName] = useState(initial.name);
  /** Linkle gelen, kullanıcının onayını bekleyen ağ. */
  const [incoming, setIncoming] = useState<Loaded | null>(null);
  /** Paylaşma sonucu, pano kapalıysa `link` elle kopyalanır. */
  const [shared, setShared] = useState<{ text: string; link?: string } | null>(null);
  const [physical, setPhysical] = useState(false);
  const [places, setPlaces] = useState(initial.places);
  const [rooms, setRooms] = useState(initial.rooms);
  const [areas, setAreas] = useState(initial.areas);

  /** Yaklaşılmış cihaz. `last` kapanma geçişi sürerken içeriği ekranda tutar. */
  const [selected, setSelected] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("settings");
  const [port, setPort] = useState("");
  const [wide, setWide] = useState(false);
  const [wire, setWire] = useState<string | null>(null);
  /** Çekilen kablonun ilk ucu. Port seçilmediyse öteki cihaza uyan ilk boş port kullanılır. */
  const [pull, setPull] = useState<{ from: string; port?: string } | null>(null);
  /** Çekilen kablonun üstüne geldiği cihaz. */
  const [over, setOver] = useState<string | null>(null);
  /** Her tür için son seçilen kablo. */
  const [chosenCable, setChosenCable] = useState(initialCables);
  const [cableAt, setCableAt] = useState<Spot | null>(null);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<{ what: Pick; at: Spot } | null>(null);
  const [netMenu, setNetMenu] = useState<{ at: Spot; page: Page } | null>(null);
  const [shareAt, setShareAt] = useState<Spot | null>(null);
  const [choice, setChoice] = useState<{ part: "from" | "to" | "verb"; at: Spot } | null>(null);

  // Bulmacada komut cümlesi görevin ilk hedefiyle başlar, sayfa yenilense de.
  const [firstGoal] = useState(() => (initialPlay() ? goalOf(initial.activity) : null));
  const [chosenFrom, setFrom] = useState(firstGoal?.from ?? "");
  /** Seçilen hedef. Boşsa cümle ağdan bir hedef önerir. `typed`: elle yazıldı ya da görevin hedefi, ağda olmasa da kalır. */
  const [goal, setGoal] = useState<{ value: string; typed: boolean } | null>(firstGoal && { value: goalTarget(firstGoal), typed: true });
  const [verb, setVerb] = useState<Verb>(verbOf(firstGoal));
  const [history, setHistory] = useState<Command[]>([]);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [shown, setShown] = useState<Shown | null>(null);
  /** Gösterilen adımın zamanı, tablolar o ana kadar olanları yazar. */
  const [now, setNow] = useState(Infinity);
  const [speed, setSpeed] = useState(1);
  const [ladder, setLadder] = useState(false);
  const [ladderH, setLadderH] = useState(() => Number(stored("pigeon.ladder")) || 0);
  const [error, setError] = useState<string | null>(null);

  const [exercise, setExercise] = useState<Exercise | null>(null);
  /** Eğitmenin dosyaya koyduğu görev, hazır alıştırma seçiliyken o gösterilir. */
  const [activity, setActivity] = useState<Activity | null>(initial.activity);
  const [editing, setEditing] = useState<false | "activity" | "puzzle">(false);
  const [play, setPlay] = useState<Play | null>(initialPlay);
  /** Çözülen bulmaca. Geri alarak başka bir ağa dönülürse bulmaca biter. */
  const playing = play && activity?.puzzle && play.mark === markOf(activity) ? play : null;
  const [wordy, setWordy] = useState(false);
  /** Etkinlik uygulamanın dışında (metin düzenleyiciyle) değiştirilmiş. */
  const [tampered, setTampered] = useState(initial.tampered);
  const [session, setSession] = useState<CollabState>({ status: "off", addr: "", peers: 0 });
  const [collabError, setCollabError] = useState<string | null>(null);
  /** Son kontrolün sonucu: hedef başına geçti / kaldı. */
  const [results, setResults] = useState<boolean[] | null>(null);
  /** Açık hikâye. Sürerken ağı kaydedilmez, geri alma geçmişine ve ortak oturuma girmez. */
  const [tale, setTale] = useState<Tale | null>(null);
  /** Hikâye sürerken kenarda bekleyen kullanıcı ağı. */
  const kept = useRef<Loaded | null>(null);
  const [zoom, setZoomLevel] = useState(() => Number(stored("pigeon.zoom")) || 1);
  const task: Activity | null = tale ? null : exercise ? { title: s.exercise[exercise.id].title, text: s.exercise[exercise.id].task, goals: [exercise.goal] } : activity && told(activity, s);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  /** Her cihazın geçerli adresleri, "ip/önek". */
  const addresses = useMemo(() => new Map(nodes.map((n) => [n.id, addressesOf(n.data, events)])), [nodes, events]);
  const addressOf = (id: string) => addresses.get(id)?.[0]?.split("/")[0] ?? "";
  // Seçili kaynak silinmiş ya da hiç seçilmemişse adresi olan ilk cihaz kaynak olur.
  // Adresi olan tek cihaz varsa o hedef kalır, kaynak bir başkası olur ki sonuç neyin eksik olduğunu söylesin.
  const from = (() => {
    if (isHost(byId.get(chosenFrom)?.data.kind ?? "switch")) return chosenFrom;
    const all = nodes.filter((n) => isHost(n.data.kind));
    const ends = all.filter((n) => !isRouter(n.data.kind));
    const ready = (n: DeviceNode) => !!addressOf(n.id);
    const only = all.filter(ready).length === 1;
    return (ends.find((n) => ready(n) !== only) ?? ends[0] ?? all[0])?.id ?? "";
  })();
  const topology = useMemo(() => toTopology(nodes, edges), [nodes, edges]);
  const topoKey = JSON.stringify(topology);
  // Hızlı ardışık değişikliklerde yalnızca son simülasyonun sonucu kullanılır.
  const generation = useRef(0);
  // Bir alanı düzenleyip hemen düğmeye basınca alanın kaydı (blur) ile tıklama aynı anda gelir,
  // komutlar en güncel topolojiyle çalışsın diye ref'ten okunur ve bir tur beklenir.
  const latest = useRef(topology);
  latest.current = topology;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  /** Komut listesini baştan çalıştırır. `since` verilirse o olaydan sonrası sahnede oynar. */
  const run = async (commands: Command[], since?: number) => {
    const mine = ++generation.current;
    try {
      const ev = await simulate(latest.current, commands);
      if (mine !== generation.current) return null;
      setError(null);
      setHistory(commands);
      setEvents(ev);
      setNow(Infinity);
      setShown(since !== undefined && ev.length > since ? { id: mine, since, cmd: commands.at(-1) ?? null } : null);
      return ev;
    } catch (e) {
      if (mine !== generation.current) return null;
      setError(s.failure(e instanceof Error ? e.message : String(e)));
      setEvents([]);
      setHistory([]);
      setShown(null);
      return null;
    }
  };

  // Topoloji değişince ağ yeniden açılır: tablolar sıfırlanır, STP ve DHCP baştan çalışır.
  // (Sürükleme topolojiyi değiştirmez.)
  const boot = async () => {
    setResults(null);
    const ev = await run(tale?.story.run ?? []);
    if (!ev || !demo.current || !from) return;
    demo.current = false;
    // Gömülü sahne sayfanın aşağısında olabilir, oynatma görünene kadar bekler.
    if (embed)
      await new Promise<void>((go) => {
        const eye = new IntersectionObserver(([e]) => e.isIntersecting && (eye.disconnect(), go()), { threshold: 0.5 });
        eye.observe(stage.current!);
      });
    run([embed ? shownCommand() : { type: "ping", from, to }], ev.length);
  };
  useEffect(() => void boot(), [topoKey, tale?.story]);
  /** Hamle sayımının gördüğü son ağ. Açma ve geri alma burayı kendisi günceller, hamle sayılmaz. */
  const counted = useRef(topoKey);
  useEffect(() => {
    if (counted.current === topoKey) return;
    counted.current = topoKey;
    setPlay((p) => (p?.began && p.spent === undefined ? { ...p, moves: p.moves + 1 } : p));
  }, [topoKey]);
  useEffect(() => {
    if (!tale) store("pigeon.play", JSON.stringify(playing));
  }, [playing, !tale]);

  const docKey = useMemo(() => keyOf({ name, nodes, edges, places, rooms, activity, areas, tampered }), [name, nodes, edges, places, rooms, activity, areas, tampered]);
  useEffect(() => {
    if (!tale) store("pigeon.doc", docKey);
  }, [docKey, !tale]);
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
    if (tale) return;
    const h = hist.current;
    // Geri alma ile gelen değişiklik yeni bir adım değildir.
    if (h.skip) {
      h.skip = false;
      h.current = docKey;
      return;
    }
    const timer = setTimeout(() => record(docKey), 400);
    return () => clearTimeout(timer);
  }, [docKey, !tale]);
  const apply = (next: Loaded) => {
    counted.current = JSON.stringify(toTopology(next.nodes, next.edges));
    setName(next.name);
    setNodes(next.nodes);
    setEdges(next.edges);
    setPlaces(next.places);
    setRooms(next.rooms);
    setAreas(next.areas);
    setActivity(next.activity);
    setTampered(next.tampered);
  };

  const live = useRef({ nodes, areas, places });
  live.current = { nodes, areas, places };
  /** Cihazları, ortalarının düştüğü odaya yerleştirir, çizili bir odadan çıkan cihaz ana odaya döner. */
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
  /** Oda taşınınca içindeki cihazlar da onunla gider, boyu değişince yerlerinde kalır. */
  const setArea = (name: string, a: Area) => {
    const was = live.current.areas[name];
    if (!was) return;
    const [dx, dy] = [a.x - was.x, a.y - was.y];
    live.current.areas = { ...live.current.areas, [name]: a };
    setAreas(live.current.areas);
    const inside = live.current.places;
    if (dx || dy) setNodes((ns) => ns.map((n) => (inside[n.id] === name ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n)));
    else assign();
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
  };
  const drawRoom = () => {
    let n = 1;
    while (rooms.includes(`${s.room} ${n}`)) n++;
    const at = scene.current!.middle();
    setRooms((rs) => [...rs, `${s.room} ${n}`]);
    setAreas((a) => ({ ...a, [`${s.room} ${n}`]: { x: at.x - 210, y: at.y - 170, w: 420, h: 300 } }));
    setAdding(false);
    assign();
  };

  const rename = (old: string, id: string) => {
    if (!/^[^\s:]{1,20}$/.test(id) || byId.has(id)) return setError(s.badName);
    const swap = (x: string) => (x === old ? id : x);
    setNodes((ns) => ns.map((n) => (n.id === old ? { ...n, id, data: { ...n.data, id } } : n)));
    setEdges((es) => es.map((e) => ({ ...e, source: swap(e.source), target: swap(e.target) })));
    setPlaces((p) => Object.fromEntries(Object.entries(p).map(([k, room]) => [swap(k), room])));
    setActivity((a) => a && { ...a, goals: a.goals.map((g) => ({ ...g, from: swap(g.from), ...(g.without ? { without: swap(g.without) } : {}) })) });
    setFrom(swap);
    setSelected((cur) => cur && swap(cur));
    setLast((cur) => cur && swap(cur));
    setError(null);
  };

  // Birlikte çalışma: belge değişince karşıya gider, karşıdan gelen belge dosya açar gibi doğrulanıp uygulanır.
  /** Karşıdan gelen son belge, aynısını geri göndermemek için. */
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
      if (kept.current) kept.current = next;
      else if (remote.current !== docKey) apply(next);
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
    if (session.status === "off" || tale || docKey === remote.current) return;
    const timer = setTimeout(() => collab("send", docKey).catch(() => {}), 150);
    return () => clearTimeout(timer);
  }, [docKey, session.status, !tale]);
  const join = async (join?: string) => {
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
    // Yükleme alanları varsayılanla tamamlar, karşılaştırma tamamlanmış hâliyle yapılır.
    h.current = keyOf(next);
    h.skip = h.current !== docKey;
    apply(next);
    redraw();
  };
  const removeDevice = (id: string) => {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
    if (selected === id) setSelected(null);
  };
  const removeWire = (id: string) => {
    setEdges((es) => es.filter((e) => e.id !== id));
    setWire(null);
  };

  // Kısa bildirim kendiliğinden kapanır, elle kopyalanacak link kapanmaz.
  useEffect(() => {
    if (!shared || shared.link) return;
    const wait = setTimeout(() => setShared(null), 6000);
    return () => clearTimeout(wait);
  }, [shared]);

  /* Yaklaşma */
  const openDevice = (id: string, at: Tab = "settings") => {
    const n = byId.get(id);
    if (!n) return;
    const face = document.getElementById("face")!;
    face.dataset.ratio = String(faceRatio(n.data));
    scene.current!.launch(id);
    const wired = edges.find((e) => e.source === id || e.target === id);
    setPort(wired ? portOf(id, wired) : n.data.ports[0]?.name);
    setTab(at);
    setLast(id);
    setSelected(id);
    setWire(null);
    setAdding(false);
  };
  const closeDevice = () => {
    setSelected(null);
    setWide(false);
  };
  // Odak ekranla birlikte gider ve cihaza geri döner.
  const back = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef<string | null>(null);
  useEffect(() => {
    if (selected && !wasOpen.current && tab !== "console") back.current?.focus({ preventScroll: true });
    else if (!selected && wasOpen.current) scene.current?.focusDevice(wasOpen.current);
    wasOpen.current = selected;
  }, [selected]);

  /* Sahne */
  const stage = useRef<HTMLElement>(null);
  const scene = useRef<Scene | null>(null);
  const on = useRef<Handlers>(null!);
  on.current = {
    open: (id) => {
      if (!pulling) return openDevice(id);
      const plan = pulling.plans.get(id);
      if (plan) connect(id, plan)();
      else if (id !== pulling.from) setOver(id);
    },
    console: (id) => hasConsole(byId.get(id)!.data.kind) && setTab("console"),
    leave: () => (pulling ? setPull(null) : closeDevice()),
    pickWire: (id, x, y) => {
      setWire(id);
      if (id) setMenu({ what: { type: "wire", id }, at: { x: x + 4, y: y + 4 } });
    },
    menu: (what, x, y) => setMenu({ what, at: { x: x + 4, y: y + 4 } }),
    move: (at) => {
      setNodes((ns) => ns.map((n) => (at[n.id] ? { ...n, position: at[n.id] } : n)));
      assign();
    },
    pull: (id) => begin(id),
    over: setOver,
    area: setArea,
  };
  const hosts = nodes.filter((n) => isHost(n.data.kind));
  const canCall = byId.get(from)?.data.kind === "ipphone";
  // Sunucuda servis kapatılınca seçenek kaybolmasın, kapalı hâli de denenebilsin.
  const canMail = verb === "mail" || nodes.some((n) => n.data.mail);
  const doing: Verb = verb === "call" && !canCall ? "ping" : verb;
  /** Seçilebilecek hedefler: değer, yazı, açıklama. */
  const targets = ((): [string, string, string][] => {
    const others = hosts.filter((n) => n.id !== from);
    if (doing === "call") return others.flatMap((n) => (n.data.number ? [[n.data.number, n.data.number, n.id] as [string, string, string]] : []));
    const names = doing === "web" || doing === "mail" ? hosts.flatMap((n) => n.data.dnsRecords.map((r): [string, string, string] => [r.name, r.name, r.ip])) : [];
    return [...names, ...others.flatMap((n): [string, string, string][] => (addressOf(n.id) ? [[addressOf(n.id), addressOf(n.id), n.id]] : []))];
  })();
  /** Önerilen hedef: açık cihazlardan, önce kaynakla aynı ağda görünen, web isteğinde önce web sunucusu. */
  const suggested = (() => {
    const near = (ip: string) => ip.slice(0, ip.lastIndexOf(ip.includes(":") ? ":" : ".") + 1);
    const home = byId.get(from) ? near(addressOf(from)) : "";
    const rank = ([value, , id]: [string, string, string]) => {
      const d = byId.get(id)?.data;
      return (d && !d.powered ? 4 : 0) + ((doing === "web" || doing === "mail") && d && !d[doing] ? 2 : 0) + (d && doing !== "call" && near(value) !== home ? 1 : 0);
    };
    return [...targets].sort((a, b) => rank(a) - rank(b))[0]?.[0] ?? "";
  })();
  const to = goal && (goal.typed || targets.some(([v]) => v === goal.value)) ? goal.value : suggested;

  const cableOf = (m: Media) => chosenCable[m] ?? (m === "copper" ? "cat6" : Object.keys(CABLES).find((c) => CABLES[c].media === m)!);
  const pulling = useMemo((): View["pull"] => {
    const d = pull && byId.get(pull.from)?.data;
    if (!d) return null;
    const port = pull.port ?? d.ports.map((p) => p.name).find((p) => portMedia(p) !== "console" && freePorts(d, edges, portMedia(p)).includes(p)) ?? "";
    const plans = new Map(nodes.flatMap((n) => (n.id === pull.from ? [] : [[n.id, planWire(d, n.data, pull.port, edges, cableOf)] as const])).filter((x): x is [string, WireData] => !!x[1]));
    const why = new Map(nodes.flatMap((n) => (n.id === pull.from || plans.has(n.id) ? [] : [[n.id, s.noPort(pull.port && portMedia(pull.port))] as const])));
    return { from: pull.from, port, cable: cableOf(portMedia(port)), plans, why };
  }, [pull, nodes, edges, chosenCable, s]);
  /** Cümlede yazan uç ve kablo: üstüne gelinen cihaza takılacak olan. */
  const nowPulled = pulling && ((over && pulling.plans.get(over)) || { aPort: pulling.port, cable: pulling.cable });

  const view = useMemo((): View => {
    const lines = nodes.map(({ id, data }): [string, string] => {
      if (!data.powered) return [id, s.off];
      if (!isHost(data.kind) || isRouter(data.kind)) return [id, ""];
      // IPv4 adresi yoksa IPv6 adresi (elle yazılan ya da otomatik üretilen) gösterilir, bekleniyorsa nereden beklendiği.
      return [id, addresses.get(id)![0] ?? (data.dhcpClient ? "DHCP" : data.ip6Auto ? "SLAAC" : "")];
    });
    return {
      nodes,
      edges,
      areas,
      lines: new Map(lines),
      blocked: new Set(events.flatMap((e) => (e.type === "stpBlocked" ? [`${e.device} ${e.port}`] : []))),
      focus: selected,
      wire,
      pull: pulling,
      text: {
        device: (n) => `${n.id}, ${s.kind[n.data.kind]}`,
        wire: (e) => `${e.source} ${e.data.aPort}, ${e.target} ${e.data.bPort}, ${s.cable[e.data.cable]}`,
        hint: s.moveHint,
        end: (n, port) => [port, routedIp(n, port)].filter(Boolean).join(" "),
      },
    };
  }, [nodes, edges, areas, addresses, events, selected, wire, pulling, s]);
  useLayoutEffect(() => {
    const call = <K extends keyof Handlers>(k: K) => ((...a: unknown[]) => (on.current[k] as (...a: unknown[]) => void)(...a)) as Handlers[K];
    const made = createScene(stage.current!, { open: call("open"), console: call("console"), leave: call("leave"), pickWire: call("pickWire"), menu: call("menu"), move: call("move"), pull: call("pull"), over: call("over"), area: call("area") }, embed);
    scene.current = made;
    drawnEpoch.current = -1;
    // Alt satırın ya da başlığın boyu değişince ağ kalan yere sığdırılır.
    const watch = new ResizeObserver(() => made.aim(true));
    for (const e of document.querySelectorAll("footer, #top")) watch.observe(e);
    document.fonts.ready.then(() => made.aim(true));
    return () => {
      watch.disconnect();
      made.destroy();
    };
  }, []);
  const drawnEpoch = useRef(-1);
  useLayoutEffect(() => {
    scene.current!.update(view, drawnEpoch.current !== epoch);
    drawnEpoch.current = epoch;
  }, [view, epoch]);
  useLayoutEffect(() => {
    document.body.classList.toggle("adding", adding);
    scene.current!.aim(true);
  }, [adding, wide]);

  // Kablo takılınca ya da modül eklenince ön yüzün boyu değişir.
  const shape = selected && `${byId.get(selected)?.data.ports.length} ${edges.filter((e) => e.source === selected || e.target === selected).length}`;
  useLayoutEffect(() => scene.current!.aim(true), [shape]);

  /* Çalıştırma */
  const steps = useMemo((): Step[] => {
    if (!shown) return [];
    const c = shown.cmd;
    const target = c ? goalTarget(c) : "";
    const known = [...addresses.values()].flat().some((a) => a.split("/")[0] === target) || !/^[\d.]+$/.test(target) || nodes.some((n) => n.data.kind === "cloud");
    const source = c && byId.get(c.from)?.data;
    const ctx = {
      from: c?.from ?? "",
      to: target,
      known,
      why: source ? noAddress(source, target, nodes, events) : null,
      relay: (id: string) => !isHost(byId.get(id)?.data.kind ?? "pc"),
      out: (e: { from: string; link: number }) => (edges[e.link] ? portOf(e.from, edges[e.link]) : ""),
    };
    return toSteps(events.slice(shown.since), (g) => s.tell(g, ctx));
  }, [shown, events, s]);
  const running = steps.length > 0;
  useLayoutEffect(() => {
    document.body.classList.toggle("running", running);
    if (!running) scene.current!.play(null);
  }, [running]);
  const order = useMemo(() => [...nodes].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y).map((n) => n.id), [nodes]);
  const past = useMemo(() => events.filter((e) => e.t <= now), [events, now]);

  const command = (): Command => {
    const target = to.trim();
    return verb === "web" ? { type: "web", from, host: target } : verb === "mail" ? { type: "web", from, host: target, service: "mail" } : verb === "call" ? { type: "call", from, number: target } : { type: verb, from, to: target };
  };
  /** Gömülü sahnenin oynattığı komut: görevi olan ağda ilk hedef. */
  const shownCommand = () => (task?.goals[0] && commandOf(task.goals[0])) ?? command();
  const send = async (cmd: Command) => {
    scene.current!.finish();
    await settle();
    return run([...history, cmd], events.length);
  };
  const start = () => {
    if (!from) return;
    setSelected(null);
    setAdding(false);
    setPhysical(false);
    send(command());
  };
  const finish = () => {
    setLadder(false);
    boot();
  };

  const check = async () => {
    if (!task) return;
    setSelected(null);
    setPhysical(false);
    await settle();
    const res = await judge(latest.current, task.goals, simulate);
    // Topoloji az önce değiştiyse açılış yeniden hesaplanır, komut onun bittiği andan oynar.
    const start = await simulate(latest.current, []).catch(() => []);
    // Sahnede ilk kalan hedef oynatılır (hepsi geçtiyse sonuncusu). Bir cihaz kapalıyken denenen hedef bu ağda oynatılamaz.
    const shows = task.goals.filter((g, i) => !g.without && res[i] === !res.includes(false));
    const goal = res.includes(false) ? shows[0] : shows.at(-1);
    if (!(await (goal ? run([commandOf(goal)], start.length) : run([])))) return;
    setResults(res);
    if (!res.every(Boolean)) return;
    if (playing?.began && playing.moves && playing.spent === undefined && activity?.puzzle?.id) keepBest(activity.puzzle.id, playing.moves);
    setPlay((p) => (p?.began && p.moves && p.spent === undefined ? { ...p, spent: Date.now() - p.began } : p));
  };

  const load = (doc: unknown) => show(fromDoc(doc));
  /** `begin`: bulmacanın açılış penceresi zaten görüldü. */
  const show = (raw: Loaded, begin = false) => {
    const next = roomy(raw);
    apply(next);
    setPlay(next.activity?.puzzle && !embed ? { start: keyOf(next), mark: markOf(next.activity), moves: 0, began: begin ? Date.now() : 0 } : null);
    setEpoch((n) => n + 1);
    setEditing(false);
    setSelected(null);
    setWire(null);
    setPull(null);
    setPhysical(false);
    setAdding(!next.nodes.length);
    const first = goalOf(next.activity);
    setFrom(first?.from ?? "");
    setGoal(first ? { value: goalTarget(first), typed: true } : null);
    setVerb(verbOf(first));
    setLadder(false);
    setWordy(false);
  };

  const pickExercise = (id: string) => {
    const ex = exercises.find((e) => e.id === id) ?? null;
    setExercise(ex);
    if (!ex) setActivity(null);
    if (ex) {
      load(ex.doc);
      setFrom(ex.goal.from);
      setGoal({ value: goalTarget(ex.goal), typed: true });
      setVerb(ex.goal.type === "web" ? "web" : "ping");
    }
  };

  const pickPuzzle = (p: Puzzle) => {
    setExercise(null);
    show({ ...fromDoc(p.doc), activity: { ...s.puzzle[p.id], goals: p.goals, puzzle: { id: p.id } } });
  };

  /** Ağ bütünüyle değişirken açık kalan ekran ve kutular kapanır. */
  const clear = () => {
    setEpoch((n) => n + 1);
    setShown(null);
    setSelected(null);
    setWire(null);
    setPull(null);
    setMenu(null);
    setPhysical(false);
    setAdding(false);
    setLadder(false);
    setEditing(false);
    setError(null);
    setShared(null);
  };
  const openStory = (story: StoryData) => {
    scene.current!.finish();
    if (!tale) {
      record(docKey); // bekleyen son değişiklik hikâyeden önce geçmişe girsin
      kept.current = { name, nodes, edges, places, rooms, areas, activity, tampered };
    }
    const told = localized(story, lang);
    apply({ ...roomy(fromDoc(told.doc)), name: story[lang].title });
    setTale({ story: told, at: -1 });
    clear();
  };
  const tell = (to: number) => {
    const at = Math.max(-1, Math.min(tale!.story.steps.length, to));
    // Ağ yalnız ortasında bir şeyi değişen hikâyede yeniden kurulur.
    if (tale!.story.steps.some((x) => x.patch)) {
      const next = roomy(fromDoc(docAt(tale!.story, at))).nodes;
      counted.current = JSON.stringify(toTopology(next, edges));
      setNodes(next);
    }
    setTale({ ...tale!, at });
  };
  const other: Lang = lang === "tr" ? "en" : "tr";
  const switchLang = () => {
    setLang(other);
    if (!tale) return;
    // Hikâyede cihaz adları da dile bağlıdır, ağ aynı adımdaki hâliyle öteki dilde kurulur.
    const story = localized(stories.find((x) => x.id === tale.story.id)!, other);
    apply({ ...roomy(fromDoc(docAt(story, tale.at))), name: story[other].title });
    setTale({ ...tale, story });
    setEpoch((n) => n + 1);
  };
  /** Geçilecek dilin adı, o dilde yazılır ve okunur. */
  const langButton = (
    <button type="button" lang={other} onClick={switchLang}>
      {other === "tr" ? "Türkçe" : "English"}
    </button>
  );
  const leave = () => {
    if (kept.current) apply(kept.current);
    kept.current = null;
    setTale(null);
    clear();
  };
  /** Hikâyenin ağı kullanıcının olur. Önceki ağ geri alma geçmişinde kalır. */
  const tinker = () => {
    const cmd = tale!.story.run.at(tale!.story.ready ?? -1);
    const had = kept.current!.nodes.length > 0;
    kept.current = null;
    setTale(null);
    setExercise(null);
    setPlay(null);
    clear();
    if (cmd) {
      setFrom(cmd.from);
      setGoal({ value: goalTarget(cmd), typed: true });
      setVerb(verbOf(cmd));
    }
    if (had) setShared({ text: s.tinkering });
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

  /** Dışarı verilen belge: hazır alıştırma açıksa görev metni de içine yazılır. */
  const outgoing = () => toDoc(nodes, edges, places, rooms, activity ?? (exercise && task), areas, !!activity && tampered, name);
  const save = () => saveFile(JSON.stringify(outgoing(), null, 2), name || task?.title || "", s.fileName);
  /** Bulmaca çözülürken bozuk ağın ilk hâli paylaşılır, linkte çözüm bulunmaz. */
  const linkOf = (keys: boolean) => makeLink(playing ? playing.start : JSON.stringify(keys ? outgoing() : withoutSecret(outgoing())));
  const copy = (text: string, done: string) => {
    setShareAt(null);
    return Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => setShared({ text: done }),
        () => setShared({ text: s.linkManual, link: text }),
      );
  };
  const makePuzzle = async (a: Activity, keys: boolean) => {
    try {
      const full = toDoc(nodes, edges, places, rooms, a, areas, false, name);
      const doc = keys ? full : withoutSecret(full);
      const net = { devices: doc.nodes.map((n) => n.device), links: doc.links };
      // Motorun açamadığı ağ bozuk bulmaca değil, bozuk belgedir.
      await simulate(net, []);
      // Linkteki ağ denenir: şifreler çıkarılınca sorun kendiliğinden kaybolabilir.
      if ((await judge(net, a.goals, simulate)).every(Boolean)) return false;
      const link = await makeLink(JSON.stringify(doc));
      setActivity(a);
      setTampered(false);
      setExercise(null);
      setPlay(null);
      setResults(null);
      setEditing(false);
      await copy(link, s.puzzleCopied);
    } catch (e) {
      setEditing(false);
      fail(e);
    }
    return true;
  };
  const shareResult = async () => copy(`${s.brag(playing!.moves)} ${await linkOf(true)}`, s.resultCopied);
  const saveCard = async () => {
    const title = task?.title ?? "";
    await saveBlob(await drawCard(fromDoc(JSON.parse(playing!.start)), s.fixed(playing!.moves), title), title, s.fileName, "png");
  };
  const accept = (next: Loaded, begin = false) => {
    setIncoming(null);
    setExercise(null);
    show(next, begin);
  };
  const follow = useRef(async () => {});
  follow.current = async () => {
    const id = linkedStory();
    if (id !== null) {
      window.history.replaceState(null, "", location.pathname + location.search);
      const story = stories.find((x) => x.id === id);
      if (story) return openStory(story);
      await simulate(latest.current, []).catch(() => {});
      return setError(s.noStory);
    }
    if (!hasLink()) return;
    // Linkteki ağ hikâyeninkiyle değil, kullanıcının kendi ağıyla karşılaştırılır.
    if (tale) {
      leave();
      await settle();
      return follow.current();
    }
    const hash = location.hash;
    // Adres hemen temizlenir: sayfa yenilenince aynı link yeniden sorulmaz.
    if (!embed) window.history.replaceState(null, "", location.pathname + location.search);
    try {
      const next = await readLink(hash);
      const key = keyOf(next);
      // Kaybolacak bir şey yoksa sorulmaz.
      if (embed || key === docKey || !nodes.length || docKey === keyOf(fromDoc(defaultDoc))) accept(next);
      else setIncoming(next);
    } catch (e) {
      // Açılış simülasyonu bitince eski uyarıları siler, bu uyarı ondan sonra yazılır.
      await simulate(latest.current, []).catch(() => {});
      setError(e instanceof NewerFile ? s.newerFile : s.badLink);
    }
  };
  useEffect(() => {
    const on = () => void follow.current();
    on();
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  /* Kablo çekme: ön yüzdeki boş port, cihazın kenarındaki uç ve menü aynı yerden başlar. */
  const isFree = (p: string) => !edges.some((e) => (e.source === node?.id && e.data.aPort === p) || (e.target === node?.id && e.data.bPort === p));
  const begin = (id: string, port?: string, keyboard = false) => {
    const d = byId.get(id)!.data;
    if (!d.ports.some((p) => freePorts(d, edges, portMedia(p.name)).length)) return setError(`${id}: ${s.noPort()}`);
    closeDevice();
    setAdding(false);
    setPhysical(false);
    setWire(null);
    setError(null);
    setOver(null);
    setPull({ from: id, port });
    if (keyboard) hopTo.current = true;
  };
  /** Klavyeyle başlandıysa odak bağlanabilecek ilk cihaza geçer. */
  const hopTo = useRef(false);
  useEffect(() => {
    if (!pulling || !hopTo.current) return;
    hopTo.current = false;
    const first = order.find((id) => pulling.plans.has(id));
    if (first) scene.current!.focusDevice(first);
  }, [pulling]);
  /** Portta basılı tutup sürüklemek de kabloyu çeker. Parmakla sürüklemek ön yüzü kaydırır. */
  const grab = (e: React.PointerEvent) => {
    const port = (e.target as HTMLElement).closest<HTMLElement>("[data-port]")?.dataset.port;
    if (!port || !selected || e.button || e.pointerType === "touch" || !isFree(port)) return;
    const [x, y, off] = [e.clientX, e.clientY, new AbortController()];
    const done = () => off.abort();
    addEventListener("pointerup", done, { signal: off.signal });
    addEventListener("pointercancel", done, { signal: off.signal });
    addEventListener("pointermove", (m) => Math.hypot(m.clientX - x, m.clientY - y) > 6 && (done(), begin(selected, port), scene.current!.tow()), { signal: off.signal });
  };
  const remember = (c: string) => {
    const next = { ...chosenCable, [CABLES[c].media]: c };
    setChosenCable(next);
    store("pigeon.cable", JSON.stringify(next));
  };
  const connect = (to: string, data: WireData) => {
    const id = `w-${pulling!.from}-${to}-${Date.now()}`;
    setEdges((es) => [...es, { id, source: pulling!.from, target: to, data }]);
    setPull(null);
    setWire(id);
    // Hedef port ve tür bağlandıktan sonra bu kartta değiştirilebilir.
    return () => {
      const r = document.querySelector(`.device[data-id="${CSS.escape(to)}"] button`)?.getBoundingClientRect();
      if (r) setMenu({ what: { type: "wire", id }, at: { x: r.right + 12, y: r.top } });
    };
  };

  /** `drop`: çekmeceden sürüklenen cihazın bırakıldığı ekran noktası. */
  const add = (kind: Kind, drop?: { x: number; y: number }) => {
    const position = drop ? scene.current!.pointToDoc(drop.x, drop.y) : scene.current!.room(kind);
    const id = nextId(nodes, s.shortName[kind]);
    const n = Number(id.slice(s.shortName[kind].length));
    // Yeni uç cihazlar çakışmayan bir adresle gelir, kullanıcı isterse değiştirir.
    const base = { pc: 0, laptop: 50, server: 100, printer: 150, wlc: 200 }[kind as string];
    // Telefon ve tablet gerçekte olduğu gibi adresini DHCP'den ister.
    const wifiOnly = kind === "phone" || kind === "tablet";
    // IP telefon adresini DHCP'den ister, numarası sırayla verilir (101, 102...).
    const auto = kind === "ipphone" ? { dhcpClient: true, number: String(100 + n) } : wifiOnly ? { dhcpClient: true } : {};
    // Ad sırası adresi garanti etmez: dil değişince ya da cihazın adı değişince aynı sıra yeniden verilir.
    const used = new Set(nodes.flatMap((x) => x.data.ports.map((p) => p.ip)));
    let host = (base ?? 0) + n;
    while (used.has(`10.0.0.${host}`)) host++;
    const data = base === undefined || host > 254 ? newDevice(kind, id, auto) : withIp(newDevice(kind, id), "eth0", `10.0.0.${host}`);
    setNodes((ns) => [...ns, { id, position, data }]);
    assign();
    // Çekilen kablo yeni cihaza uyuyorsa ona takılır, ikisi tek adımda geri alınır.
    const plan = pulling && planWire(byId.get(pulling.from)!.data, data, pull!.port, edges, cableOf);
    const card = plan && connect(id, plan);
    if (card) setAdding(false);
    setTimeout(() => {
      scene.current!.show(id);
      // Kart kamera yerine oturunca cihazın yanında açılır.
      if (card) setTimeout(card, 500);
    }, 50);
  };

  const setDevice = (d: Device) => setNodes((ns) => ns.map((n) => (n.id === d.id ? { ...n, data: d } : n)));
  const fail = (e: unknown) => setError(s.failure(e instanceof Error ? e.message : String(e)));

  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (embed) return;
    const k = e.key.toLowerCase();
    const t = e.target as HTMLElement;
    const typing = !!t.closest("input, textarea, select");
    // Açık kutu ve pencere kendi tuşlarını kendisi yönetir.
    if (document.querySelector(":popover-open, dialog[open]")) return;
    if (tale && !(desktop && (e.metaKey || e.ctrlKey))) {
      if (k === "escape") leave();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === "arrowright") tell(tale.at + 1);
      if (k === "arrowleft") tell(tale.at - 1);
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      if (desktop && ["=", "+", "-", "0"].includes(k)) {
        e.preventDefault();
        zoomBy(k === "0" ? 0 : k === "-" ? -0.1 : 0.1);
      }
      // Yazı alanında tarayıcının kendi geri alması çalışır.
      if ((k !== "z" && k !== "y") || typing || tale) return;
      e.preventDefault();
      scene.current!.finish();
      // Klavyeyle taşımanın kaydı önce belgeye yazılsın.
      return void setTimeout(() => steps_.current(k === "z" && !e.shiftKey));
    }
    if (k === "escape") {
      if (typing && !selected) return t.blur();
      if (pulling && !adding) (setPull(null), scene.current!.focusDevice(pulling.from));
      else if (adding) setAdding(false);
      else if (selected) closeDevice();
      else if (physical) setPhysical(false);
      else if (wire) setWire(null);
      else if (running) finish();
      return;
    }
    if (typing || selected || physical || pulling) return;
    if (k === "+" || k === "=") scene.current!.zoom(1.25);
    if (k === "-") scene.current!.zoom(0.8);
    if (k === "0") scene.current!.whole();
    if (k !== "delete" && k !== "backspace") return;
    const device = t.closest<HTMLElement>(".device")?.dataset.id;
    const cable = (t as unknown as SVGElement).dataset?.wire ?? wire;
    const room = t.closest<HTMLElement>(".room")?.dataset.room;
    if (device) removeDevice(device);
    else if (room) removeRoom(room);
    else if (cable) removeWire(cable);
  };
  const steps_ = useRef(step);
  steps_.current = step;
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  useEffect(() => {
    store("pigeon.lang", lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const node = byId.get(selected ?? last ?? "");
  const secret = hasSecret(toDoc(nodes, edges));
  useEffect(() => setVerb(doing), [doing]);

  /** Cümlenin parçasına dokununca açılan liste: değer, yazı, açıklama. */
  const choices = (): [string, string, string][] => {
    if (choice!.part === "from") return hosts.map((n) => [n.id, n.id, addressOf(n.id)]);
    if (choice!.part === "verb") return (["ping", "trace", "web", ...(canMail ? ["mail"] : []), ...(canCall ? ["call"] : [])] as Verb[]).map((v) => [v, s.verb[v], s.verbNote[v]]);
    return targets;
  };
  const choose = (v: string, typed = false) => {
    const { part } = choice!;
    if (part === "from") {
      if (doing === "call" && byId.get(v)?.data.kind !== "ipphone") setGoal(null);
      setFrom(v);
    } else if (part === "to") setGoal({ value: v, typed });
    else {
      // Numara ile adres birbirinin yerine geçmez.
      if ((v === "call") !== (doing === "call")) setGoal(null);
      setVerb(v as Verb);
    }
    setChoice(null);
    if (running) finish();
  };
  const menuItem = (label: string, fn: () => void, note?: string) => (
    <button
      key={label}
      type="button"
      onClick={() => {
        setMenu(null);
        fn();
      }}
    >
      {label}
      {note && <span>{note}</span>}
    </button>
  );
  const netItem = (label: string, fn: () => void, o: { note?: string; keep?: boolean; off?: boolean; title?: string } = {}) => (
    <button
      key={label}
      type="button"
      disabled={o.off}
      title={o.title}
      onClick={() => {
        if (!o.keep) setNetMenu(null);
        fn();
      }}
    >
      {label}
      {o.note && <span className="key">{o.note}</span>}
    </button>
  );
  // Bulmacanın hikâyesi tek cümledir, kısaltılmaz.
  const puzzled = !exercise && !!activity?.puzzle;
  const full = wordy || puzzled;
  const solved = playing?.spent !== undefined;
  const least = activity && leastOf(activity, s);
  const best = netMenu?.page === "puzzles" ? bests() : {};
  const mod = /Mac|iP/.test(navigator.platform) ? "⌘" : "Ctrl ";

  const stageView = (
      <main
        id="stage"
        ref={stage}
        inert={!!tale}
        aria-label={name || s.unnamed}
        onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
        onDrop={(e) => {
          const kind = e.dataTransfer.getData(DRAG) as Kind;
          if (!KINDS.includes(kind)) return;
          e.preventDefault();
          add(kind, { x: e.clientX, y: e.clientY });
        }}
      >
        <div id="world">
          <div id="devices" />
          <div id="rooms" />
          <svg id="under" />
          <svg id="over" aria-hidden="true" />
        </div>
        <div id="labels">
          <i id="pull" title={s.pullCable} />
        </div>
        {!nodes.length && !embed && <p id="empty">{s.emptyStage}</p>}
      </main>
  );
  const story = (lite?: ReactNode) => (
    <Story
      key={shown!.id}
      s={s}
      steps={steps}
      order={order}
      speed={speed}
      onSpeed={setSpeed}
      open={ladder}
      onOpen={(v) => (setLadder(v), v && setSelected(null))}
      height={ladderH}
      onHeight={(h) => (setLadderH(h), store("pigeon.ladder", String(h)))}
      onShow={(m, k) => scene.current!.play(m, k)}
      onStep={setNow}
      onBoot={shown!.since ? () => setShown({ ...shown!, id: ++generation.current, since: 0 }) : undefined}
      onDone={finish}
      cables={edges.map((e) => `${e.source} ${e.data.aPort}, ${e.target} ${e.data.bPort}`)}
      onPcap={(i) => {
        const { source, target } = edges[i];
        pcap(events.slice(shown!.since), i)
          .then((file) => saveBlob(file, `${source}-${target}`, s.fileName, "pcap"))
          .catch(fail);
      }}
      lite={lite}
      paused={!!selected}
    />
  );
  if (embed) {
    const full = (
      <>
        {langButton}
        <a href={fullPage()} target="_blank" rel="noopener">
          {s.openInPigeon}
        </a>
      </>
    );
    return (
      <>
        {stageView}
        <section id="face" inert />
        <footer>
          {running ? (
            story(full)
          ) : (
            <div id="story">
              <p id="say" className={error ? "bad" : ""} role="status">
                {error ?? (task?.title || name)}
              </p>
              <div className="controls">
                <button type="button" aria-label={s.play} title={s.play} disabled={!from || !!error} onClick={() => send(shownCommand())}>
                  <Icon name="play" />
                </button>
                {full}
              </div>
            </div>
          )}
        </footer>
      </>
    );
  }

  return (
    <>
      {stageView}

      <header id="top">
        <div className="title">
          <div className="net" inert={!!selected || !!tale}>
            {tale ? <h1 id="name">{name}</h1> : <input
              id="name"
              key={name}
              defaultValue={name}
              placeholder={task?.title || s.unnamed}
              maxLength={60}
              aria-label={s.networkName}
              spellCheck={false}
              onBlur={(e) => setName(e.target.value.trim())}
              onKeyDown={(e) => {
                if (e.key === "Escape") e.currentTarget.value = name;
                if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
              }}
            />}
            {!tale && <button id="more" type="button" aria-label={s.menu} title={s.menu} aria-haspopup="dialog" aria-expanded={!!netMenu} onClick={(e) => setNetMenu({ at: spotOf(e.currentTarget.parentElement!), page: "main" })}>
              <Icon name="open" />
            </button>}
          </div>
          <div className="focused" inert={!selected}>
            <button id="back" type="button" ref={back} onClick={closeDevice}>
              <Icon name="prev" />
              {name || task?.title || s.unnamed}
            </button>
            {node && (
              <h1 id="who">
                <Rename key={node.id} id={node.id} label={s.deviceName} onRename={rename} />
                <small>{s.kind[node.data.kind]}</small>
              </h1>
            )}
          </div>
          {task && (
            <section id="task" className={puzzled ? "puzzle" : ""} aria-label={s.task} inert={!!selected && !puzzled}>
              {!solved && (
                <p className={full ? "" : "short"}>
                  {name && task.title && <b>{task.title}. </b>}
                  {task.text || task.goals.map(goalText).join(", ")}
                </p>
              )}
              {tampered && !exercise && <p className="bad">{s.tampered}</p>}
              {full && results && task.goals.length > 1 && (
                <ul>
                  {task.goals.map((g, i) => (
                    <li key={i} className={results[i] ? "ok" : "bad"}>
                      <Icon name={results[i] ? "ok" : "bad"} /> {s.goal(g.from, s.verb[g.type as Verb], goalTarget(g), !!g.not, g.without)}
                    </li>
                  ))}
                </ul>
              )}
              {solved ? (
                <div className="solved" role="status">
                  <p>
                    <b className="ok">{s.repaired(playing.moves, playing.spent!)}</b>
                    {least && <span className="note">{least}</span>}
                  </p>
                  <div className="links">
                    <button type="button" className="go" onClick={() => shareResult().catch(fail)}>
                      {s.shareResult}
                    </button>
                    <button type="button" onClick={() => saveCard().catch(fail)}>
                      {s.resultCard}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="links">
                  <button type="button" onClick={check}>
                    {s.check}
                  </button>
                  {!puzzled && (
<button type="button" onClick={() => setWordy(!wordy)} aria-expanded={wordy}>
                    {wordy ? s.less : s.more}
                  </button>
)}
                  {playing && (
                    <span className="note">
                      {s.moves(playing.moves)}
                      {least && `, ${least.toLocaleLowerCase(lang)}`}
                    </span>
                  )}
                  <span role="status" className={results?.every(Boolean) ? "ok" : "bad"}>
                    {results && (task.goals.length > 1 ? s.score(results.filter(Boolean).length, results.length) : results[0] ? s.solved : s.notYet)}
                  </span>
                </div>
              )}
            </section>
          )}
        </div>
        {tale ? (
        <nav>
          <button type="button" onClick={leave}>
            {s.leaveStory}
          </button>
          {langButton}
        </nav>
        ) : (
        <nav inert={!!selected}>
          <button type="button" id="add" aria-expanded={adding} onClick={() => (setSelected(null), setPhysical(false), setAdding(!adding))}>
            {s.addDevice}
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={!!shareAt}
            onClick={(e) => setShareAt(spotOf(e.currentTarget, false, true))}
          >
            {s.share}
            {session.status !== "off" && <i className="led up round" />}
          </button>
          {langButton}
        </nav>
        )}
      </header>

      <section id="face" aria-label={s.ports} inert={!selected} onPointerDown={grab}>
        {node && <Faceplate key={node.id} s={s} device={node.data} edges={edges} byId={byId} picked={port} onPick={(p, keyboard) => (isFree(p) ? begin(node.id, p, keyboard) : (setPort(p), setTab("settings")))} />}
      </section>
      <aside id="settings" className={wide && tab === "console" ? "wide" : ""} aria-label={s.settings} inert={!selected}>
        {node && (
          <Inspector
            key={node.id}
            s={s}
            node={node}
            edges={edges}
            past={past}
            tab={tab}
            onTab={(t) => (setTab(t), setWide(false))}
            port={port}
            onChange={setDevice}
            onPort={setPort}
            onPlug={(p) => begin(node.id, p)}
            onUnplug={(w) => removeWire(w.id)}
            wide={wide}
            onWide={() => setWide(!wide)}
            console={<Console s={s} device={node.data} topology={topology} history={history} onDevice={setDevice} onRun={send} lang={lang} />}
          />
        )}
      </aside>

      <footer inert={adding || !!selected}>
        {running && story()}
        {tale ? (
          <TaleBar
            s={s}
            lang={lang}
            tale={tale}
            events={events}
            onAt={tell}
            onShow={(m, k) => scene.current?.play(m, k)}
            onLook={(ids) => scene.current?.tour(ids)}
            onTinker={tinker}
            onOpen={openStory}
            onLink={() => copy(storyLink(tale.story.id), s.storyCopied)}
          />
        ) : pulling ? (
          <div id="run">
            <p>
              {s.pulling(pulling.from, nowPulled!.aPort, portMedia(nowPulled!.aPort) === "wireless").map((part, i) =>
                part === "cable" ? (
                  <button key={i} type="button" aria-haspopup="dialog" aria-expanded={!!cableAt} onClick={(e) => setCableAt(spotOf(e.currentTarget, true))}>
                    {s.cableShort(nowPulled!.cable)}
                  </button>
                ) : (
                  part
                ),
              )}
            </p>
            <button className="go" type="button" onClick={() => setPull(null)}>
              {s.cancel}
            </button>
          </div>
        ) : (
        <form
          id="run"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          {from ? (
            <p>
              {s.sentence(doing === "call").map((part) =>
                part === "from" || part === "to" || part === "verb" ? (
                  <button key={part} type="button" aria-haspopup="dialog" aria-expanded={choice?.part === part} onClick={(e) => setChoice({ part, at: spotOf(e.currentTarget, true) })}>
                    {part === "from" ? from : part === "to" ? to || "…" : s.verb[doing]}
                  </button>
                ) : (
                  part
                ),
              )}
            </p>
          ) : (
            <p>{s.noHost}</p>
          )}
          <button className="go" disabled={!from || !to.trim()} title={from && !to.trim() ? s.noTarget : undefined}>
            {running ? s.again : s.run}
          </button>
        </form>
        )}
      </footer>

      <Drawer s={s} open={adding} onAdd={add} onRoom={drawRoom} onClose={() => setAdding(false)} />

      {physical && (
        <Physical
          s={s}
          nodes={nodes}
          edges={edges}
          byId={byId}
          places={places}
          rooms={rooms}
          onSelect={(id) => (setPhysical(false), openDevice(id))}
          onClose={() => setPhysical(false)}
          onPlace={(id, room) => {
            setPlaces((p) => ({ ...p, [id]: room }));
            // Çizili bir odaya taşınan cihaz sahnede de o odanın içine konur.
            const box = areas[room];
            const k = nodes.filter((n) => places[n.id] === room).length;
            if (box) setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, position: { x: box.x + 30 + (k % 3) * 125, y: box.y + 60 + Math.floor(k / 3) * 140 } } : n)));
          }}
          onRooms={(next, renamed) => (renamed ? renameRoom(...renamed) : setRooms(next))}
        />
      )}

      {pulling && (
        <div className="notice" role="status">
          <p>{pulling.plans.size ? s.pickSecond : s.noPeer}</p>
          {/* Nedeni imlecin yanında yazar, ekran okuyucuya buradan duyurulur. */}
          <span className="unseen">{over && pulling.why.has(over) ? `${over}: ${pulling.why.get(over)}` : ""}</span>
        </div>
      )}
      {cableAt && pulling && (
        <Pop at={cableAt} label={s.cableType} onClose={() => setCableAt(null)}>
          <div className="scroll">
            {Object.keys(CABLES)
              .filter((c) => (pull!.port ? CABLES[c].media === portMedia(pull!.port) : freePorts(byId.get(pulling.from)!.data, edges, CABLES[c].media).length))
              .map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    remember(c);
                    setPull({ from: pulling.from, port: pull!.port ?? freePorts(byId.get(pulling.from)!.data, edges, CABLES[c].media)[0] });
                    setCableAt(null);
                  }}
                >
                  {s.cableShort(c)}
                  {CABLES[c].mbps > 0 && <span>{s.speed(CABLES[c].mbps)}</span>}
                </button>
              ))}
          </div>
        </Pop>
      )}
      {(error || shared) && !pulling && (
        <div className={`notice ${error ? "bad" : ""}`} role={error ? "alert" : "status"}>
          <div>
            <p>{error ?? shared!.text}</p>
            {!error && shared!.link && <input readOnly value={shared!.link} onFocus={(e) => e.target.select()} aria-label={s.share} />}
          </div>
          <button type="button" onClick={() => (setError(null), setShared(null))}>
            {s.close}
          </button>
        </div>
      )}

      {choice && (
        <Pop key={choice.part} at={choice.at} label={choice.part === "from" ? s.pickFrom : choice.part === "to" ? s.destination : s.run} onClose={() => setChoice(null)}>
          <div className="scroll">
            {choices().map(([v, text, note], i) => (
              <button key={`${v}-${i}`} type="button" onClick={() => choose(v)}>
                {text}
                <span>{note}</span>
              </button>
            ))}
          </div>
          {choice.part === "to" && !targets.length && doing !== "call" && <p className="note">{s.noTarget}</p>}
          {choice.part === "to" && (
            <input
              placeholder={doing === "call" ? s.otherNumber : s.otherAddress}
              aria-label={s.destination}
              spellCheck={false}
              autoCapitalize="off"
              onKeyDown={(e) => {
                const v = e.currentTarget.value.trim();
                if (e.key !== "Enter" || !v) return;
                e.preventDefault();
                choose(v, true);
              }}
              onBlur={(e) => e.target.value.trim() && setGoal({ value: e.target.value.trim(), typed: true })}
            />
          )}
        </Pop>
      )}
      {menu && (menu.what.type !== "wire" || edges.some((e) => e.id === menu.what.id)) && (
        <Pop key={`${menu.what.id} ${menu.at.x}`} at={menu.at} label={menu.what.id} onClose={() => setMenu(null)}>
          {menu.what.type === "device" && byId.has(menu.what.id) && (
            <>
              {menuItem(s.settings, () => openDevice(menu.what.id))}
              {hasConsole(byId.get(menu.what.id)!.data.kind) && menuItem(s.console, () => openDevice(menu.what.id, "console"))}
              {menuItem(s.pullCable, () => begin(menu.what.id))}
              {menuItem(byId.get(menu.what.id)!.data.powered ? s.turnOff : s.turnOn, () => setDevice({ ...byId.get(menu.what.id)!.data, powered: !byId.get(menu.what.id)!.data.powered }))}
              {menuItem(s.removeDevice, () => removeDevice(menu.what.id))}
            </>
          )}
          {menu.what.type === "wire" && (
            <WireCard
              s={s}
              wire={edges.find((e) => e.id === menu.what.id)!}
              byId={byId}
              edges={edges}
              onChange={(d) => {
                setEdges((es) => es.map((e) => (e.id === menu.what.id ? { ...e, data: { ...e.data, ...d } } : e)));
                if (d.cable) remember(d.cable);
              }}
              onRemove={() => (setMenu(null), removeWire(menu.what.id))}
            />
          )}
          {menu.what.type === "room" && (
            <>
              <input
                data-first
                defaultValue={menu.what.id}
                aria-label={s.roomName}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => {
                  renameRoom(menu.what.id, e.target.value.trim());
                  setMenu(null);
                }}
              />
              <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => (setMenu(null), removeRoom(menu.what.id))}>
                {s.removeRoom}
              </button>
            </>
          )}
        </Pop>
      )}
      {netMenu && (
        <Pop key={netMenu.page} at={netMenu.at} label={s.menu} onClose={() => setNetMenu((m) => (m?.page === netMenu.page ? null : m))} className={netMenu.page === "main" ? "" : "broad"}>
          {netMenu.page !== "main" && netItem(`‹ ${s.menu}`, () => setNetMenu({ ...netMenu, page: "main" }), { keep: true })}
          {netMenu.page === "main" && (
            <>
              {netItem(s.stories, () => setNetMenu({ ...netMenu, page: "stories" }), { keep: true })}
              {netItem(s.puzzleMenu, () => setNetMenu({ ...netMenu, page: "puzzles" }), { keep: true })}
              {netItem(s.labs, () => setNetMenu({ ...netMenu, page: "labs" }), { keep: true })}
              {task && netItem(s.freePlay, () => pickExercise(""))}
              {netItem(activity && !activity.puzzle ? s.editActivity : s.writeActivity, () => setEditing("activity"), { title: s.activityHint })}
              {netItem(activity?.puzzle ? s.editPuzzle : s.writePuzzle, () => setEditing("puzzle"), { title: s.puzzleHint })}
              <hr />
              {netItem(s.newFile, () => (setExercise(null), load({ version: 2, nodes: [], links: [] })))}
              {netItem(s.open, open)}
              {netItem(s.save, () => save().catch(fail))}
              <hr />
              {netItem(s.undo, () => step(true), { note: `${mod}Z`, off: !hist.current.past.length && hist.current.current === docKey })}
              {netItem(s.redo, () => step(false), { note: `⇧${mod}Z`, off: !hist.current.future.length })}
              {netItem(s.fit, () => scene.current!.whole(), { note: "0" })}
              {netItem(s.watchBoot, () => events.length && (setSelected(null), setShown({ id: ++generation.current, since: 0, cmd: shown?.cmd ?? null })), { off: !events.length })}
              {netItem(s.physical, () => (setSelected(null), setAdding(false), setPhysical(true)))}
              <hr />
              {desktop && (
                <div className="size">
                  {s.textSize}
                  <span>
                    <button type="button" onClick={() => zoomBy(-0.1)} aria-label={s.smaller} title={s.smaller}>
                      A−
                    </button>
                    <button type="button" onClick={() => zoomBy(0.1)} aria-label={s.larger} title={s.larger}>
                      A+
                    </button>
                  </span>
                </div>
              )}
              {netItem(s.help, () => setNetMenu({ ...netMenu, page: "help" }), { keep: true })}
              {PUBLISHED && !desktop && (
                <a href={REPO} target="_blank" rel="noopener">
                  {s.github}
                </a>
              )}
            </>
          )}
          {netMenu.page === "stories" && (
            <>
              <p className="note">{s.storiesHint}</p>
              <div className="scroll">
                {GROUPS.map((g) => (
                  <Fragment key={g}>
                    <h3>{s.storyGroup[g]}</h3>
                    {stories
                      .filter((x) => x.group === g)
                      .map((x) => (
                        <button key={x.id} type="button" onClick={() => (setNetMenu(null), openStory(x))}>
                          {x[lang].title}
                        </button>
                      ))}
                  </Fragment>
                ))}
              </div>
            </>
          )}
          {netMenu.page === "labs" && (
            <>
              <p className="note">{s.labsHint}</p>
              <div className="scroll">
                {exercises.map((e) => (
                  <button key={e.id} type="button" aria-pressed={exercise?.id === e.id} onClick={() => (setNetMenu(null), pickExercise(e.id))}>
                    {s.exercise[e.id].title}
                  </button>
                ))}
              </div>
            </>
          )}
          {netMenu.page === "puzzles" && (
            <>
              <p className="note">{s.puzzlesHint}</p>
              <div className="scroll">
                {puzzles.map((p, i) => (
                  <Fragment key={p.id}>
                    {p.ref && !puzzles[i - 1].ref && (
                      <>
                        <h3>{s.hard}</h3>
                        <p className="note">{s.hardHint}</p>
                      </>
                    )}
                    <button type="button" onClick={() => (setNetMenu(null), pickPuzzle(p))}>
                      {s.puzzle[p.id].title}
                      <span>{best[p.id] ? s.best(best[p.id]) : p.min ? s.atLeast(p.min) : s.reference(p.ref!)}</span>
                    </button>
                  </Fragment>
                ))}
              </div>
            </>
          )}
          {netMenu.page === "help" && (
            <ul className="help">
              {s.helpLines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </Pop>
      )}
      {shareAt && (
        <Pop at={shareAt} label={s.share} onClose={() => setShareAt(null)} className="broad">
          {(!desktop || PUBLISHED) && <ShareCard s={s} title={name || task?.title || s.unnamed} secret={secret && !playing} onLink={linkOf} onCopy={copy} onError={fail} />}
          {desktop && PUBLISHED && <hr />}
          {desktop && (
            <>
              <CollabCard s={s} state={session} error={collabError} onHost={() => join()} onJoin={join} onStop={unshare} />
              <hr />
              <button
                type="button"
                title={s.lanHint}
                onClick={() => {
                  setShareAt(null);
                  scanLan()
                    .then((lan) => {
                      setExercise(null);
                      load(lanDoc(lan, s.me));
                      setFrom(s.me);
                      setGoal(lan.gateway ? { value: lan.gateway, typed: false } : null);
                      setError(lan.hosts.length ? null : s.lanEmpty);
                    })
                    .catch(() => setError(s.lanFailed));
                }}
              >
                {s.lan}
              </button>
              <p className="note">{s.lanHint}</p>
            </>
          )}
        </Pop>
      )}

      {editing && (
        <ActivityEditor
          s={s}
          activity={activity && told(activity, s)}
          hosts={hosts.map((n) => n.id)}
          secret={secret}
          puzzle={editing === "puzzle"}
          onPuzzle={makePuzzle}
          onClose={() => setEditing(false)}
          onApply={(a) => {
            setActivity(a);
            setTampered(false);
            setExercise(null);
            setResults(null);
            setEditing(false);
          }}
        />
      )}
      {playing?.began === 0 && <PuzzleIntro s={s} activity={activity!} onStart={() => setPlay({ ...playing, began: Date.now() })} />}
      {incoming?.activity?.puzzle && (
        <PuzzleIntro
          s={s}
          activity={incoming.activity}
          onStart={() => accept(incoming, true)}
          onSave={() =>
            save().then(
              () => accept(incoming, true),
              (e) => (setIncoming(null), fail(e)),
            )
          }
          onCancel={() => setIncoming(null)}
        />
      )}
      {incoming && !incoming.activity?.puzzle && (
        <LinkDialog
          s={s}
          doc={incoming}
          onOpen={() => accept(incoming)}
          onSaveOpen={() =>
            save().then(
              () => accept(incoming),
              (e) => (setIncoming(null), fail(e)),
            )
          }
          onCancel={() => setIncoming(null)}
        />
      )}
    </>
  );
}

/** Başlıktaki cihaz adı. Ad kabul edilmezse alan eski ada döner. */
function Rename({ id, label, onRename }: { id: string; label: string; onRename: (old: string, next: string) => void }) {
  const [tries, retry] = useReducer((n: number) => n + 1, 0);
  return <Field key={tries} value={id} onCommit={(v) => (onRename(id, v), retry())} aria-label={label} title={label} spellCheck={false} />;
}
