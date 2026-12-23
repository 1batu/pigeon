// "Nasıl çalışır?" hikâyesi: alt satırda soru, adım adım cümleler ve sonda denenecekler. Ağ üstte aynı anda görünür.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { SimEvent, Transmit } from "./engine";
import { desktop } from "./files";
import type { Lang, S } from "./i18n";
import { Icon } from "./Icon";
import type { Moment } from "./scene";
import { stories, type Story, type StoryStep } from "./stories";

/** Açık hikâye. `at`: -1 soru, sonra adımlar, adım sayısına eşitse kapanış. */
export type Tale = { story: Story; at: number };

export const GROUPS = ["home", "internet", "work", "security"] as const;
/** Menüdeki sıra, sıradaki hikâye de buna göre seçilir. */
const shelf = GROUPS.flatMap((g) => stories.filter((x) => x.group === g));

/** Adımın gösterdiği paket. Aynı anda ağda dolaşan başka paketler cümleyi bölmesin diye yalnız o çizilir. */
const packetOf = (step: StoryStep, events: SimEvent[]) => {
  const a = step.at;
  if (!a) return undefined;
  const fits = (e: SimEvent): e is Transmit =>
    e.type === "transmit" && (a.link ?? e.link) === e.link && (a.from ?? e.from) === e.from && (a.to ?? e.to) === e.to && (a.payload ?? e.frame.payload.type) === e.frame.payload.type;
  return events.filter(fits)[a.nth ?? 0];
};

type Props = {
  s: S;
  lang: Lang;
  tale: Tale;
  events: SimEvent[];
  onAt: (at: number) => void;
  onShow: (m: Moment | null, k: number) => void;
  /** Kameranın bakacağı cihazlar, null bütün ağ. */
  onLook: (ids: string[] | null) => void;
  onTinker: () => void;
  onOpen: (story: Story) => void;
  onLink: () => void;
};

/** "Wi-Fi" satır sonunda bölünmesin. */
const whole = (text: string) => text.replaceAll("Wi-Fi", "Wi\u2060-\u2060Fi");

const WALK_MS = 1700;
const REST_MS = 700;

export function TaleBar({ s, lang, tale, events, onAt, onShow, onLook, onTinker, onOpen, onLink }: Props) {
  const { story, at } = tale;
  const step = story.steps[at] as StoryStep | undefined;
  const ended = at >= story.steps.length;
  const next = shelf[(shelf.findIndex((x) => x.id === story.id) + 1) % shelf.length];

  const packet = useMemo(() => step && packetOf(step, events), [step, events]);
  const ids = useMemo(() => step && [...new Set([...step.focus, ...(packet ? [packet.from, packet.to] : [])])], [step, packet]);
  useLayoutEffect(() => onLook(ids ?? null), [ids]);
  useLayoutEffect(() => {
    if (!ids) return onShow(null, 0);
    const moment: Moment = { moving: packet ? [packet] : [], busy: new Set(ids), bad: false };
    onShow(moment, 0);
    if (!packet) return;
    // Cümleyi okurken paket kaçmasın diye iki kez yürür, sonra kablonun ortasında durur.
    let raf = 0;
    const began = performance.now() + 400;
    const loop = (ts: number) => {
      const t = Math.max(0, ts - began);
      const over = t >= 2 * (WALK_MS + REST_MS);
      onShow(moment, over ? 0.5 : Math.min(1, (t % (WALK_MS + REST_MS)) / WALK_MS));
      if (!over) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ids, packet]);
  useLayoutEffect(() => () => (onShow(null, 0), onLook(null)), []);

  // Başla düğmesi yerini ileri düğmesine, o da kapanışa bırakır. Klavye odağı kaybolmasın.
  const main = useRef<HTMLButtonElement>(null);
  const part = step ? "step" : ended ? "closing" : "ask";
  useEffect(() => main.current?.focus({ preventScroll: true }), [part, story.id]);

  return (
    <section id="tale" className={part} aria-label={story[lang].title}>
      <div id="story">
        <p id="say" role="status">
          {whole(step ? step[lang] : ended ? s.tryIt : story[lang].ask)}
        </p>
        {part === "ask" && (
          <button key="ask" type="button" className="go" ref={main} onClick={() => onAt(0)}>
            {s.start}
          </button>
        )}
        {part === "step" && (
          <div key="step" className="controls">
            <span className="note">{s.stepOf(at + 1, story.steps.length)}</span>
            <button type="button" onClick={() => onAt(at - 1)} aria-label={s.prev} title={s.prev}>
              <Icon name="prev" />
            </button>
            <button type="button" ref={main} onClick={() => onAt(at + 1)} aria-label={s.next} title={s.next}>
              <Icon name="next" />
            </button>
          </div>
        )}
      </div>
      {ended && (
        <>
          <ul>
            {story.tryIt.map((t) => (
              <li key={t.en}>{t[lang]}</li>
            ))}
          </ul>
          <div className="links">
            <button type="button" className="go" ref={main} onClick={onTinker}>
              {s.tinker}
            </button>
            {next.id !== story.id && (
              <button type="button" onClick={() => onOpen(next)}>
                {s.nextStory(next[lang].title)}
              </button>
            )}
            <button type="button" onClick={() => onAt(0)}>
              {s.watchAgain}
            </button>
            <button type="button" onClick={onLink}>
              {s.copyLink}
            </button>
          </div>
          <p className="note">
            {s.simplified}: {story[lang].model} {story.source && <Source label={s.storySource} url={story.source} />}
          </p>
        </>
      )}
    </section>
  );
}

/** Masaüstü uygulaması dış adres açmaz, orada yalnız adres yazar. */
const Source = ({ label, url }: { label: string; url: string }) => (
  <>
    {label}:{" "}
    {desktop ? (
      url
    ) : (
      <a href={url} target="_blank" rel="noopener">
        {new URL(url).hostname.replace(/^www\./, "")}
      </a>
    )}
  </>
);
