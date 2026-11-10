// Kablo çekildikten sonra açılır: kullanıcı iki cihazın ön panelinde birer porta tıklar ve kablo türünü seçer.
import { useState } from "react";
import type { Device } from "./engine";
import { Faceplate } from "./Faceplate";
import type { S } from "./i18n";
import { CABLES, freePorts, portMedia, type Wire, type WireData } from "./model";

type Props = { s: S; a: Device; b: Device; edges: Wire[]; onConnect: (d: WireData) => void; onCancel: () => void };

export function CablePicker({ s, a, b, edges, onConnect, onCancel }: Props) {
  const options = (cable: string, d: Device) => freePorts(d, edges, CABLES[cable].media);
  const usable = (cable: string) => options(cable, a).length > 0 && options(cable, b).length > 0;
  // İlk uygun kablo: bakır varsa Cat6, yoksa iki tarafta da boş portu olan ilk tür.
  const [cable, setCable] = useState(() => ["cat6", ...Object.keys(CABLES)].find(usable) ?? "cat6");
  const [aPort, setAPort] = useState("");
  const [bPort, setBPort] = useState("");
  const pa = options(cable, a);
  const pb = options(cable, b);
  const chosenA = pa.includes(aPort) ? aPort : pa[0];
  const chosenB = pb.includes(bPort) ? bPort : pb[0];

  // Başka ortamdan bir porta tıklanırsa kablo türü o ortama geçer (fiber porta tıklayınca fiber kablo).
  const pick = (set: (v: string) => void) => (port: string) => {
    set(port);
    if (portMedia(port) !== CABLES[cable].media) setCable(Object.keys(CABLES).find((c) => CABLES[c].media === portMedia(port))!);
  };

  return (
    <div className="scrim" onClick={onCancel}>
      <form
        className="glass card dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (chosenA && chosenB) onConnect({ cable, aPort: chosenA, bPort: chosenB });
        }}
      >
        <h3>
          {s.connectTitle} · {a.id} ↔ {b.id}
        </h3>
        <p className="muted">{s.pickPorts}</p>
        <label className="field">
          {s.cableType}
          <select value={cable} onChange={(e) => setCable(e.target.value)} autoFocus>
            {Object.keys(CABLES).map((c) => (
              <option key={c} value={c} disabled={!usable(c)}>
                {s.cable[c]}
              </option>
            ))}
          </select>
        </label>
        {(
          [
            [a, chosenA, setAPort],
            [b, chosenB, setBPort],
          ] as const
        ).map(([d, chosen, set]) => (
          <div className="field" key={d.id}>
            {s.portOn(d.id)}: <b>{chosen ?? s.noFreePort}</b>
            <Faceplate device={d} edges={edges} picked={chosen} onPick={pick(set)} />
          </div>
        ))}
        <div className="row end">
          <button type="button" onClick={onCancel}>
            {s.cancel}
          </button>
          <button className="primary" disabled={!chosenA || !chosenB}>
            {s.connect}
          </button>
        </div>
      </form>
    </div>
  );
}
