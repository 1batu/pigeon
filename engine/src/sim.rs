//! Ayrık olay simülasyonu: her kablo atlaması 1 tik sürer.

use crate::*;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

/// Çalışma anındaki IP arayüzü: bir port ya da o porttaki bir VLAN alt arayüzü.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Iface {
    pub port: usize,
    pub vlan: Option<u16>,
    pub ip: IpAddr,
    pub prefix: u8,
}

/// Çalışma anındaki rota: IPv4 ve IPv6 rotaları aynı tabloda durur.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Hop {
    pub net: IpAddr,
    pub prefix: u8,
    pub via: IpAddr,
}

const ALL_NODES: &str = "33:33:00:00:00:01";

#[derive(Clone)]
struct Packet {
    src: IpAddr,
    dst: IpAddr,
    ttl: u8,
    body: Body,
}

/// Süren web isteği: ad çözülünce TCP bağlantısı başlar.
struct Fetch {
    dev: usize,
    host: String,
    service: Service,
}

pub(crate) struct Sim<'a> {
    pub topo: &'a Topology,
    pub idx: HashMap<&'a str, usize>,
    /// [cihaz][port] → (bağlantı, karşı cihaz, karşı port).
    pub peer: Vec<Vec<Option<(usize, usize, usize)>>>,
    /// Ayardaki ya da DHCP'den alınan IP arayüzleri.
    pub ifaces: Vec<Vec<Iface>>,
    /// Statik + RIP rotaları; ağ geçidi 0.0.0.0/0 rotası olarak eklenir.
    pub routes: Vec<Vec<Hop>>,
    /// RIP ve OSPF ile öğrenilen rotalar ve uzaklıkları (gösterim için).
    pub learned: Vec<Vec<(RouteProto, Route, u32)>>,
    pub dns: Vec<Option<Ipv4Addr>>,
    pub arp: Vec<HashMap<IpAddr, String>>,
    /// (VLAN, MAC) → port.
    pub mac_table: Vec<HashMap<(u16, String), usize>>,
    /// STP'nin kapattığı portlar.
    pub blocked: Vec<Vec<bool>>,
    pub roots: Vec<usize>,
    pub leased: HashSet<usize>,
    /// NAT tablosu: dış kimlik (port ya da ping sıra no) → (iç adres, iç kimlik).
    pub nat: Vec<BTreeMap<u16, (IpAddr, u16)>>,
    /// DHCP sunucusu başına dağıtılan adresler: istemci MAC → IP.
    alloc: Vec<HashMap<String, Ipv4Addr>>,
    requested: HashSet<usize>,
    /// ARP cevabı bekleyen paketler: (sonraki atlama, paket).
    pending: Vec<Vec<(IpAddr, Packet)>>,
    /// Her atlama tam 1 tik sürdüğü için FIFO kuyruk zaman sırasını kendiliğinden korur.
    queue: VecDeque<(u32, usize, usize, Frame)>,
    pub events: Vec<Event>,
    transmits: usize,
    /// Süren tracert: (kaynak cihaz, adım).
    probe: Option<(usize, u8)>,
    fetch: Option<Fetch>,
    next_port: u16,
    /// Güvenlik duvarının dışarı çıkardığı konuşmalar: (karşı adres, kimlik). Cevap bunlardan biriyse içeri girer.
    flows: Vec<HashSet<(IpAddr, u16)>>,
    /// Hafif erişim noktasının katıldığı denetleyici.
    joined: Vec<Option<usize>>,
    /// Çağrı yöneticisindeki kayıtlar: numara → telefonun adresi.
    phones: Vec<HashMap<String, IpAddr>>,
}

pub(crate) fn replay<'a>(topo: &'a Topology, cmds: &[Command]) -> Result<Sim<'a>, String> {
    let mut sim = Sim::new(topo)?;
    sim.boot();
    for cmd in cmds {
        sim.command(cmd)?;
    }
    Ok(sim)
}

/// NAT'ın paketi tanımak için kullandığı kimlik: giden pakette kaynak port, dönen pakette hedef port.
fn ident(body: &Body, outbound: bool) -> Option<u16> {
    match body {
        Body::EchoRequest { seq } if outbound => Some(*seq),
        Body::EchoReply { seq } if !outbound => Some(*seq),
        Body::Udp { sport, dport, .. } | Body::Tcp { sport, dport, .. } => Some(if outbound { *sport } else { *dport }),
        _ => None,
    }
}

fn with_ident(body: Body, outbound: bool, id: u16) -> Body {
    match body {
        Body::EchoRequest { .. } => Body::EchoRequest { seq: id },
        Body::EchoReply { .. } => Body::EchoReply { seq: id },
        Body::Udp { dport, app, .. } if outbound => Body::Udp { sport: id, dport, app },
        Body::Udp { sport, app, .. } => Body::Udp { sport, dport: id, app },
        Body::Tcp { dport, app, .. } if outbound => Body::Tcp { sport: id, dport, app },
        Body::Tcp { sport, app, .. } => Body::Tcp { sport, dport: id, app },
        other => other,
    }
}

fn acl_allows(d: &Device, src: Ipv4Addr, dst: Ipv4Addr, body: &Body) -> bool {
    let (proto, dport) = match body {
        Body::Udp { dport, .. } => (Proto::Udp, Some(*dport)),
        Body::Tcp { dport, .. } => (Proto::Tcp, Some(*dport)),
        _ => (Proto::Icmp, None),
    };
    let hit = |r: &&AclRule| {
        (r.proto == Proto::Any || r.proto == proto)
            && in_net(src, r.src, r.src_prefix)
            && in_net(dst, r.dst, r.dst_prefix)
            && r.port.map_or(true, |p| dport == Some(p))
    };
    // Liste boşsa her şey geçer; doluysa eşleşmeyen paket reddedilir (örtük ret).
    d.acl.is_empty() || d.acl.iter().find(hit).is_some_and(|r| r.permit)
}

impl<'a> Sim<'a> {
    fn new(topo: &'a Topology) -> Result<Self, String> {
        let n = topo.devices.len();
        let idx: HashMap<&str, usize> = topo.devices.iter().enumerate().map(|(i, d)| (d.id.as_str(), i)).collect();
        if idx.len() != n {
            return Err("duplicate device id".into());
        }
        let mut peer: Vec<Vec<Option<(usize, usize, usize)>>> = topo.devices.iter().map(|d| vec![None; d.ports.len()]).collect();
        let find = |id: &str, port: &str| -> Result<(usize, usize), String> {
            let dev = *idx.get(id).ok_or(format!("unknown device: {id}"))?;
            let p = topo.devices[dev].ports.iter().position(|p| p.name == port).ok_or(format!("unknown port: {id} {port}"))?;
            Ok((dev, p))
        };
        for (li, l) in topo.links.iter().enumerate() {
            let (a, ap) = find(&l.a, &l.a_port)?;
            let (b, bp) = find(&l.b, &l.b_port)?;
            if a == b {
                return Err(format!("self link: {}", l.a));
            }
            if peer[a][ap].is_some() || peer[b][bp].is_some() {
                return Err(format!("port used twice: {} {} / {} {}", l.a, l.a_port, l.b, l.b_port));
            }
            peer[a][ap] = Some((li, b, bp));
            peer[b][bp] = Some((li, a, ap));
        }
        let mut routes = Vec::with_capacity(n);
        let mut ifaces = Vec::with_capacity(n);
        for d in &topo.devices {
            let mut r: Vec<Hop> = d.routes.iter().map(|x| Hop { net: x.net.into(), prefix: x.prefix, via: x.via.into() }).collect();
            r.extend(d.gateway.map(|via| Hop { net: Ipv4Addr::UNSPECIFIED.into(), prefix: 0, via: via.into() }));
            r.extend(d.routes6.iter().map(|x| Hop { net: x.net.into(), prefix: x.prefix, via: x.via.into() }));
            r.extend(d.gateway6.map(|via| Hop { net: Ipv6Addr::UNSPECIFIED.into(), prefix: 0, via: via.into() }));
            let prefixes = d
                .ports
                .iter()
                .flat_map(|p| p.subs.iter().map(|s| s.prefix).chain(p.secondary.iter().map(|s| s.prefix)).chain([p.prefix]))
                .chain(d.svis.iter().map(|s| s.prefix))
                .chain(d.routes.iter().map(|r| r.prefix))
                .chain(d.acl.iter().flat_map(|a| [a.src_prefix, a.dst_prefix]));
            let prefixes6 = d.ports.iter().map(|p| p.prefix6).chain(d.routes6.iter().map(|r| r.prefix));
            if prefixes.into_iter().any(|p| p > 32) || prefixes6.into_iter().any(|p| p > 128) {
                return Err(format!("invalid prefix on {}", d.id));
            }
            let vlans = d.ports.iter().flat_map(|p| p.subs.iter().map(|s| s.vlan).chain([p.vlan])).chain(d.svis.iter().map(|s| s.vlan));
            if vlans.into_iter().any(|v| v == 0 || v > 4094) {
                return Err(format!("invalid vlan on {}", d.id));
            }
            routes.push(r);
            // DHCP istemcisinin IPv4 adresi açılışta boştur; switch ve hub'ın IP'si olmaz.
            let mut list = Vec::new();
            if d.kind.hybrid() {
                // Çok katmanlı cihaz: VLAN arayüzleri iç porta, yönlendirilen portların adresi kendi portuna bağlanır.
                list.extend(d.svis.iter().map(|s| Iface { port: SVI, vlan: Some(s.vlan), ip: s.ip.into(), prefix: s.prefix }));
                for (port, p) in d.ports.iter().enumerate().filter(|(_, p)| p.routed) {
                    list.extend(p.ip.map(|ip| Iface { port, vlan: None, ip: ip.into(), prefix: p.prefix }));
                }
            }
            if d.kind.is_host() {
                for (port, p) in d.ports.iter().enumerate() {
                    if !d.dhcp_client {
                        list.extend(p.ip.map(|ip| Iface { port, vlan: None, ip: ip.into(), prefix: p.prefix }));
                        list.extend(p.secondary.iter().map(|s| Iface { port, vlan: None, ip: s.ip.into(), prefix: s.prefix }));
                        list.extend(p.subs.iter().map(|s| Iface { port, vlan: Some(s.vlan), ip: s.ip.into(), prefix: s.prefix }));
                    }
                    // Otomatik adres açıksa elle yazılan IPv6 adresi kullanılmaz (DHCP'deki gibi).
                    if !d.ip6_auto {
                        list.extend(p.ip6.map(|ip| Iface { port, vlan: None, ip: ip.into(), prefix: p.prefix6 }));
                    }
                }
            }
            ifaces.push(list);
        }
        Ok(Sim {
            topo,
            idx,
            blocked: peer.iter().map(|p| vec![false; p.len()]).collect(),
            peer,
            ifaces,
            routes,
            learned: vec![Vec::new(); n],
            dns: topo.devices.iter().map(|d| d.dns).collect(),
            arp: vec![HashMap::new(); n],
            mac_table: vec![HashMap::new(); n],
            roots: Vec::new(),
            leased: HashSet::new(),
            nat: vec![BTreeMap::new(); n],
            alloc: vec![HashMap::new(); n],
            requested: HashSet::new(),
            pending: vec![Vec::new(); n],
            queue: VecDeque::new(),
            events: Vec::new(),
            transmits: 0,
            probe: None,
            fetch: None,
            next_port: 50000,
            flows: vec![HashSet::new(); n],
            joined: vec![None; n],
            phones: vec![HashMap::new(); n],
        })
    }

    fn id(&self, dev: usize) -> String {
        self.topo.devices[dev].id.clone()
    }

    fn push(&mut self, t: u32, kind: Ev) {
        self.events.push(Event { t, kind });
    }

    fn drop(&mut self, t: u32, dev: usize, reason: DropReason) {
        let device = self.id(dev);
        self.push(t, Ev::Dropped { device, reason });
    }

    fn next_t(&self) -> u32 {
        self.events.last().map_or(0, |e| e.t + 1)
    }

    fn ephemeral(&mut self) -> u16 {
        self.next_port += 1;
        self.next_port
    }

    /// Kablo takılı, iki ucu açık ve (kablosuzsa) ağ adı ile şifre uyuşuyor mu?
    pub fn link_up(&self, dev: usize, port: usize) -> bool {
        let devs = &self.topo.devices;
        if port == SVI {
            return devs[dev].powered;
        }
        let up = |d: usize, p: usize| devs[d].powered && !devs[d].ports[p].shutdown;
        // Hafif erişim noktası ağ adını denetleyicisinden alır; katılmadıysa kablosuz yayını yoktur.
        let wifi = |d: usize| match (devs[d].kind, self.joined[d]) {
            (Kind::Lap, Some(wlc)) => Some(&devs[wlc].wifi),
            (Kind::Lap, None) => None,
            _ => Some(&devs[d].wifi),
        };
        self.peer[dev][port].is_some_and(|(link, other, other_port)| {
            let cable = &self.topo.links[link].cable;
            cable != CONSOLE_CABLE && (cable != WIRELESS_CABLE || (wifi(dev).is_some() && wifi(dev) == wifi(other))) && up(dev, port) && up(other, other_port)
        })
    }

    /// Açılış: STP ağacını kur, RIP rotalarını paylaş, DHCP istemcileri adres istesin.
    fn boot(&mut self) {
        self.stp();
        self.capwap();
        // OSPF önce: aynı ağ iki protokolden de öğrenilirse OSPF rotası kullanılır.
        self.routing(RouteProto::Ospf);
        self.routing(RouteProto::Rip);
        // Router'lar IPv6 öneklerini duyurur; otomatik adres isteyen istemciler adresini bundan üretir.
        for dev in 0..self.topo.devices.len() {
            if !self.topo.devices[dev].routes_packets() {
                continue;
            }
            for i in self.ifaces[dev].clone() {
                if let IpAddr::V6(router) = i.ip {
                    let payload = Payload::RouterAdvert { prefix: network6(router, i.prefix), prefix_len: i.prefix, router };
                    self.send(0, dev, i.port, Frame { src: mac_of(dev, i.port), dst: ALL_NODES.into(), vlan: i.vlan, payload });
                }
            }
        }
        for dev in 0..self.topo.devices.len() {
            let d = &self.topo.devices[dev];
            // İstemci, bağlantısı olan ilk portundan (kablo ya da kablosuz) adres ister.
            let port = (0..d.ports.len()).find(|&p| self.link_up(dev, p));
            if let (true, Some(port)) = (d.dhcp_client && d.kind.is_host(), port) {
                let client = mac_of(dev, port);
                let payload = Payload::Dhcp { op: DhcpOp::Discover, client: client.clone(), ip: None, prefix: 0, gateway: None, dns: None, server: None, relay: None };
                self.send(0, dev, port, Frame { src: client, dst: BROADCAST.into(), vlan: None, payload });
            }
        }
        self.run();
        self.register_phones();
    }

    // shortcut: telefon açılışta bir kez kaydolur, ses akışı yoktur (yalnızca sinyalleşme);
    // sonradan kayıt, meşgul / bekletme ya da ses VLAN'ı gerekirse gerçek SIP durumlarına geç.
    fn register_phones(&mut self) {
        let phones: Vec<usize> = (0..self.topo.devices.len()).filter(|&i| self.topo.devices[i].kind == Kind::IpPhone && self.topo.devices[i].powered).collect();
        let t = self.next_t();
        for &dev in &phones {
            let d = &self.topo.devices[dev];
            let src = self.ifaces[dev].iter().find(|i| i.ip.is_ipv4()).map(|i| i.ip);
            if let (Some(number), Some(manager), Some(src)) = (d.number.clone(), d.call_manager, src) {
                let body = Body::Udp { sport: self.ephemeral(), dport: 5060, app: App::Sip { op: SipOp::Register, number, caller: None } };
                self.ip_out(t, dev, Packet { src, dst: manager.into(), ttl: INITIAL_TTL, body });
            }
        }
        self.run();
        for dev in phones {
            let device = self.id(dev);
            if !self.events.iter().any(|e| matches!(&e.kind, Ev::PhoneRegistered { device: d, .. } if *d == device)) {
                let number = self.topo.devices[dev].number.clone().unwrap_or_default();
                let t = self.next_t();
                self.push(t, Ev::PhoneRegistered { device, number, ok: false });
            }
        }
    }

    // shortcut: hafif erişim noktası denetleyiciyi yalnızca aynı ağda (yayınla) arar ve açılışta bir kez dener;
    // başka ağdaki denetleyici (DHCP seçeneği, DNS) ya da sonradan katılma gerekirse gerçek keşfe geç.
    fn capwap(&mut self) {
        let laps: Vec<usize> = (0..self.topo.devices.len()).filter(|&i| self.topo.devices[i].kind == Kind::Lap && self.topo.devices[i].powered).collect();
        for &dev in &laps {
            for port in 0..self.peer[dev].len() {
                if self.topo.links.get(self.peer[dev][port].map_or(usize::MAX, |p| p.0)).is_some_and(|l| l.cable != WIRELESS_CABLE) {
                    self.send(0, dev, port, Frame { src: mac_of(dev, port), dst: BROADCAST.into(), vlan: None, payload: Payload::Capwap { join: false } });
                }
            }
        }
        self.run();
        for dev in laps {
            if self.joined[dev].is_none() {
                let device = self.id(dev);
                self.push(0, Ev::ApJoined { device, controller: None });
            }
        }
    }

    // shortcut: ağaç açılışta bir kez hesaplanır (BPDU ve yakınsama süresi yok, kök = adı en küçük switch);
    // öncelik ayarı ya da canlı kablo kopması gerekirse gerçek STP'ye geç.
    // Yol maliyeti = köke giderken çıkılan portların `cost` toplamı (`spanning-tree cost`).
    fn stp(&mut self) {
        let devs = &self.topo.devices;
        let is_sw = |i: usize| devs[i].kind.tags() && devs[i].stp && devs[i].powered;
        let mut depth = vec![usize::MAX; devs.len()];
        let mut root_of = vec![0; devs.len()];
        let mut parent: HashMap<usize, usize> = HashMap::new();
        let mut done = HashSet::new();
        let mut order: Vec<usize> = (0..devs.len()).filter(|&i| is_sw(i)).collect();
        order.sort_by_key(|&i| &devs[i].id);
        for &root in &order {
            if depth[root] != usize::MAX {
                continue;
            }
            depth[root] = 0;
            root_of[root] = root;
            let mut members = 1;
            // En ucuz yol ağacı: her turda köke en yakın, işlenmemiş switch seçilir.
            while let Some(u) = order.iter().copied().filter(|u| depth[*u] != usize::MAX && !done.contains(u)).min_by_key(|&u| (depth[u], &devs[u].id)) {
                done.insert(u);
                for p in 0..self.peer[u].len() {
                    if let Some((link, v, vp)) = self.peer[u][p] {
                        let cost = depth[u].saturating_add(devs[v].ports[vp].cost.max(1) as usize);
                        if is_sw(v) && self.link_up(u, p) && !done.contains(&v) && cost < depth[v] {
                            members += usize::from(depth[v] == usize::MAX);
                            depth[v] = cost;
                            root_of[v] = root;
                            parent.insert(v, link);
                        }
                    }
                }
            }
            if members > 1 {
                self.roots.push(root);
            }
        }
        let tree: HashSet<usize> = parent.into_values().collect();
        // Ağaca girmeyen switch-switch hattının kökten uzak ucu kapatılır.
        let mut blocked = Vec::new();
        let mut hellos = Vec::new();
        for a in order {
            for ap in 0..self.peer[a].len() {
                if let Some((link, b, bp)) = self.peer[a][ap] {
                    if is_sw(b) && self.link_up(a, ap) {
                        hellos.push((a, ap, devs[root_of[a]].id.clone()));
                    }
                    if a < b && is_sw(b) && self.link_up(a, ap) && !tree.contains(&link) {
                        blocked.push(if (depth[a], &devs[a].id) > (depth[b], &devs[b].id) { (a, ap) } else { (b, bp) });
                    }
                }
            }
        }
        // Switch'ler kökü birbirine duyurur (tuvalde görünsün diye tek tur).
        for (dev, port, root) in hellos {
            let frame = Frame { src: mac_of(dev, port), dst: "01:80:c2:00:00:00".into(), vlan: None, payload: Payload::Bpdu { root } };
            self.send(0, dev, port, frame);
        }
        for root in self.roots.clone() {
            let device = self.id(root);
            self.push(0, Ev::StpRoot { device });
        }
        for (dev, port) in blocked {
            self.blocked[dev][port] = true;
            let (device, port) = (self.id(dev), devs[dev].ports[port].name.clone());
            self.push(0, Ev::StpBlocked { device, port });
        }
    }

    // shortcut: RIP ve OSPF açılışta bir kez yakınsatılır (zamanlayıcı ve komşuluk durumları yok; her komşuya
    // tek duyuru paketi gösterilir). Komşu = aynı alt ağda arayüzü olan, aynı protokolü çalıştıran iki router.
    // RIP atlama sayar (en çok 15), OSPF port maliyetlerini toplar. Canlı rota değişimi gerekirse gerçek protokole geç.
    fn routing(&mut self, proto: RouteProto) {
        let devs = &self.topo.devices;
        let ospf = proto == RouteProto::Ospf;
        let on = |i: usize| devs[i].routes_packets() && devs[i].powered && if ospf { devs[i].ospf } else { devs[i].rip };
        let routers: Vec<usize> = (0..devs.len()).filter(|&i| on(i)).collect();
        // Yalnızca IPv4 arayüzleri; her biri adresiyle birlikte tutulur.
        let live: Vec<Vec<(Iface, Ipv4Addr)>> = (0..devs.len())
            .map(|r| self.ifaces[r].iter().filter(|i| self.link_up(r, i.port)).filter_map(|i| v4(i.ip).map(|a| (*i, a))).collect())
            .collect();
        let cost = |r: usize, i: &Iface| if ospf { devs[r].ports.get(i.port).map_or(10, |p| p.cost.max(1)) } else { 1 };
        // table[router]: (ağ, önek) → (uzaklık, sonraki atlama)
        let mut table: Vec<BTreeMap<(u32, u8), (u32, Option<Ipv4Addr>)>> = vec![BTreeMap::new(); devs.len()];
        let mut neighbors = Vec::new();
        let mut speakers = Vec::new();
        for &r in &routers {
            for (a, a4) in &live[r] {
                table[r].insert((network(*a4, a.prefix).into(), a.prefix), (if ospf { cost(r, a) } else { 0 }, None));
                let before = neighbors.len();
                for &n in routers.iter().filter(|&&n| n != r) {
                    let shared = |b: &&(Iface, Ipv4Addr)| b.0.prefix == a.prefix && network(b.1, b.0.prefix) == network(*a4, a.prefix);
                    neighbors.extend(live[n].iter().find(shared).map(|b| (r, n, b.1, cost(r, a))));
                }
                if neighbors.len() > before {
                    speakers.push((r, *a));
                }
            }
        }
        for _ in 0..devs.len().max(15) {
            let mut changed = false;
            for &(r, n, via, step) in &neighbors {
                let advertised: Vec<_> = table[n].iter().map(|(k, (m, _))| (*k, *m)).collect();
                for (k, m) in advertised {
                    // OSPF'te bağlı ağın maliyeti duyuranın kendi portudur; yol maliyeti komşuya giden portla toplanır.
                    let total = m + step;
                    if (ospf || total <= 15) && table[r].get(&k).map_or(true, |cur| total < cur.0) {
                        table[r].insert(k, (total, Some(via)));
                        changed = true;
                    }
                }
            }
            if !changed {
                break;
            }
        }
        for (r, a) in speakers {
            let payload = Payload::RouteUpdate { proto, routes: table[r].len() };
            self.send(0, r, a.port, Frame { src: mac_of(r, a.port), dst: BROADCAST.into(), vlan: a.vlan, payload });
        }
        for r in routers {
            for (&(net, prefix), &(metric, via)) in &table[r] {
                let Some(via) = via else { continue };
                let route = Route { net: net.into(), prefix, via };
                self.routes[r].push(Hop { net: route.net.into(), prefix, via: via.into() });
                self.learned[r].push((proto, route, metric));
                let device = devs[r].id.clone();
                self.events.push(Event { t: 0, kind: Ev::RouteLearned { device, proto, net: route.net, prefix, via, metric } });
            }
        }
    }

    fn command(&mut self, cmd: &Command) -> Result<(), String> {
        let (Command::Ping { from, .. } | Command::Trace { from, .. } | Command::Dns { from, .. } | Command::Web { from, .. } | Command::Call { from, .. }) = cmd;
        let dev = *self.idx.get(from.as_str()).ok_or(format!("unknown device: {from}"))?;
        let t0 = self.next_t();
        let start = self.events.len();
        self.transmits = 0;
        self.pending.iter_mut().for_each(Vec::clear);
        // Kaynak adres hedefle aynı aileden seçilir (IPv6 hedefe IPv6 adresle çıkılır).
        let v6 = match cmd {
            Command::Ping { to, .. } | Command::Trace { to, .. } => to.is_ipv6(),
            Command::Web { host, .. } => host.parse::<Ipv6Addr>().is_ok(),
            Command::Dns { .. } | Command::Call { .. } => false,
        };
        let src = if !self.topo.devices[dev].powered {
            self.drop(t0, dev, DropReason::PoweredOff);
            None
        } else if let Some(i) = self.ifaces[dev].iter().find(|i| i.ip.is_ipv6() == v6) {
            Some(i.ip)
        } else {
            self.drop(t0, dev, DropReason::NoIp);
            None
        };
        let end = |sim: &Self| sim.events[start..].last().map_or(t0, |e| e.t + 1);
        match cmd {
            Command::Ping { to, .. } => {
                if let Some(src) = src {
                    self.ip_out(t0, dev, Packet { src, dst: *to, ttl: INITIAL_TTL, body: Body::EchoRequest { seq: 1 } });
                    self.run();
                }
                if !self.events[start..].iter().any(|e| matches!(e.kind, Ev::PingSucceeded { .. })) {
                    self.push(end(self), Ev::PingFailed { device: from.clone(), to: *to });
                }
            }
            Command::Trace { to, .. } => {
                let (mut reached, mut silent) = (false, 0);
                for hop in 1..=MAX_HOPS {
                    let Some(src) = src else { break };
                    let probe_start = self.events.len();
                    self.probe = Some((dev, hop));
                    self.transmits = 0;
                    self.pending.iter_mut().for_each(Vec::clear);
                    self.ip_out(end(self), dev, Packet { src, dst: *to, ttl: hop, body: Body::EchoRequest { seq: hop as u16 } });
                    self.run();
                    let answer = self.events[probe_start..].iter().find_map(|e| match e.kind {
                        Ev::TraceHop { from, .. } => from,
                        _ => None,
                    });
                    match answer {
                        Some(ip) => {
                            silent = 0;
                            reached = ip == *to;
                        }
                        None => {
                            silent += 1;
                            self.push(end(self), Ev::TraceHop { device: from.clone(), hop, from: None });
                        }
                    }
                    if reached || silent == 2 {
                        break;
                    }
                }
                self.probe = None;
                self.push(end(self), Ev::TraceDone { device: from.clone(), reached });
            }
            Command::Dns { name, .. } => {
                if let Some(src) = src {
                    self.dns_query(t0, dev, src, name);
                    self.run();
                }
                if !self.events[start..].iter().any(|e| matches!(e.kind, Ev::DnsResolved { .. })) {
                    self.push(end(self), Ev::DnsResolved { device: from.clone(), name: name.clone(), ip: None });
                }
            }
            Command::Web { host, service, .. } => {
                if let Some(src) = src {
                    self.fetch = Some(Fetch { dev, host: host.clone(), service: *service });
                    match host.parse::<IpAddr>() {
                        Ok(ip) => self.open(t0, dev, src, ip, *service),
                        Err(_) => self.dns_query(t0, dev, src, host),
                    }
                    self.run();
                    self.fetch = None;
                }
                if !self.events[start..].iter().any(|e| matches!(e.kind, Ev::WebDone { .. })) {
                    self.push(end(self), Ev::WebDone { device: from.clone(), host: host.clone(), service: *service, ok: false });
                }
            }
            Command::Call { number, .. } => {
                if let (Some(src), Some(manager)) = (src, self.topo.devices[dev].call_manager) {
                    let body = Body::Udp { sport: self.ephemeral(), dport: 5060, app: App::Sip { op: SipOp::Invite, number: number.clone(), caller: Some(src) } };
                    self.ip_out(t0, dev, Packet { src, dst: manager.into(), ttl: INITIAL_TTL, body });
                    self.run();
                }
                if !self.events[start..].iter().any(|e| matches!(e.kind, Ev::CallDone { .. })) {
                    self.push(end(self), Ev::CallDone { device: from.clone(), number: number.clone(), ok: false });
                }
            }
        }
        Ok(())
    }

    fn dns_query(&mut self, t: u32, dev: usize, src: IpAddr, name: &str) {
        let Some(server) = self.dns[dev] else { return self.drop(t, dev, DropReason::NoDns) };
        let body = Body::Udp { sport: self.ephemeral(), dport: 53, app: App::DnsQuery { name: name.into() } };
        self.ip_out(t, dev, Packet { src, dst: server.into(), ttl: INITIAL_TTL, body });
    }

    /// Servise ilk adım: UDP servislerinde tek istek, TCP servislerinde bağlantı kurma.
    fn open(&mut self, t: u32, dev: usize, src: IpAddr, dst: IpAddr, service: Service) {
        if !service.udp() {
            return self.tcp_syn(t, dev, src, dst, service.port());
        }
        let body = Body::Udp { sport: self.ephemeral(), dport: service.port(), app: App::Hello { service } };
        self.ip_out(t, dev, Packet { src, dst, ttl: INITIAL_TTL, body });
    }

    fn tcp_syn(&mut self, t: u32, dev: usize, src: IpAddr, dst: IpAddr, dport: u16) {
        let body = Body::Tcp { sport: self.ephemeral(), dport, app: App::Syn };
        self.ip_out(t, dev, Packet { src, dst, ttl: INITIAL_TTL, body });
    }

    fn send(&mut self, t: u32, dev: usize, port: usize, frame: Frame) {
        // VLAN arayüzünden çıkan çerçeve cihazın kendi köprüsüne verilir (kabloda görünen bir atlama değildir).
        if port == SVI {
            let vlan = frame.vlan.unwrap_or(1);
            return self.bridge_out(t, dev, None, vlan, frame);
        }
        let Some((link, other, other_port)) = self.peer[dev][port] else { return };
        if !self.link_up(dev, port) {
            // Switch taşırırken kapalı portları sessizce atlar; ana makine için bu bir hatadır.
            if self.topo.devices[dev].kind.is_host() {
                self.drop(t, dev, DropReason::LinkDown);
            }
            return;
        }
        if self.blocked[dev][port] || self.transmits >= MAX_TRANSMITS {
            return;
        }
        self.transmits += 1;
        let (from, to) = (self.id(dev), self.id(other));
        self.push(t, Ev::Transmit { link, from, to, frame: frame.clone() });
        self.queue.push_back((t + 1, other, other_port, frame));
    }

    /// En uzun önek eşleşmesi: (çıkış arayüzü, sonraki atlama IP'si).
    pub fn route(&self, dev: usize, dst: IpAddr) -> Option<(Iface, IpAddr)> {
        let connected = |ip: IpAddr| self.ifaces[dev].iter().copied().filter(|i| in_net_any(ip, i.ip, i.prefix)).max_by_key(|i| i.prefix);
        let mut best = connected(dst).map(|i| (i.prefix, i, dst));
        for r in &self.routes[dev] {
            if in_net_any(dst, r.net, r.prefix) && best.map_or(true, |b| r.prefix > b.0) {
                if let Some(i) = connected(r.via) {
                    best = Some((r.prefix, i, r.via));
                }
            }
        }
        best.map(|(_, i, hop)| (i, hop))
    }

    /// IP paketi gönder: rota bul, sonraki atlamanın MAC'i biliniyorsa direkt, bilinmiyorsa önce ARP.
    fn ip_out(&mut self, t: u32, dev: usize, pkt: Packet) {
        let Some((iface, hop)) = self.route(dev, pkt.dst) else {
            return self.drop(t, dev, DropReason::NoRoute);
        };
        let my_mac = mac_of(dev, iface.port);
        // Güvenlik duvarı dış porttan çıkardığı konuşmayı not eder; cevabı ancak böyle içeri alır.
        let fw = &self.topo.devices[dev];
        if fw.kind == Kind::Firewall && fw.ports.get(iface.port).is_some_and(|p| fw.nat_outside.as_deref() == Some(&p.name)) {
            if let Some(id) = ident(&pkt.body, true) {
                self.flows[dev].insert((pkt.dst, id));
            }
        }
        if let Some(mac) = self.arp[dev].get(&hop).cloned() {
            let payload = Payload::Ip { src: pkt.src, dst: pkt.dst, ttl: pkt.ttl, body: pkt.body };
            return self.send(t, dev, iface.port, Frame { src: my_mac, dst: mac, vlan: iface.vlan, payload });
        }
        let already_asking = self.pending[dev].iter().any(|(h, _)| *h == hop);
        self.pending[dev].push((hop, pkt));
        if !already_asking {
            // IPv4'te ARP, IPv6'da komşu keşfi sorar. route() aynı aileden arayüz döndürür.
            let (dst, payload) = match (iface.ip, hop) {
                (IpAddr::V4(sender_ip), IpAddr::V4(target_ip)) => (BROADCAST.to_string(), Payload::ArpRequest { sender_ip, target_ip }),
                (IpAddr::V6(sender), IpAddr::V6(target)) => {
                    let o = target.octets();
                    let mac = format!("33:33:ff:{:02x}:{:02x}:{:02x}", o[13], o[14], o[15]);
                    (mac, Payload::NdSolicit { sender, target })
                }
                _ => return,
            };
            self.send(t, dev, iface.port, Frame { src: my_mac, dst, vlan: iface.vlan, payload });
        }
    }

    fn run(&mut self) {
        while let Some((t, dev, port, frame)) = self.queue.pop_front() {
            match self.topo.devices[dev].kind {
                Kind::Switch | Kind::Ap | Kind::Modem | Kind::Mesh | Kind::Powerline | Kind::Bridge => self.on_bridge(t, dev, port, frame),
                Kind::L3Switch | Kind::HomeRouter if self.topo.devices[dev].ports[port].routed => self.on_host(t, dev, port, frame),
                Kind::L3Switch | Kind::HomeRouter => self.on_bridge(t, dev, port, frame),
                // Denetleyicinin kabulü erişim noktasının kendisine gelir; geri kalan her şeyi köprüler.
                Kind::Lap if frame.payload == (Payload::Capwap { join: true }) && frame.dst == mac_of(dev, port) => {
                    let controller = (0..self.topo.devices.len()).find(|&i| self.topo.devices[i].kind == Kind::Wlc && frame.src.starts_with(&mac_of(i, 0)[..14]));
                    if self.joined[dev].is_none() {
                        self.joined[dev] = controller;
                        let device = self.id(dev);
                        self.push(t, Ev::ApJoined { device, controller: controller.map(|c| self.id(c)) });
                    }
                }
                Kind::Lap => self.on_bridge(t, dev, port, frame),
                Kind::Hub | Kind::Repeater => {
                    for p in 0..self.peer[dev].len() {
                        if p != port {
                            self.send(t, dev, p, frame.clone());
                        }
                    }
                }
                _ => self.on_host(t, dev, port, frame),
            }
        }
        if self.transmits >= MAX_TRANSMITS {
            let t = self.events.last().map_or(0, |e| e.t);
            self.push(t, Ev::Dropped { device: String::new(), reason: DropReason::TransmitLimit });
        }
    }

    fn on_bridge(&mut self, t: u32, dev: usize, in_port: usize, frame: Frame) {
        // STP iletisi komşu switch içindir; ileri taşınmaz.
        if self.blocked[dev][in_port] || matches!(frame.payload, Payload::Bpdu { .. }) {
            return;
        }
        let topo = self.topo;
        let d = &topo.devices[dev];
        let tagging = d.kind.tags();
        let vlan = match (tagging, d.ports[in_port].trunk, frame.vlan) {
            (false, ..) => 1,
            (true, true, tag) => tag.unwrap_or(1),
            (true, false, Some(_)) => return self.drop(t, dev, DropReason::VlanMismatch),
            (true, false, None) => d.ports[in_port].vlan,
        };
        if self.mac_table[dev].insert((vlan, frame.src.clone()), in_port) != Some(in_port) {
            let (device, port) = (self.id(dev), d.ports[in_port].name.clone());
            self.push(t, Ev::MacLearned { device, mac: frame.src.clone(), port, vlan });
        }
        // Çok katmanlı cihaz: bu VLAN'da arayüzü varsa kendisine gelen ve yayın çerçevelerini yukarı (L3) alır.
        if d.kind.hybrid() && self.ifaces[dev].iter().any(|i| i.port == SVI && i.vlan == Some(vlan)) {
            let mine = frame.dst == mac_of(dev, SVI);
            if mine || frame.dst == BROADCAST || frame.dst.starts_with("33:33") {
                self.on_host(t, dev, SVI, Frame { vlan: Some(vlan), ..frame.clone() });
            }
            if mine {
                return;
            }
        }
        self.bridge_out(t, dev, Some(in_port), vlan, frame);
    }

    /// Köprünün iletme adımı: hedef MAC biliniyorsa o porta, bilinmiyorsa VLAN'daki bütün portlara.
    fn bridge_out(&mut self, t: u32, dev: usize, in_port: Option<usize>, vlan: u16, frame: Frame) {
        let topo = self.topo;
        let d = &topo.devices[dev];
        let tagging = d.kind.tags();
        let allowed = |p: usize| Some(p) != in_port && !d.ports[p].routed && (!tagging || d.ports[p].trunk || d.ports[p].vlan == vlan);
        let outs: Vec<usize> = match self.mac_table[dev].get(&(vlan, frame.dst.clone())).copied() {
            Some(p) if Some(p) == in_port => return self.drop(t, dev, DropReason::SamePort),
            Some(p) if allowed(p) => vec![p],
            Some(_) => vec![],
            None => (0..d.ports.len()).filter(|&p| allowed(p)).collect(),
        };
        for p in outs {
            // Varsayılan VLAN (1) trunk hattında etiketsiz taşınır.
            let tag = (tagging && d.ports[p].trunk && vlan != 1).then_some(vlan);
            self.send(t, dev, p, Frame { vlan: tag, ..frame.clone() });
        }
    }

    /// PC, sunucu ve router ortak L3 mantığı; tek fark router'ın başkasına ait paketi iletmesi.
    fn on_host(&mut self, t: u32, dev: usize, port: usize, frame: Frame) {
        let my_mac = mac_of(dev, port);
        // Duyuru iletileri açılışta hesaba katıldı; burada yalnızca tuvalde görünür.
        if matches!(frame.payload, Payload::Bpdu { .. } | Payload::RouteUpdate { .. }) {
            return;
        }
        // Denetleyici arayan erişim noktasına yalnızca denetleyici cevap verir.
        if let Payload::Capwap { join } = frame.payload {
            if !join && self.topo.devices[dev].kind == Kind::Wlc {
                self.send(t, dev, port, Frame { src: my_mac, dst: frame.src, vlan: frame.vlan, payload: Payload::Capwap { join: true } });
            }
            return;
        }
        // 33:33 ile başlayan hedefler IPv6 çok noktaya yayınıdır; herkes dinler.
        if frame.dst != my_mac && frame.dst != BROADCAST && !frame.dst.starts_with("33:33") {
            return self.drop(t, dev, DropReason::NotForMe);
        }
        if matches!(frame.payload, Payload::Dhcp { .. }) && (frame.vlan.is_none() || port == SVI) {
            return self.on_dhcp(t, dev, port, frame);
        }
        if let Payload::RouterAdvert { prefix, prefix_len, router } = frame.payload {
            return self.on_router_advert(t, dev, port, prefix, prefix_len, router);
        }
        // Etiketli çerçeve yalnızca o VLAN'ın alt arayüzü varsa kabul edilir.
        let here: Vec<Iface> = self.ifaces[dev].iter().copied().filter(|i| i.port == port && i.vlan == frame.vlan).collect();
        if here.is_empty() {
            return self.drop(t, dev, if frame.vlan.is_some() { DropReason::NotForMe } else { DropReason::NoIp });
        }
        match frame.payload {
            Payload::ArpRequest { sender_ip, target_ip } => self.neighbor_asked(t, dev, port, &here, frame.vlan, &frame.src, sender_ip.into(), target_ip.into()),
            Payload::NdSolicit { sender, target } => self.neighbor_asked(t, dev, port, &here, frame.vlan, &frame.src, sender.into(), target.into()),
            Payload::ArpReply { sender_ip, .. } => self.neighbor_answered(t, dev, sender_ip.into(), &frame.src),
            Payload::NdAdvert { sender, .. } => self.neighbor_answered(t, dev, sender.into(), &frame.src),
            Payload::Ip { src, dst, ttl, body } => match here.iter().copied().find(|i| i.ip.is_ipv6() == dst.is_ipv6()) {
                Some(iface) => self.on_ip(t, dev, iface, Packet { src, dst, ttl, body }),
                None => self.drop(t, dev, DropReason::NoIp),
            },
            _ => {}
        }
    }

    /// "Bu adres kimde?" sorusu (ARP sorgusu ya da IPv6 komşu sorgusu): adres bu porttaysa cevap ver.
    #[allow(clippy::too_many_arguments)]
    fn neighbor_asked(&mut self, t: u32, dev: usize, port: usize, here: &[Iface], vlan: Option<u16>, asker: &str, sender: IpAddr, target: IpAddr) {
        if !here.iter().any(|i| i.ip == target) {
            return self.drop(t, dev, DropReason::NotForMe);
        }
        self.cache(t, dev, sender, asker);
        let payload = match (target, sender) {
            (IpAddr::V4(sender_ip), IpAddr::V4(target_ip)) => Payload::ArpReply { sender_ip, target_ip },
            (IpAddr::V6(sender), IpAddr::V6(target)) => Payload::NdAdvert { sender, target },
            _ => return,
        };
        self.send(t, dev, port, Frame { src: mac_of(dev, port), dst: asker.into(), vlan, payload });
    }

    fn neighbor_answered(&mut self, t: u32, dev: usize, sender: IpAddr, mac: &str) {
        self.cache(t, dev, sender, mac);
        let (ready, rest) = std::mem::take(&mut self.pending[dev]).into_iter().partition(|(hop, _)| *hop == sender);
        self.pending[dev] = rest;
        for (_, pkt) in ready {
            self.ip_out(t, dev, pkt);
        }
    }

    /// SLAAC: istemci, router'ın duyurduğu önek ile kendi MAC'inden türettiği kimliği birleştirir.
    // shortcut: bağlantı-yerel (fe80::) adresler ve yinelenen adres denetimi yok; duyuruyu router'ın genel adresi gönderir.
    fn on_router_advert(&mut self, t: u32, dev: usize, port: usize, prefix: Ipv6Addr, prefix_len: u8, router: Ipv6Addr) {
        let d = &self.topo.devices[dev];
        if !d.ip6_auto || d.routes_packets() || self.ifaces[dev].iter().any(|i| i.port == port && i.ip.is_ipv6()) {
            return;
        }
        // MAC 02:00:00:00:DD:PP → arayüz kimliği ::ff:fe00:DDPP (EUI-64).
        let id = 0x0000_00ff_fe00_0000u128 | ((dev as u128) << 8) | port as u128;
        let ip = Ipv6Addr::from(u128::from(prefix) | id);
        self.ifaces[dev].push(Iface { port, vlan: None, ip: ip.into(), prefix: prefix_len });
        self.routes[dev].push(Hop { net: Ipv6Addr::UNSPECIFIED.into(), prefix: 0, via: router.into() });
        let device = self.id(dev);
        self.push(t, Ev::Slaac { device, ip, prefix: prefix_len, gateway: router });
    }

    fn on_ip(&mut self, t: u32, dev: usize, iface: Iface, mut pkt: Packet) {
        let topo = self.topo;
        let d = &topo.devices[dev];
        if d.kind == Kind::Cloud && v4(pkt.src).is_some_and(|a| a.is_private()) {
            return self.drop(t, dev, DropReason::PrivateSource);
        }
        let outside = d.nat_outside.as_deref().and_then(|name| d.ports.iter().position(|p| p.name == name));
        if d.kind == Kind::Firewall && Some(iface.port) == outside && !ident(&pkt.body, false).is_some_and(|id| self.flows[dev].contains(&(pkt.src, id))) {
            return self.drop(t, dev, DropReason::Firewall);
        }
        // NAT yalnızca IPv4'te çalışır (IPv6'da her cihazın genel adresi vardır).
        let outside_ip = outside.and_then(|p| self.ifaces[dev].iter().find(|i| i.port == p && i.vlan.is_none() && i.ip.is_ipv4())).map(|i| i.ip);
        // Dönen paket: NAT tablosunda karşılığı varsa hedefi içerideki cihaza geri çevir.
        if let (Some(ip), Some(id)) = (outside_ip.filter(|ip| Some(iface.port) == outside && pkt.dst == *ip), ident(&pkt.body, false)) {
            if let Some(&(inside_ip, inside_id)) = self.nat[dev].get(&id) {
                let device = self.id(dev);
                self.push(t, Ev::NatTranslated { device, from: ip, to: inside_ip });
                pkt = Packet { dst: inside_ip, body: with_ident(pkt.body, false, inside_id), ..pkt };
            }
        }
        let Packet { src, dst, ttl, .. } = pkt;
        if d.kind == Kind::Cloud || self.ifaces[dev].iter().any(|i| i.ip == dst) {
            return self.deliver(t, dev, pkt);
        }
        if !d.routes_packets() {
            return self.drop(t, dev, DropReason::NotForMe);
        }
        if ttl <= 1 {
            self.drop(t, dev, DropReason::TtlExpired);
            if pkt.body != Body::TimeExceeded {
                self.ip_out(t, dev, Packet { src: iface.ip, dst: src, ttl: INITIAL_TTL, body: Body::TimeExceeded });
            }
            return;
        }
        let filtered = d.acl_ports.is_empty() || d.ports.get(iface.port).is_some_and(|p| d.acl_ports.contains(&p.name));
        // Erişim listesi IPv4 kurallarından oluşur; IPv6 paketlerine uygulanmaz.
        if let (true, Some(s4), Some(d4)) = (filtered, v4(src), v4(dst)) {
            if !acl_allows(d, s4, d4, &pkt.body) {
                return self.drop(t, dev, DropReason::AclDenied);
            }
        }
        // Rota yoksa "yönlendirdi" demeyelim; ip_out NoRoute olarak düşürür.
        if let Some((out, _)) = self.route(dev, dst) {
            let device = self.id(dev);
            self.push(t, Ev::Forwarded { device: device.clone(), dst, ttl: ttl - 1 });
            // Giden paket: dış porttan çıkıyorsa kaynak adresi router'ın dış adresiyle değiştir.
            if let (Some(ip), Some(id)) = (outside_ip.filter(|ip| Some(out.port) == outside && src != *ip && src.is_ipv4()), ident(&pkt.body, true)) {
                let known = self.nat[dev].iter().find(|(_, v)| **v == (src, id)).map(|(k, _)| *k);
                let mapped = known.unwrap_or(1024 + self.nat[dev].len() as u16);
                self.nat[dev].insert(mapped, (src, id));
                self.push(t, Ev::NatTranslated { device, from: src, to: ip });
                pkt = Packet { src: ip, body: with_ident(pkt.body, true, mapped), ..pkt };
            }
        }
        self.ip_out(t, dev, Packet { ttl: ttl - 1, ..pkt });
    }

    /// Bu cihaza gelen paket: ping, tracert cevabı, DNS ya da web.
    fn deliver(&mut self, t: u32, dev: usize, pkt: Packet) {
        let topo = self.topo;
        let d = &topo.devices[dev];
        let Packet { src, dst, body, .. } = pkt;
        let reply = |body: Body| Packet { src: dst, dst: src, ttl: INITIAL_TTL, body };
        let probing = self.probe.filter(|(p, _)| *p == dev);
        let fetching = self.fetch.as_ref().filter(|f| f.dev == dev).map(|f| (f.host.clone(), f.service));
        let device = self.id(dev);
        match body {
            Body::EchoRequest { seq } => self.ip_out(t, dev, reply(Body::EchoReply { seq })),
            Body::EchoReply { .. } | Body::TimeExceeded => match (probing, body) {
                (Some((_, hop)), _) => self.push(t, Ev::TraceHop { device, hop, from: Some(src) }),
                (None, Body::EchoReply { .. }) => self.push(t, Ev::PingSucceeded { device, from: src }),
                _ => {}
            },
            Body::Udp { sport, dport: 53, app: App::DnsQuery { name } } => {
                let ip = if d.kind == Kind::Cloud {
                    // İnternet her adı çözer: addan türetilen sabit bir genel adres.
                    Some(Ipv4Addr::new(198, 51, 100, 10 + (name.bytes().map(u32::from).sum::<u32>() % 200) as u8))
                } else if d.dns_records.is_empty() {
                    return self.drop(t, dev, DropReason::PortClosed);
                } else {
                    d.dns_records.iter().find(|r| r.name.eq_ignore_ascii_case(&name)).map(|r| r.ip)
                };
                self.ip_out(t, dev, reply(Body::Udp { sport: 53, dport: sport, app: App::DnsAnswer { name, ip } }));
            }
            Body::Udp { app: App::DnsAnswer { name, ip }, .. } => {
                self.push(t, Ev::DnsResolved { device, name: name.clone(), ip });
                if let (Some(ip), Some((host, service))) = (ip, fetching) {
                    if host == name {
                        self.open(t, dev, dst, ip.into(), service);
                    }
                }
            }
            Body::Tcp { sport, dport, app } => {
                let answer = |app: App| reply(Body::Tcp { sport: dport, dport: sport, app });
                let serving = d.kind == Kind::Cloud || (dport == 80 && d.web) || (dport == 21 && d.ftp) || (dport == 25 && d.mail);
                match (app, fetching) {
                    (App::Syn, _) => self.ip_out(t, dev, answer(if serving { App::SynAck } else { App::Rst })),
                    (App::HttpGet { .. }, _) if serving => self.ip_out(t, dev, answer(App::HttpOk)),
                    (App::Hello { service }, _) if serving => self.ip_out(t, dev, answer(App::Ready { service })),
                    (App::SynAck, Some((host, Service::Web))) => self.ip_out(t, dev, answer(App::HttpGet { host })),
                    (App::SynAck, Some((_, service))) => self.ip_out(t, dev, answer(App::Hello { service })),
                    (App::HttpOk | App::Ready { .. }, Some((host, service))) => self.push(t, Ev::WebDone { device, host, service, ok: true }),
                    _ => {}
                }
            }
            Body::Udp { sport, dport, app: App::Sip { op, number, caller } } => {
                let sip = |op, number: String, caller| Body::Udp { sport: dport, dport: sport, app: App::Sip { op, number, caller } };
                match op {
                    // Çağrı yöneticisi numarayı kaydeder; aramada numaranın sahibine iletir.
                    SipOp::Register if d.telephony => {
                        self.phones[dev].insert(number.clone(), src);
                        self.ip_out(t, dev, reply(sip(SipOp::Registered, number, None)));
                    }
                    SipOp::Invite if d.telephony => match self.phones[dev].get(&number).copied() {
                        Some(phone) => self.ip_out(t, dev, Packet { src: dst, dst: phone, ttl: INITIAL_TTL, body: sip(SipOp::Invite, number, caller) }),
                        None => self.ip_out(t, dev, reply(sip(SipOp::NotFound, number, None))),
                    },
                    SipOp::Registered => self.push(t, Ev::PhoneRegistered { device, number, ok: true }),
                    // Aranan telefon doğrudan arayana cevap verir.
                    SipOp::Invite if d.kind == Kind::IpPhone => {
                        if let Some(caller) = caller {
                            self.ip_out(t, dev, Packet { src: dst, dst: caller, ttl: INITIAL_TTL, body: sip(SipOp::Ok, number, None) });
                        }
                    }
                    SipOp::Ok => self.push(t, Ev::CallDone { device, number, ok: true }),
                    SipOp::NotFound => self.push(t, Ev::CallDone { device, number, ok: false }),
                    _ => self.drop(t, dev, DropReason::PortClosed),
                }
            }
            Body::Udp { sport, dport, app: App::Hello { service } } => {
                let serving = d.kind == Kind::Cloud || (service == Service::Ntp && d.ntp) || (service == Service::Tftp && d.tftp);
                if !serving || dport != service.port() {
                    return self.drop(t, dev, DropReason::PortClosed);
                }
                self.ip_out(t, dev, reply(Body::Udp { sport: dport, dport: sport, app: App::Ready { service } }));
            }
            Body::Udp { app: App::Ready { .. }, .. } => {
                if let Some((host, service)) = fetching {
                    self.push(t, Ev::WebDone { device, host, service, ok: true });
                }
            }
            Body::Udp { .. } => self.drop(t, dev, DropReason::PortClosed),
        }
    }

    // shortcut: kira süresi yok; aktarmada sunucu, aktaran router'a doğrudan bağlı bir ağda olmalı.
    fn on_dhcp(&mut self, t: u32, dev: usize, port: usize, frame: Frame) {
        let topo = self.topo;
        let d = &topo.devices[dev];
        let my_mac = mac_of(dev, port);
        let sender = frame.src;
        // VLAN arayüzünden gelen istek aynı VLAN'a cevaplanır; düz portta etiket yoktur.
        let vlan = frame.vlan.filter(|_| port == SVI);
        let Payload::Dhcp { op, client, ip, prefix, gateway, dns, server, relay } = frame.payload else { return };
        // DHCP IPv4 içindir: bu porttaki IPv4 arayüzü ve adresi.
        let iface = self.ifaces[dev].iter().copied().find(|i| i.port == port && i.vlan == vlan && i.ip.is_ipv4());
        let my_ip = iface.and_then(|i| v4(i.ip)).unwrap_or(Ipv4Addr::UNSPECIFIED);
        match op {
            DhcpOp::Discover | DhcpOp::Request => {
                // Aktarma: router isteği kendi adresini ekleyerek sunucunun bulunduğu ağa iletir.
                if let (true, None, Some(helper), Some(iface), None) = (d.routes_packets(), d.dhcp_pool, d.dhcp_relay, iface, relay) {
                    if let Some((out, _)) = self.route(dev, helper.into()) {
                        let payload = Payload::Dhcp { op, client, ip, prefix: iface.prefix, gateway, dns, server, relay: Some(my_ip) };
                        self.send(t, dev, out.port, Frame { src: mac_of(dev, out.port), dst: BROADCAST.into(), vlan: out.vlan, payload });
                    }
                    return;
                }
                let (Some(pool), Some(iface)) = (d.dhcp_pool, iface) else {
                    return self.drop(t, dev, DropReason::NotForMe);
                };
                // Aktarılan istekte adres, istemcinin ağına (aktaran router'ın adresine) göre seçilir.
                let (net, net_prefix) = relay.map_or((my_ip, iface.prefix), |r| (r, prefix));
                if !in_net(pool.start, net, net_prefix) || (op == DhcpOp::Request && server != Some(my_ip)) {
                    return self.drop(t, dev, DropReason::NotForMe);
                }
                let used: Vec<Ipv4Addr> = self.alloc[dev].values().copied().collect();
                let free = || (u32::from(pool.start)..=u32::from(pool.end)).map(Ipv4Addr::from).find(|ip| *ip != net && *ip != my_ip && !used.contains(ip));
                let Some(offer) = self.alloc[dev].get(&client).copied().or_else(free) else {
                    return self.drop(t, dev, DropReason::PoolEmpty);
                };
                self.alloc[dev].insert(client.clone(), offer);
                let payload = Payload::Dhcp {
                    op: if op == DhcpOp::Discover { DhcpOp::Offer } else { DhcpOp::Ack },
                    client: client.clone(),
                    ip: Some(offer),
                    prefix: net_prefix,
                    gateway: relay.or(if d.routes_packets() { Some(my_ip) } else { d.gateway }),
                    // Sunucu kendi DNS ayarını dağıtır; kendisi DNS sunucusuysa kendi adresini verir.
                    dns: d.dns.or((!d.dns_records.is_empty()).then_some(my_ip)),
                    server: Some(my_ip),
                    relay,
                };
                let dst = if relay.is_some() { sender } else { client };
                self.send(t, dev, port, Frame { src: my_mac, dst, vlan, payload });
            }
            // Aktaran router, sunucunun cevabını istemcinin ağına geri taşır.
            DhcpOp::Offer | DhcpOp::Ack if relay.is_some_and(|r| self.ifaces[dev].iter().any(|i| i.ip == IpAddr::V4(r))) => {
                let out = self.ifaces[dev].iter().copied().find(|i| v4(i.ip) == relay).unwrap();
                let payload = Payload::Dhcp { op, client: client.clone(), ip, prefix, gateway, dns, server, relay };
                self.send(t, dev, out.port, Frame { src: mac_of(dev, out.port), dst: client, vlan: out.vlan, payload });
            }
            // İlk teklif kabul edilir.
            DhcpOp::Offer if d.dhcp_client && client == my_mac && self.requested.insert(dev) => {
                let payload = Payload::Dhcp { op: DhcpOp::Request, client, ip, prefix, gateway, dns, server, relay: None };
                self.send(t, dev, port, Frame { src: my_mac, dst: BROADCAST.into(), vlan: None, payload });
            }
            DhcpOp::Ack if d.dhcp_client && client == my_mac => {
                let Some(ip) = ip else { return };
                self.ifaces[dev].push(Iface { port, vlan: None, ip: ip.into(), prefix });
                if let Some(via) = gateway {
                    self.routes[dev].push(Hop { net: Ipv4Addr::UNSPECIFIED.into(), prefix: 0, via: via.into() });
                }
                self.dns[dev] = dns.or(self.dns[dev]);
                self.leased.insert(dev);
                let device = self.id(dev);
                self.push(t, Ev::DhcpBound { device, ip, prefix, gateway, dns });
            }
            _ => self.drop(t, dev, DropReason::NotForMe),
        }
    }

    fn cache(&mut self, t: u32, dev: usize, ip: IpAddr, mac: &str) {
        if self.arp[dev].insert(ip, mac.to_string()).as_deref() != Some(mac) {
            let device = self.id(dev);
            self.push(t, Ev::ArpCached { device, ip, mac: mac.to_string() });
        }
    }
}
