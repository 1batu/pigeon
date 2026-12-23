//! Arayüz ile motor arasındaki tek kapı: JSON girer, JSON çıkar.
//! Az ve kalın çağrılar; paket başına sınır geçişi yok.

use pigeon_engine::{Command, Event, Session};
use wasm_bindgen::prelude::*;

fn err(e: String) -> JsError {
    JsError::new(&e)
}

#[wasm_bindgen]
pub fn simulate(topology: &str, commands: &str) -> Result<String, JsError> {
    let topo = serde_json::from_str(topology)?;
    let cmds: Vec<Command> = serde_json::from_str(commands)?;
    Ok(serde_json::to_string(&pigeon_engine::simulate(&topo, &cmds).map_err(err)?)?)
}

/// Cihaz konsoluna bir satır yazar; çıktı, yeni oturum ve (varsa) değişen cihaz ayarı döner.
#[wasm_bindgen]
pub fn console(topology: &str, commands: &str, device: &str, session: &str, line: &str) -> Result<String, JsError> {
    let topo = serde_json::from_str(topology)?;
    let cmds: Vec<Command> = serde_json::from_str(commands)?;
    let session: Session = serde_json::from_str(session)?;
    Ok(serde_json::to_string(&pigeon_engine::exec(&topo, &cmds, device, session, line).map_err(err)?)?)
}

/// Tab tamamlama. `kind` ve `mode` JSON dizgesi olarak gelir ("router", "config").
#[wasm_bindgen]
pub fn complete(kind: &str, mode: &str, line: &str) -> Result<String, JsError> {
    Ok(pigeon_engine::complete(serde_json::from_str(kind)?, serde_json::from_str(mode)?, line))
}

/// Seçilen kablo sırasından geçen kareleri klasik pcap baytlarına çevirir.
#[wasm_bindgen]
pub fn export_pcap(events: &str, link: usize) -> Result<Vec<u8>, JsError> {
    let list: Vec<Event> = serde_json::from_str(events)?;
    pigeon_engine::pcap::export(&list, link).map_err(err)
}
