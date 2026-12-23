// Cihazın ön yüzü: fotoğraf varsa portlar fotoğrafın üstünde, yoksa çizilmiş panelde tıklanır.
// Takılı portta fişi, ışığı ve kablonun gittiği cihazın adını gösterir.
import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { art, front, type Rect } from "./devices";
import type { Device, Port } from "./engine";
import type { S } from "./i18n";
import { CABLES, portMedia, portOf, wiresOf, wireUp, type DeviceNode, type Media, type Wire } from "./model";

type Props = {
  s: S;
  device: Device;
  edges: Wire[];
  /** Verilirse takılı portların ışığı yanar. */
  byId?: Map<string, DeviceNode>;
  picked?: string;
  /** Verilirse portlar tıklanabilir olur. */
  onPick?: (port: string, keyboard: boolean) => void;
  /** Dar yerde çizilir, kablo adları daha erken alt satıra iner. */
  tight?: boolean;
};

/** Ön yüzün yüksekliğinin genişliğine oranı, kamera buna göre yer açar. */
export const faceRatio = (d: Device) => {
  const f = front(d.kind) ? art(d.kind).front : undefined;
  return f ? f.height / f.width : 0.14;
};

const SOCKETS: Record<Media, string> = {
  copper: "M2 6h5V3h4V1h10v2h4v3h5v17H2z",
  console: "M2 6h5V3h4V1h10v2h4v3h5v17H2z",
  fiber: "M1 7h30v11H1z",
  serial: "M3 6h26l-3 12H6z",
  coax: "M16 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z",
  power: "M5 3h22v18H5z",
  wireless: "M16 17.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z",
};
const DETAIL: Record<Media, string> = {
  copper: "M9 23v-5M11 23v-5M13 23v-5M15 23v-5M17 23v-5M19 23v-5M21 23v-5M23 23v-5",
  console: "M9 23v-5M11 23v-5M13 23v-5M15 23v-5M17 23v-5M19 23v-5M21 23v-5M23 23v-5",
  fiber: "M11 7v11M21 7v11",
  serial: "M9 10h14M10 14h12",
  coax: "M16 9.5v5M13.5 12h5",
  power: "M12 9v6M20 9v6",
  wireless: "M10 14a8.5 8.5 0 0 1 12 0M6.5 10a13.5 13.5 0 0 1 19 0M3 6a18.5 18.5 0 0 1 26 0",
};

const place = ({ x, y, w, h }: Rect): CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });

export function Faceplate({ s, device, edges, byId, picked, onPick, tight }: Props) {
  const wires = wiresOf(device.id, edges);
  const photo = front(device.kind);
  const face = photo ? art(device.kind).front : undefined;
  const spots = face?.ports ?? {};
  const onPhoto = device.ports.filter((p) => spots[p.name]);
  // Fotoğrafta olmayan portlar (kablosuz ve sonradan takılan modüller) altta çizilir.
  const drawn = device.ports.filter((p) => !spots[p.name]);
  const wireAt = (port: string) => wires.find((w) => portOf(device.id, w) === port);
  const peerOf = (w: Wire) => (w.source === device.id ? w.target : w.source);

  // Portlar tek sekme durağıdır, aralarında ok tuşlarıyla gezilir.
  const stop = [...onPhoto, ...drawn].filter(() => onPick);
  const [roving, setRoving] = useState(picked);
  const tab = [roving, picked].find((x) => stop.some((p) => p.name === x)) ?? stop[0]?.name;
  const walk = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = stop.findIndex((p) => p.name === (e.target as HTMLElement).dataset.port);
    const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: stop.length - 1 }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    const name = stop[(next + stop.length) % stop.length].name;
    e.currentTarget.querySelector<HTMLElement>(`[data-port="${CSS.escape(name)}"]`)?.focus();
  };
  const button = (p: Port, spot?: Rect) => {
    const wire = wireAt(p.name);
    const media = portMedia(p.name);
    return (
      <button
        key={p.name}
        type="button"
        className={spot ? "port" : `socket m-${media} ${wire ? "used" : ""}`}
        style={spot && place(spot)}
        disabled={!onPick}
        onClick={(e) => onPick?.(p.name, !e.detail)}
        data-port={p.name}
        tabIndex={p.name === tab ? 0 : -1}
        onFocus={() => setRoving(p.name)}
        title={p.name}
        aria-label={`${p.name}, ${wire ? peerOf(wire) : s.free}`}
        aria-pressed={onPick ? picked === p.name : undefined}
      >
        {!spot && (
          <>
            <svg viewBox="0 0 32 24" aria-hidden="true">
              <path className="hole" d={SOCKETS[media]} />
              <path className="pins" d={DETAIL[media]} />
            </svg>
            <span>
              {wire && byId && <i className={`led ${wireUp(byId, wire) ? "up" : ""}`} />}
              {p.name}
            </span>
            {wire && byId && <small>{peerOf(wire)}</small>}
          </>
        )}
      </button>
    );
  };

  // Komşu portların kablo adları birbirine binmesin diye sığmayan ad alt satıra iner.
  const rows: number[] = [];
  const plugged = onPhoto
    .flatMap((p) => {
      const wire = wireAt(p.name);
      return wire ? [{ p, wire, r: spots[p.name].port }] : [];
    })
    .sort((a, b) => a.r.x - b.r.x)
    .map((o) => {
      const x = o.r.x + o.r.w / 2;
      const half = ((peerOf(o.wire).length * 0.011 + 0.012) / 2) * (tight ? 2.4 : innerWidth < 768 ? 1.5 : Math.max(1, 950 / (innerWidth * 0.9 - 340)));
      let row = rows.findIndex((end) => end < x - half);
      if (row < 0) row = rows.length;
      rows[row] = x + half;
      return { ...o, x, row };
    });

  return (
    <div className={`faceplate ${device.powered ? "" : "off"}`} onKeyDown={walk}>
      {photo && face && (
        <div className="photo" style={byId && { marginBottom: `${1.4 + rows.length * 1.35}rem` }}>
          <img src={photo} alt="" width={face.width} height={face.height} />
          {face.power && device.powered && <i className="led up round" style={place(face.power)} />}
          {plugged.map(({ p, wire, r, x, row }) => {
            const lit = byId && wireUp(byId, wire);
            const light = spots[p.name].light;
            const media = CABLES[wire.data.cable]?.media;
            const y = r.y + r.h * 0.72;
            return (
              <div key={p.name} className="plugged">
                {light && lit && <i className="led up" style={place(light)} />}
                {byId && <i className={`drop s-${media} ${lit ? "" : "down"}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, height: `calc(${(1 - y) * 100}% + ${1 + row * 1.35}rem)` }} />}
                <i className="rj" style={place({ x: r.x + r.w * 0.17, y: r.y + r.h * 0.3, w: r.w * 0.66, h: r.h * 0.8 })}>
                  <svg viewBox="0 0 30 34" preserveAspectRatio="none">
                    <path d="M0 0h30v20H0z" fill={media === "copper" || media === "console" ? "#d9dadd" : "#55555a"} />
                    <path d="M9 0h12v15H9z" fill={media === "copper" || media === "console" ? "#f3f3f4" : "#6e6e74"} />
                    <path d="M4 20h22l-4 14H8z" fill="#3b3b3f" />
                  </svg>
                </i>
                {byId && (
                  <span className="peer" style={{ left: `${x * 100}%`, top: `calc(100% + ${1.1 + row * 1.35}rem)` }}>
                    {peerOf(wire)}
                  </span>
                )}
              </div>
            );
          })}
          {onPhoto.map((p) => button(p, spots[p.name].port))}
        </div>
      )}
      {drawn.length > 0 && <div className="sockets">{drawn.map((p) => button(p))}</div>}
    </div>
  );
}
