// Fiziksel görünüm: cihazlar konumlara (oda, kabin) yerleştirilir, konumlar arası kablolar listelenir.
// Konum yalnızca yerleşimi anlatır, simülasyonu etkilemez. Varsayılan konumun anahtarı boş dizgedir.
import { Shot } from "./Drawer";
import { Faceplate } from "./Faceplate";
import type { S } from "./i18n";
import type { DeviceNode, Wire } from "./model";

type Props = {
  s: S;
  nodes: DeviceNode[];
  edges: Wire[];
  byId: Map<string, DeviceNode>;
  places: Record<string, string>;
  rooms: string[];
  onSelect: (id: string) => void;
  onPlace: (id: string, room: string) => void;
  onRooms: (rooms: string[], renamed?: [string, string]) => void;
  onClose: () => void;
};

export function Physical({ s, nodes, edges, byId, places, rooms, onSelect, onPlace, onRooms, onClose }: Props) {
  const all = ["", ...rooms];
  const roomOf = (id: string) => (rooms.includes(places[id]) ? places[id] : "");
  const label = (room: string) => room || s.defaultRoom;

  const runs = new Map<string, number>();
  for (const e of edges) {
    const pair = [roomOf(e.source), roomOf(e.target)].sort();
    if (pair[0] !== pair[1]) runs.set(pair.join("\n"), (runs.get(pair.join("\n")) ?? 0) + 1);
  }

  const addRoom = () => {
    let n = rooms.length + 1;
    while (rooms.includes(`${s.roomName} ${n}`)) n++;
    onRooms([...rooms, `${s.roomName} ${n}`]);
  };
  const rename = (old: string, next: string) => {
    if (next && next !== old && !rooms.includes(next)) onRooms(rooms.map((r) => (r === old ? next : r)), [old, next]);
  };

  return (
    <section className="physical" aria-label={s.physical}>
      <header>
        <h1>{s.physical}</h1>
        <button onClick={addRoom}>{s.addRoom}</button>
        <button onClick={onClose} autoFocus>
          {s.logical}
        </button>
      </header>
      <div className="rooms">
        {all.map((room) => {
          const here = nodes.filter((n) => roomOf(n.id) === room);
          return (
            <div className="place" key={room}>
              {room === "" ? (
                <h2>{s.defaultRoom}</h2>
              ) : (
                <input
                  key={room}
                  defaultValue={room}
                  aria-label={s.roomName}
                  onBlur={(e) => rename(room, e.target.value.trim())}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
              )}
              {!here.length && <p className="note">{s.emptyRoom}</p>}
              {here.map((n) => (
                <div key={n.id} className="tile">
                  <div className="tile-head">
                    <button className="tile-name" onClick={() => onSelect(n.id)}>
                      <Shot kind={n.data.kind} />
                      <b>{n.id}</b>
                    </button>
                    <select value={room} onChange={(e) => onPlace(n.id, e.target.value)} aria-label={`${n.id}: ${s.moveTo}`}>
                      {all.map((r) => (
                        <option key={r} value={r}>
                          {label(r)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Faceplate tight s={s} device={n.data} edges={edges} byId={byId} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {runs.size > 0 && (
        <ul className="runs">
          {[...runs].map(([pair, n]) => {
            const [a, b] = pair.split("\n");
            return <li key={pair}>{s.cablesBetween(label(a), label(b), n)}</li>;
          })}
        </ul>
      )}
    </section>
  );
}
