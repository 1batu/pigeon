// Kablonun kartı: türü, hızı ve iki ucundaki portlar. Kabloya tıklayınca ve yeni kablo takılınca açılır.
import type { S } from "./i18n";
import { CABLES, freePorts, portMedia, wireMbps, type DeviceNode, type Wire, type WireData } from "./model";

type Props = { s: S; wire: Wire; byId: Map<string, DeviceNode>; edges: Wire[]; onChange: (d: Partial<WireData>) => void; onRemove: () => void };

export function WireCard({ s, wire, byId, edges, onChange, onRemove }: Props) {
  const media = portMedia(wire.data.aPort);
  const end = (id: string, key: "aPort" | "bPort") => (
    <label className="row">
      <b>{id}</b>
      <select data-first={key === "bPort" || undefined} aria-label={`${id}, ${s.port}`} value={wire.data[key]} onChange={(e) => onChange({ [key]: e.target.value })}>
        {byId.get(id)!.data.ports.filter((p) => p.name === wire.data[key] || freePorts(byId.get(id)!.data, edges, media).includes(p.name)).map((p) => (
          <option key={p.name}>{p.name}</option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="wire-card" onKeyDown={(e) => (e.key === "Delete" || e.key === "Backspace") && onRemove()}>
      {end(wire.source, "aPort")}
      {end(wire.target, "bPort")}
      <label className="row">
        {s.cableType}
        <select value={wire.data.cable} onChange={(e) => onChange({ cable: e.target.value })}>
          {Object.keys(CABLES)
            .filter((c) => CABLES[c].media === media)
            .map((c) => (
              <option key={c} value={c}>
                {s.cableShort(c)}
              </option>
            ))}
        </select>
      </label>
      {media !== "console" && (
        <p className="row">
          {s.linkSpeed}
          <b>{s.speed(wireMbps(wire))}</b>
        </p>
      )}
      <button type="button" onClick={onRemove}>
        {s.unplug}
      </button>
    </div>
  );
}
