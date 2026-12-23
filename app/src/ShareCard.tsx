// Paylaş kutusu: link ve siteye gömme kodu. Link kutu açılınca hazırlanır ki kopyalama tıklamayla aynı anda olsun.
import { useEffect, useState } from "react";
import type { S } from "./i18n";
import { embedCode } from "./share";

type Props = { s: S; title: string; secret: boolean; onLink: (keys: boolean) => Promise<string>; onCopy: (text: string, done: string) => void; onError: (e: unknown) => void };

export function ShareCard({ s, title, secret, onLink, onCopy, onError }: Props) {
  const [keys, setKeys] = useState(false);
  const [link, setLink] = useState("");
  useEffect(() => {
    let old = false;
    setLink("");
    onLink(keys).then((l) => old || setLink(l), onError);
    return () => void (old = true);
  }, [keys]);
  const code = link && embedCode(link, title);
  return (
    <div className="secret">
      {secret && (
        <>
          <p>{s.shareSecret}</p>
          <label className="row">
            {s.shareWith}
            <input type="checkbox" checked={keys} onChange={(e) => setKeys(e.target.checked)} />
          </label>
        </>
      )}
      <button type="button" className="go" data-first disabled={!link} onClick={() => onCopy(link, s.linkCopied + (link.length > 8000 ? ` ${s.linkLong}` : ""))}>
        {s.copyLink}
      </button>
      <h3>{s.embed}</h3>
      <p className="note">{s.embedHint}</p>
      <textarea readOnly rows={3} value={code} aria-label={s.embed} spellCheck={false} onFocus={(e) => e.target.select()} />
      <button type="button" className="plain" disabled={!link} onClick={() => onCopy(code, s.codeCopied)}>
        {s.copyCode}
      </button>
    </div>
  );
}
