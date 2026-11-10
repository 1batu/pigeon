//! "Ağım": bu bilgisayarın yerel ağda gördüğü cihazları listeler.
//! İşletim sisteminin komşu (ARP) tablosu okunur; ağ taranmaz. Ağ geçidine tek bir boş UDP paketi gider:
//! macOS yerel ağ iznini ancak uygulama ağa dokununca sorar ve izin verilene kadar komşu tablosunu boş gösterir.
// shortcut: yalnız bilgisayarın yakın zamanda konuştuğu cihazlar görünür; ağ maskesi okunmaz, aynı /16 içindekiler alınır;
// tam liste gerekirse (kullanıcının açık onayıyla) ağ taraması eklenir.

use std::net::Ipv4Addr;
use std::process::Command;

/// Satırdaki ilk IPv4 adresi ve MAC adresi (`aa:bb:..` ya da `aa-bb-..`; macOS baştaki sıfırı yazmaz).
fn parse_line(line: &str) -> Option<(Ipv4Addr, String)> {
    let clean = |t: &str| t.trim_matches(|c: char| !c.is_ascii_hexdigit()).to_string();
    let tokens: Vec<String> = line.split_whitespace().map(clean).collect();
    let ip = tokens.iter().find_map(|t| t.parse::<Ipv4Addr>().ok())?;
    let mac = tokens.iter().find_map(|t| {
        let parts: Vec<&str> = t.split(|c| c == ':' || c == '-').collect();
        let ok = parts.len() == 6 && parts.iter().all(|p| (1..=2).contains(&p.len()) && p.chars().all(|c| c.is_ascii_hexdigit()));
        ok.then(|| parts.iter().map(|p| format!("{:0>2}", p.to_lowercase())).collect::<Vec<_>>().join(":"))
    })?;
    Some((ip, mac))
}

/// Komşu tablosu çıktısından, `me` ile aynı /16 içindeki gerçek cihazlar (yayın ve çoklu yayın adresleri hariç).
/// /24 yetmez: mesh sistemleri çoğu zaman /22 dağıtır.
pub fn neighbors(output: &str, me: Ipv4Addr) -> Vec<(String, String)> {
    let mut found: Vec<(Ipv4Addr, String)> = output
        .lines()
        .filter_map(parse_line)
        .filter(|(ip, mac)| {
            let same_net = ip.octets()[..2] == me.octets()[..2];
            same_net && *ip != me && ip.octets()[3] != 255 && mac != "ff:ff:ff:ff:ff:ff" && !mac.starts_with("01:00:5e") && !mac.starts_with("33:33")
        })
        .collect();
    found.sort();
    found.dedup_by_key(|(ip, _)| *ip);
    found.into_iter().map(|(ip, mac)| (ip.to_string(), mac)).collect()
}

fn run(program: &str, args: &[&str]) -> String {
    Command::new(program).args(args).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default()
}

/// Varsayılan ağ geçidi: yönlendirme tablosu çıktısındaki ilk gerçek adres.
pub fn gateway_in(output: &str, me: Ipv4Addr) -> Option<String> {
    let clean = |t: &str| t.trim_matches(|c: char| !c.is_ascii_digit()).parse::<Ipv4Addr>().ok();
    output.split_whitespace().filter_map(clean).find(|ip| !ip.is_unspecified() && !ip.is_loopback() && *ip != me).map(|ip| ip.to_string())
}

#[derive(serde::Serialize)]
pub struct Lan {
    pub me: String,
    pub gateway: Option<String>,
    /// (IP, MAC)
    pub hosts: Vec<(String, String)>,
}

pub fn scan(me: &str) -> Result<Lan, String> {
    let ip: Ipv4Addr = me.parse().map_err(|_| "no network".to_string())?;
    if ip.is_loopback() {
        return Err("no network".into());
    }
    let routes = if cfg!(target_os = "windows") {
        run("route", &["print", "-4", "0.0.0.0"])
    } else if cfg!(target_os = "macos") {
        run("route", &["-n", "get", "default"])
    } else {
        run("ip", &["route", "show", "default"])
    };
    let gateway = gateway_in(&routes, ip);
    if let (Some(g), Ok(socket)) = (&gateway, std::net::UdpSocket::bind("0.0.0.0:0")) {
        // 9 numaralı port "discard": karşı taraf paketi yok sayar.
        let _ = socket.send_to(&[0], (g.as_str(), 9));
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
    let table = if cfg!(target_os = "linux") { run("ip", &["neigh"]) } else { run("arp", &["-a"]) };
    Ok(Lan { me: me.into(), gateway, hosts: neighbors(&table, ip) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_neighbor_tables_of_all_three_systems() {
        let me: Ipv4Addr = "192.168.1.20".parse().unwrap();
        let mac = "? (192.168.1.1) at 0:1c:b3:9:85:15 on en0 ifscope [ethernet]\n? (192.168.1.7) at (incomplete) on en0\n? (192.168.1.255) at ff:ff:ff:ff:ff:ff on en0\n? (224.0.0.251) at 1:0:5e:0:0:fb on en0\n? (10.9.0.1) at aa:bb:cc:dd:ee:ff on utun3\n? (192.168.2.9) at a:b:c:d:e:f on en0";
        assert_eq!(neighbors(mac, me), [("192.168.1.1".to_string(), "00:1c:b3:09:85:15".to_string()), ("192.168.2.9".to_string(), "0a:0b:0c:0d:0e:0f".to_string())]);
        let win = "Interface: 192.168.1.20 --- 0x5\n  Internet Address      Physical Address      Type\n  192.168.1.1           00-1c-b3-09-85-15     dynamic\n  192.168.1.33          a4-83-e7-11-22-33     dynamic\n  192.168.1.255         ff-ff-ff-ff-ff-ff     static";
        assert_eq!(neighbors(win, me).len(), 2);
        let linux = "192.168.1.1 dev wlan0 lladdr 00:1c:b3:09:85:15 REACHABLE\n192.168.1.50 dev wlan0  FAILED";
        assert_eq!(neighbors(linux, me), [("192.168.1.1".to_string(), "00:1c:b3:09:85:15".to_string())]);

        assert_eq!(gateway_in("   route to: default\n    gateway: 192.168.1.1\n  interface: en0", me).as_deref(), Some("192.168.1.1"));
        assert_eq!(gateway_in("default via 192.168.1.1 dev wlan0 proto dhcp src 192.168.1.20", me).as_deref(), Some("192.168.1.1"));
        assert_eq!(gateway_in("Network Destination  Netmask  Gateway  Interface  Metric\n  0.0.0.0  0.0.0.0  192.168.1.1  192.168.1.20  25", me).as_deref(), Some("192.168.1.1"));
    }

    /// Bu bilgisayarda gerçekten çalışıyor mu? (Sonuç ağa göre değişir; yalnızca çökmediği ve biçimi sınanır.)
    #[test]
    fn scans_this_machine() {
        if let Ok(lan) = scan(&crate::relay::local_ip()) {
            println!("me={} gateway={:?} hosts={}", lan.me.len(), lan.gateway.is_some(), lan.hosts.len());
            assert!(lan.hosts.iter().all(|(ip, mac)| ip.parse::<Ipv4Addr>().is_ok() && mac.len() == 17));
        }
    }
}
