import { useEffect, useRef } from "react";
import type { SimEvent } from "./engine";
import type { S } from "./i18n";

type Props = {
  s: S;
  events: SimEvent[];
  now: number;
  endT: number;
  playing: boolean;
  picked: number | null;
  error: string | null;
  onSeek: (t: number) => void;
  onToggle: () => void;
  onPick: (index: number) => void;
};

const good = (e: SimEvent) =>
  e.type === "pingSucceeded" || e.type === "dhcpBound" || (e.type === "traceDone" && e.reached) || (e.type === "webDone" && e.ok) || (e.type === "dnsResolved" && !!e.ip) || (e.type === "apJoined" && !!e.controller) || ((e.type === "phoneRegistered" || e.type === "callDone") && e.ok);
const result = ["pingFailed", "dropped", "traceDone", "webDone", "dnsResolved", "apJoined", "phoneRegistered", "callDone"];
const tone = (e: SimEvent) => (good(e) ? "ok" : result.includes(e.type) ? "bad" : e.type === "transmit" || e.type === "traceHop" ? "" : "info");

export function Timeline({ s, events, now, endT, playing, picked, error, onSeek, onToggle, onPick }: Props) {
  const tick = Math.floor(now);
  const idle = !events.length;
  const visible = events.map((e, i) => [e, i] as const).filter(([e]) => e.t <= now);
  const last = useRef<HTMLLIElement>(null);

  // Oynatırken günlük son olayı takip etsin.
  useEffect(() => {
    if (playing) last.current?.scrollIntoView({ block: "nearest" });
  }, [visible.length, playing]);

  return (
    <footer className="glass timeline">
      <div className="transport">
        <button className="icon" onClick={() => onSeek(Math.max(0, Math.ceil(now) - 1))} disabled={idle} aria-label={s.prev} title={s.prev}>
          ⏮
        </button>
        <button className="icon primary" onClick={onToggle} disabled={idle} aria-label={playing ? s.pause : s.play} title={playing ? s.pause : s.play}>
          {playing ? "⏸" : "▶"}
        </button>
        <button className="icon" onClick={() => onSeek(Math.min(endT, Math.floor(now) + 1))} disabled={idle} aria-label={s.next} title={s.next}>
          ⏭
        </button>
        <input type="range" min={0} max={endT} step={0.01} value={now} onChange={(e) => onSeek(Number(e.target.value))} disabled={idle} aria-label="t" />
        <span className="clock">
          {tick} / {endT}
        </span>
      </div>
      {error && <p className="bad">{error}</p>}
      <ol className="log">
        {idle && <li className="muted">{s.noEvents}</li>}
        {visible.map(([e, i], n) => (
          <li
            key={i}
            ref={n === visible.length - 1 ? last : undefined}
            className={`${tone(e)} ${e.t === tick ? "current" : ""} ${picked === i ? "picked" : ""}`}
            onClick={() => onPick(i)}
          >
            <span className="t">{e.t}</span>
            {s.event(e)}
          </li>
        ))}
      </ol>
    </footer>
  );
}
