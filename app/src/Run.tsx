// Alt satır: komut cümlesi, çalışan adımın anlatımı, zaman çubuğu ve bütün adımların merdiveni.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { SimEvent, Transmit } from "./engine";
import { type S, type Tone } from "./i18n";
import { Icon } from "./Icon";
import { Pop, spotOf, type Spot } from "./Pop";
import type { Moment } from "./scene";

export type Step = { t: number; events: SimEvent[]; text: string; tone: Tone; moment: Moment };
const TICK_MS = 1000;
const SPEEDS = [0.5, 1, 2, 4];

const sent = (e: SimEvent): e is Transmit => e.type === "transmit";
/** Çerçeveyi yok saymak ağın olağan işleyişidir, merdivende gösterilmez. */
const usual = (e: SimEvent) => e.type === "dropped" && e.reason === "notForMe";

export function toSteps(events: SimEvent[], tell: (group: SimEvent[]) => { text: string; tone: Tone }): Step[] {
  const groups = new Map<number, SimEvent[]>();
  for (const e of events) groups.set(e.t, [...(groups.get(e.t) ?? []), e]);
  return [...groups].map(([t, group]) => {
    const said = tell(group);
    return { t, events: group, ...said, moment: { moving: group.filter(sent), busy: new Set(group.flatMap((e) => (sent(e) ? [e.from, e.to] : usual(e) ? [] : [e.device]))), bad: said.tone === "bad" } };
  });
}

type Props = {
  s: S;
  steps: Step[];
  /** Merdivenin sütunları, cihazların soldan sağa dizilişi. */
  order: string[];
  speed: number;
  onSpeed: (x: number) => void;
  open: boolean;
  onOpen: (v: boolean) => void;
  height: number;
  onHeight: (h: number) => void;
  /** Sahneye gösterilecek an. */
  onShow: (m: Moment, k: number) => void;
  onStep: (t: number) => void;
  onBoot?: () => void;
  onDone: () => void;
  /** Kabloların adı, olaylardaki sırayla. */
  cables: string[];
  /** Gösterilen adımlarda bu kablodan geçenleri indirir. */
  onPcap: (link: number) => void;
  /** Gömülü görünümde yalnız oynatma kalır, yanında bu durur. */
  lite?: ReactNode;
  /** Cihaz ekranı açık, anlatım görünmüyor. Oynatma durur, dönünce kaldığı adımda bekler. */
  paused?: boolean;
};

export function Story({ s, steps, order, speed, onSpeed, open, onOpen, height, onHeight, onShow, onStep, onBoot, onDone, cables, onPcap, lite, paused = false }: Props) {
  // Zaman her karede değişir, React'e yalnız adım değişince haber verilir.
  // Konsoldan verilen komut görünmeden çalışır, sonucuyla başlar ki tablolar dolsun.
  const now = useRef(paused ? steps.length : 0);
  const [i, setI] = useState(paused ? steps.length - 1 : 0);
  const [playing, setPlaying] = useState(!paused);
  const [picked, setPicked] = useState<number | null>(null);
  const [menu, setMenu] = useState<Spot | null>(null);
  const bar = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const step = steps[i] ?? steps[0];

  const show = (at: number) => {
    now.current = Math.max(0, Math.min(steps.length, at));
    const n = Math.min(steps.length - 1, Math.floor(now.current));
    onShow(steps[n].moment, now.current - n);
    bar.current!.style.width = `${(now.current / steps.length) * 100}%`;
    setI(n);
  };
  useEffect(() => onStep(step.t), [step]);
  useLayoutEffect(() => {
    if (paused) setPlaying(false);
  }, [paused]);
  // Yerleşim aşamasında temizlenir, yoksa kapanan anlatım sahneye bir kare daha çizer.
  useLayoutEffect(() => {
    show(now.current);
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (ts: number) => {
      show(now.current + ((ts - last) / TICK_MS) * speed);
      last = ts;
      if (now.current >= steps.length) setPlaying(false);
      else raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, steps]);
  const jump = (n: number) => {
    setPlaying(false);
    show(Math.max(0, Math.min(steps.length - 1, n)) + 0.5);
  };
  const seek = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    setPlaying(false);
    show(((x - r.left) / r.width) * steps.length);
  };

  // Hız, oynat düğmesine uzun basınca ya da sağ tıkla açılır.
  const press = useRef(0);
  const held = useRef(false);

  return (
    <>
      <div
        id="track"
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={s.time}
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={i + 1}
        aria-valuetext={step.text}
        onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), seek(e.clientX))}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && seek(e.clientX)}
        onKeyDown={(e) => {
          const to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: steps.length - 1 }[e.key];
          if (to === undefined) return;
          e.preventDefault();
          jump(to);
        }}
      >
        <i ref={bar} />
      </div>
      <div id="story">
        <p id="say" role="status" className={step.tone}>
          {step.text}
        </p>
        <div className="controls">
          {!lite && <button type="button" onClick={() => jump(i - 1)} aria-label={s.prev} title={s.prev}>
            <Icon name="prev" />
          </button>}
          <button
            type="button"
            aria-label={playing ? s.pause : s.play}
            title={`${playing ? s.pause : s.play}, ${s.playSpeed.toLocaleLowerCase()} ${speed}×`}
            onPointerDown={(e) => {
              const at = spotOf(e.currentTarget, true);
              held.current = false;
              press.current = window.setTimeout(() => ((held.current = true), setMenu(at)), 500);
            }}
            onPointerUp={() => clearTimeout(press.current)}
            onPointerLeave={() => clearTimeout(press.current)}
            onContextMenu={(e) => (e.preventDefault(), clearTimeout(press.current), setMenu(spotOf(e.currentTarget, true)))}
            onClick={() => {
              if (held.current) return void (held.current = false);
              if (now.current >= steps.length) now.current = 0;
              setPlaying(!playing);
            }}
          >
            <Icon name={playing ? "pause" : "play"} />
          </button>
          {lite ?? <>
          <button type="button" onClick={() => jump(i + 1)} aria-label={s.next} title={s.next}>
            <Icon name="next" />
          </button>
          <button type="button" onClick={() => onOpen(!open)} aria-expanded={open}>
            {open ? s.ladderHide : s.ladder}
          </button>
          <button type="button" onClick={onDone}>
            {s.done}
          </button>
          </>}
        </div>
      </div>
      {open && (
        <Ladder
          s={s}
          steps={steps}
          order={order}
          at={i}
          playing={playing}
          picked={picked}
          height={height}
          onHeight={onHeight}
          onBoot={onBoot}
          cables={cables}
          onPcap={onPcap}
          onPeek={(n) => !playing && onShow(steps[n ?? i].moment, n === null ? now.current - i : 0.5)}
          onPick={(n) => (setPicked(n === picked ? null : n), jump(n))}
        />
      )}
      {menu && (
        <Pop at={menu} label={s.playSpeed} onClose={() => setMenu(null)}>
          {SPEEDS.map((x) => (
            <button key={x} type="button" aria-pressed={x === speed} onClick={() => (onSpeed(x), setMenu(null))}>
              {x.toLocaleString(document.documentElement.lang)}×
            </button>
          ))}
        </Pop>
      )}
    </>
  );
}

type LadderProps = { s: S; steps: Step[]; order: string[]; at: number; playing: boolean; picked: number | null; height: number; onHeight: (h: number) => void; onBoot?: () => void; cables: string[]; onPcap: (link: number) => void; onPeek: (n: number | null) => void; onPick: (n: number) => void };
function Ladder({ s, steps, order, at, playing, picked, height, onHeight, onBoot, cables, onPcap, onPeek, onPick }: LadderProps) {
  const list = useRef<HTMLOListElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const [o, row] = [list.current!, list.current!.children[at] as HTMLElement | undefined];
    if (!row) return;
    // Elle seçilen satır zaten görünür, liste yalnız oynatırken peşinden gider.
    if (playing || first.current || row.offsetTop < o.scrollTop || row.offsetTop > o.scrollTop + o.clientHeight - 32) o.scrollTop = row.offsetTop - o.clientHeight / 2;
    first.current = false;
  }, [at, playing]);
  // Açılan katmanlar listenin altında kalmasın.
  useEffect(() => {
    if (picked !== null) list.current!.children[picked]?.scrollIntoView({ block: "nearest" });
  }, [picked]);
  // Kalabalık ağda yalnız adımlarda işi olan cihazlar sütun olur.
  const cols = useMemo(() => {
    if (order.length <= 8) return order;
    const busy = new Set(steps.flatMap((x) => [...x.moment.busy]));
    return order.filter((id) => busy.has(id));
  }, [order, steps]);
  const rowOf = (e: { target: EventTarget }) => {
    const n = (e.target as HTMLElement).closest<HTMLElement>("[data-i]")?.dataset.i;
    return n === undefined ? null : Number(n);
  };
  // Paket geçen kablolar. İlki seçili gelir.
  const [capture, setCapture] = useState<Spot | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const busy = useMemo(() => {
    const count = new Map<number, number>();
    for (const e of steps.flatMap((x) => x.moment.moving)) count.set(e.link, (count.get(e.link) ?? 0) + 1);
    return [...count].sort((a, b) => a[0] - b[0]);
  }, [steps]);
  const size = (h: number) => onHeight(Math.round(Math.min(innerHeight * 0.6, Math.max(110, h))));
  return (
    <div id="ladder" style={{ "--n": cols.length } as CSSProperties}>
      <div
        className="grip"
        role="separator"
        aria-orientation="horizontal"
        aria-label={s.resizeTrace}
        aria-valuenow={height || undefined}
        title={s.resizeTrace}
        tabIndex={0}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && size(list.current!.getBoundingClientRect().bottom - e.clientY - 40)}
        onDoubleClick={() => onHeight(0)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          size(list.current!.offsetHeight + (e.key === "ArrowUp" ? 24 : -24));
        }}
      />
      <div className="cols">
        <div className="lane">
          {cols.map((c) => (
            <span key={c} title={c}>
              {c}
            </span>
          ))}
        </div>
        <div className="tools">
          {onBoot && (
            <button type="button" onClick={onBoot}>
              {s.fromBoot}
            </button>
          )}
          {busy.length > 0 && (
            <button type="button" aria-haspopup="dialog" aria-expanded={!!capture} onClick={(e) => setCapture(spotOf(e.currentTarget, true, true))}>
              {s.wireshark}
            </button>
          )}
        </div>
      </div>
      {capture && (
        <Pop at={capture} label={s.wireshark} onClose={() => setCapture(null)}>
          <p className="note">{s.whichCable}</p>
          <div className="scroll">
            {busy.map(([link, n], i) => (
              <button key={link} type="button" aria-pressed={chosen === link || (i === 0 && !busy.some(([l]) => l === chosen))} onClick={() => setChosen(link)}>
                {cables[link]}
                <span>{s.packets(n)}</span>
              </button>
            ))}
          </div>
          <div className="secret">
            <button
              type="button"
              className="go"
              onClick={() => {
                onPcap(busy.find(([l]) => l === chosen)?.[0] ?? busy[0][0]);
                setCapture(null);
              }}
            >
              {s.download}
            </button>
          </div>
        </Pop>
      )}
      <ol
        ref={list}
        style={height ? { height } : undefined}
        onMouseOver={(e) => onPeek(rowOf(e))}
        onMouseLeave={() => onPeek(null)}
        onClick={(e) => {
          const n = (e.target as HTMLElement).closest("button") ? rowOf(e) : null;
          if (n !== null) onPick(n);
        }}
      >
        {steps.map((x, n) => (
          <Row key={n} s={s} step={x} n={n} cols={cols} state={n === at ? "now past" : n < at ? "past" : ""} open={picked === n} />
        ))}
      </ol>
    </div>
  );
}

const Row = memo(function Row({ s, step, n, cols, state, open }: { s: S; step: Step; n: number; cols: string[]; state: string; open: boolean }) {
  const x = (id: string) => ((cols.indexOf(id) + 0.5) / cols.length) * 100;
  return (
    <li data-i={n} className={`${state} ${step.tone === "bad" ? "fail" : step.tone}`}>
      <button type="button" aria-expanded={open} aria-current={state.startsWith("now") ? "step" : undefined}>
        <span className="lane">
          {step.events.map((e, k) =>
            sent(e) ? (
              <i key={k} className={`hop ${x(e.to) < x(e.from) ? "left" : ""}`} style={{ left: `${Math.min(x(e.from), x(e.to))}%`, width: `${Math.abs(x(e.to) - x(e.from))}%` }} />
            ) : usual(e) || !e.device ? null : (
              <i key={k} className="spot" style={{ left: `${x(e.device)}%` }} />
            ),
          )}
        </span>
        <span>{step.text}</span>
      </button>
      {open && (
        <div className="detail">
          {step.events.map((e, k) => (
            <div key={k}>
              <p>{s.event(e)}</p>
              {sent(e) && (
                <div className="layers">
                  {layersOf(s, e).map(([name, rows]) => (
                    <dl key={name}>
                      <dt className="layer-name">{name}</dt>
                      {rows.map(([a, b]) => (
                        <div key={a}>
                          <dt>{a}</dt>
                          <dd>{b}</dd>
                        </div>
                      ))}
                    </dl>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </li>
  );
});

/** Servislerin protokol adları, çevrilmez. */
const PROTOCOL = { web: "HTTP", ftp: "FTP", mail: "SMTP", ntp: "NTP", tftp: "TFTP" };

/** Çerçevenin iç içe katmanları, dıştan içe. */
function layersOf(s: S, e: Transmit) {
  const p = e.frame.payload;
  const { layerField: f, layerValue: v } = s;
  const eth: (readonly [string, string])[] = [[s.source, e.frame.src], [s.destination, e.frame.dst]];
  if (e.frame.vlan) eth.push(["VLAN", String(e.frame.vlan)]);
  const layers: [string, (readonly [string, string])[]][] = [["Ethernet", eth]];
  if (p.type === "ip") {
    layers.push(["IP", [[s.source, p.src], [s.destination, p.dst], ["TTL", String(p.ttl)]]]);
    const b = p.body;
    if (b.type === "udp" || b.type === "tcp") {
      layers.push([b.type.toUpperCase(), [[s.source, String(b.sport)], [s.destination, String(b.dport)]]]);
      const app = b.app;
      if (app.type === "dnsQuery" || app.type === "dnsAnswer") layers.push(["DNS", [[f.name, app.name], ...(app.type === "dnsAnswer" ? [[f.address, app.ip ?? "—"] as const] : [])]]);
      else if (app.type === "httpGet") layers.push(["HTTP", [["GET", app.host]]]);
      else if (app.type === "httpOk") layers.push(["HTTP", [[f.status, v.httpOk]]]);
      else if (app.type === "sip") layers.push(["SIP", [[f.message, v[app.op]], [f.number, app.number]]]);
      else if (app.type === "hello" || app.type === "ready") layers.push([PROTOCOL[app.service], [[f.message, v[app.type]]]]);
      else layers[layers.length - 1][1].push([f.flag, app.type === "synAck" ? "SYN-ACK" : app.type.toUpperCase()]);
    } else layers.push(["ICMP", [[f.type, v[b.type]], ...("seq" in b ? [[f.seq, String(b.seq)] as const] : [])]]);
  } else if (p.type === "dhcp") {
    layers.push(["DHCP", [[f.type, v[p.op]], [f.client, p.client], ["IP", p.ip ?? "—"], [s.gateway, p.gateway ?? "—"], ["DNS", p.dns ?? "—"], [f.server, p.server ?? "—"], [f.relay, p.relay ?? "—"]]]);
  } else if (p.type === "ndSolicit" || p.type === "ndAdvert") {
    layers.push(["ICMPv6", [[f.type, v[p.type]], [f.sender, p.sender], [f.target, p.target]]]);
  } else if (p.type === "routerAdvert") {
    layers.push(["ICMPv6", [[f.type, v[p.type]], [f.prefix, `${p.prefix}/${p.prefixLen}`], ["Router", p.router]]]);
  } else if (p.type === "bpdu") {
    layers.push(["STP", [[f.root, p.root]]]);
  } else if (p.type === "capwap") {
    layers.push(["CAPWAP", [[f.type, p.join ? v.capwapJoin : v.capwapDiscovery]]]);
  } else if (p.type === "routeUpdate") {
    layers.push([p.proto.toUpperCase(), [[f.networks, String(p.routes)]]]);
  } else {
    layers.push(["ARP", [[f.senderIp, p.senderIp], [f.targetIp, p.targetIp]]]);
  }
  return layers;
}
