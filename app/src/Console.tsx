// Cihaz konsolu: komutlar Rust motorunda çalışır; ayar değişirse belgeye yazılır, ping/tracert tuvalde oynar.
import { useEffect, useRef, useState } from "react";
import { complete, consoleExec, type Command, type Device, type Session, type Topology } from "./engine";
import type { S } from "./i18n";

type Props = {
  s: S;
  device: Device;
  topology: Topology;
  history: Command[];
  onDevice: (d: Device) => void;
  onRun: (c: Command) => void;
  onClose: () => void;
  lang: string;
};

export function Console({ s, device, topology, history, onDevice, onRun, onClose, lang }: Props) {
  const [lines, setLines] = useState<string[]>([]);
  const [session, setSession] = useState<Session>({ mode: "user" });
  const [prompt, setPrompt] = useState(`${device.id}> `);
  const [input, setInput] = useState("");
  const [past, setPast] = useState<string[]>([]);
  const [cursor, setCursor] = useState(0);
  const end = useRef<HTMLDivElement>(null);

  // Süslü parantez şart: yeni tarayıcılarda scrollIntoView Promise döndürür, effect onu temizleyici sanar.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines]);

  const submit = async () => {
    const line = input;
    setInput("");
    if (line.trim()) setPast((p) => [...p, line]);
    setCursor(past.length + 1);
    try {
      const r = await consoleExec(topology, history, device.id, { ...session, lang }, line);
      setLines((l) => [...l, prompt + line, ...r.output]);
      setSession(r.session);
      setPrompt(r.prompt);
      if (r.device) onDevice(r.device);
      if (r.run) onRun(r.run);
    } catch (e) {
      setLines((l) => [...l, prompt + line, `% ${e instanceof Error ? e.message : e}`]);
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") submit();
    else if (e.key === "Tab") {
      e.preventDefault();
      setInput(complete(device.kind, session.mode, input));
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.max(0, Math.min(past.length, cursor + (e.key === "ArrowUp" ? -1 : 1)));
      setCursor(next);
      setInput(past[next] ?? "");
    }
  };

  return (
    <section className="glass card console">
      <header>
        <h3>
          {s.console} · {device.id}
        </h3>
        <button onClick={onClose} aria-label={s.close}>
          ✕
        </button>
      </header>
      <div className="screen" onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
        <p className="muted">{s.consoleHint}</p>
        {lines.map((l, i) => (
          <pre key={i}>{l}</pre>
        ))}
        <div className="prompt" ref={end}>
          <span>{prompt}</span>
          <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} autoFocus spellCheck={false} autoCapitalize="off" aria-label={s.console} />
        </div>
      </div>
    </section>
  );
}
