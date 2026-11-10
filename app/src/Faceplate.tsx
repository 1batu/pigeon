// Cihazın ön paneli: her port bir yuva. Kablo takarken porta tıklanır; panelde bağlantı durumunu gösterir.
import type { Device } from "./engine";
import { portMedia, portOf, wiresOf, wireUp, type DeviceNode, type Wire } from "./model";

type Props = {
  device: Device;
  edges: Wire[];
  /** Verilirse takılı portların ışığı yanar (yeşil açık, kırmızı kapalı). */
  byId?: Map<string, DeviceNode>;
  picked?: string;
  /** Verilirse boş portlar tıklanabilir olur. */
  onPick?: (port: string) => void;
};

export function Faceplate({ device, edges, byId, picked, onPick }: Props) {
  const wires = wiresOf(device.id, edges);
  return (
    <div className={`faceplate ${device.powered ? "" : "off"}`}>
      {device.ports.map((p) => {
        const wire = wires.find((w) => portOf(device.id, w) === p.name);
        const state = wire && byId ? (wireUp(byId, wire) ? "up" : "down") : "";
        return (
          <button
            key={p.name}
            type="button"
            className={`socket m-${portMedia(p.name)} ${wire ? "used" : ""} ${picked === p.name ? "picked" : ""} ${state}`}
            disabled={!onPick || !!wire}
            onClick={() => onPick?.(p.name)}
            title={p.name}
            aria-label={p.name}
            aria-pressed={picked === p.name}
          >
            <i />
            <small>{p.name}</small>
          </button>
        );
      })}
    </div>
  );
}
