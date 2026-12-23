// Elle çizilmiş az sayıda simge. Hepsi 16 birimlik karede.
const paths = {
  play: "M5 3.2v9.6L12.5 8z",
  pause: "M5.2 3.5v9M10.8 3.5v9",
  prev: "M10 3 5 8l5 5",
  next: "M6 3l5 5-5 5",
  ok: "M3 8.5 6.4 12 13 4.5",
  bad: "M4 4l8 8M12 4l-8 8",
  open: "M4 6l4 4 4-4",
};
export type IconName = keyof typeof paths;
export const Icon = ({ name }: { name: IconName }) => (
  <svg className={`icon i-${name}`} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);
