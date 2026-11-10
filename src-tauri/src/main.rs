// Windows'ta release sürümde arkada konsol penceresi açılmasın.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod lan;
mod relay;

use relay::{Notify, Relay};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};

/// Birlikte çalışma oturumunun dinlediği port.
const PORT: u16 = 7878;

fn notifier(app: AppHandle) -> Notify {
    Arc::new(move |kind, payload| {
        let _ = app.emit("collab", (kind, payload));
    })
}

/// Oturum açar; katılacaklara verilecek adresi döndürür.
#[tauri::command]
fn collab_host(app: AppHandle, relay: State<Arc<Relay>>) -> Result<String, String> {
    relay.host(PORT, notifier(app)).map(|a| format!("{}:{}", relay::local_ip(), a.port()))
}

#[tauri::command]
fn collab_join(app: AppHandle, relay: State<Arc<Relay>>, arg: String) -> Result<(), String> {
    // Port yazılmadıysa varsayılan port eklenir.
    let addr = if arg.contains(':') { arg } else { format!("{}:{PORT}", arg.trim()) };
    relay.join(&addr, notifier(app))
}

#[tauri::command]
fn collab_send(relay: State<Arc<Relay>>, arg: String) {
    relay.send(&arg);
}

#[tauri::command]
fn collab_stop(relay: State<Arc<Relay>>) {
    relay.stop();
}

/// Bu bilgisayarın yerel ağda gördüğü cihazlar (yalnızca komşu tablosu okunur).
#[tauri::command]
fn lan_scan() -> Result<lan::Lan, String> {
    lan::scan(&relay::local_ip())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Arc::new(Relay::default()))
        .invoke_handler(tauri::generate_handler![collab_host, collab_join, collab_send, collab_stop, lan_scan])
        .run(tauri::generate_context!())
        .expect("Pigeon başlatılamadı");
}
