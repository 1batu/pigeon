//! Birlikte çalışma: yerel ağda (sınıf) aynı belgeyi paylaşmak için küçük bir aktarıcı.
//! Protokol: TCP üzerinde her satır belgenin tamamıdır (JSON). Oturumu açan herkese dağıtır, son yazan kazanır.
//! Gelen satır güvenilmezdir; arayüz onu dosya açar gibi doğrular.
// shortcut: çakışma çözümü yok (iki kişi aynı anda değiştirirse son gelen kalır) ve şifreleme / kimlik yok;
// internet üzerinden ya da kalabalık ortak düzenleme gerekirse gerçek bir eşitleme sunucusuna geç.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// Bir satırın (belgenin) en büyük boyu; daha uzununu gönderen bağlantı kapatılır.
const MAX_LINE: u64 = 8 * 1024 * 1024;

/// Olay bildirimi: ("doc", belge), ("peers", bağlı sayısı), ("closed", "").
pub type Notify = Arc<dyn Fn(&str, String) + Send + Sync>;

#[derive(Default)]
pub struct Relay {
    peers: Mutex<Vec<TcpStream>>,
    /// Son belge: sonradan katılana hemen gönderilir.
    last: Mutex<Option<String>>,
    /// Her başlat / durdur bir artırır; eski oturumun iş parçacıkları bunu görüp çıkar.
    session: AtomicU64,
}

impl Relay {
    /// Oturum açar; dinlenen adresi döndürür. `port` 0 ise boş bir port seçilir.
    pub fn host(self: &Arc<Self>, port: u16, notify: Notify) -> Result<SocketAddr, String> {
        self.stop();
        let listener = TcpListener::bind(("0.0.0.0", port)).map_err(|e| e.to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let addr = listener.local_addr().map_err(|e| e.to_string())?;
        let session = self.session.load(Ordering::SeqCst);
        let me = self.clone();
        std::thread::spawn(move || {
            while me.session.load(Ordering::SeqCst) == session {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let _ = stream.set_nonblocking(false);
                        me.attach(stream, session, true, notify.clone());
                    }
                    Err(_) => std::thread::sleep(Duration::from_millis(100)),
                }
            }
        });
        Ok(addr)
    }

    /// Açık bir oturuma katılır.
    pub fn join(self: &Arc<Self>, addr: &str, notify: Notify) -> Result<(), String> {
        self.stop();
        let target: SocketAddr = addr.trim().parse().map_err(|_| "invalid address".to_string())?;
        let stream = TcpStream::connect_timeout(&target, Duration::from_secs(4)).map_err(|e| e.to_string())?;
        self.attach(stream, self.session.load(Ordering::SeqCst), false, notify);
        Ok(())
    }

    /// Bağlantıyı listeye ekler ve okuyucusunu başlatır. `hosting`: gelen satır öteki bağlantılara da dağıtılır.
    fn attach(self: &Arc<Self>, mut stream: TcpStream, session: u64, hosting: bool, notify: Notify) {
        let (Ok(reader), Ok(from)) = (stream.try_clone(), stream.peer_addr()) else { return };
        if hosting {
            if let Some(doc) = self.last.lock().unwrap().clone() {
                let _ = stream.write_all(format!("{doc}\n").as_bytes());
            }
        }
        let count = {
            let mut peers = self.peers.lock().unwrap();
            peers.push(stream);
            peers.len()
        };
        notify("peers", count.to_string());
        let me = self.clone();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(reader);
            loop {
                let mut line = String::new();
                let read = reader.by_ref().take(MAX_LINE).read_line(&mut line);
                if read.is_err() || !line.ends_with('\n') || me.session.load(Ordering::SeqCst) != session {
                    break;
                }
                let doc = line.trim_end().to_string();
                if hosting {
                    me.broadcast(&doc, Some(from));
                }
                *me.last.lock().unwrap() = Some(doc.clone());
                notify("doc", doc);
            }
            if me.session.load(Ordering::SeqCst) == session {
                let mut peers = me.peers.lock().unwrap();
                peers.retain(|p| p.peer_addr().is_ok_and(|a| a != from));
                notify("peers", peers.len().to_string());
                // Katılan taraf için tek bağlantının kopması oturumun bitmesidir.
                if !hosting {
                    notify("closed", String::new());
                }
            }
        });
    }

    fn broadcast(&self, doc: &str, except: Option<SocketAddr>) {
        let line = format!("{doc}\n");
        let mut peers = self.peers.lock().unwrap();
        peers.retain_mut(|p| p.peer_addr().ok() == except && except.is_some() || p.write_all(line.as_bytes()).is_ok());
    }

    /// Yerel değişikliği bağlı herkese gönderir.
    pub fn send(&self, doc: &str) {
        if doc.contains('\n') || doc.len() as u64 >= MAX_LINE {
            return;
        }
        *self.last.lock().unwrap() = Some(doc.to_string());
        self.broadcast(doc, None);
    }

    pub fn stop(&self) {
        self.session.fetch_add(1, Ordering::SeqCst);
        for p in self.peers.lock().unwrap().drain(..) {
            let _ = p.shutdown(Shutdown::Both);
        }
        *self.last.lock().unwrap() = None;
    }
}

/// Bu bilgisayarın yerel ağdaki adresi (paket gönderilmez; yalnızca hangi arayüzün kullanılacağı sorulur).
pub fn local_ip() -> String {
    let ip = UdpSocket::bind("0.0.0.0:0").and_then(|s| s.connect("192.0.2.1:9").and_then(|_| s.local_addr()));
    ip.map_or("127.0.0.1".into(), |a| a.ip().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{channel, Receiver};

    fn relay() -> (Arc<Relay>, Notify, Receiver<String>) {
        let (tx, rx) = channel();
        let tx = Mutex::new(tx);
        let notify: Notify = Arc::new(move |kind, payload| {
            if kind != "peers" {
                let _ = tx.lock().unwrap().send(format!("{kind}:{payload}"));
            }
        });
        (Arc::new(Relay::default()), notify, rx)
    }
    fn next(rx: &Receiver<String>) -> String {
        rx.recv_timeout(Duration::from_secs(3)).expect("no message")
    }

    #[test]
    fn documents_reach_everyone_and_late_joiners_get_the_latest() {
        let (host, host_notify, host_rx) = relay();
        let addr = format!("127.0.0.1:{}", host.host(0, host_notify).unwrap().port());
        host.send("first");

        let (a, a_notify, a_rx) = relay();
        a.join(&addr, a_notify).unwrap();
        assert_eq!(next(&a_rx), "doc:first");

        let (b, b_notify, b_rx) = relay();
        b.join(&addr, b_notify).unwrap();
        assert_eq!(next(&b_rx), "doc:first");

        // Katılanın değişikliği hem oturum sahibine hem öteki katılana ulaşır, kendisine geri dönmez.
        a.send("from-a");
        assert_eq!(next(&host_rx), "doc:from-a");
        assert_eq!(next(&b_rx), "doc:from-a");
        host.send("from-host");
        assert_eq!(next(&a_rx), "doc:from-host");
        assert_eq!(next(&b_rx), "doc:from-host");

        // Oturum kapanınca katılanlar haber alır.
        host.stop();
        assert_eq!(next(&a_rx), "closed:");
        assert!(a.join("not-an-address", Arc::new(|_, _| {})).is_err());
    }
}
