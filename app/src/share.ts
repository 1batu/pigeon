// Link ile paylaşma: belge sıkıştırılıp adresin # kısmına yazılır. # kısmı sunucuya gönderilmez.
import { simulate } from "./engine";
import { desktop } from "./files";
import { SITE } from "./site";
import { fromDoc, toTopology, type Doc, type Loaded } from "./model";

const KEY = "#ag=";
/** Açılmış belgenin üst sınırı (bayt). Küçücük bir link belleği dolduracak kadar açılamasın diye. */
const LIMIT = 1_000_000;

/** Sitelere gömülen görünüm: yalnız sahne ve oynatma, tarayıcıda hiçbir şey okumaz ve saklamaz. */
export const embed = new URLSearchParams(location.search).get("embed") === "1";
/** Linklerin gösterdiği adres. Masaüstü uygulamasının adresi başkasında açılmaz, orada yayın adresi kullanılır. */
const HOME = desktop ? SITE : location.origin + location.pathname;
/** Gömülü ağın tam uygulamadaki adresi. */
export const fullPage = () => HOME + location.hash;
const plain = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
export const embedCode = (link: string, title: string) => `<iframe src="${link.replace("#", "?embed=1#")}" title="${plain(title)}" loading="lazy" width="100%" height="420" style="border:0"></iframe>`;

export const hasLink = () => location.hash.startsWith(KEY);

const STORY = "#hikaye=";
export const storyLink = (id: string) => HOME + STORY + id;
/** Adresteki hikâyenin kimliği. */
export const linkedStory = () => (!embed && location.hash.startsWith(STORY) ? location.hash.slice(STORY.length) : null);

/** Kablosuz şifresi olan ağ. Link şifresiz hazırlanır, eklenmesini kullanıcı ayrıca ister. */
export const hasSecret = (doc: Doc) => doc.nodes.some((n) => n.device.wifi?.key);
export const withoutSecret = (doc: Doc): Doc => ({ ...doc, nodes: doc.nodes.map((n) => (n.device.wifi?.key ? { ...n, device: { ...n.device, wifi: { ...n.device.wifi, key: "" } } } : n)) });

export async function makeLink(doc: string): Promise<string> {
  const packed = new Response(new Blob([doc]).stream().pipeThrough(new CompressionStream("deflate-raw")));
  const bytes = new Uint8Array(await packed.arrayBuffer());
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return HOME + KEY + btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Adresteki belgeyi okuyup doğrular. Link güvenilmezdir, bozuksa hata fırlatır. */
export async function readLink(hash: string): Promise<Loaded> {
  const raw = atob(hash.slice(KEY.length).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    size += r.value.length;
    if (size > LIMIT) {
      reader.cancel().catch(() => {});
      throw new Error("too large");
    }
    parts.push(r.value);
  }
  const next = fromDoc(JSON.parse(await new Blob(parts).text()));
  // Motor alan türlerini de sıkı denetler. Onun okuyamadığı belge ekranı bozup otomatik kayda girmesin.
  await simulate(toTopology(next.nodes, next.edges), []);
  return next;
}
