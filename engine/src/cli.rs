//! Cihaz konsolu: bir satır komut alır; çıktı, yeni oturum durumu ve (varsa) değişen cihaz ayarını döndürür.
//! Ayar komutları cihazın ayarını değiştirir (panel ile aynı veri); ping/tracert simülasyona komut ekler.
//! Söz dizimi sektörde yaygın kullanılan kademeli CLI düzenini izler; kısaltmalar kabul edilir (`conf t`, `sh ip ro`).

use crate::sim::{replay, Iface, Sim};
use crate::*;
use std::net::{IpAddr, Ipv6Addr};

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug, Default)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    User,
    Priv,
    Config,
    If,
    /// `vlan 10` sonrası; VLAN'lar porta atanınca kendiliğinden var olur, bu kip yalnızca alışılmış akış için.
    Vlan,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Session {
    #[serde(default)]
    pub mode: Mode,
    /// `interface` ile seçilen port (If modunda).
    #[serde(default)]
    pub port: Option<String>,
    /// Çıktı dili: "tr" ise iletiler Türkçe yazılır; komutlar ve tablo başlıkları değişmez.
    #[serde(default)]
    pub lang: String,
}

#[derive(Serialize, Debug)]
pub struct Reply {
    pub output: Vec<String>,
    pub session: Session,
    pub prompt: String,
    /// Ayarı değişen cihaz; arayüz bunu belgeye yazar.
    pub device: Option<Device>,
    /// Simülasyona eklenecek komut (animasyon için).
    pub run: Option<Command>,
}

const HOST: &[&str] = &["ping *", "tracert *", "nslookup *", "curl *", "ftp *", "mail *", "ntp *", "tftp *", "call *", "ipconfig", "arp -a", "help"];
const SHOW: &[&str] = &[
    "ping *",
    "traceroute *",
    "show ip route",
    "show ip interface brief",
    "show arp",
    "show mac address-table",
    "show vlan",
    "show spanning-tree",
    "show access-lists",
    "show ip nat translations",
    "show ipv6 interface brief",
    "show ipv6 route",
    "show running-config",
];
const USER: &[&str] = &["enable"];
const PRIV: &[&str] = &["configure terminal", "disable"];
const CONFIG: &[&str] = &[
    "interface *",
    "interface range *",
    "interface vlan *",
    "ip routing",
    "no ip routing",
    "vlan *",
    "ip route * * *",
    "no ip route * * *",
    "ip dhcp pool * *",
    "no ip dhcp pool",
    "spanning-tree",
    "no spanning-tree",
    "router rip",
    "no router rip",
    "router ospf",
    "no router ospf",
    "ipv6 route * *",
    "no ipv6 route * *",
    "access-list * * * *",
    "access-list * * * * *",
    "no access-list",
    "exit",
    "end",
];
const VLAN: &[&str] = &["name *", "exit", "end"];
const IF: &[&str] = &[
    "ip address * *",
    "ip address * * secondary",
    "no ip address",
    "no ip address * * secondary",
    "spanning-tree cost *",
    "switchport",
    "no switchport",
    "ip nat outside",
    "no ip nat outside",
    "ipv6 address *",
    "no ipv6 address",
    "ip ospf cost *",
    "ip helper-address *",
    "no ip helper-address",
    "ip access-group in",
    "no ip access-group",
    "shutdown",
    "no shutdown",
    "switchport mode access",
    "switchport mode trunk",
    "switchport access vlan *",
    "exit",
    "end",
];

fn is_network(kind: Kind) -> bool {
    matches!(kind, Kind::Router | Kind::Switch | Kind::L3Switch | Kind::Firewall)
}

fn table(kind: Kind, mode: Mode) -> Vec<&'static str> {
    if !is_network(kind) {
        return HOST.to_vec();
    }
    match mode {
        Mode::User => [USER, SHOW].concat(),
        Mode::Priv => [PRIV, SHOW].concat(),
        Mode::Config => CONFIG.to_vec(),
        Mode::If => IF.to_vec(),
        Mode::Vlan => VLAN.to_vec(),
    }
}

/// Kelime kelime eşleştirir: sabit kelimeler kısaltılabilir, `*` bir argüman yakalar.
fn pat<'a>(tokens: &[&'a str], pattern: &str) -> Option<Vec<&'a str>> {
    let words: Vec<&str> = pattern.split(' ').collect();
    if words.len() != tokens.len() {
        return None;
    }
    let mut args = Vec::new();
    for (t, w) in tokens.iter().zip(words) {
        if w == "*" {
            args.push(*t);
        } else if !w.starts_with(&t.to_lowercase()) {
            return None;
        }
    }
    Some(args)
}

/// Tab tamamlama: son kelime tek bir komuta uyuyorsa tamamlar, yoksa satırı aynen döndürür.
pub fn complete(kind: Kind, mode: Mode, line: &str) -> String {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    let Some((last, head)) = tokens.split_last() else { return line.into() };
    if line.ends_with(char::is_whitespace) {
        return line.into();
    }
    let mut found: Vec<&str> = Vec::new();
    for p in table(kind, mode) {
        let words: Vec<&str> = p.split(' ').collect();
        if words.len() < tokens.len() || pat(head, &words[..head.len()].join(" ")).is_none() && !head.is_empty() {
            continue;
        }
        let w = words[head.len()];
        if w != "*" && w.starts_with(&last.to_lowercase()) && !found.contains(&w) {
            found.push(w);
        }
    }
    // Yazılan kelime bir komutun tamamıysa (ip / ipv6 gibi) o seçilir.
    if let Some(exact) = found.iter().copied().find(|w| w.eq_ignore_ascii_case(last)) {
        found = vec![exact];
    }
    match found[..] {
        [one] => head.iter().copied().chain([one]).collect::<Vec<_>>().join(" ") + " ",
        _ => line.into(),
    }
}

fn prompt(d: &Device, s: &Session) -> String {
    if !is_network(d.kind) {
        return format!("{}> ", d.id);
    }
    match s.mode {
        Mode::User => format!("{}> ", d.id),
        Mode::Priv => format!("{}# ", d.id),
        Mode::Config => format!("{}(config)# ", d.id),
        Mode::If if s.port.as_deref().is_some_and(|p| p.contains(',')) => format!("{}(config-if-range)# ", d.id),
        Mode::If => format!("{}(config-if)# ", d.id),
        Mode::Vlan => format!("{}(config-vlan)# ", d.id),
    }
}

fn mask_to_prefix(s: &str) -> Option<u8> {
    if let Ok(n) = s.trim_start_matches('/').parse::<u8>() {
        return (n <= 32).then_some(n);
    }
    let m = u32::from(s.parse::<Ipv4Addr>().ok()?);
    (m.leading_ones() + m.trailing_zeros() == 32).then_some(m.leading_ones() as u8)
}

/// `any`, `10.0.0.0/24` ya da tek adres (`10.0.0.5`).
fn parse_net(s: &str) -> Option<(Ipv4Addr, u8)> {
    if s.eq_ignore_ascii_case("any") {
        return Some((Ipv4Addr::UNSPECIFIED, 0));
    }
    match s.split_once('/') {
        Some((ip, prefix)) => Some((ip.parse().ok()?, prefix.parse().ok().filter(|p| *p <= 32)?)),
        None => Some((s.parse().ok()?, 32)),
    }
}

/// `2001:db8:1::1/64` biçimindeki IPv6 adresi ve önek uzunluğu.
fn parse_net6(s: &str) -> Option<(Ipv6Addr, u8)> {
    let (ip, prefix) = s.split_once('/')?;
    Some((ip.parse().ok()?, prefix.parse().ok().filter(|p| *p <= 128)?))
}

fn show_net(ip: Ipv4Addr, prefix: u8) -> String {
    if prefix == 0 { "any".into() } else { format!("{ip}/{prefix}") }
}

fn acl_line(r: &AclRule) -> String {
    let proto = format!("{:?}", r.proto).to_lowercase();
    let port = r.port.map_or(String::new(), |p| format!(" {p}"));
    format!("access-list {} {proto} {} {}{port}", if r.permit { "permit" } else { "deny" }, show_net(r.src, r.src_prefix), show_net(r.dst, r.dst_prefix))
}

fn parse_acl(a: &[&str]) -> Option<AclRule> {
    let permit = match a[0].to_lowercase().as_str() {
        "permit" => true,
        "deny" => false,
        _ => return None,
    };
    let proto = match a[1].to_lowercase().as_str() {
        "any" | "ip" => Proto::Any,
        "icmp" => Proto::Icmp,
        "tcp" => Proto::Tcp,
        "udp" => Proto::Udp,
        _ => return None,
    };
    let ((src, src_prefix), (dst, dst_prefix)) = (parse_net(a[2])?, parse_net(a[3])?);
    let port = match a.get(4) {
        Some(p) => Some(p.parse().ok()?),
        None => None,
    };
    Some(AclRule { permit, proto, src, src_prefix, dst, dst_prefix, port })
}

/// `gi0/0`, `g0/0`, `fa0/1` gibi kısaltmaları port adına çevirir.
fn find_port(d: &Device, token: &str) -> Option<usize> {
    let token = token.to_lowercase();
    if let Some(i) = d.ports.iter().position(|p| p.name.to_lowercase() == token) {
        return Some(i);
    }
    let split = |s: &str| {
        let at = s.find(|c: char| !c.is_alphabetic()).unwrap_or(s.len());
        (s[..at].to_string(), s[at..].to_string())
    };
    let (alpha, rest) = split(&token);
    let hits: Vec<usize> = (0..d.ports.len())
        .filter(|&i| {
            let (a, r) = split(&d.ports[i].name.to_lowercase());
            !alpha.is_empty() && a.starts_with(&alpha) && r == rest
        })
        .collect();
    (hits.len() == 1).then(|| hits[0])
}

/// `fa0/1-4`, `fa0/1 - 4, gi0/1`: port aralığını port adlarına açar.
fn port_range(d: &Device, spec: &str) -> Option<Vec<String>> {
    let mut names = Vec::new();
    for part in spec.split(',') {
        let (first, last) = part.split_once('-').unwrap_or((part, ""));
        let at = first.rfind(|c: char| !c.is_ascii_digit()).map_or(0, |i| i + 1);
        let start: u32 = first[at..].parse().ok()?;
        let end = if last.is_empty() { start } else { last.parse().ok()? };
        for n in start..=end.min(start + 64) {
            names.push(d.ports[find_port(d, &format!("{}{n}", &first[..at]))?].name.clone());
        }
    }
    (!names.is_empty()).then_some(names)
}

/// `10`, `10,20`, `10-20`: hepsi geçerli VLAN numarası mı?
fn vlan_list(spec: &str) -> bool {
    spec.split(',').all(|part| {
        let (a, b) = part.split_once('-').unwrap_or((part, part));
        matches!((a.parse::<u16>(), b.parse::<u16>()), (Ok(a), Ok(b)) if a >= 1 && a <= b && b <= 4094)
    })
}

pub fn exec(topo: &Topology, history: &[Command], device: &str, mut session: Session, line: &str) -> Result<Reply, String> {
    // `show … | include kelime`: çıktıdan yalnızca kelimeyi içeren (exclude: içermeyen) satırlar kalır.
    if let Some((cmd, filter)) = line.split_once('|') {
        let f: Vec<&str> = filter.split_whitespace().collect();
        let keep = match f[..] {
            [verb, _] if "include".starts_with(&verb.to_lowercase()) => Some(true),
            [verb, _] if "exclude".starts_with(&verb.to_lowercase()) => Some(false),
            _ => None,
        };
        let mut reply = exec(topo, history, device, session.clone(), if keep.is_some() { cmd } else { "%" })?;
        if let Some(keep) = keep {
            reply.output.retain(|l| l.contains(f[1]) == keep);
        }
        return Ok(reply);
    }
    let di = topo.devices.iter().position(|d| d.id == device).ok_or(format!("unknown device: {device}"))?;
    let d = &topo.devices[di];
    // Çok katmanlı switch hem router hem switch komutlarını kabul eder.
    let rk = if matches!(d.kind, Kind::L3Switch | Kind::Firewall) { Kind::Router } else { d.kind };
    let sk = if d.kind == Kind::L3Switch { Kind::Switch } else { d.kind };
    let tokens: Vec<&str> = line.split_whitespace().collect();
    let m = |p: &str| pat(&tokens, p);
    // Arayüz kipindeyken doğrudan başka bir arayüze geçilebilir (`interface …` yapılandırma kipindeymiş gibi çalışır).
    if matches!(session.mode, Mode::If | Mode::Vlan) && tokens.len() > 1 && pat(&tokens[..1], "interface").is_some() {
        session = Session { mode: Mode::Config, port: None, ..session };
    }
    let mut out: Vec<String> = Vec::new();
    let mut nd = d.clone();
    let mut run = None;
    let invalid = "% Invalid input. Type ? for a list of commands.";

    if !d.powered {
        out.push("Device is powered off.".into());
    } else if matches!(d.kind, Kind::Hub | Kind::Ap | Kind::Printer) || !(d.kind.is_host() || d.kind.tags()) {
        out.push("This device has no console.".into());
    } else if tokens.is_empty() {
    } else if tokens == ["?"] || (!is_network(d.kind) && m("help").is_some()) {
        out.extend(table(d.kind, session.mode).iter().map(|c| format!("  {}", c.replace('*', "<value>"))));
    } else if let Some(a) = m("ping *") {
        run = probe(topo, history, device, a[0], false, &mut out)?;
    } else if let Some(a) = m("tracert *").or(m("traceroute *")) {
        run = probe(topo, history, device, a[0], true, &mut out)?;
    } else if let (Some(a), false) = (m("nslookup *"), is_network(d.kind)) {
        run = Some(lookup(topo, history, Command::Dns { from: device.into(), name: a[0].into() }, &mut out)?);
    } else if let (Some(a), false) = (m("curl *"), is_network(d.kind)) {
        run = Some(lookup(topo, history, Command::Web { from: device.into(), host: a[0].into(), service: Service::Web }, &mut out)?);
    } else if let (Some(a), false) = (m("ftp *"), is_network(d.kind)) {
        run = Some(lookup(topo, history, Command::Web { from: device.into(), host: a[0].into(), service: Service::Ftp }, &mut out)?);
    } else if let (Some(a), Kind::IpPhone) = (m("call *"), d.kind) {
        run = Some(lookup(topo, history, Command::Call { from: device.into(), number: a[0].into() }, &mut out)?);
    } else if let (Some(a), false) = (m("ntp *"), is_network(d.kind)) {
        run = Some(lookup(topo, history, Command::Web { from: device.into(), host: a[0].into(), service: Service::Ntp }, &mut out)?);
    } else if let (Some(a), false) = (m("tftp *"), is_network(d.kind)) {
        run = Some(lookup(topo, history, Command::Web { from: device.into(), host: a[0].into(), service: Service::Tftp }, &mut out)?);
    } else if let (Some(a), false) = (m("mail *"), is_network(d.kind)) {
        run = Some(lookup(topo, history, Command::Web { from: device.into(), host: a[0].into(), service: Service::Mail }, &mut out)?);
    } else if !is_network(d.kind) {
        let sim = replay(topo, history)?;
        if m("ipconfig").is_some() {
            for i in &sim.ifaces[di] {
                let dhcp = if sim.leased.contains(&di) { " (DHCP)" } else { "" };
                out.push(format!("{}: {}/{}{dhcp}   MAC {}", d.ports[i.port].name, i.ip, i.prefix, mac_of(di, i.port)));
            }
            if out.is_empty() {
                out.push("No IP address configured.".into());
            }
            let gateway = |v6: bool| sim.routes[di].iter().find(|r| r.prefix == 0 && r.net.is_ipv6() == v6).map_or("none".into(), |r| r.via.to_string());
            out.push(format!("Default gateway: {}", gateway(false)));
            if sim.ifaces[di].iter().any(|i| i.ip.is_ipv6()) {
                out.push(format!("IPv6 gateway: {}", gateway(true)));
            }
            out.push(format!("DNS server: {}", sim.dns[di].map_or("none".into(), |ip| ip.to_string())));
        } else if m("arp -a").or(m("arp")).is_some() {
            show_arp(&sim, di, &mut out);
        } else {
            out.push(invalid.into());
        }
    } else if matches!(session.mode, Mode::User | Mode::Priv) {
        if m("enable").is_some() {
            session.mode = Mode::Priv;
        } else if m("disable").is_some() {
            session.mode = Mode::User;
        } else if m("configure terminal").is_some() && session.mode == Mode::Priv {
            session.mode = Mode::Config;
        } else if !show(&replay(topo, history)?, di, &tokens, &mut out) {
            out.push(invalid.into());
        }
    } else if m("end").is_some() {
        session = Session { mode: Mode::Priv, port: None, ..session };
    } else if m("exit").is_some() {
        session = Session { mode: if session.mode == Mode::Config { Mode::Priv } else { Mode::Config }, port: None, ..session };
    } else if session.mode == Mode::Vlan {
        // VLAN adı saklanmaz: komut kabul edilir, ayar değişmez.
        if m("name *").is_none() {
            out.push(invalid.into());
        }
    } else if session.mode == Mode::Config {
        let route = |a: &[&str]| Some(Route { net: a[0].parse().ok()?, prefix: mask_to_prefix(a[1])?, via: a[2].parse().ok()? });
        let range = tokens.len() > 2 && pat(&tokens[..2], "interface range").is_some();
        if range {
            match port_range(d, &tokens[2..].concat()) {
                Some(names) => session = Session { mode: Mode::If, port: Some(names.join(",")), ..session },
                None => out.push("% Invalid interface.".into()),
            }
        } else if let (Some(a), Kind::Switch) = (m("vlan *"), sk) {
            if vlan_list(a[0]) {
                session.mode = Mode::Vlan;
            } else {
                out.push("% Invalid VLAN. Use a number from 1 to 4094.".into());
            }
        } else if let (Some(v), Kind::L3Switch) = (tokens[1..].concat().to_lowercase().strip_prefix("vlan").filter(|_| pat(&tokens[..1], "interface").is_some()), d.kind) {
            match v.parse::<u16>() {
                Ok(v) if (1..=4094).contains(&v) => session = Session { mode: Mode::If, port: Some(format!("Vlan{v}")), ..session },
                _ => out.push("% Invalid VLAN. Use a number from 1 to 4094.".into()),
            }
        } else if m("ip routing").is_some() && d.kind == Kind::L3Switch {
            nd.ip_routing = true;
        } else if m("no ip routing").is_some() && d.kind == Kind::L3Switch {
            nd.ip_routing = false;
        } else if let Some(a) = m("interface *") {
            // `gi0/0.10`: 10 numaralı VLAN için alt arayüz (yalnızca router).
            let (base, vlan) = match a[0].split_once('.') {
                Some((base, v)) => (base, v.parse::<u16>().ok().filter(|v| (1..=4094).contains(v) && rk == Kind::Router)),
                None => (a[0], None),
            };
            match (find_port(d, base), a[0].contains('.'), vlan) {
                (Some(p), false, _) => session = Session { mode: Mode::If, port: Some(d.ports[p].name.clone()), ..session },
                (Some(p), true, Some(v)) => session = Session { mode: Mode::If, port: Some(format!("{}.{v}", d.ports[p].name)), ..session },
                _ => out.push("% Invalid interface.".into()),
            }
        } else if m("router rip").is_some() && rk == Kind::Router {
            nd.rip = true;
        } else if m("no router rip").is_some() && rk == Kind::Router {
            nd.rip = false;
        } else if let (Some(a), Kind::Router) = (m("ipv6 route * *"), rk) {
            match (parse_net6(a[0]), a[1].parse()) {
                (Some((net, prefix)), Ok(via)) => {
                    let r = Route6 { net, prefix, via };
                    if !nd.routes6.contains(&r) {
                        nd.routes6.push(r);
                    }
                }
                _ => out.push("% Invalid route. Usage: ipv6 route <network>/<length> <next-hop>".into()),
            }
        } else if let (Some(a), Kind::Router) = (m("no ipv6 route * *"), rk) {
            let net = parse_net6(a[0]);
            nd.routes6.retain(|x| Some((x.net, x.prefix)) != net);
        } else if m("router ospf").is_some() && rk == Kind::Router {
            nd.ospf = true;
        } else if m("no router ospf").is_some() && rk == Kind::Router {
            nd.ospf = false;
        } else if let (Some(a), Kind::Router) = (m("access-list * * * *").or(m("access-list * * * * *")), rk) {
            match parse_acl(&a) {
                Some(rule) => nd.acl.push(rule),
                None => out.push("% Invalid rule. Usage: access-list permit|deny any|icmp|tcp|udp <source> <destination> [port]".into()),
            }
        } else if m("no access-list").is_some() && rk == Kind::Router {
            nd.acl.clear();
        } else if let (Some(a), Kind::Router) = (m("ip route * * *"), rk) {
            match route(&a) {
                Some(r) if !nd.routes.contains(&r) => nd.routes.push(r),
                Some(_) => {}
                None => out.push("% Invalid route. Usage: ip route <network> <mask> <next-hop>".into()),
            }
        } else if let (Some(a), Kind::Router) = (m("no ip route * * *"), rk) {
            let r = route(&a);
            nd.routes.retain(|x| Some(*x) != r);
        } else if let (Some(a), Kind::Router) = (m("ip dhcp pool * *"), rk) {
            match (a[0].parse(), a[1].parse()) {
                (Ok(start), Ok(end)) => nd.dhcp_pool = Some(DhcpPool { start, end }),
                _ => out.push("% Invalid pool. Usage: ip dhcp pool <first-ip> <last-ip>".into()),
            }
        } else if m("no ip dhcp pool").is_some() && rk == Kind::Router {
            nd.dhcp_pool = None;
        } else if m("spanning-tree").is_some() && sk == Kind::Switch {
            nd.stp = true;
        } else if m("no spanning-tree").is_some() && sk == Kind::Switch {
            nd.stp = false;
        } else {
            out.push(invalid.into());
        }
    } else {
        // If modu: seçili port üzerinde çalışır.
        // Aralık seçildiyse (`interface range`) komut her porta ayrı ayrı uygulanır.
        for selected in session.port.clone().unwrap_or_default().split(',') {
            let (base, sub) = match selected.split_once('.') {
                Some((base, v)) => (base, v.parse::<u16>().ok()),
                None => (selected, None),
            };
            // VLAN arayüzü (SVI): yalnızca adres alır.
            if let Some(vlan) = selected.strip_prefix("Vlan").and_then(|v| v.parse::<u16>().ok()) {
                if let Some(a) = m("ip address * *") {
                    match (a[0].parse(), mask_to_prefix(a[1])) {
                        (Ok(ip), Some(prefix)) => {
                            nd.svis.retain(|s| s.vlan != vlan);
                            nd.svis.push(SubIf { vlan, ip, prefix });
                        }
                        _ => out.push("% Invalid address. Usage: ip address <ip> <mask>".into()),
                    }
                } else if m("no ip address").is_some() || m("shutdown").is_some() {
                    nd.svis.retain(|s| s.vlan != vlan);
                } else if m("no shutdown").is_none() {
                    out.push(invalid.into());
                }
                continue;
            }
            let Some(p) = d.ports.iter().position(|x| x.name == base) else {
                return Err("console session lost its interface".into());
            };
            let name = d.ports[p].name.clone();
            let port = &mut nd.ports[p];
            if let (Some(a), Kind::Router, None) = (m("ip address * * secondary"), rk, sub) {
                match (a[0].parse(), mask_to_prefix(a[1]), port.ip) {
                    (Ok(ip), Some(prefix), Some(_)) => {
                        port.secondary.retain(|s| s.ip != ip);
                        port.secondary.push(Addr { ip, prefix });
                    }
                    (Ok(_), Some(_), None) => out.push("% Set the primary address first.".into()),
                    _ => out.push("% Invalid address. Usage: ip address <ip> <mask>".into()),
                }
            } else if let (Some(a), Kind::Router, None) = (m("no ip address * * secondary"), rk, sub) {
                port.secondary.retain(|s| a[0].parse() != Ok(s.ip));
            } else if let (Some(a), Kind::Switch) = (m("spanning-tree cost *"), sk) {
                match a[0].parse::<u32>() {
                    Ok(c) if c >= 1 => port.cost = c,
                    _ => out.push("% Invalid cost. Use a number of 1 or more.".into()),
                }
            } else if let (Some(a), Kind::Router) = (m("ip address * *"), rk) {
                match (a[0].parse(), mask_to_prefix(a[1]), sub) {
                    (Ok(ip), Some(prefix), None) => (port.ip, port.prefix) = (Some(ip), prefix),
                    (Ok(ip), Some(prefix), Some(vlan)) => {
                        port.subs.retain(|s| s.vlan != vlan);
                        port.subs.push(SubIf { vlan, ip, prefix });
                    }
                    _ => out.push("% Invalid address. Usage: ip address <ip> <mask>".into()),
                }
            } else if m("no ip address").is_some() && rk == Kind::Router {
                match sub {
                    Some(vlan) => port.subs.retain(|s| s.vlan != vlan),
                    None => (port.ip, port.secondary) = (None, Vec::new()),
                }
            } else if let (Some(a), Kind::Router, None) = (m("ipv6 address *"), rk, sub) {
                match parse_net6(a[0]) {
                    Some((ip, prefix)) => (port.ip6, port.prefix6) = (Some(ip), prefix),
                    None => out.push("% Invalid address. Usage: ipv6 address <address>/<length>".into()),
                }
            } else if m("no ipv6 address").is_some() && rk == Kind::Router && sub.is_none() {
                port.ip6 = None;
            } else if m("ip nat outside").is_some() && rk == Kind::Router {
                nd.nat_outside = Some(name);
            } else if m("no ip nat outside").is_some() && rk == Kind::Router {
                nd.nat_outside = None;
            } else if let (Some(a), Kind::Router) = (m("ip ospf cost *"), rk) {
                match a[0].parse::<u32>() {
                    Ok(c) if c >= 1 => port.cost = c,
                    _ => out.push("% Invalid cost. Use a number of 1 or more.".into()),
                }
            } else if let (Some(a), Kind::Router) = (m("ip helper-address *"), rk) {
                match a[0].parse() {
                    Ok(ip) => nd.dhcp_relay = Some(ip),
                    Err(_) => out.push("% Invalid IP address.".into()),
                }
            } else if m("no ip helper-address").is_some() && rk == Kind::Router {
                nd.dhcp_relay = None;
            } else if m("ip access-group in").is_some() && rk == Kind::Router {
                if !nd.acl_ports.contains(&name) {
                    nd.acl_ports.push(name);
                }
            } else if m("no ip access-group").is_some() && rk == Kind::Router {
                nd.acl_ports.retain(|p| *p != name);
            } else if m("no switchport").is_some() && d.kind == Kind::L3Switch {
                port.routed = true;
            } else if m("switchport").is_some() && d.kind == Kind::L3Switch {
                (port.routed, port.ip) = (false, None);
            } else if m("shutdown").is_some() {
                port.shutdown = true;
            } else if m("no shutdown").is_some() {
                port.shutdown = false;
            } else if m("switchport mode access").is_some() && sk == Kind::Switch {
                port.trunk = false;
            } else if m("switchport mode trunk").is_some() && sk == Kind::Switch {
                port.trunk = true;
            } else if let (Some(a), Kind::Switch) = (m("switchport access vlan *"), sk) {
                match a[0].parse::<u16>() {
                    Ok(v) if (1..=4094).contains(&v) => port.vlan = v,
                    _ => out.push("% Invalid VLAN. Use a number from 1 to 4094.".into()),
                }
            } else {
                out.push(invalid.into());
            }
        }
        out.dedup();
    }

    if session.lang == "tr" {
        out = out.into_iter().map(turkish).collect();
    }
    let prompt = prompt(d, &session);
    Ok(Reply { output: out, session, prompt, device: (nd != *d).then_some(nd), run })
}

/// Ping ya da tracert: komutu geçmişe ekleyip oynatır, yeni olaylardan çıktı üretir.
fn probe(topo: &Topology, history: &[Command], from: &str, to: &str, trace: bool, out: &mut Vec<String>) -> Result<Option<Command>, String> {
    let Ok(to) = to.parse::<IpAddr>() else {
        out.push("% Invalid IP address.".into());
        return Ok(None);
    };
    let from = from.to_string();
    let cmd = if trace { Command::Trace { from, to } } else { Command::Ping { from, to } };
    let before = replay(topo, history)?.events.len();
    let cmds: Vec<Command> = history.iter().cloned().chain([cmd.clone()]).collect();
    let sim = replay(topo, &cmds)?;
    let new = &sim.events[before..];
    let why = new.iter().find_map(|e| match e.kind {
        Ev::Dropped { reason: DropReason::NoRoute, .. } => Some("Destination unreachable: no route (check the gateway)."),
        Ev::Dropped { reason: DropReason::LinkDown, .. } => Some("Link is down."),
        Ev::Dropped { reason: DropReason::NoIp, .. } => Some("No IP address configured."),
        Ev::Dropped { reason: DropReason::PoweredOff, .. } => Some("Device is powered off."),
        Ev::Dropped { reason: DropReason::TtlExpired, .. } if !trace => Some("TTL expired in transit."),
        Ev::Dropped { reason: DropReason::TransmitLimit, .. } => Some("Broadcast storm: the network has a loop."),
        Ev::Dropped { reason: DropReason::Firewall, .. } => Some("Blocked by the firewall."),
        _ => None,
    });
    if trace {
        out.push(format!("Tracing route to {to}:"));
        for e in new {
            match &e.kind {
                Ev::TraceHop { hop, from, .. } => out.push(format!("{hop:>3}   {}", from.map_or("*".into(), |ip| ip.to_string()))),
                Ev::TraceDone { reached: true, .. } => out.push("Trace complete.".into()),
                Ev::TraceDone { reached: false, .. } => out.push(why.unwrap_or("Destination not reached.").into()),
                _ => {}
            }
        }
    } else {
        out.push(format!("Pinging {to}:"));
        let reply_ttl = new.iter().rev().find_map(|e| match &e.kind {
            Ev::Transmit { frame: Frame { payload: Payload::Ip { ttl, body: Body::EchoReply { .. }, .. }, .. }, .. } => Some(*ttl),
            _ => None,
        });
        match (new.iter().any(|e| matches!(e.kind, Ev::PingSucceeded { .. })), reply_ttl) {
            (true, Some(ttl)) => out.push(format!("Reply from {to}: TTL={ttl}")),
            _ => out.push(why.unwrap_or("Request timed out.").into()),
        }
    }
    Ok(Some(cmd))
}

/// nslookup ya da curl: komutu geçmişe ekleyip oynatır, sonucu yazar.
fn lookup(topo: &Topology, history: &[Command], cmd: Command, out: &mut Vec<String>) -> Result<Command, String> {
    let before = replay(topo, history)?.events.len();
    let cmds: Vec<Command> = history.iter().cloned().chain([cmd.clone()]).collect();
    let sim = replay(topo, &cmds)?;
    for e in &sim.events[before..] {
        match &e.kind {
            Ev::DnsResolved { name, ip: Some(ip), .. } => out.push(format!("{name} has address {ip}")),
            Ev::DnsResolved { name, ip: None, .. } => out.push(format!("Could not resolve {name}.")),
            Ev::WebDone { host, service: Service::Web, ok: true, .. } => out.push(format!("HTTP 200 OK from {host}")),
            Ev::WebDone { host, service: Service::Ftp, ok: true, .. } => out.push(format!("220 FTP server ready at {host}")),
            Ev::WebDone { host, service: Service::Mail, ok: true, .. } => out.push(format!("220 Mail server ready at {host}")),
            Ev::WebDone { host, service: Service::Ntp, ok: true, .. } => out.push(format!("Clock synchronized with {host}")),
            Ev::WebDone { host, service: Service::Tftp, ok: true, .. } => out.push(format!("File received from {host}")),
            Ev::Dropped { reason: DropReason::Firewall, .. } => out.push("Blocked by the firewall.".into()),
            Ev::CallDone { number, ok: true, .. } => out.push(format!("Call to {number} connected")),
            Ev::CallDone { number, ok: false, .. } => out.push(format!("Call to {number} failed")),
            Ev::WebDone { host, ok: false, .. } => out.push(format!("Could not open {host}.")),
            Ev::Dropped { reason: DropReason::NoDns, .. } => out.push("No DNS server configured.".into()),
            Ev::Dropped { reason: DropReason::AclDenied, .. } => out.push("Blocked by an access list.".into()),
            Ev::Dropped { reason: DropReason::PrivateSource, .. } => out.push("The Internet dropped a packet from a private address (NAT needed).".into()),
            _ => {}
        }
    }
    Ok(cmd)
}

fn show_arp(sim: &Sim, di: usize, out: &mut Vec<String>) {
    let mut rows: Vec<_> = sim.arp[di].iter().collect();
    rows.sort();
    out.extend(rows.iter().map(|(ip, mac)| format!("{:<16}{mac}", ip.to_string())));
    if rows.is_empty() {
        out.push("ARP table is empty.".into());
    }
}

/// Arayüzün konsolda görünen adı: port, alt arayüz (`Gi0/0.10`) ya da VLAN arayüzü (`Vlan10`).
fn iface_name(d: &Device, i: &Iface) -> String {
    match (d.ports.get(i.port), i.vlan) {
        (Some(p), Some(v)) => format!("{}.{v}", p.name),
        (Some(p), None) => p.name.clone(),
        (None, v) => format!("Vlan{}", v.unwrap_or(1)),
    }
}

/// `show ...` komutları; eşleşme yoksa false.
fn show(sim: &Sim, di: usize, tokens: &[&str], out: &mut Vec<String>) -> bool {
    let d = &sim.topo.devices[di];
    let m = |p: &str| pat(tokens, p).is_some();
    if m("show arp") {
        show_arp(sim, di, out);
    } else if m("show ip interface brief") {
        for (p, port) in d.ports.iter().enumerate() {
            let status = if port.shutdown { "administratively down" } else if sim.link_up(di, p) { "up" } else { "down" };
            let main = sim.ifaces[di].iter().find(|i| i.port == p && i.vlan.is_none() && i.ip.is_ipv4());
            out.push(format!("{:<12}{:<20}{status}", port.name, main.map_or("unassigned".into(), |i| format!("{}/{}", i.ip, i.prefix))));
            for i in sim.ifaces[di].iter().filter(|i| i.port == p && i.vlan.is_some()) {
                out.push(format!("{:<12}{:<20}{status}", format!("{}.{}", port.name, i.vlan.unwrap()), format!("{}/{}", i.ip, i.prefix)));
            }
        }
        for i in sim.ifaces[di].iter().filter(|i| i.port == SVI) {
            out.push(format!("{:<12}{:<20}up", iface_name(d, i), format!("{}/{}", i.ip, i.prefix)));
        }
    } else if m("show ip route") {
        for i in sim.ifaces[di].iter().filter(|i| sim.link_up(di, i.port)) {
            let name = iface_name(d, i);
            out.extend(v4(i.ip).map(|ip| format!("C   {}/{} is directly connected, {name}", network(ip, i.prefix), i.prefix)));
        }
        out.extend(d.routes.iter().map(|r| format!("S   {}/{} via {}", r.net, r.prefix, r.via)));
        out.extend(d.gateway.map(|via| format!("S*  0.0.0.0/0 via {via}")));
        out.extend(sim.learned[di].iter().map(|(proto, r, metric)| {
            format!("{}   {}/{} via {} [{metric}]", if *proto == RouteProto::Ospf { "O" } else { "R" }, r.net, r.prefix, r.via)
        }));
        if out.is_empty() {
            out.push("Routing table is empty.".into());
        }
    } else if m("show mac address-table") {
        let mut rows: Vec<_> = sim.mac_table[di].iter().collect();
        rows.sort();
        out.extend(rows.iter().map(|((vlan, mac), p)| format!("{vlan:<6}{mac}   {}", d.ports[**p].name)));
        if rows.is_empty() {
            out.push("MAC address table is empty.".into());
        }
    } else if m("show vlan") {
        let mut vlans: Vec<u16> = d.ports.iter().filter(|p| !p.trunk).map(|p| p.vlan).collect();
        vlans.sort();
        vlans.dedup();
        for v in vlans {
            let names: Vec<&str> = d.ports.iter().filter(|p| !p.trunk && p.vlan == v).map(|p| p.name.as_str()).collect();
            out.push(format!("{v:<6}{}", names.join(", ")));
        }
        let trunks: Vec<&str> = d.ports.iter().filter(|p| p.trunk).map(|p| p.name.as_str()).collect();
        if !trunks.is_empty() {
            out.push(format!("trunk {}", trunks.join(", ")));
        }
    } else if m("show spanning-tree") {
        if d.kind != Kind::Switch || !d.stp {
            out.push("Spanning tree is disabled.".into());
        } else {
            out.push(if sim.roots.contains(&di) { "This switch is the root.".into() } else { "This switch is not the root.".to_string() });
            for (p, port) in d.ports.iter().enumerate() {
                if sim.link_up(di, p) {
                    out.push(format!("{:<10}{:<5}cost {}", port.name, if sim.blocked[di][p] { "BLK" } else { "FWD" }, port.cost));
                }
            }
        }
    } else if m("show ipv6 interface brief") {
        for i in sim.ifaces[di].iter().filter(|i| i.ip.is_ipv6()) {
            let status = if d.ports[i.port].shutdown { "administratively down" } else if sim.link_up(di, i.port) { "up" } else { "down" };
            out.push(format!("{:<12}{:<28}{status}", d.ports[i.port].name, format!("{}/{}", i.ip, i.prefix)));
        }
        if out.is_empty() {
            out.push("No IPv6 address configured.".into());
        }
    } else if m("show ipv6 route") {
        for i in sim.ifaces[di].iter().filter(|i| sim.link_up(di, i.port)) {
            if let IpAddr::V6(ip) = i.ip {
                out.push(format!("C   {}/{} is directly connected, {}", network6(ip, i.prefix), i.prefix, d.ports[i.port].name));
            }
        }
        out.extend(d.routes6.iter().map(|r| format!("S   {}/{} via {}", r.net, r.prefix, r.via)));
        out.extend(d.gateway6.map(|via| format!("S*  ::/0 via {via}")));
        if out.is_empty() {
            out.push("Routing table is empty.".into());
        }
    } else if m("show access-lists") {
        out.extend(d.acl.iter().map(acl_line));
        if d.acl.is_empty() {
            out.push("No access list: all traffic is permitted.".into());
        }
    } else if m("show ip nat translations") {
        out.extend(sim.nat[di].iter().map(|(outside, (ip, inside))| format!("{ip}:{inside}  ->  :{outside}")));
        if sim.nat[di].is_empty() {
            out.push("NAT table is empty.".into());
        }
    } else if m("show running-config") {
        out.push(format!("hostname {}", d.id));
        for p in &d.ports {
            let mut lines = Vec::new();
            if let Some(ip) = p.ip {
                lines.push(format!(" ip address {ip}/{}", p.prefix));
            }
            lines.extend(p.secondary.iter().map(|s| format!(" ip address {}/{} secondary", s.ip, s.prefix)));
            if let Some(ip) = p.ip6 {
                lines.push(format!(" ipv6 address {ip}/{}", p.prefix6));
            }
            if p.routed {
                lines.push(" no switchport".into());
            }
            if p.trunk {
                lines.push(" switchport mode trunk".into());
            } else if p.vlan != 1 {
                lines.push(format!(" switchport access vlan {}", p.vlan));
            }
            if d.nat_outside.as_deref() == Some(&p.name) {
                lines.push(" ip nat outside".into());
            }
            if p.cost != 10 {
                lines.push(format!(" {} cost {}", if d.kind == Kind::Switch { "spanning-tree" } else { "ip ospf" }, p.cost));
            }
            if d.acl_ports.contains(&p.name) {
                lines.push(" ip access-group in".into());
            }
            if p.shutdown {
                lines.push(" shutdown".into());
            }
            if !lines.is_empty() {
                out.push(format!("interface {}", p.name));
                out.extend(lines);
            }
        }
        for p in &d.ports {
            for sub in &p.subs {
                out.push(format!("interface {}.{}", p.name, sub.vlan));
                out.push(format!(" ip address {}/{}", sub.ip, sub.prefix));
            }
        }
        for sv in &d.svis {
            out.push(format!("interface Vlan{}", sv.vlan));
            out.push(format!(" ip address {}/{}", sv.ip, sv.prefix));
        }
        if d.ip_routing {
            out.push("ip routing".into());
        }
        out.extend(d.routes.iter().map(|r| format!("ip route {}/{} {}", r.net, r.prefix, r.via)));
        out.extend(d.routes6.iter().map(|r| format!("ipv6 route {}/{} {}", r.net, r.prefix, r.via)));
        if d.rip {
            out.push("router rip".into());
        }
        if d.ospf {
            out.push("router ospf".into());
        }
        out.extend(d.dhcp_relay.map(|ip| format!("ip helper-address {ip}")));
        out.extend(d.acl.iter().map(acl_line));
        if let Some(pool) = d.dhcp_pool {
            out.push(format!("ip dhcp pool {} {}", pool.start, pool.end));
        }
        if d.kind == Kind::Switch && !d.stp {
            out.push("no spanning-tree".into());
        }
    } else {
        return false;
    }
    true
}

/// Konsol iletisini Türkçeye çevirir. Komut adları, tablo satırları ve adresler olduğu gibi kalır.
fn turkish(line: String) -> String {
    const FIXED: &[(&str, &str)] = &[
        ("Device is powered off.", "Cihaz kapalı."),
        ("This device has no console.", "Bu cihazın konsolu yok."),
        ("% Invalid input. Type ? for a list of commands.", "% Geçersiz komut. Komut listesi için ? yazın."),
        ("% Invalid interface.", "% Geçersiz arayüz."),
        ("% Invalid IP address.", "% Geçersiz IP adresi."),
        ("% Invalid VLAN. Use a number from 1 to 4094.", "% Geçersiz VLAN. 1 ile 4094 arasında bir sayı yazın."),
        ("% Invalid cost. Use a number of 1 or more.", "% Geçersiz maliyet. 1 ya da daha büyük bir sayı yazın."),
        ("No IP address configured.", "IP adresi ayarlı değil."),
        ("% Set the primary address first.", "% Önce birincil adresi yazın."),
        ("No IPv6 address configured.", "IPv6 adresi ayarlı değil."),
        ("ARP table is empty.", "ARP tablosu boş."),
        ("MAC address table is empty.", "MAC adres tablosu boş."),
        ("Routing table is empty.", "Yönlendirme tablosu boş."),
        ("NAT table is empty.", "NAT tablosu boş."),
        ("No access list: all traffic is permitted.", "Erişim listesi yok: bütün trafik serbest."),
        ("Spanning tree is disabled.", "Döngü koruması (STP) kapalı."),
        ("This switch is the root.", "Bu switch kök."),
        ("This switch is not the root.", "Bu switch kök değil."),
        ("Request timed out.", "İstek zaman aşımına uğradı."),
        ("Destination unreachable: no route (check the gateway).", "Hedefe ulaşılamıyor: rota yok (ağ geçidini kontrol edin)."),
        ("Link is down.", "Bağlantı kapalı."),
        ("TTL expired in transit.", "TTL yolda bitti."),
        ("Broadcast storm: the network has a loop.", "Yayın fırtınası: ağda döngü var."),
        ("Trace complete.", "İzleme tamamlandı."),
        ("Destination not reached.", "Hedefe ulaşılamadı."),
        ("No DNS server configured.", "DNS sunucusu ayarlı değil."),
        ("Blocked by an access list.", "Erişim listesi engelledi."),
        ("Blocked by the firewall.", "Güvenlik duvarı engelledi."),
        ("The Internet dropped a packet from a private address (NAT needed).", "İnternet özel adresli paketi kabul etmedi (NAT gerekli)."),
    ];
    // (İngilizce önek, İngilizce sonek, Türkçe kalıp): {} yerine aradaki değer gelir.
    const SHAPED: &[(&str, &str, &str)] = &[
        ("Pinging ", ":", "{} adresine ping atılıyor:"),
        ("Tracing route to ", ":", "{} adresine giden yol izleniyor:"),
        ("Could not resolve ", ".", "{} adı çözülemedi."),
        ("Could not open ", ".", "{} açılamadı."),
        ("HTTP 200 OK from ", "", "{} sayfası açıldı (HTTP 200 OK)"),
        ("220 FTP server ready at ", "", "{} FTP sunucusu hazır (220)"),
        ("220 Mail server ready at ", "", "{} e-posta sunucusu hazır (220)"),
        ("Clock synchronized with ", "", "Saat {} ile eşitlendi"),
        ("Call to ", " connected", "{} numarası arandı, bağlantı kuruldu"),
        ("Call to ", " failed", "{} numarası aranamadı"),
        ("File received from ", "", "Dosya {} sunucusundan alındı"),
        ("Default gateway: ", "", "Varsayılan ağ geçidi: {}"),
        ("DNS server: ", "", "DNS sunucusu: {}"),
        ("IPv6 gateway: ", "", "IPv6 ağ geçidi: {}"),
    ];
    if let Some((_, tr)) = FIXED.iter().find(|(en, _)| *en == line) {
        return (*tr).into();
    }
    if let Some((ip, rest)) = line.strip_prefix("Reply from ").and_then(|r| r.split_once(": ")) {
        return format!("{ip} adresinden yanıt: {rest}");
    }
    if let Some((name, ip)) = line.split_once(" has address ") {
        return format!("{name} adresi: {ip}");
    }
    for (head, tail, tr) in SHAPED {
        if let Some(mid) = line.strip_prefix(head).and_then(|r| r.strip_suffix(tail)) {
            return tr.replace("{}", if mid == "none" { "yok" } else { mid });
        }
    }
    line.strip_prefix("% Invalid ").map_or(line.clone(), |rest| format!("% Geçersiz: {rest}"))
}
