use pigeon_engine::*;

fn topo(json: &str) -> Topology {
    serde_json::from_str(json).unwrap()
}

fn host(id: &str, kind: &str, ip: &str, extra: &str) -> String {
    format!(r#"{{"id":"{id}","kind":"{kind}","ports":[{{"name":"eth0","ip":"{ip}"}}]{extra}}}"#)
}
fn pc(id: &str, ip: &str, extra: &str) -> String {
    host(id, "pc", ip, extra)
}
fn sw(id: &str, extra: &str) -> String {
    let ports: Vec<String> = (1..=4).map(|i| format!(r#"{{"name":"Fa0/{i}"}}"#)).collect();
    format!(r#"{{"id":"{id}","kind":"switch","ports":[{}]{extra}}}"#, ports.join(","))
}
fn link(a: &str, ap: &str, b: &str, bp: &str) -> String {
    format!(r#"{{"a":"{a}","aPort":"{ap}","b":"{b}","bPort":"{bp}"}}"#)
}
fn net(devices: &[String], links: &[String]) -> Topology {
    topo(&format!(r#"{{"devices":[{}],"links":[{}]}}"#, devices.join(","), links.join(",")))
}

fn lan() -> Topology {
    net(
        &[pc("PC1", "10.0.0.1", ""), pc("PC2", "10.0.0.2", ""), pc("PC3", "10.0.0.3", ""), sw("SW1", "")],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("PC3", "eth0", "SW1", "Fa0/3")],
    )
}

const R1: &str = r#"{"id":"R1","kind":"router","ports":[{"name":"Gi0/0","ip":"10.0.0.254"},{"name":"Gi0/1","ip":"10.0.1.254"}]}"#;

/// PC1 — SW1 — R1 — PC2, iki ayrı /24 ağ.
fn routed(pc1_extra: &str) -> Topology {
    net(
        &[pc("PC1", "10.0.0.1", pc1_extra), sw("SW1", ""), R1.into(), pc("PC2", "10.0.1.2", r#","gateway":"10.0.1.254""#)],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("SW1", "Fa0/2", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
    )
}
const GW: &str = r#","gateway":"10.0.0.254""#;

fn ping(to: &str) -> Command {
    Command::Ping { from: "PC1".into(), to: to.parse().unwrap() }
}
fn ok(ev: &[Event]) -> bool {
    ev.iter().any(|e| matches!(e.kind, Ev::PingSucceeded { .. }))
}
fn dropped(ev: &[Event], why: DropReason) -> bool {
    ev.iter().any(|e| matches!(&e.kind, Ev::Dropped { reason, .. } if *reason == why))
}
fn is_arp(e: &Event) -> bool {
    matches!(&e.kind, Ev::Transmit { frame, .. } if matches!(frame.payload, Payload::ArpRequest { .. } | Payload::ArpReply { .. }))
}

#[test]
fn ping_resolves_arp_first_then_succeeds() {
    let ev = simulate(&lan(), &[ping("10.0.0.2")]).unwrap();
    match &ev[0].kind {
        Ev::Transmit { frame, .. } => {
            assert_eq!(frame.dst, BROADCAST);
            assert!(matches!(frame.payload, Payload::ArpRequest { .. }));
        }
        e => panic!("first event: {e:?}"),
    }
    // Yayın PC3'e de gider, PC3 onu yok sayar.
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Dropped { device, reason: DropReason::NotForMe } if device == "PC3")));
    assert_eq!(ev.iter().filter(|e| matches!(e.kind, Ev::MacLearned { .. })).count(), 2);
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::MacLearned { port, .. } if port == "Fa0/1")));
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::ArpCached { device, mac, .. } if device == "PC1" && *mac == mac_of(1, 0))));
    assert!(ok(&ev));
}

#[test]
fn second_ping_reuses_arp_cache() {
    let ev = simulate(&lan(), &[ping("10.0.0.2"), ping("10.0.0.2")]).unwrap();
    let first_ok = ev.iter().position(|e| matches!(e.kind, Ev::PingSucceeded { .. })).unwrap();
    assert!(!ev[first_ok + 1..].iter().any(is_arp));
    assert!(ok(&ev));
    assert!(ev.windows(2).all(|w| w[0].t <= w[1].t));
}

#[test]
fn ping_unknown_ip_fails() {
    let ev = simulate(&lan(), &[ping("10.0.0.99")]).unwrap();
    assert!(matches!(ev.last().unwrap().kind, Ev::PingFailed { .. }));
}

#[test]
fn router_forwards_between_subnets() {
    let ev = simulate(&routed(GW), &[ping("10.0.1.2")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Forwarded { device, ttl: 63, .. } if device == "R1")));
    // PC1 hedefin değil, ağ geçidinin MAC'ini sorar.
    match &ev[0].kind {
        Ev::Transmit { frame, .. } => {
            assert_eq!(frame.payload, Payload::ArpRequest { sender_ip: "10.0.0.1".parse().unwrap(), target_ip: "10.0.0.254".parse().unwrap() });
        }
        e => panic!("first event: {e:?}"),
    }
    assert!(ok(&ev));
}

#[test]
fn other_subnet_without_gateway_has_no_route() {
    let ev = simulate(&routed(""), &[ping("10.0.1.2")]).unwrap();
    assert!(matches!(ev[0].kind, Ev::Dropped { reason: DropReason::NoRoute, .. }));
    assert!(!ok(&ev));
}

fn two_routers(r1_extra: &str) -> Topology {
    let r1 = format!(r#"{{"id":"R1","kind":"router","ports":[{{"name":"Gi0/0","ip":"10.0.0.254"}},{{"name":"Gi0/1","ip":"10.0.1.1","prefix":30}}]{r1_extra}}}"#);
    let r2 = r#"{"id":"R2","kind":"router","ports":[{"name":"Gi0/0","ip":"10.0.1.2","prefix":30},{"name":"Gi0/1","ip":"10.0.2.254"}],
        "routes":[{"net":"10.0.0.0","prefix":24,"via":"10.0.1.1"}]}"#;
    net(
        &[pc("PC1", "10.0.0.1", GW), r1, r2.into(), pc("PC2", "10.0.2.2", r#","gateway":"10.0.2.254""#)],
        &[link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "R2", "Gi0/0"), link("R2", "Gi0/1", "PC2", "eth0")],
    )
}
const R1_ROUTE: &str = r#","routes":[{"net":"10.0.2.0","prefix":24,"via":"10.0.1.2"}]"#;

#[test]
fn static_routes_cross_two_routers() {
    let ev = simulate(&two_routers(R1_ROUTE), &[ping("10.0.2.2")]).unwrap();
    assert_eq!(ev.iter().filter(|e| matches!(e.kind, Ev::Forwarded { .. })).count(), 4);
    assert!(ok(&ev));
}

#[test]
fn traceroute_lists_each_router() {
    let ev = simulate(&two_routers(R1_ROUTE), &[Command::Trace { from: "PC1".into(), to: "10.0.2.2".parse().unwrap() }]).unwrap();
    let hops: Vec<String> = ev
        .iter()
        .filter_map(|e| match &e.kind {
            Ev::TraceHop { from, .. } => Some(from.map_or("*".into(), |ip| ip.to_string())),
            _ => None,
        })
        .collect();
    assert_eq!(hops, ["10.0.0.254", "10.0.1.2", "10.0.2.2"]);
    assert!(matches!(ev.last().unwrap().kind, Ev::TraceDone { reached: true, .. }));
}

#[test]
fn routing_loop_dies_by_ttl() {
    let r1 = r#"{"id":"R1","kind":"router","ports":[{"name":"Gi0/0","ip":"10.0.0.254"},{"name":"Gi0/1","ip":"10.0.1.1","prefix":30}],"gateway":"10.0.1.2"}"#;
    let r2 = r#"{"id":"R2","kind":"router","ports":[{"name":"Gi0/0","ip":"10.0.1.2","prefix":30}],"gateway":"10.0.1.1"}"#;
    let t = net(&[pc("PC1", "10.0.0.1", GW), r1.into(), r2.into()], &[link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "R2", "Gi0/0")]);
    let ev = simulate(&t, &[ping("8.8.8.8")]).unwrap();
    assert!(dropped(&ev, DropReason::TtlExpired));
    assert!(!ok(&ev));
}

/// PC1 (özel adres) — R1 — İnternet. `r1_extra` ile NAT, ACL gibi ayarlar eklenir.
fn internet(r1_extra: &str) -> Topology {
    let r1 = format!(r#"{{"id":"R1","kind":"router","ports":[{{"name":"Gi0/0","ip":"10.0.0.254"}},{{"name":"Gi0/1","ip":"203.0.113.1"}}],"gateway":"203.0.113.2"{r1_extra}}}"#);
    net(
        &[pc("PC1", "10.0.0.1", r#","gateway":"10.0.0.254","dns":"8.8.8.8""#), r1, host("NET", "cloud", "203.0.113.2", r#","gateway":"203.0.113.1""#)],
        &[link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "NET", "eth0")],
    )
}
const NAT: &str = r#","natOutside":"Gi0/1""#;

#[test]
fn internet_needs_nat_for_private_addresses() {
    let ev = simulate(&internet(""), &[ping("8.8.8.8")]).unwrap();
    assert!(dropped(&ev, DropReason::PrivateSource));
    assert!(!ok(&ev));

    let ev = simulate(&internet(NAT), &[ping("8.8.8.8")]).unwrap();
    assert!(ok(&ev));
    // Dışarı çıkan paketin kaynağı router'ın dış adresi olur, cevap içeri geri çevrilir.
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { to, frame, .. } if to == "NET" && matches!(frame.payload, Payload::Ip { src, .. } if src.to_string() == "203.0.113.1"))));
    let nat: Vec<_> = ev.iter().filter_map(|e| match &e.kind { Ev::NatTranslated { from, to, .. } => Some((from.to_string(), to.to_string())), _ => None }).collect();
    assert_eq!(nat, [("10.0.0.1".to_string(), "203.0.113.1".to_string()), ("203.0.113.1".to_string(), "10.0.0.1".to_string())]);
}

#[test]
fn dns_then_tcp_then_http() {
    let web = Command::Web { from: "PC1".into(), host: "pigeon.app".into(), service: Service::Web };
    let ev = simulate(&internet(NAT), &[web.clone()]).unwrap();
    let apps: Vec<&App> = ev
        .iter()
        .filter_map(|e| match &e.kind {
            Ev::Transmit { from, frame: Frame { payload: Payload::Ip { body: Body::Udp { app, .. } | Body::Tcp { app, .. }, .. }, .. }, .. } if from == "PC1" || from == "NET" => Some(app),
            _ => None,
        })
        .collect();
    assert!(matches!(apps[..], [App::DnsQuery { .. }, App::DnsAnswer { ip: Some(_), .. }, App::Syn, App::SynAck, App::HttpGet { .. }, App::HttpOk]), "{apps:?}");
    assert!(matches!(&ev.last().unwrap().kind, Ev::WebDone { ok: true, .. }));

    // DNS ayarı olmayan bilgisayar adı çözemez.
    let mut t = internet(NAT);
    t.devices[0].dns = None;
    let ev = simulate(&t, &[web]).unwrap();
    assert!(dropped(&ev, DropReason::NoDns));
    assert!(matches!(&ev.last().unwrap().kind, Ev::WebDone { ok: false, .. }));
}

#[test]
fn server_serves_dns_records_and_web() {
    let srv = host("SRV", "server", "10.0.0.10", r#","web":true,"dnsRecords":[{"name":"okul.local","ip":"10.0.0.10"}]"#);
    let t = net(
        &[pc("PC1", "10.0.0.1", r#","dns":"10.0.0.10""#), srv, sw("SW1", "")],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("SRV", "eth0", "SW1", "Fa0/2")],
    );
    let dns = |name: &str| simulate(&t, &[Command::Dns { from: "PC1".into(), name: name.into() }]).unwrap();
    assert!(matches!(&dns("okul.local").last().unwrap().kind, Ev::DnsResolved { ip: Some(ip), .. } if ip.to_string() == "10.0.0.10"));
    assert!(matches!(&dns("yok.local").last().unwrap().kind, Ev::DnsResolved { ip: None, .. }));
    let web = |t: &Topology| simulate(t, &[Command::Web { from: "PC1".into(), host: "okul.local".into(), service: Service::Web }]).unwrap();
    assert!(matches!(&web(&t).last().unwrap().kind, Ev::WebDone { ok: true, .. }));
    // Web servisi kapalıysa bağlantı reddedilir.
    let mut off = t.clone();
    off.devices[1].web = false;
    let ev = web(&off);
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { frame: Frame { payload: Payload::Ip { body: Body::Tcp { app: App::Rst, .. }, .. }, .. }, .. })));
    assert!(matches!(&ev.last().unwrap().kind, Ev::WebDone { ok: false, .. }));
}

#[test]
fn access_list_filters_forwarded_traffic() {
    // Yalnızca web'e (tcp 80) ve dönüş trafiğine izin var: ping reddedilir, web açılır.
    let acl = r#","natOutside":"Gi0/1","acl":[
        {"permit":true,"proto":"tcp","src":"0.0.0.0","srcPrefix":0,"dst":"0.0.0.0","dstPrefix":0,"port":80},
        {"permit":true,"proto":"tcp","src":"0.0.0.0","srcPrefix":0,"dst":"10.0.0.0","dstPrefix":24}]"#;
    let t = internet(acl);
    let ev = simulate(&t, &[ping("8.8.8.8")]).unwrap();
    assert!(dropped(&ev, DropReason::AclDenied));
    assert!(!ok(&ev));
    let ev = simulate(&t, &[Command::Web { from: "PC1".into(), host: "8.8.8.8".into(), service: Service::Web }]).unwrap();
    assert!(matches!(&ev.last().unwrap().kind, Ev::WebDone { ok: true, .. }));
}

#[test]
fn router_on_a_stick_routes_between_vlans() {
    let sw = r#"{"id":"SW1","kind":"switch","ports":[{"name":"Fa0/1","vlan":10},{"name":"Fa0/2","vlan":20},{"name":"Gi0/1","trunk":true}]}"#;
    let r1 = r#"{"id":"R1","kind":"router","ports":[{"name":"Gi0/0","subs":[{"vlan":10,"ip":"10.0.10.254","prefix":24},{"vlan":20,"ip":"10.0.20.254","prefix":24}]}]}"#;
    let t = net(
        &[pc("PC1", "10.0.10.1", r#","gateway":"10.0.10.254""#), pc("PC2", "10.0.20.1", r#","gateway":"10.0.20.254""#), sw.into(), r1.into()],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("SW1", "Gi0/1", "R1", "Gi0/0")],
    );
    let ev = simulate(&t, &[ping("10.0.20.1")]).unwrap();
    assert!(ok(&ev));
    let tags: Vec<_> = ev.iter().filter_map(|e| match &e.kind { Ev::Transmit { from, frame, .. } if from == "R1" => frame.vlan, _ => None }).collect();
    assert!(tags.contains(&10) && tags.contains(&20), "{tags:?}");
}

#[test]
fn rip_learns_remote_networks() {
    let mut t = two_routers("");
    t.devices[2].routes.clear();
    assert!(!ok(&simulate(&t, &[ping("10.0.2.2")]).unwrap()));
    t.devices[1].rip = true;
    t.devices[2].rip = true;
    let ev = simulate(&t, &[ping("10.0.2.2")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::RouteLearned { device, proto: RouteProto::Rip, net, via, metric: 1, .. } if device == "R1" && net.to_string() == "10.0.2.0" && via.to_string() == "10.0.1.2")));
    assert!(ok(&ev));
}

#[test]
fn wifi_needs_matching_name_and_key() {
    let ap = |key: &str| format!(r#"{{"id":"AP1","kind":"ap","ports":[{{"name":"eth0"}},{{"name":"wlan0"}}],"wifi":{{"ssid":"okul","key":"{key}"}}}}"#);
    let lt = r#"{"id":"PC1","kind":"laptop","ports":[{"name":"wlan0","ip":"10.0.0.1"}],"wifi":{"ssid":"okul","key":"gizli"}}"#;
    let wifi = r#"{"a":"PC1","aPort":"wlan0","b":"AP1","bPort":"wlan0","cable":"wireless"}"#;
    let t = |key: &str| net(&[lt.into(), ap(key), pc("PC2", "10.0.0.2", "")], &[wifi.into(), link("AP1", "eth0", "PC2", "eth0")]);
    assert!(ok(&simulate(&t("gizli"), &[ping("10.0.0.2")]).unwrap()));
    assert!(dropped(&simulate(&t("baska"), &[ping("10.0.0.2")]).unwrap(), DropReason::LinkDown));
}

fn looped(stp: &str) -> Topology {
    net(
        &[pc("PC1", "10.0.0.1", ""), sw("SW1", stp), sw("SW2", stp), pc("PC2", "10.0.0.2", "")],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("SW1", "Fa0/2", "SW2", "Fa0/2"), link("SW1", "Fa0/3", "SW2", "Fa0/3"), link("SW2", "Fa0/1", "PC2", "eth0")],
    )
}

#[test]
fn switch_loop_without_stp_storms() {
    let ev = simulate(&looped(r#","stp":false"#), &[ping("10.0.0.2")]).unwrap();
    assert_eq!(ev.iter().filter(|e| matches!(e.kind, Ev::Transmit { .. })).count(), MAX_TRANSMITS);
    assert!(dropped(&ev, DropReason::TransmitLimit));
}

#[test]
fn stp_blocks_the_redundant_link() {
    let ev = simulate(&looped(""), &[ping("10.0.0.2")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::StpRoot { device } if device == "SW1")));
    let blocked: Vec<_> = ev.iter().filter_map(|e| match &e.kind { Ev::StpBlocked { device, port } => Some((device.as_str(), port.as_str())), _ => None }).collect();
    assert_eq!(blocked, [("SW2", "Fa0/3")]);
    assert!(!dropped(&ev, DropReason::TransmitLimit));
    assert!(ok(&ev));
}

#[test]
fn vlans_isolate_and_trunks_carry_tags() {
    // PC1 ve PC2 VLAN 10'da, ayrı switch'lerde; PC3 VLAN 20'de.
    let sw = |id: &str| {
        format!(r#"{{"id":"{id}","kind":"switch","ports":[{{"name":"Fa0/1","vlan":10}},{{"name":"Fa0/2","vlan":20}},{{"name":"Fa0/3","trunk":true}}]}}"#)
    };
    let t = net(
        &[pc("PC1", "10.0.0.1", ""), pc("PC2", "10.0.0.2", ""), pc("PC3", "10.0.0.3", ""), sw("SW1"), sw("SW2")],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("PC3", "eth0", "SW1", "Fa0/2"), link("SW1", "Fa0/3", "SW2", "Fa0/3"), link("SW2", "Fa0/1", "PC2", "eth0")],
    );
    let ev = simulate(&t, &[ping("10.0.0.2")]).unwrap();
    assert!(ok(&ev));
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { from, to, frame, .. } if from == "SW1" && to == "SW2" && frame.vlan == Some(10))));
    // Yayın VLAN 20'deki PC3'e hiç ulaşmaz.
    assert!(!ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { to, .. } if to == "PC3")));
    assert!(!ok(&simulate(&t, &[ping("10.0.0.3")]).unwrap()));
}

#[test]
fn power_and_port_shutdown_bring_the_link_down() {
    let mut t = lan();
    t.devices[1].powered = false;
    let ev = simulate(&t, &[ping("10.0.0.2")]).unwrap();
    assert!(!ok(&ev));
    assert!(!ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { to, .. } if to == "PC2")));

    let mut t = lan();
    t.devices[0].ports[0].shutdown = true;
    assert!(dropped(&simulate(&t, &[ping("10.0.0.2")]).unwrap(), DropReason::LinkDown));

    let mut t = lan();
    t.devices[0].powered = false;
    assert!(dropped(&simulate(&t, &[ping("10.0.0.2")]).unwrap(), DropReason::PoweredOff));
}

#[test]
fn console_cable_carries_no_data() {
    let mut t = lan();
    t.links[0].cable = CONSOLE_CABLE.into();
    assert!(dropped(&simulate(&t, &[ping("10.0.0.2")]).unwrap(), DropReason::LinkDown));
}

#[test]
fn hub_repeats_to_every_port() {
    let hub = r#"{"id":"H1","kind":"hub","ports":[{"name":"P1"},{"name":"P2"},{"name":"P3"}]}"#;
    let t = net(
        &[pc("PC1", "10.0.0.1", ""), pc("PC2", "10.0.0.2", ""), pc("PC3", "10.0.0.3", ""), hub.into()],
        &[link("PC1", "eth0", "H1", "P1"), link("PC2", "eth0", "H1", "P2"), link("PC3", "eth0", "H1", "P3")],
    );
    let ev = simulate(&t, &[ping("10.0.0.2")]).unwrap();
    assert!(ok(&ev));
    // Hub öğrenmez: PC2'ye giden ping PC3'e de gider.
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { to, frame, .. } if to == "PC3" && matches!(frame.payload, Payload::Ip { .. }))));
}

fn dhcp_net(pool: &str) -> Topology {
    let client = |id: &str| format!(r#"{{"id":"{id}","kind":"pc","ports":[{{"name":"eth0"}}],"dhcpClient":true}}"#);
    let server = format!(r#"{{"id":"SRV","kind":"server","ports":[{{"name":"eth0","ip":"10.0.0.10"}}],"gateway":"10.0.0.254"{pool}}}"#);
    net(
        &[client("PC1"), client("PC2"), server, sw("SW1", "")],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("SRV", "eth0", "SW1", "Fa0/3")],
    )
}

#[test]
fn dhcp_clients_get_distinct_addresses_at_boot() {
    let t = dhcp_net(r#","dhcpPool":{"start":"10.0.0.100","end":"10.0.0.110"}"#);
    let ev = simulate(&t, &[]).unwrap();
    let mut leases: Vec<String> = ev
        .iter()
        .filter_map(|e| match &e.kind {
            Ev::DhcpBound { ip, prefix: 24, gateway: Some(gw), .. } if gw.to_string() == "10.0.0.254" => Some(ip.to_string()),
            _ => None,
        })
        .collect();
    leases.sort();
    assert_eq!(leases, ["10.0.0.100", "10.0.0.101"]);
    // Kiralanan adresle ping atılabilir.
    assert!(ok(&simulate(&t, &[ping("10.0.0.10")]).unwrap()));
}

#[test]
fn dhcp_without_a_pool_leaves_clients_without_ip() {
    let ev = simulate(&dhcp_net(""), &[ping("10.0.0.10")]).unwrap();
    assert!(dropped(&ev, DropReason::NoIp));
    assert!(!ok(&ev));
}

#[test]
fn bad_topology_is_an_error() {
    let unknown = net(&[pc("PC1", "10.0.0.1", "")], &[link("PC1", "eth0", "X", "eth0")]);
    assert!(simulate(&unknown, &[]).is_err());
    let port = net(&[pc("PC1", "10.0.0.1", ""), sw("SW1", "")], &[link("PC1", "eth9", "SW1", "Fa0/1")]);
    assert!(simulate(&port, &[]).is_err());
    let twice = net(
        &[pc("PC1", "10.0.0.1", ""), pc("PC2", "10.0.0.2", ""), sw("SW1", "")],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/1")],
    );
    assert!(simulate(&twice, &[]).is_err());
    let mut prefix = lan();
    prefix.devices[0].ports[0].prefix = 40;
    assert!(simulate(&prefix, &[]).is_err());
}

#[test]
fn events_serialize_for_the_ui() {
    let json = serde_json::to_string(&simulate(&lan(), &[ping("10.0.0.2")]).unwrap()).unwrap();
    assert!(json.contains(r#"{"t":0,"type":"transmit""#), "{json}");
    assert!(json.contains(r#""type":"arpRequest""#), "{json}");
    assert!(json.contains(r#""targetIp":"10.0.0.2""#), "{json}");
    assert!(json.contains(r#""body":{"type":"echoRequest","seq":1}"#), "{json}");
}

// ——— Konsol ———

fn run(t: &mut Topology, dev: &str, lines: &[&str]) -> Vec<String> {
    let mut session = Session::default();
    let mut out = Vec::new();
    for line in lines {
        let r = exec(t, &[], dev, session, line).unwrap();
        if let Some(d) = r.device {
            let i = t.devices.iter().position(|x| x.id == d.id).unwrap();
            t.devices[i] = d;
        }
        session = r.session;
        out = r.output;
    }
    out
}

#[test]
fn console_configures_a_router_like_the_panel_would() {
    let mut t = two_routers("");
    assert!(!ok(&simulate(&t, &[ping("10.0.2.2")]).unwrap()));
    run(&mut t, "R1", &["en", "conf t", "ip route 10.0.2.0 255.255.255.0 10.0.1.2", "end"]);
    assert!(ok(&simulate(&t, &[ping("10.0.2.2")]).unwrap()));

    let brief = run(&mut t, "R1", &["enable", "conf t", "int g0/1", "shut", "end", "sh ip int br"]);
    assert!(brief[1].contains("administratively down"), "{brief:?}");
    assert!(dropped(&simulate(&t, &[ping("10.0.2.2")]).unwrap(), DropReason::LinkDown));

    let routes = run(&mut t, "R1", &["en", "conf t", "int gi0/1", "no shut", "ip address 10.0.1.1 255.255.255.252", "end", "show ip route"]);
    assert!(routes.iter().any(|l| l.starts_with("C   10.0.1.0/30")), "{routes:?}");
    assert!(routes.iter().any(|l| l == "S   10.0.2.0/24 via 10.0.1.2"), "{routes:?}");
}

#[test]
fn console_modes_guard_commands() {
    let mut t = two_routers("");
    // Yetkili moda geçmeden yapılandırma açılmaz.
    let out = run(&mut t, "R1", &["conf t"]);
    assert!(out[0].starts_with('%'), "{out:?}");
    let r = exec(&t, &[], "R1", Session { mode: Mode::Config, ..Session::default() }, "interface nope").unwrap();
    assert_eq!(r.output, ["% Invalid interface."]);
    assert_eq!(r.prompt, "R1(config)# ");
    // PC'de router komutu yok.
    assert!(run(&mut t, "PC1", &["enable"])[0].starts_with('%'));
}

#[test]
fn console_switch_vlan_and_host_tools() {
    let mut t = lan();
    run(&mut t, "SW1", &["en", "conf t", "int fa0/2", "switchport access vlan 20", "end"]);
    assert_eq!(t.devices[3].ports[1].vlan, 20);
    assert!(!ok(&simulate(&t, &[ping("10.0.0.2")]).unwrap()));
    assert!(run(&mut t, "SW1", &["show vlan"]).iter().any(|l| l.starts_with("20") && l.contains("Fa0/2")));

    let t = lan();
    let r = exec(&t, &[], "PC1", Session::default(), "ping 10.0.0.2").unwrap();
    assert_eq!(r.output, ["Pinging 10.0.0.2:", "Reply from 10.0.0.2: TTL=64"]);
    assert_eq!(r.run, Some(ping("10.0.0.2")));
    // Ping geçmişe girince ARP tablosu dolar.
    let arp = exec(&t, &[ping("10.0.0.2")], "PC1", Session::default(), "arp -a").unwrap();
    assert!(arp.output[0].starts_with("10.0.0.2"), "{:?}", arp.output);
    let ip = exec(&t, &[], "PC1", Session::default(), "ipconfig").unwrap();
    assert!(ip.output[0].starts_with("eth0: 10.0.0.1/24"), "{:?}", ip.output);
}

#[test]
fn tab_completes_unique_words() {
    assert_eq!(complete(Kind::Router, Mode::Priv, "conf"), "configure ");
    assert_eq!(complete(Kind::Router, Mode::Priv, "sh ip ro"), "sh ip route ");
    assert_eq!(complete(Kind::Router, Mode::Priv, "show ip"), "show ip ");
    // "s" hem shutdown hem switchport olabilir: tamamlanmaz.
    assert_eq!(complete(Kind::Switch, Mode::If, "s"), "s");
    assert_eq!(complete(Kind::Pc, Mode::User, "ipc"), "ipconfig ");
}

#[test]
fn console_nat_acl_rip_and_subinterfaces() {
    let mut t = internet("");
    run(&mut t, "R1", &["en", "conf t", "int gi0/1", "ip nat outside", "end"]);
    assert_eq!(t.devices[1].nat_outside.as_deref(), Some("Gi0/1"));
    assert!(ok(&simulate(&t, &[ping("8.8.8.8")]).unwrap()));

    run(&mut t, "R1", &["en", "conf t", "access-list deny icmp any any", "access-list permit any any any", "end"]);
    assert!(dropped(&simulate(&t, &[ping("8.8.8.8")]).unwrap(), DropReason::AclDenied));
    let list = run(&mut t, "R1", &["sh access"]);
    assert_eq!(list, ["access-list deny icmp any any", "access-list permit any any any"]);
    run(&mut t, "R1", &["en", "conf t", "no access-list", "router rip", "int gi0/0.30", "ip address 10.0.30.254 255.255.255.0", "end"]);
    assert!(t.devices[1].acl.is_empty() && t.devices[1].rip);
    assert_eq!(t.devices[1].ports[0].subs, [SubIf { vlan: 30, ip: "10.0.30.254".parse().unwrap(), prefix: 24 }]);

    let r = exec(&t, &[], "PC1", Session::default(), "curl pigeon.app").unwrap();
    assert_eq!(r.output.last().unwrap(), "HTTP 200 OK from pigeon.app");
    assert!(matches!(r.run, Some(Command::Web { .. })));
    let r = exec(&t, &[], "PC1", Session::default(), "nslookup pigeon.app").unwrap();
    assert!(r.output[0].starts_with("pigeon.app has address 198.51.100."), "{:?}", r.output);
}

/// PC1 — R1 — R2 — PC2 hattına, R1 ile R2 arasında R3 üzerinden ikinci bir yol ekler.
fn triangle(direct_cost: u32, proto: &str) -> Topology {
    let r = |id: &str, ports: &[(&str, &str, u32)]| {
        let ports: Vec<String> = ports.iter().map(|(n, ip, cost)| format!(r#"{{"name":"{n}","ip":"{ip}","cost":{cost}}}"#)).collect();
        format!(r#"{{"id":"{id}","kind":"router","ports":[{}],"{proto}":true}}"#, ports.join(","))
    };
    net(
        &[
            pc("PC1", "10.0.0.1", GW),
            r("R1", &[("Gi0/0", "10.0.0.254", 10), ("Gi0/1", "10.0.12.1", direct_cost), ("Gi0/2", "10.0.13.1", 10)]),
            r("R2", &[("Gi0/0", "10.0.2.254", 10), ("Gi0/1", "10.0.12.2", direct_cost), ("Gi0/2", "10.0.23.2", 10)]),
            r("R3", &[("Gi0/1", "10.0.13.3", 10), ("Gi0/2", "10.0.23.3", 10)]),
            pc("PC2", "10.0.2.2", r#","gateway":"10.0.2.254""#),
        ],
        &[
            link("PC1", "eth0", "R1", "Gi0/0"),
            link("R1", "Gi0/1", "R2", "Gi0/1"),
            link("R1", "Gi0/2", "R3", "Gi0/1"),
            link("R3", "Gi0/2", "R2", "Gi0/2"),
            link("R2", "Gi0/0", "PC2", "eth0"),
        ],
    )
}

fn via_r3(ev: &[Event]) -> bool {
    ev.iter().any(|e| matches!(&e.kind, Ev::Forwarded { device, .. } if device == "R3"))
}

#[test]
fn ospf_prefers_the_cheaper_path_rip_the_shorter() {
    // Doğrudan hat pahalıysa OSPF R3 üzerinden dolaşır; RIP her zaman en az atlamayı seçer.
    let ev = simulate(&triangle(100, "ospf"), &[ping("10.0.2.2")]).unwrap();
    assert!(ok(&ev) && via_r3(&ev));
    let ev = simulate(&triangle(10, "ospf"), &[ping("10.0.2.2")]).unwrap();
    assert!(ok(&ev) && !via_r3(&ev));
    let ev = simulate(&triangle(100, "rip"), &[ping("10.0.2.2")]).unwrap();
    assert!(ok(&ev) && !via_r3(&ev));
    // Komşulara duyuru paketi görünür.
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { frame, .. } if matches!(frame.payload, Payload::RouteUpdate { proto: RouteProto::Rip, .. }))));
}

#[test]
fn switches_announce_the_root_once() {
    let ev = simulate(&looped(""), &[]).unwrap();
    let bpdus = ev.iter().filter(|e| matches!(&e.kind, Ev::Transmit { frame, .. } if matches!(&frame.payload, Payload::Bpdu { root } if root == "SW1"))).count();
    // İki hat, her birinde iki yön; BPDU ileri taşınmaz.
    assert_eq!(bpdus, 4);
}

#[test]
fn ftp_and_mail_need_their_service() {
    let srv = host("SRV", "server", "10.0.0.10", r#","ftp":true"#);
    let t = net(&[pc("PC1", "10.0.0.1", ""), srv], &[link("PC1", "eth0", "SRV", "eth0")]);
    let open = |service| simulate(&t, &[Command::Web { from: "PC1".into(), host: "10.0.0.10".into(), service }]).unwrap();
    assert!(matches!(&open(Service::Ftp).last().unwrap().kind, Ev::WebDone { service: Service::Ftp, ok: true, .. }));
    assert!(matches!(&open(Service::Mail).last().unwrap().kind, Ev::WebDone { ok: false, .. }));
}

#[test]
fn dhcp_relay_serves_a_remote_subnet() {
    let client = r#"{"id":"PC1","kind":"pc","ports":[{"name":"eth0"}],"dhcpClient":true}"#;
    let r1 = r#"{"id":"R1","kind":"router","ports":[{"name":"Gi0/0","ip":"10.0.0.254"},{"name":"Gi0/1","ip":"10.0.9.254"}],"dhcpRelay":"10.0.9.10"}"#;
    let srv = host("SRV", "server", "10.0.9.10", r#","gateway":"10.0.9.254","dhcpPool":{"start":"10.0.0.100","end":"10.0.0.120"}"#);
    let t = net(&[client.into(), r1.into(), srv], &[link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "SRV", "eth0")]);
    let ev = simulate(&t, &[ping("10.0.9.10")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::DhcpBound { ip, prefix: 24, gateway: Some(gw), .. } if ip.to_string() == "10.0.0.100" && gw.to_string() == "10.0.0.254")));
    assert!(ok(&ev));
    // Aktarma kapalıyken istek router'ı geçemez.
    let mut off = t.clone();
    off.devices[1].dhcp_relay = None;
    assert!(dropped(&simulate(&off, &[ping("10.0.9.10")]).unwrap(), DropReason::NoIp));
}

#[test]
fn access_list_can_be_bound_to_one_port() {
    let deny = r#","natOutside":"Gi0/1","acl":[{"permit":false,"proto":"icmp","src":"0.0.0.0","srcPrefix":0,"dst":"0.0.0.0","dstPrefix":0},
        {"permit":true,"proto":"any","src":"0.0.0.0","srcPrefix":0,"dst":"0.0.0.0","dstPrefix":0}]"#;
    // Liste yalnızca dış porta bağlıysa içeriden çıkan ping geçer ama cevabı dış portta reddedilir.
    let mut t = internet(deny);
    t.devices[1].acl_ports = vec!["Gi0/1".into()];
    let ev = simulate(&t, &[ping("8.8.8.8")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { to, .. } if to == "NET")));
    assert!(dropped(&ev, DropReason::AclDenied) && !ok(&ev));
    // İç porta bağlıysa ping daha router'a girerken reddedilir, İnternet'e hiç çıkmaz.
    t.devices[1].acl_ports = vec!["Gi0/0".into()];
    let ev = simulate(&t, &[ping("8.8.8.8")]).unwrap();
    assert!(dropped(&ev, DropReason::AclDenied));
    assert!(!ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { to, frame, .. } if to == "NET" && matches!(frame.payload, Payload::Ip { .. }))));
}

#[test]
fn console_speaks_turkish_and_knows_new_commands() {
    let tr = Session { lang: "tr".into(), ..Session::default() };
    let r = exec(&lan(), &[], "PC1", tr.clone(), "ping 10.0.0.2").unwrap();
    assert_eq!(r.output, ["10.0.0.2 adresine ping atılıyor:", "10.0.0.2 adresinden yanıt: TTL=64"]);
    assert_eq!(exec(&lan(), &[], "PC1", tr.clone(), "nope").unwrap().output, ["% Geçersiz komut. Komut listesi için ? yazın."]);
    assert_eq!(exec(&lan(), &[], "PC1", tr, "ipconfig").unwrap().output[1], "Varsayılan ağ geçidi: yok");

    let mut t = triangle(10, "rip");
    run(&mut t, "R1", &["en", "conf t", "router ospf", "int gi0/1", "ip ospf cost 50", "ip helper-address 10.0.2.2", "ip access-group in", "end"]);
    let r1 = &t.devices[1];
    assert!(r1.ospf && r1.ports[1].cost == 50 && r1.dhcp_relay.is_some() && r1.acl_ports == ["Gi0/1"]);
    let routes = run(&mut t, "R1", &["sh ip ro"]);
    assert!(routes.iter().any(|l| l.starts_with("R   10.0.2.0/24")), "{routes:?}");
}

// ——— IPv6 ———

fn pc6(id: &str, ip6: &str, extra: &str) -> String {
    format!(r#"{{"id":"{id}","kind":"pc","ports":[{{"name":"eth0","ip6":"{ip6}"}}]{extra}}}"#)
}
const R6: &str = r#"{"id":"R1","kind":"router","ports":[{"name":"Gi0/0","ip6":"2001:db8:1::1"},{"name":"Gi0/1","ip6":"2001:db8:2::1"}]}"#;

/// PC1 — SW1 — R1 — PC2, iki ayrı /64 ağ.
fn routed6(pc1: String) -> Topology {
    net(
        &[pc1, sw("SW1", ""), R6.into(), pc6("PC2", "2001:db8:2::10", r#","gateway6":"2001:db8:2::1""#)],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("SW1", "Fa0/2", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
    )
}

#[test]
fn ipv6_uses_neighbor_discovery_and_routes() {
    let t = routed6(pc6("PC1", "2001:db8:1::10", r#","gateway6":"2001:db8:1::1""#));
    let ev = simulate(&t, &[ping("2001:db8:2::10")]).unwrap();
    // ARP yerine komşu sorgusu: PC1 ağ geçidinin MAC'ini sorar.
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Transmit { from, frame, .. } if from == "PC1" && matches!(frame.payload, Payload::NdSolicit { target, .. } if target.to_string() == "2001:db8:1::1"))));
    assert!(!ev.iter().any(is_arp));
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Forwarded { device, ttl: 63, .. } if device == "R1")));
    assert!(ok(&ev));

    // Ağ geçidi yoksa başka ağa rota bulunamaz.
    let ev = simulate(&routed6(pc6("PC1", "2001:db8:1::10", "")), &[ping("2001:db8:2::10")]).unwrap();
    assert!(dropped(&ev, DropReason::NoRoute) && !ok(&ev));
}

#[test]
fn slaac_builds_an_address_from_the_router_prefix() {
    // Elle yazılmış adres dursa bile otomatik üretim onun yerini alır.
    let auto = r#"{"id":"PC1","kind":"pc","ports":[{"name":"eth0","ip6":"2001:db8:1::10"}],"ip6Auto":true}"#;
    let ev = simulate(&routed6(auto.into()), &[ping("2001:db8:2::10")]).unwrap();
    // PC1'in cihaz sırası 0, portu 0: arayüz kimliği ::ff:fe00:0.
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::Slaac { device, ip, prefix: 64, gateway } if device == "PC1" && ip.to_string() == "2001:db8:1::ff:fe00:0" && gateway.to_string() == "2001:db8:1::1")));
    assert!(ok(&ev));
}

#[test]
fn dual_stack_keeps_ipv4_working_and_traces_ipv6() {
    // Aynı portta hem IPv4 hem IPv6.
    let dual = |id: &str, ip: &str, ip6: &str, gw: &str, gw6: &str| {
        format!(r#"{{"id":"{id}","kind":"pc","ports":[{{"name":"eth0","ip":"{ip}","ip6":"{ip6}"}}],"gateway":"{gw}","gateway6":"{gw6}"}}"#)
    };
    let r1 = r#"{"id":"R1","kind":"router","ports":[{"name":"Gi0/0","ip":"10.0.0.254","ip6":"2001:db8:1::1"},{"name":"Gi0/1","ip":"10.0.1.254","ip6":"2001:db8:2::1"}]}"#;
    let t = net(
        &[dual("PC1", "10.0.0.1", "2001:db8:1::10", "10.0.0.254", "2001:db8:1::1"), r1.into(), dual("PC2", "10.0.1.2", "2001:db8:2::10", "10.0.1.254", "2001:db8:2::1")],
        &[link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
    );
    assert!(ok(&simulate(&t, &[ping("10.0.1.2")]).unwrap()));
    assert!(ok(&simulate(&t, &[ping("2001:db8:2::10")]).unwrap()));
    let ev = simulate(&t, &[Command::Trace { from: "PC1".into(), to: "2001:db8:2::10".parse().unwrap() }]).unwrap();
    let hops: Vec<String> = ev.iter().filter_map(|e| match &e.kind { Ev::TraceHop { from: Some(ip), .. } => Some(ip.to_string()), _ => None }).collect();
    assert_eq!(hops, ["2001:db8:1::1", "2001:db8:2::10"]);
}

#[test]
fn console_configures_ipv6() {
    let mut t = routed6(pc6("PC1", "2001:db8:1::10", r#","gateway6":"2001:db8:1::1""#));
    run(&mut t, "R1", &["en", "conf t", "int gi0/1", "no ipv6 address", "end"]);
    assert!(!ok(&simulate(&t, &[ping("2001:db8:2::10")]).unwrap()));
    run(&mut t, "R1", &["en", "conf t", "int gi0/1", "ipv6 address 2001:db8:2::1/64", "exit", "ipv6 route 2001:db8:9::/64 2001:db8:2::10", "end"]);
    assert!(ok(&simulate(&t, &[ping("2001:db8:2::10")]).unwrap()));
    let routes = run(&mut t, "R1", &["sh ipv6 ro"]);
    assert!(routes.contains(&"C   2001:db8:2::/64 is directly connected, Gi0/1".to_string()), "{routes:?}");
    assert!(routes.contains(&"S   2001:db8:9::/64 via 2001:db8:2::10".to_string()), "{routes:?}");
    let r = exec(&t, &[], "PC1", Session::default(), "ping 2001:db8:2::10").unwrap();
    assert_eq!(r.output, ["Pinging 2001:db8:2::10:", "Reply from 2001:db8:2::10: TTL=63"]);
    let ip = exec(&t, &[], "PC1", Session::default(), "ipconfig").unwrap();
    assert!(ip.output.contains(&"IPv6 gateway: 2001:db8:1::1".to_string()), "{:?}", ip.output);
}

#[test]
fn spanning_tree_cost_picks_the_cheaper_link() {
    let mut t = looped("");
    run(&mut t, "SW2", &["en", "conf t", "int fa0/3", "spanning-tree cost 5", "end"]);
    let ev = simulate(&t, &[ping("10.0.0.2")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::StpBlocked { device, port } if device == "SW2" && port == "Fa0/2")), "{ev:?}");
    assert!(ok(&ev));
    assert!(run(&mut t, "SW2", &["show run | include cost"]) == [" spanning-tree cost 5"]);
}

#[test]
fn interface_range_vlan_list_and_output_filter() {
    let mut t = lan();
    let out = run(&mut t, "SW1", &["en", "conf t", "vlan 10,20-30", "name Satis", "exit", "int range fa0/1 - 2", "switchport access vlan 10", "end", "show vlan | include 10"]);
    assert_eq!(out, ["10    Fa0/1, Fa0/2"]);
    assert_eq!(run(&mut t, "SW1", &["show vlan | exclude 10"]), ["1     Fa0/3, Fa0/4"]);
    let r = exec(&t, &[], "SW1", Session { mode: Mode::Config, ..Session::default() }, "interface range fa0/1-3,fa0/4").unwrap();
    assert_eq!(r.prompt, "SW1(config-if-range)# ");
    assert_eq!(r.session.port.as_deref(), Some("Fa0/1,Fa0/2,Fa0/3,Fa0/4"));
    for bad in ["interface range fa0/3-9", "vlan 0", "vlan 20-10"] {
        let r = exec(&t, &[], "SW1", Session { mode: Mode::Config, ..Session::default() }, bad).unwrap();
        assert!(r.output[0].starts_with('%') && r.session.mode == Mode::Config, "{bad}: {r:?}");
    }
    // Tanınmayan süzgeç komutu çalıştırmaz.
    assert!(run(&mut t, "SW1", &["show vlan | sort"])[0].starts_with('%'));
}

#[test]
fn secondary_address_serves_a_second_subnet_on_one_port() {
    let mut t = net(
        &[pc("PC1", "10.0.0.1", GW), sw("SW1", ""), R1.into(), pc("PC2", "10.0.5.2", r#","gateway":"10.0.5.254""#)],
        &[link("PC1", "eth0", "SW1", "Fa0/1"), link("SW1", "Fa0/2", "R1", "Gi0/0"), link("PC2", "eth0", "SW1", "Fa0/3")],
    );
    assert!(!ok(&simulate(&t, &[ping("10.0.5.2")]).unwrap()));
    let out = run(&mut t, "R1", &["en", "conf t", "int gi0/0", "ip address 10.0.5.254 255.255.255.0 secondary", "end", "show run | include secondary"]);
    assert_eq!(out, [" ip address 10.0.5.254/24 secondary"]);
    assert!(ok(&simulate(&t, &[ping("10.0.5.2")]).unwrap()));
    run(&mut t, "R1", &["en", "conf t", "int gi0/0", "no ip address 10.0.5.254 255.255.255.0 secondary", "end"]);
    assert!(t.devices[2].ports[0].secondary.is_empty());
}

/// Büyük ağ: 60 switch'lik zincir + 120 PC. Süre `cargo test -- --nocapture` ile görülür.
#[test]
fn large_topology_stays_fast() {
    let n = 60;
    let mut devices = Vec::new();
    let mut links = Vec::new();
    for i in 1..=n {
        devices.push(sw(&format!("SW{i:02}"), ""));
        for j in 0..2 {
            let id = if (i, j) == (1, 0) { "PC1".to_string() } else { format!("H{i}_{j}") };
            devices.push(format!(r#"{{"id":"{id}","kind":"pc","ports":[{{"name":"eth0","ip":"10.0.{i}.{}","prefix":16}}]}}"#, j + 1));
            links.push(link(&id, "eth0", &format!("SW{i:02}"), &format!("Fa0/{}", j + 3)));
        }
        if i > 1 {
            links.push(link(&format!("SW{:02}", i - 1), "Fa0/2", &format!("SW{i:02}"), "Fa0/1"));
        }
    }
    let t = net(&devices, &links);
    let start = std::time::Instant::now();
    let ev = simulate(&t, &[ping("10.0.60.2")]).unwrap();
    let took = start.elapsed();
    println!("large topology: {} devices, {} events, {took:?}", t.devices.len(), ev.len());
    assert!(ok(&ev));
    assert!(took.as_secs() < 2, "{took:?}");
}

/// PC1 — powerline çifti — mesh düğümü ~kablosuz~ ikinci mesh düğümü ~kablosuz~ telefon; yanında tekrarlayıcı ve köprü.
#[test]
fn home_devices_carry_traffic_end_to_end() {
    let wifi = r#""wifi":{"ssid":"ev","key":"gizli"}"#;
    let two = |id: &str, kind: &str, a: &str, b: &str, extra: &str| format!(r#"{{"id":"{id}","kind":"{kind}","ports":[{{"name":"{a}"}},{{"name":"{b}"}}]{extra}}}"#);
    let cable = |a: &str, ap: &str, b: &str, bp: &str, kind: &str| format!(r#"{{"a":"{a}","aPort":"{ap}","b":"{b}","bPort":"{bp}","cable":"{kind}"}}"#);
    let phone = format!(r#"{{"id":"TEL1","kind":"phone","ports":[{{"name":"wlan0","ip":"10.0.0.9"}}],{wifi}}}"#);
    let t = net(
        &[
            pc("PC1", "10.0.0.1", ""),
            two("REP1", "repeater", "P1", "P2", ""),
            two("BR1", "bridge", "P1", "P2", ""),
            two("PLC1", "powerline", "PLC0", "eth0", ""),
            two("PLC2", "powerline", "PLC0", "eth0", ""),
            two("MESH1", "mesh", "eth0", "wlan0", &format!(",{wifi}")),
            two("MESH2", "mesh", "wlan0", "wlan1", &format!(",{wifi}")),
            phone,
        ],
        &[
            link("PC1", "eth0", "REP1", "P1"),
            link("REP1", "P2", "BR1", "P1"),
            link("BR1", "P2", "PLC1", "eth0"),
            cable("PLC1", "PLC0", "PLC2", "PLC0", "powerline"),
            link("PLC2", "eth0", "MESH1", "eth0"),
            cable("MESH1", "wlan0", "MESH2", "wlan0", "wireless"),
            cable("MESH2", "wlan1", "TEL1", "wlan0", "wireless"),
        ],
    );
    let ev = simulate(&t, &[ping("10.0.0.9")]).unwrap();
    assert!(ok(&ev), "{ev:?}");
    // Bu cihazların konsolu yok.
    let r = exec(&t, &[], "MESH1", Session::default(), "ping 10.0.0.1").unwrap();
    assert_eq!(r.output, ["This device has no console."]);
}

#[test]
fn layer3_switch_routes_between_vlans_and_routed_ports() {
    let ports: Vec<String> = (1..=4).map(|i| format!(r#"{{"name":"Gi0/{i}"}}"#)).collect();
    let mls = format!(r#"{{"id":"MLS1","kind":"l3switch","ports":[{}]}}"#, ports.join(","));
    let gw = |n: u8| format!(r#","gateway":"10.0.{n}.254""#);
    let mut t = net(
        &[pc("PC1", "10.0.10.1", &gw(10)), pc("PC2", "10.0.20.2", &gw(20)), pc("PC3", "10.0.30.3", &gw(30)), mls],
        &[link("PC1", "eth0", "MLS1", "Gi0/1"), link("PC2", "eth0", "MLS1", "Gi0/2"), link("PC3", "eth0", "MLS1", "Gi0/3")],
    );
    run(
        &mut t,
        "MLS1",
        &[
            "en", "conf t", "vlan 10,20", "exit",
            "int gi0/1", "switchport access vlan 10", "int gi0/2", "switchport access vlan 20",
            "int vlan 10", "ip address 10.0.10.254 255.255.255.0", "interface vlan20", "ip address 10.0.20.254 255.255.255.0",
            "int gi0/3", "no switchport", "ip address 10.0.30.254 255.255.255.0", "end",
        ],
    );
    assert_eq!(t.devices[3].svis.len(), 2);
    // VLAN arayüzü cevap verir ama `ip routing` yokken öteki VLAN'a geçiş olmaz.
    assert!(ok(&simulate(&t, &[ping("10.0.10.254")]).unwrap()));
    assert!(!ok(&simulate(&t, &[ping("10.0.20.2")]).unwrap()));
    let brief = run(&mut t, "MLS1", &["en", "conf t", "ip routing", "end", "show ip interface brief"]);
    assert!(brief.iter().any(|l| l.starts_with("Vlan10") && l.contains("10.0.10.254/24")), "{brief:?}");
    assert!(ok(&simulate(&t, &[ping("10.0.20.2")]).unwrap()));
    assert!(ok(&simulate(&t, &[ping("10.0.30.3")]).unwrap()));
    let routes = run(&mut t, "MLS1", &["show ip route"]);
    assert!(routes.iter().any(|l| l == "C   10.0.20.0/24 is directly connected, Vlan20"), "{routes:?}");
    let config = run(&mut t, "MLS1", &["show running-config"]);
    for line in ["interface Vlan10", " no switchport", "ip routing"] {
        assert!(config.iter().any(|l| l == line), "{line}: {config:?}");
    }
}

/// Ev router'ı: kablolu ve kablosuz istemciler aynı ağda, adresleri DHCP'den, İnternet'e NAT ile çıkış.
#[test]
fn home_router_serves_dhcp_bridges_wifi_and_nats_to_the_internet() {
    let wr = r#"{"id":"WR1","kind":"homerouter","ports":[{"name":"Internet","routed":true,"ip":"203.0.113.2"},{"name":"LAN1"},{"name":"LAN2"},{"name":"wlan0"}],
        "svis":[{"vlan":1,"ip":"192.168.1.1","prefix":24}],"dhcpPool":{"start":"192.168.1.100","end":"192.168.1.110"},"natOutside":"Internet","gateway":"203.0.113.1"}"#;
    let client = r#"{"id":"PC1","kind":"pc","ports":[{"name":"eth0"}],"dhcpClient":true}"#;
    let phone = r#"{"id":"TEL1","kind":"phone","ports":[{"name":"wlan0"}],"dhcpClient":true}"#;
    let t = net(
        &[client.into(), phone.into(), wr.into(), host("NET", "cloud", "203.0.113.1", "")],
        &[
            link("PC1", "eth0", "WR1", "LAN1"),
            r#"{"a":"TEL1","aPort":"wlan0","b":"WR1","bPort":"wlan0","cable":"wireless"}"#.into(),
            link("WR1", "Internet", "NET", "eth0"),
        ],
    );
    let ev = simulate(&t, &[]).unwrap();
    let mut leases: Vec<String> = ev
        .iter()
        .filter_map(|e| match &e.kind {
            Ev::DhcpBound { ip, gateway: Some(gw), .. } if gw.to_string() == "192.168.1.1" => Some(ip.to_string()),
            _ => None,
        })
        .collect();
    leases.sort();
    assert_eq!(leases, ["192.168.1.100", "192.168.1.101"]);
    // Aynı ağdaki kablosuz cihaza ve İnternet'e ulaşılır; dışarı çıkan paketin kaynağı router'ın dış adresidir.
    let phone_ip = ev.iter().find_map(|e| match &e.kind { Ev::DhcpBound { device, ip, .. } if device == "TEL1" => Some(ip.to_string()), _ => None }).unwrap();
    assert!(ok(&simulate(&t, &[ping(&phone_ip)]).unwrap()));
    let ev = simulate(&t, &[ping("8.8.8.8")]).unwrap();
    assert!(ok(&ev), "{ev:?}");
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::NatTranslated { to, .. } if to.to_string() == "203.0.113.2")));
}

/// Güvenlik duvarı: içeriden başlatılan konuşmanın cevabı girer, dışarıdan başlatılan giremez.
#[test]
fn firewall_lets_replies_in_but_not_new_conversations() {
    let fw = r#"{"id":"FW1","kind":"firewall","ports":[{"name":"Gi0/0","ip":"10.0.0.254"},{"name":"Gi0/1","ip":"10.0.1.254"}],"natOutside":"Gi0/1"}"#;
    let t = net(
        &[pc("PC1", "10.0.0.1", GW), fw.into(), pc("OUT", "10.0.1.2", r#","gateway":"10.0.1.254""#)],
        &[link("PC1", "eth0", "FW1", "Gi0/0"), link("FW1", "Gi0/1", "OUT", "eth0")],
    );
    assert!(ok(&simulate(&t, &[ping("10.0.1.2")]).unwrap()));
    let ev = simulate(&t, &[Command::Ping { from: "OUT".into(), to: "10.0.0.1".parse().unwrap() }]).unwrap();
    assert!(!ok(&ev) && dropped(&ev, DropReason::Firewall), "{ev:?}");
}

#[test]
fn ntp_and_tftp_answer_over_udp_only_when_enabled() {
    let server = |extra: &str| format!(r#"{{"id":"SRV","kind":"server","ports":[{{"name":"eth0","ip":"10.0.0.10"}}]{extra}}}"#);
    let t = |extra: &str| net(&[pc("PC1", "10.0.0.1", ""), server(extra)], &[link("PC1", "eth0", "SRV", "eth0")]);
    let done = |t: &Topology, service| {
        let ev = simulate(t, &[Command::Web { from: "PC1".into(), host: "10.0.0.10".into(), service }]).unwrap();
        ev.iter().any(|e| matches!(e.kind, Ev::WebDone { ok: true, .. }))
    };
    assert!(done(&t(r#","ntp":true"#), Service::Ntp));
    assert!(!done(&t(r#","ntp":true"#), Service::Tftp));
    assert!(done(&t(r#","tftp":true"#), Service::Tftp));
    let r = exec(&t(r#","ntp":true"#), &[], "PC1", Session::default(), "ntp 10.0.0.10").unwrap();
    assert_eq!(r.output, ["Clock synchronized with 10.0.0.10"]);
}

/// Hafif erişim noktası ancak denetleyiciye katılınca yayın yapar; ağ adı ve şifre denetleyiciden gelir.
#[test]
fn lightweight_ap_needs_a_controller_to_serve_wifi() {
    let wifi = r#""wifi":{"ssid":"okul","key":"gizli"}"#;
    let lap = r#"{"id":"LAP1","kind":"lap","ports":[{"name":"eth0"},{"name":"wlan0"}]}"#;
    let laptop = format!(r#"{{"id":"PC1","kind":"laptop","ports":[{{"name":"wlan0","ip":"10.0.0.1"}}],{wifi}}}"#);
    let wlc = format!(r#"{{"id":"WLC1","kind":"wlc","ports":[{{"name":"eth0","ip":"10.0.0.5"}}],{wifi}}}"#);
    let air = r#"{"a":"PC1","aPort":"wlan0","b":"LAP1","bPort":"wlan0","cable":"wireless"}"#;
    let base = |with_wlc: bool| {
        let mut devices = vec![laptop.clone(), lap.to_string(), sw("SW1", ""), pc("PC2", "10.0.0.2", "")];
        let mut links = vec![air.to_string(), link("LAP1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2")];
        if with_wlc {
            devices.push(wlc.clone());
            links.push(link("WLC1", "eth0", "SW1", "Fa0/3"));
        }
        net(&devices, &links)
    };
    let ev = simulate(&base(true), &[ping("10.0.0.2")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::ApJoined { device, controller: Some(c) } if device == "LAP1" && c == "WLC1")));
    assert!(ok(&ev), "{ev:?}");

    let ev = simulate(&base(false), &[ping("10.0.0.2")]).unwrap();
    assert!(ev.iter().any(|e| matches!(&e.kind, Ev::ApJoined { controller: None, .. })));
    assert!(dropped(&ev, DropReason::LinkDown));
}

/// IP telefonlar çağrı yöneticisine kaydolur; arama yöneticiden geçip aranan telefona ulaşır.
#[test]
fn ip_phones_register_and_call_by_number() {
    let phone = |id: &str, ip: &str, number: &str| format!(r#"{{"id":"{id}","kind":"ipphone","ports":[{{"name":"eth0","ip":"{ip}"}}],"number":"{number}","callManager":"10.0.0.10"}}"#);
    let manager = |on: bool| format!(r#"{{"id":"SRV","kind":"server","ports":[{{"name":"eth0","ip":"10.0.0.10"}}],"telephony":{on}}}"#);
    let t = |on: bool| {
        net(
            &[phone("PC1", "10.0.0.1", "101"), phone("TEL2", "10.0.0.2", "102"), manager(on), sw("SW1", "")],
            &[link("PC1", "eth0", "SW1", "Fa0/1"), link("TEL2", "eth0", "SW1", "Fa0/2"), link("SRV", "eth0", "SW1", "Fa0/3")],
        )
    };
    let call = |number: &str| Command::Call { from: "PC1".into(), number: number.into() };
    let done = |ev: &[Event]| ev.iter().find_map(|e| match &e.kind { Ev::CallDone { ok, .. } => Some(*ok), _ => None });
    let registered = |ev: &[Event]| ev.iter().filter(|e| matches!(e.kind, Ev::PhoneRegistered { ok: true, .. })).count();

    let ev = simulate(&t(true), &[call("102")]).unwrap();
    assert_eq!(registered(&ev), 2);
    assert_eq!(done(&ev), Some(true), "{ev:?}");
    assert_eq!(done(&simulate(&t(true), &[call("999")]).unwrap()), Some(false));
    // Çağrı yöneticisi kapalıysa telefon kaydolamaz ve bunu söyler.
    let ev = simulate(&t(false), &[call("102")]).unwrap();
    assert_eq!(registered(&ev), 0);
    assert!(ev.iter().any(|e| matches!(e.kind, Ev::PhoneRegistered { ok: false, .. })));
    assert_eq!(done(&ev), Some(false));
    let r = exec(&t(true), &[], "PC1", Session::default(), "call 102").unwrap();
    assert_eq!(r.output, ["Call to 102 connected"]);
}
