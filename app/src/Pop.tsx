// Açılır kutu ve pencere. Tarayıcının kendi popover ve dialog öğeleri kullanılır: dışına tıklayınca ve Esc ile kapanır.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

export type Spot = { x: number; y: number; /** Kutu noktanın üstüne mi açılsın? */ up?: boolean; right?: boolean };
/** Düğmenin altı ya da üstü. */
export const spotOf = (e: Element, up = false, right = false): Spot => {
  const r = e.getBoundingClientRect();
  return { x: right ? r.right : r.left - 12, y: up ? r.top - 12 : r.bottom + 10, up, right };
};

let pressed = false;
addEventListener("pointerdown", () => (pressed = true), true);
for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => (pressed = false), true);

export function Pop({ at, label, onClose, children, className = "" }: { at: Spot; label: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const e = ref.current!;
    const from = document.activeElement as HTMLElement | null;
    // Uzun basınca açılan kutuyu tarayıcı parmak kalkınca kapatır, o ilk kapanış geri alınır.
    let held = pressed;
    const off = (x: Event) => {
      if ((x as ToggleEvent).newState !== "closed") return;
      if (!held) return close.current();
      held = false;
      e.showPopover();
    };
    const again = () => (held = false);
    addEventListener("pointerdown", again, true);
    e.addEventListener("toggle", off);
    if (!e.matches(":popover-open")) e.showPopover();
    e.querySelector<HTMLElement>("[data-first], button, input")?.focus();
    return () => {
      e.removeEventListener("toggle", off);
      removeEventListener("pointerdown", again, true);
      if (e.contains(document.activeElement)) from?.focus({ preventScroll: true });
    };
  }, []);
  const shown = useRef(false);
  useLayoutEffect(() => {
    const e = ref.current!;
    // Yalnız ilk çizimde açılır. Dışına tıklanıp kapanan kutuyu aynı tıklamanın yeniden çizimi geri açmasın.
    if (!shown.current) e.showPopover();
    shown.current = true;
    const [w, h] = [e.offsetWidth, e.offsetHeight];
    const clamp = (n: number, max: number) => Math.max(12, Math.min(n, max - 12));
    e.style.left = `${clamp(at.right ? at.x - w : at.x, innerWidth - w)}px`;
    e.style.top = `${clamp(at.up ? at.y - h : at.y, innerHeight - h)}px`;
  });
  return (
    <div
      ref={ref}
      popover="auto"
      className={`pop ${className}`}
      role="dialog"
      aria-label={label}
      onKeyDown={(e) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!step || (e.target as HTMLElement).matches("textarea, select")) return;
        const all = [...ref.current!.querySelectorAll<HTMLElement>("button:not(:disabled), input")];
        all[(all.indexOf(e.target as HTMLElement) + step + all.length) % all.length]?.focus();
        e.preventDefault();
      }}
    >
      {children}
    </div>
  );
}

/** `sticky`: içinde yazı olan pencere dışına tıklayınca kapanmaz, yazılan kaybolmasın. */
export function Dialog({ label, onClose, children, className = "", sticky, at }: { label: string; onClose: () => void; children: ReactNode; className?: string; sticky?: boolean; /** Pencere bu noktaya yakın açılır, ekrandan taşmaz. */ at?: { x: number; y: number } }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const e = ref.current!;
    if (!e.open) e.showModal();
    if (!at || innerWidth < 768) return;
    const shift = (to: number, size: number, max: number) => `${Math.max(20, Math.min(to - size / 2, max - size - 20)) - (max - size) / 2}px`;
    e.style.translate = `${shift(at.x, e.offsetWidth, innerWidth)} ${shift(at.y, e.offsetHeight, innerHeight)}`;
  }, []);
  return (
    <dialog className={`window ${className}`} ref={ref} aria-label={label} onCancel={(e) => (e.preventDefault(), onClose())} onPointerDown={(e) => !sticky && e.target === e.currentTarget && onClose()}>
      <div>{children}</div>
    </dialog>
  );
}
