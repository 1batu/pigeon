// Cihaz görselleri. assets/devices/ altına yeni dosya konunca tür başına kendiliğinden ona geçilir,
// o zamana kadar eski PNG'ler aynı biçimdeki geçici ölçülerle kullanılır.
import type { Kind } from "./engine";

/** Görselin 0 ile 1 arası oranı. */
export type Pt = { x: number; y: number };
export type Rect = Pt & { w: number; h: number };
/** manifest.json biçimi (art/build.py yazar): tür adı → bu kayıt. */
export type Art = {
  /** `ports`: her portun sahne görselindeki yeri. */
  /** `antenna`: kablosuz bağlantının çıktığı yer. `frameMm`: karenin gösterdiği genişlik, cihazlar buna göre orantılı durur. */
  bench: { footprint: Rect; label: Pt; cable: Pt; antenna?: Pt; ground?: Pt[]; frameMm?: number; ports?: Record<string, Pt>; power?: Rect | null };
  /** `face`: portların baktığı yan. Arkadaysa kablo cihazın ardından çıkar. */
  front?: { width: number; height: number; face: string; power?: Rect | null; ports: Record<string, { port: Rect; light?: Rect | null }> };
};

const files = (m: Record<string, unknown>) => new Map(Object.entries(m).map(([path, url]) => [path.split("/").pop()!, url as string]));
const fresh = files(import.meta.glob("./assets/devices/*.webp", { eager: true, query: "?url", import: "default" }));
const old = files(import.meta.glob("./assets/*.png", { eager: true, query: "?url", import: "default" }));
const manifest = Object.values(import.meta.glob("./assets/devices/manifest.json", { eager: true, import: "default" }))[0] as Partial<Record<Kind, Art>> | undefined;

/** Eski 512 px PNG'lerde cihazın kapladığı alan (piksel): genişlik, yükseklik, x, y. */
const OLD: Record<Kind, [number, number, number, number]> = {
  pc: [276, 337, 118, 81], laptop: [456, 426, 50, 10], server: [272, 400, 120, 56], cloud: [383, 313, 73, 101], router: [362, 238, 75, 131],
  switch: [440, 261, 36, 120], ap: [342, 348, 85, 51], hub: [314, 210, 99, 145], modem: [190, 302, 161, 101], phone: [92, 184, 210, 163],
  tablet: [242, 252, 135, 130], printer: [372, 333, 70, 85], mesh: [198, 231, 157, 146], powerline: [119, 194, 196, 157], repeater: [274, 192, 119, 153],
  bridge: [330, 213, 91, 143], l3switch: [440, 261, 36, 120], homerouter: [383, 355, 64, 49], firewall: [408, 252, 52, 124], wlc: [408, 243, 52, 131],
  lap: [318, 198, 97, 157], ipphone: [340, 260, 86, 130],
};
const temporary = ([w, h, x, y]: [number, number, number, number]): Art => ({
  bench: { footprint: { x: x / 512, y: y / 512, w: w / 512, h: h / 512 }, label: { x: (x + w / 2) / 512, y: (y + h) / 512 }, cable: { x: (x + w / 2) / 512, y: (y + h * 0.72) / 512 } },
});

export const KINDS = Object.keys(OLD) as Kind[];
export const isFresh = (kind: Kind) => !!manifest?.[kind] && fresh.has(`${kind}-bench.webp`);
export const art = (kind: Kind): Art => (isFresh(kind) ? manifest![kind]! : temporary(OLD[kind]));
export const bench = (kind: Kind, large = false) => (isFresh(kind) ? ((large && fresh.get(`${kind}-bench@2x.webp`)) || fresh.get(`${kind}-bench.webp`)!) : old.get(`${kind}.png`)!);
/** Ekranı kapalı görsel. Yoksa kapalı cihaz karartılarak gösterilir. */
export const benchOff = (kind: Kind, large = false) => (isFresh(kind) ? ((large && fresh.get(`${kind}-bench-off@2x.webp`)) || fresh.get(`${kind}-bench-off.webp`)) : undefined);
/** Ön yüz fotoğrafı, henüz yoksa ön panel çizilir. */
export const front = (kind: Kind) => (manifest?.[kind]?.front ? fresh.get(`${kind}-front.webp`) : undefined);
/** Portlar sahnede bize mi bakıyor? O zaman kablo portun içinden öne doğru çıkar. */
export const facing = (kind: Kind) => isFresh(kind) && manifest![kind]!.front?.face === "front";
