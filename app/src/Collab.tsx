// Birlikte çalışma: Paylaş kutusunun içinde durur,: yerel ağda oturum açma ya da açık bir oturuma katılma (yalnız masaüstü).
import { useState } from "react";
import type { S } from "./i18n";

export type CollabState = { status: "off" | "host" | "joined"; addr: string; peers: number };
type Props = { s: S; state: CollabState; error: string | null; onHost: () => void; onJoin: (addr: string) => void; onStop: () => void };

export function CollabCard({ s, state, error, onHost, onJoin, onStop }: Props) {
  const [addr, setAddr] = useState("");
  return (
    <section className="collab">
      <h3>{s.collab}</h3>
      {state.status === "off" ? (
        <>
          <p className="note">{s.collabHint}</p>
          <div className="buttons">
            <button className="go" onClick={onHost}>
              {s.collabHost}
            </button>
          </div>
          <div className="join">
            <input value={addr} onChange={(e) => setAddr(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addr.trim() && onJoin(addr)} placeholder="192.168.1.20" aria-label={s.collabAddress} />
            <button onClick={() => onJoin(addr)} disabled={!addr.trim()}>
              {s.collabJoin}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>{state.status === "host" ? s.collabHosting(state.addr, Math.max(0, state.peers)) : s.collabJoined(state.addr)}</p>
          <div className="buttons">
            <button onClick={onStop}>{s.collabStop}</button>
          </div>
        </>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
    </section>
  );
}
