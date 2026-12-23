// Eğitmen için etkinlik hazırlama: başlık, görev metni ve puanlanacak hedefler. Dosyayla birlikte kaydedilir.
import { useState } from "react";
import type { Command } from "./engine";
import type { S } from "./i18n";
import { Dialog } from "./Pop";
import { goalText, parseGoal, type Activity } from "./model";

/** `puzzle`: etkinlik değil bulmaca hazırlanıyor, uygulamak linki de üretir. false dönerse ağ bozuk değildir. */
type Props = { s: S; activity: Activity | null; hosts: string[]; secret: boolean; puzzle: boolean; onApply: (a: Activity | null) => void; onPuzzle: (a: Activity, keys: boolean) => Promise<boolean>; onClose: () => void };

const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes as ArrayBuffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
/** Parolanın yavaş özeti: dosyadan parolanın kendisi geri çıkarılamasın diye. */
async function lockHash(password: string, salt: string) {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", text.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: text.encode(salt), iterations: 200_000 }, key, 256));
}

export function ActivityEditor({ s, activity, hosts, secret, puzzle, onApply, onPuzzle, onClose }: Props) {
  const [title, setTitle] = useState(activity?.title ?? "");
  const [text, setText] = useState(activity?.text ?? "");
  const [goals, setGoals] = useState(activity?.goals.map(goalText).join("\n") ?? "");
  const [password, setPassword] = useState("");
  // Kilitli etkinlik, parolası girilmeden düzenlenemez.
  const [unlocked, setUnlocked] = useState(!activity?.lock);
  const [wrong, setWrong] = useState(false);
  const [keys, setKeys] = useState(false);
  const [works, setWorks] = useState(false);
  const lines = goals.split("\n").filter((l) => l.trim());
  const parsed = lines.map(parseGoal);
  const bad = parsed.findIndex((g) => !g || !hosts.includes(g.from));

  const unlock = async () => {
    const ok = (await lockHash(password, activity!.lock!.salt)) === activity!.lock!.hash;
    setWrong(!ok);
    setUnlocked(ok);
  };
  const apply = async () => {
    if (puzzle) return setWorks(!(await onPuzzle({ title: title.trim(), text: text.trim(), goals: parsed as Command[], puzzle: {} }, keys)));
    const salt = hex(crypto.getRandomValues(new Uint8Array(8)));
    const lock = password ? { lock: { salt, hash: await lockHash(password, salt) } } : {};
    onApply({ title, text, goals: parsed as Command[], ...lock });
  };

  if (!unlocked)
    return (
      <Dialog label={s.activity} onClose={onClose}>
        <h2>{s.activity}</h2>
        <p>{s.locked}</p>
        <label className="field">
          {s.password}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && unlock()} />
        </label>
        <div className="buttons">
          {wrong && (
            <span className="bad" role="alert">
              {s.wrongPassword}
            </span>
          )}
          <button onClick={onClose}>{s.cancel}</button>
          <button className="go" onClick={unlock} disabled={!password}>
            {s.unlock}
          </button>
        </div>
      </Dialog>
    );
  return (
    <Dialog label={puzzle ? s.puzzles : s.activity} onClose={onClose} className="wide-window" sticky>
      <h2>{puzzle ? s.puzzles : s.activity}</h2>
      <p className="note">{puzzle ? s.puzzleHint : s.activityHint}</p>
      <label className="field">
        {s.activityTitle}
        <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        {puzzle ? s.puzzleStory : s.activityText}
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="field">
        {s.activityGoals}
        <textarea rows={3} value={goals} onChange={(e) => setGoals(e.target.value)} placeholder={"PC1 ping 10.0.0.2\nPC1 web www.site.com"} />
      </label>
      <p className="note">{bad >= 0 ? <span className="bad">{s.badGoal(lines[bad])}</span> : s.goalsHint}</p>
      {!puzzle && (
        <label className="field">
          {s.password}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={s.passwordHint} autoComplete="new-password" />
        </label>
      )}
      {puzzle && secret && (
        <>
          <p className="note">{s.shareSecret}</p>
          <label className="row">
            {s.shareWith}
            <input type="checkbox" checked={keys} onChange={(e) => setKeys(e.target.checked)} />
          </label>
        </>
      )}
      {works && (
        <p className="bad" role="alert">
          {s.puzzleWorks}
        </p>
      )}
      <div className="buttons">
        {activity && <button onClick={() => onApply(null)}>{puzzle ? s.removePuzzle : s.removeActivity}</button>}
        <button onClick={onClose}>{s.cancel}</button>
        <button className="go" disabled={!lines.length || bad >= 0 || (puzzle && !title.trim())} onClick={apply}>
          {puzzle ? s.puzzleLink : s.apply}
        </button>
      </div>
    </Dialog>
  );
}
