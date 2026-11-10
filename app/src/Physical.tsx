// Fiziksel görünüm: cihazlar konumlara (oda, kabin) yerleştirilir; konumlar arası kablolar listelenir.
// Konum yalnızca yerleşimi anlatır, simülasyonu etkilemez. Varsayılan konumun anahtarı boş dizgedir.
import type { Kind } from "./engine";
import { Faceplate } from "./Faceplate";
import type { S } from "./i18n";
import type { DeviceNode, Wire } from "./model";

type Props = {
  s: S;
  nodes: DeviceNode[];
  edges: Wire[];
  byId: Map<string, DeviceNode>;
  images: Record<Kind, string>;
  places: Record<string, string>;
  rooms: string[];
  selected: string | null;
  onSelect: (id: string) => void;
  onPlace: (id: string, room: string) => void;
  onRooms: (rooms: string[], renamed?: [string, string]) => void;
};

export function Physical({ s, nodes, edges, byId, images, places, rooms, selected, onSelect, onPlace, onRooms }: Props) {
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
    <section className="glass card physical">
      <div className="rooms">
        {all.map((room) => {
          const here = nodes.filter((n) => roomOf(n.id) === room);
          return (
            <div className="room" key={room}>
              {room === "" ? (
                <h3>{s.defaultRoom}</h3>
              ) : (
                <input
                  key={room}
                  className="room-name"
                  defaultValue={room}
                  aria-label={s.roomName}
                  onBlur={(e) => rename(room, e.target.value.trim())}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
              )}
              {!here.length && <p className="muted">{s.emptyRoom}</p>}
              {here.map((n) => (
                <div key={n.id} className={`tile ${selected === n.id ? "selected" : ""}`} onClick={() => onSelect(n.id)}>
                  <div className="row tile-head">
                    <img src={images[n.data.kind]} alt="" />
                    <b className="grow">{n.id}</b>
                    <select value={room} onChange={(e) => onPlace(n.id, e.target.value)} onClick={(e) => e.stopPropagation()} aria-label={`${n.id}: ${s.moveTo}`}>
                      {all.map((r) => (
                        <option key={r} value={r}>
                          {label(r)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Faceplate device={n.data} edges={edges} byId={byId} />
                </div>
              ))}
            </div>
          );
        })}
        <button className="add-room" onClick={addRoom}>
          ＋ {s.addRoom}
        </button>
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
