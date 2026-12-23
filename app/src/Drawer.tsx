// Cihaz ekleme çekmecesi: tıklayınca boş yere konur, sahneye sürüklenince bırakılan yere.
import { useEffect, useRef } from "react";
import { art, bench } from "./devices";
import type { Kind } from "./engine";
import type { S } from "./i18n";

const SHELF = {
  end: ["pc", "laptop", "server", "printer", "phone", "tablet", "ipphone"],
  switching: ["switch", "l3switch", "hub", "bridge", "repeater"],
  routing: ["router", "firewall", "modem", "cloud"],
  wireless: ["homerouter", "ap", "lap", "wlc", "mesh", "powerline"],
} satisfies Record<string, Kind[]>;
/** Çekmeceden sürüklenen cihazın türü bu adla taşınır. */
export const DRAG = "application/x-pigeon-kind";

type Props = { s: S; open: boolean; onAdd: (kind: Kind) => void; onRoom: () => void; onClose: () => void };

export function Drawer({ s, open, onAdd, onRoom, onClose }: Props) {
  const close = useRef<HTMLButtonElement>(null);
  // Raftaki görseller ilk açılışta iner, sayfanın yükünü artırmaz.
  const seen = useRef(false);
  seen.current ||= open;
  useEffect(() => {
    if (open) close.current?.focus({ preventScroll: true });
  }, [open]);
  return (
    <section id="drawer" aria-label={s.addDevice} inert={!open}>
      <header>
        <h2>{s.addDevice}</h2>
        <button type="button" onClick={onRoom} title={s.drawRoomHint}>
          {s.drawRoom}
        </button>
        <button type="button" onClick={onClose} ref={close}>
          {s.close}
        </button>
      </header>
      <div className="range">
        {seen.current && (Object.keys(SHELF) as (keyof typeof SHELF)[]).map((g) => (
          <section key={g}>
            <h3>{s.shelfGroups[g]}</h3>
            <div>
              {SHELF[g].map((k) => (
                <button key={k} type="button" onClick={() => onAdd(k)} draggable onDragStart={(e) => e.dataTransfer.setData(DRAG, k)}>
                  <Shot kind={k} />
                  <b>{s.kind[k]}</b>
                  <small>{s.kindNote[k]}</small>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

/** Görselin yalnız cihaz olan kısmı, kutunun tabanına oturur. Telefon gibi küçük cihaz da seçilsin ama switch kadar büyümesin. */
export function Shot({ kind }: { kind: Kind }) {
  const { x, y, w, h } = art(kind).bench.footprint;
  const z = Math.min(1 / w, 0.78 / h, 1.9);
  return (
    <span className="shot">
      <img src={bench(kind)} alt="" draggable={false} loading="lazy" style={{ width: `${z * 100}%`, left: `${(0.5 - (x + w / 2) * z) * 100}%`, bottom: `calc(${-(1 - y - h) * z} * var(--shot))` }} />
    </span>
  );
}
