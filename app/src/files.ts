// Dosya aç/kaydet: masaüstünde (Tauri) yerel pencere, tarayıcıda indirme / dosya seçici.
const isTauri = "__TAURI_INTERNALS__" in window;
/** Masaüstü uygulaması mı? Yakınlaştırma ve birlikte çalışma yalnız orada var (tarayıcı ağ portu açamaz). */
export const desktop = isTauri;

/** Birlikte çalışma komutları (src-tauri/src/relay.rs). `host` katılma adresini döndürür. */
export async function collab(cmd: "host" | "join" | "send" | "stop", arg = "") {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>(`collab_${cmd}`, { arg });
}
/** Bu bilgisayarın yerel ağda gördüğü cihazlar (src-tauri/src/lan.rs); ağa paket gönderilmez. */
export async function scanLan() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<{ me: string; gateway: string | null; hosts: [string, string][] }>("lan_scan");
}
/** Oturum olayları: ("doc", belge), ("peers", sayı), ("closed", ""). Dinlemeyi bırakan işlevi döndürür. */
export async function onCollab(fn: (kind: string, payload: string) => void) {
  const { listen } = await import("@tauri-apps/api/event");
  return listen<[string, string]>("collab", (e) => fn(...e.payload));
}

export async function setZoom(scale: number) {
  if (!isTauri) return;
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  await getCurrentWebview().setZoom(scale);
}

const filters = [{ name: "Pigeon", extensions: ["pigeon"] }];

export async function saveFile(text: string) {
  if (isTauri) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    const path = await save({ defaultPath: "ag.pigeon", filters });
    if (path) await writeTextFile(path, text);
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = "ag.pigeon";
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Kullanıcı vazgeçerse null döner. */
export async function openFile(): Promise<string | null> {
  if (isTauri) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const { readTextFile } = await import("@tauri-apps/plugin-fs");
    const path = await open({ multiple: false, filters });
    return path ? readTextFile(path) : null;
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".pigeon,application/json";
    input.onchange = () => resolve(input.files?.[0]?.text() ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
