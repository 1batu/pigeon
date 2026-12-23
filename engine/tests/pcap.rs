//! pcap dışa aktarımının bağımsız bayt, sağlama toplamı ve protokol testleri.

use pigeon_engine::{
    pcap, simulate, App, Body, Command, Device, DhcpOp, DhcpPool, DnsRecord, Ev, Event, Frame,
    Kind, Link, Payload, Port, RouteProto, Service, SipOp, SubIf, Topology, Wifi,
};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::Path;

// Test içinde bağımsız RFC 1071 birin tümleyeni sağlama toplamı.
fn ones_complement(slices: &[&[u8]]) -> u16 {
    let mut sum: u32 = 0;
    let mut carry: Option<u8> = None;
    for data in slices {
        let mut i = 0;
        if let Some(prev) = carry.take() {
            if let Some(&first) = data.first() {
                sum += u32::from(u16::from_be_bytes([prev, first]));
                i = 1;
            } else {
                carry = Some(prev);
                continue;
            }
        }
        while i + 1 < data.len() {
            sum += u32::from(u16::from_be_bytes([data[i], data[i + 1]]));
            i += 2;
        }
        if i < data.len() {
            carry = Some(data[i]);
        }
    }
    if let Some(last) = carry {
        sum += u32::from(u16::from_be_bytes([last, 0]));
    }
    while (sum >> 16) != 0 {
        sum = (sum & 0xffff) + (sum >> 16);
    }
    !(sum as u16)
}

fn indep_v4_pseudo(src: [u8; 4], dst: [u8; 4], proto: u8, upper: &[u8]) -> u16 {
    let len = (upper.len() as u16).to_be_bytes();
    let hdr = [src[0], src[1], src[2], src[3], dst[0], dst[1], dst[2], dst[3], 0, proto, len[0], len[1]];
    ones_complement(&[&hdr, upper])
}

fn indep_v6_pseudo(src: [u8; 16], dst: [u8; 16], next_hdr: u8, upper: &[u8]) -> u16 {
    let len = (upper.len() as u32).to_be_bytes();
    let nh = [0u8, 0, 0, next_hdr];
    ones_complement(&[&src, &dst, &len, &nh, upper])
}

fn indep_solicited_node_ip(target: Ipv6Addr) -> Ipv6Addr {
    let o = target.octets();
    Ipv6Addr::from([0xff, 0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0xff, o[13], o[14], o[15]])
}

fn indep_solicited_node_mac(target: Ipv6Addr) -> [u8; 6] {
    let o = target.octets();
    [0x33, 0x33, 0xff, o[13], o[14], o[15]]
}

struct PcapRec {
    ts_sec: u32,
    ts_usec: u32,
    incl_len: u32,
    orig_len: u32,
    data: Vec<u8>,
}

fn parse_pcap(bytes: &[u8]) -> Vec<PcapRec> {
    assert!(bytes.len() >= 24, "pcap genel başlığı eksik");
    assert_eq!(u32::from_le_bytes(bytes[0..4].try_into().unwrap()), 0xa1b2c3d4);
    assert_eq!(u16::from_le_bytes(bytes[4..6].try_into().unwrap()), 2);
    assert_eq!(u16::from_le_bytes(bytes[6..8].try_into().unwrap()), 4);
    assert_eq!(u32::from_le_bytes(bytes[16..20].try_into().unwrap()), 65535);
    assert_eq!(u32::from_le_bytes(bytes[20..24].try_into().unwrap()), 1);

    let mut out = Vec::new();
    let mut off = 24;
    while off < bytes.len() {
        assert!(off + 16 <= bytes.len(), "eksik kayıt başlığı");
        let ts_sec = u32::from_le_bytes(bytes[off..off + 4].try_into().unwrap());
        let ts_usec = u32::from_le_bytes(bytes[off + 4..off + 8].try_into().unwrap());
        let incl_len = u32::from_le_bytes(bytes[off + 8..off + 12].try_into().unwrap());
        let orig_len = u32::from_le_bytes(bytes[off + 12..off + 16].try_into().unwrap());
        off += 16;
        let end = off + incl_len as usize;
        assert!(end <= bytes.len(), "eksik kare gövdesi");
        out.push(PcapRec {
            ts_sec,
            ts_usec,
            incl_len,
            orig_len,
            data: bytes[off..end].to_vec(),
        });
        off = end;
    }
    out
}

fn tx(t: u32, link: usize, from: &str, to: &str, frame: Frame) -> Event {
    Event {
        t,
        kind: Ev::Transmit {
            link,
            from: from.into(),
            to: to.into(),
            frame,
        },
    }
}

fn eth_frame(vlan: Option<u16>, payload: Payload) -> Frame {
    Frame {
        src: "02:00:00:00:00:01".into(),
        dst: "02:00:00:00:00:02".into(),
        vlan,
        payload,
    }
}

// Her Ethernet karesinin L2, L3, L4 ve gömülü ICMP başlık, uzunluk ve sağlama toplamlarını bağımsız doğrular.
fn verify_ethernet_frame(raw: &[u8]) {
    assert!(raw.len() >= 60, "Ethernet karesi 60 bayttan kısa: {}", raw.len());
    let mut off = 12;
    let mut ethertype = u16::from_be_bytes([raw[off], raw[off + 1]]);
    off += 2;
    if ethertype == 0x8100 {
        off += 2;
        ethertype = u16::from_be_bytes([raw[off], raw[off + 1]]);
        off += 2;
    }

    if ethertype <= 1500 {
        let llc_len = ethertype as usize;
        assert!(off + llc_len <= raw.len(), "802.3 uzunluğu kareyi aşıyor");
        assert_eq!(&raw[off..off + 3], &[0x42, 0x42, 0x03], "LLC başlığı hatalı");
        return;
    }

    match ethertype {
        0x0806 => {
            assert!(raw.len() >= off + 28);
            assert_eq!(u16::from_be_bytes([raw[off], raw[off + 1]]), 1);
            assert_eq!(u16::from_be_bytes([raw[off + 2], raw[off + 3]]), 0x0800);
            assert_eq!(raw[off + 4], 6);
            assert_eq!(raw[off + 5], 4);
        }
        0x0800 => {
            assert!(raw.len() >= off + 20);
            let ip = &raw[off..];
            assert_eq!(ip[0], 0x45, "IPv4 sürüm/IHL 0x45 olmalı");
            let total_len = u16::from_be_bytes([ip[2], ip[3]]) as usize;
            assert!(total_len >= 20 && off + total_len <= raw.len(), "IPv4 toplam uzunluk hatalı");
            assert_eq!(ones_complement(&[&ip[..20]]), 0, "IPv4 başlık sağlama toplamı hatalı");

            let proto = ip[9];
            let src: [u8; 4] = ip[12..16].try_into().unwrap();
            let dst: [u8; 4] = ip[16..20].try_into().unwrap();
            let upper = &ip[20..total_len];

            match proto {
                1 => {
                    assert!(upper.len() >= 8);
                    assert_eq!(ones_complement(&[upper]), 0, "ICMPv4 sağlama toplamı hatalı");
                    // Time Exceeded (Tip 11): gömülü IPv4 başlığı ve 8 baytlık Echo Request bağımsız doğrulanır.
                    if upper[0] == 11 {
                        assert!(upper.len() >= 36, "Time Exceeded gömülü paket kısa");
                        let emb_ip = &upper[8..28];
                        assert_eq!(emb_ip[0], 0x45);
                        assert_eq!(u16::from_be_bytes([emb_ip[2], emb_ip[3]]), 28);
                        assert_eq!(ones_complement(&[emb_ip]), 0, "gömülü IPv4 sağlama toplamı hatalı");
                        let emb_icmp = &upper[28..36];
                        assert_eq!(ones_complement(&[emb_icmp]), 0, "gömülü ICMPv4 Echo sağlama toplamı hatalı");
                    }
                }
                6 => {
                    assert!(upper.len() >= 20);
                    let data_off = usize::from(upper[12] >> 4) * 4;
                    assert!(data_off >= 20 && data_off <= upper.len());
                    assert_eq!(indep_v4_pseudo(src, dst, 6, upper), 0, "TCP/IPv4 sağlama toplamı hatalı");
                }
                17 => {
                    assert!(upper.len() >= 8);
                    let udp_len = u16::from_be_bytes([upper[4], upper[5]]) as usize;
                    assert_eq!(udp_len, upper.len(), "UDP uzunluğu uyuşmuyor");
                    let got = u16::from_be_bytes([upper[6], upper[7]]);
                    assert_ne!(got, 0, "UDP sağlama toplamı sıfır bırakılmamalı");
                    let rem = indep_v4_pseudo(src, dst, 17, upper);
                    assert!(rem == 0 || (got == 0xffff && rem == 0xffff), "UDP/IPv4 sağlama toplamı hatalı: rem={rem:#x}");
                }
                89 => {
                    assert!(upper.len() >= 24);
                    let ospf_len = u16::from_be_bytes([upper[2], upper[3]]) as usize;
                    assert_eq!(ospf_len, upper.len(), "OSPF uzunluğu uyuşmuyor");
                    let au_type = u16::from_be_bytes([upper[14], upper[15]]);
                    assert_eq!(au_type, 0);
                    assert_eq!(ones_complement(&[&upper[..16], &upper[24..ospf_len]]), 0, "OSPF sağlama toplamı hatalı");
                }
                other => panic!("beklenmeyen IPv4 protokolü: {other}"),
            }
        }
        0x86dd => {
            assert!(raw.len() >= off + 40);
            let ip6 = &raw[off..];
            assert_eq!(ip6[0] >> 4, 6, "IPv6 sürümü 6 olmalı");
            let plen = u16::from_be_bytes([ip6[4], ip6[5]]) as usize;
            assert!(off + 40 + plen <= raw.len(), "IPv6 yük uzunluğu hatalı");
            let nh = ip6[6];
            let src: [u8; 16] = ip6[8..24].try_into().unwrap();
            let dst: [u8; 16] = ip6[24..40].try_into().unwrap();
            let upper = &ip6[40..40 + plen];

            match nh {
                58 => {
                    assert!(upper.len() >= 8);
                    assert_eq!(indep_v6_pseudo(src, dst, 58, upper), 0, "ICMPv6 sağlama toplamı hatalı");
                    // Time Exceeded (Tip 3): gömülü IPv6 başlığı ve 8 baytlık Echo Request bağımsız doğrulanır.
                    if upper[0] == 3 {
                        assert!(upper.len() >= 56, "ICMPv6 Time Exceeded gömülü paket kısa");
                        let emb_ip6 = &upper[8..48];
                        assert_eq!(emb_ip6[0] >> 4, 6);
                        assert_eq!(u16::from_be_bytes([emb_ip6[4], emb_ip6[5]]), 8);
                        let emb_src: [u8; 16] = emb_ip6[8..24].try_into().unwrap();
                        let emb_dst: [u8; 16] = emb_ip6[24..40].try_into().unwrap();
                        let emb_icmp6 = &upper[48..56];
                        assert_eq!(indep_v6_pseudo(emb_src, emb_dst, 58, emb_icmp6), 0, "gömülü ICMPv6 Echo sağlama toplamı hatalı");
                    }
                    // Neighbor Solicitation (Tip 135): hedef IPv6 adresi solicited-node olmalı.
                    if upper[0] == 135 {
                        assert!(upper.len() >= 24);
                        let target = Ipv6Addr::from(<[u8; 16]>::try_from(&upper[8..24]).unwrap());
                        let expected_dst = indep_solicited_node_ip(target);
                        assert_eq!(Ipv6Addr::from(dst), expected_dst, "NS hedef IPv6 solicited-node olmalı");
                    }
                }
                6 => {
                    assert!(upper.len() >= 20);
                    assert_eq!(indep_v6_pseudo(src, dst, 6, upper), 0, "TCP/IPv6 sağlama toplamı hatalı");
                }
                17 => {
                    assert!(upper.len() >= 8);
                    let udp_len = u16::from_be_bytes([upper[4], upper[5]]) as usize;
                    assert_eq!(udp_len, upper.len(), "UDP/IPv6 uzunluğu uyuşmuyor");
                    let got = u16::from_be_bytes([upper[6], upper[7]]);
                    assert_ne!(got, 0);
                    let rem = indep_v6_pseudo(src, dst, 17, upper);
                    assert!(rem == 0 || (got == 0xffff && rem == 0xffff), "UDP/IPv6 sağlama toplamı hatalı");
                }
                other => panic!("beklenmeyen IPv6 üst başlığı: {other}"),
            }
        }
        other => panic!("beklenmeyen EtherType: {other:#06x}"),
    }
}

#[test]
fn all_payload_body_app_variants_have_valid_headers_lengths_and_checksums() {
    let v4a = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1));
    let v4b = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 2));
    let v6a = IpAddr::V6("2001:db8:1::10".parse().unwrap());
    let v6b = IpAddr::V6("2001:db8:1::20".parse().unwrap());

    let mut payloads: Vec<(Option<u16>, Payload)> = vec![
        (None, Payload::ArpRequest { sender_ip: Ipv4Addr::new(10, 0, 0, 1), target_ip: Ipv4Addr::new(10, 0, 0, 2) }),
        (Some(10), Payload::ArpReply { sender_ip: Ipv4Addr::new(10, 0, 0, 2), target_ip: Ipv4Addr::new(10, 0, 0, 1) }),
        // IPv4 + ICMP
        (None, Payload::Ip { src: v4a, dst: v4b, ttl: 64, body: Body::EchoRequest { seq: 1 } }),
        (None, Payload::Ip { src: v4b, dst: v4a, ttl: 64, body: Body::EchoReply { seq: 1 } }),
        (None, Payload::Ip { src: v4b, dst: v4a, ttl: 64, body: Body::TimeExceeded }),
        // IPv6 + ICMPv6
        (None, Payload::Ip { src: v6a, dst: v6b, ttl: 64, body: Body::EchoRequest { seq: 2 } }),
        (None, Payload::Ip { src: v6b, dst: v6a, ttl: 64, body: Body::EchoReply { seq: 2 } }),
        (None, Payload::Ip { src: v6b, dst: v6a, ttl: 64, body: Body::TimeExceeded }),
        // ND ve RouterAdvert
        (None, Payload::NdSolicit { sender: "2001:db8:1::10".parse().unwrap(), target: "2001:db8:1::ab:cdef".parse().unwrap() }),
        (None, Payload::NdAdvert { sender: "2001:db8:1::1".parse().unwrap(), target: "2001:db8:1::10".parse().unwrap() }),
        (None, Payload::RouterAdvert { prefix: "2001:db8:1::".parse().unwrap(), prefix_len: 64, router: "2001:db8:1::1".parse().unwrap() }),
        // STP, RIP, OSPF, CAPWAP
        (None, Payload::Bpdu { root: "SW1".into() }),
        (None, Payload::RouteUpdate { proto: RouteProto::Rip, routes: 3 }),
        (None, Payload::RouteUpdate { proto: RouteProto::Ospf, routes: 4 }),
        (None, Payload::Capwap { join: false }),
        (None, Payload::Capwap { join: true }),
    ];

    for op in [DhcpOp::Discover, DhcpOp::Offer, DhcpOp::Request, DhcpOp::Ack] {
        for relay in [None, Some(Ipv4Addr::new(10, 0, 1, 254))] {
            payloads.push((
                None,
                Payload::Dhcp {
                    op,
                    client: "02:00:00:00:00:01".into(),
                    ip: Some(Ipv4Addr::new(10, 0, 1, 100)),
                    prefix: 24,
                    gateway: Some(Ipv4Addr::new(10, 0, 1, 254)),
                    dns: Some(Ipv4Addr::new(10, 0, 2, 10)),
                    server: Some(Ipv4Addr::new(10, 0, 2, 10)),
                    relay,
                },
            ));
        }
    }

    let udp_apps = vec![
        App::DnsQuery { name: "okul.local".into() },
        App::DnsAnswer { name: "okul.local".into(), ip: Some(Ipv4Addr::new(10, 0, 0, 10)) },
        App::DnsAnswer { name: "yok.local".into(), ip: None },
        App::Hello { service: Service::Ntp },
        App::Ready { service: Service::Ntp },
        App::Hello { service: Service::Tftp },
        App::Ready { service: Service::Tftp },
        App::Sip { op: SipOp::Register, number: "101".into(), caller: None },
        App::Sip { op: SipOp::Registered, number: "101".into(), caller: None },
        App::Sip { op: SipOp::Invite, number: "102".into(), caller: Some(v4a) },
        App::Sip { op: SipOp::Ok, number: "102".into(), caller: Some(v4a) },
        App::Sip { op: SipOp::NotFound, number: "999".into(), caller: Some(v4a) },
    ];
    for app in udp_apps {
        payloads.push((None, Payload::Ip { src: v4a, dst: v4b, ttl: 64, body: Body::Udp { sport: 50001, dport: 53, app: app.clone() } }));
        payloads.push((None, Payload::Ip { src: v6a, dst: v6b, ttl: 64, body: Body::Udp { sport: 50001, dport: 5060, app } }));
    }

    let tcp_apps = vec![
        App::Syn,
        App::SynAck,
        App::Rst,
        App::HttpGet { host: "okul.local".into() },
        App::HttpOk,
        App::Hello { service: Service::Web },
        App::Ready { service: Service::Web },
        App::Hello { service: Service::Ftp },
        App::Ready { service: Service::Ftp },
        App::Hello { service: Service::Mail },
        App::Ready { service: Service::Mail },
    ];
    for app in tcp_apps {
        payloads.push((Some(20), Payload::Ip { src: v4a, dst: v4b, ttl: 64, body: Body::Tcp { sport: 50002, dport: 80, app: app.clone() } }));
        payloads.push((None, Payload::Ip { src: v6a, dst: v6b, ttl: 64, body: Body::Tcp { sport: 50002, dport: 80, app } }));
    }

    let events: Vec<Event> = payloads
        .into_iter()
        .enumerate()
        .map(|(i, (vlan, p))| tx(i as u32, 0, "A", "B", eth_frame(vlan, p)))
        .collect();

    let bytes1 = pcap::export(&events, 0).expect("pcap üretilmeli");
    let bytes2 = pcap::export(&events, 0).expect("aynı girdi yeniden üretilmeli");
    assert_eq!(bytes1, bytes2, "aynı girdi aynı baytları üretmeli");

    let recs = parse_pcap(&bytes1);
    assert_eq!(recs.len(), events.len(), "tüm kareler pcap içinde olmalı");

    let mut prev_us = 0u64;
    for (i, r) in recs.iter().enumerate() {
        assert_eq!(r.incl_len, r.orig_len);
        let us = u64::from(r.ts_sec) * 1_000_000 + u64::from(r.ts_usec);
        if i > 0 {
            assert!(us > prev_us, "zaman damgaları artan olmalı");
        }
        prev_us = us;
        verify_ethernet_frame(&r.data);
    }
}

#[test]
fn invalid_inputs_and_extreme_names_do_not_panic() {
    // Olmayan kablo sırası hata vermez, 24 baytlık geçerli boş pcap döner.
    let valid_ev = tx(
        0,
        0,
        "A",
        "B",
        eth_frame(None, Payload::ArpRequest { sender_ip: Ipv4Addr::new(10, 0, 0, 1), target_ip: Ipv4Addr::new(10, 0, 0, 2) }),
    );
    let empty = pcap::export(&[valid_ev], 99).expect("olmayan kablo sırası 24 bayt dönmeli");
    assert_eq!(empty.len(), 24);
    assert!(parse_pcap(&empty).is_empty());

    // Bozuk MAC adresleri hata döner, panik yapmaz.
    for bad in ["", "zz:00:00:00:00:00", "02:00:00", "02:00:00:00:00:00:00", "02:0:00:00:00:01"] {
        let ev = tx(
            0,
            0,
            "A",
            "B",
            Frame {
                src: bad.into(),
                dst: "02:00:00:00:00:02".into(),
                vlan: None,
                payload: Payload::Bpdu { root: "SW1".into() },
            },
        );
        assert!(pcap::export(&[ev], 0).is_err(), "bozuk MAC reddedilmeli: {bad}");
    }

    // Karışık IPv4/IPv6 adresi hata döner.
    let mixed = tx(
        0,
        0,
        "A",
        "B",
        eth_frame(
            None,
            Payload::Ip {
                src: IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1)),
                dst: IpAddr::V6("2001:db8::1".parse().unwrap()),
                ttl: 64,
                body: Body::EchoRequest { seq: 1 },
            },
        ),
    );
    assert!(pcap::export(&[mixed], 0).is_err());

    // Çok uzun DNS adı ve HTTP sunucu adı panik yapmadan güvenli sınırlanır.
    let huge_label = "a".repeat(1000);
    let huge_dns = format!("{}.{}.{}", "b".repeat(120), "c".repeat(120), "d".repeat(120));
    let huge_http = format!("evil.example\r\nX-Injected: 1\0{}", "x".repeat(2000));
    let v4a = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1));
    let v4b = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 2));

    let extreme = vec![
        tx(0, 0, "A", "B", eth_frame(None, Payload::Ip { src: v4a, dst: v4b, ttl: 64, body: Body::Udp { sport: 50001, dport: 53, app: App::DnsQuery { name: huge_label } } })),
        tx(1, 0, "A", "B", eth_frame(None, Payload::Ip { src: v4a, dst: v4b, ttl: 64, body: Body::Udp { sport: 50002, dport: 53, app: App::DnsAnswer { name: huge_dns, ip: Some(Ipv4Addr::new(1, 2, 3, 4)) } } })),
        tx(2, 0, "A", "B", eth_frame(None, Payload::Ip { src: v4a, dst: v4b, ttl: 64, body: Body::Tcp { sport: 50003, dport: 80, app: App::HttpGet { host: huge_http } } })),
    ];
    let bytes = pcap::export(&extreme, 0).expect("uzun adlar panik yapmadan üretilmeli");
    let recs = parse_pcap(&bytes);
    assert_eq!(recs.len(), 3);
    for r in &recs {
        verify_ethernet_frame(&r.data);
    }
    let http_str = String::from_utf8_lossy(&recs[2].data);
    assert!(!http_str.contains("\r\nX-Injected"), "HTTP başlık enjeksiyonu temizlenmeli");
}

#[test]
fn two_cables_between_same_devices_are_separated_by_link() {
    let e0 = tx(0, 0, "SW1", "SW2", eth_frame(Some(10), Payload::Bpdu { root: "SW1".into() }));
    let e1 = tx(1, 1, "SW1", "SW2", eth_frame(Some(20), Payload::Bpdu { root: "SW2".into() }));

    let b0 = pcap::export(&[e0.clone(), e1.clone()], 0).unwrap();
    let b1 = pcap::export(&[e0, e1], 1).unwrap();
    let r0 = parse_pcap(&b0);
    let r1 = parse_pcap(&b1);

    assert_eq!(r0.len(), 1, "link 0 yalnız kendi karesini içermeli");
    assert_eq!(r1.len(), 1, "link 1 yalnız kendi karesini içermeli");
    // 802.1Q VLAN kimlikleri (14..16 baytları) ayrılmış olmalı.
    assert_eq!(u16::from_be_bytes([r0[0].data[14], r0[0].data[15]]) & 0x0fff, 10);
    assert_eq!(u16::from_be_bytes([r1[0].data[14], r1[0].data[15]]) & 0x0fff, 20);
}

#[test]
fn synthetic_ips_for_device_0_and_device_1_are_distinct() {
    // 0. cihaz (02:00:00:00:00:00) ve 1. cihaz (02:00:00:00:01:00) farklı yapay IPv4 adresleri almalı.
    let f0 = Frame {
        src: "02:00:00:00:00:00".into(),
        dst: "02:00:00:00:01:00".into(),
        vlan: None,
        payload: Payload::Capwap { join: true },
    };
    let f1 = Frame {
        src: "02:00:00:00:01:00".into(),
        dst: "ff:ff:ff:ff:ff:ff".into(),
        vlan: None,
        payload: Payload::RouteUpdate { proto: RouteProto::Ospf, routes: 2 },
    };
    let bytes = pcap::export(&[tx(0, 0, "A", "B", f0), tx(1, 0, "B", "A", f1)], 0).unwrap();
    let recs = parse_pcap(&bytes);
    assert_eq!(recs.len(), 2);

    // CAPWAP join: kaynak (cihaz 0) ile hedef (cihaz 1) farklı olmalı.
    let cap_src = Ipv4Addr::from(<[u8; 4]>::try_from(&recs[0].data[26..30]).unwrap());
    let cap_dst = Ipv4Addr::from(<[u8; 4]>::try_from(&recs[0].data[30..34]).unwrap());
    assert_ne!(cap_src, cap_dst, "0. ve 1. cihazın yapay IP'si aynı olmamalı");

    // OSPF cihaz 1 kaynak IP'si cihaz 0'dan farklı ve .0/.255 içermemeli.
    let ospf_src = Ipv4Addr::from(<[u8; 4]>::try_from(&recs[1].data[26..30]).unwrap());
    assert_eq!(ospf_src, cap_dst);
    for ip in [cap_src, cap_dst] {
        let o = ip.octets();
        assert_eq!((o[0], o[1]), (169, 254));
        assert!((1..=254).contains(&o[2]) && (1..=254).contains(&o[3]));
    }
}

#[test]
fn ipv6_slaac_same_subnet_and_routed_regression() {
    // 1. Aynı ağda IPv6 ping: NS hedef MAC'i solicited-node (33:33:ff:00:00:20) ve sonuç başarılı.
    {
        let mut p1 = port("eth0");
        p1.ip6 = Some("2001:db8:1::10".parse().unwrap());
        let mut p2 = port("eth0");
        p2.ip6 = Some("2001:db8:1::20".parse().unwrap());
        let topo = Topology {
            devices: vec![
                dev("PC1", Kind::Pc, vec![p1]),
                dev("SW1", Kind::Switch, vec![port("Fa0/1"), port("Fa0/2")]),
                dev("PC2", Kind::Pc, vec![p2]),
            ],
            links: vec![link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2")],
        };
        let ev = simulate(&topo, &[Command::Ping { from: "PC1".into(), to: "2001:db8:1::20".parse().unwrap() }]).unwrap();
        let ns_mac = ev.iter().find_map(|e| match &e.kind {
            Ev::Transmit { frame, .. } if matches!(frame.payload, Payload::NdSolicit { .. }) => Some(frame.dst.clone()),
            _ => None,
        });
        assert_eq!(ns_mac.as_deref(), Some("33:33:ff:00:00:20"));
        assert!(ev.iter().any(|e| matches!(e.kind, Ev::PingSucceeded { ref device, .. } if device == "PC1")));

        let bytes = pcap::export(&ev, 0).unwrap();
        let recs = parse_pcap(&bytes);
        let ns_rec = recs.iter().find(|r| r.data[12..14] == [0x86, 0xdd] && r.data[20] == 58 && r.data[54] == 135).expect("NS karesi olmalı");
        assert_eq!(&ns_rec.data[0..6], &indep_solicited_node_mac("2001:db8:1::20".parse().unwrap()));
        for r in &recs {
            verify_ethernet_frame(&r.data);
        }
    }

    // 2. SLAAC + router arkasında IPv6 ping: RA -> Slaac -> NS (33:33:ff:00:00:01) -> NA -> Echo -> Forwarded -> PingSucceeded.
    {
        let mut pc1 = dev("PC1", Kind::Pc, vec![port("eth0")]);
        pc1.ip6_auto = true;
        let mut rgi0 = port("Gi0/0");
        rgi0.ip6 = Some("2001:db8:1::1".parse().unwrap());
        let mut rgi1 = port("Gi0/1");
        rgi1.ip6 = Some("2001:db8:2::1".parse().unwrap());
        let r1 = dev("R1", Kind::Router, vec![rgi0, rgi1]);
        let mut p2 = port("eth0");
        p2.ip6 = Some("2001:db8:2::10".parse().unwrap());
        let mut pc2 = dev("PC2", Kind::Pc, vec![p2]);
        pc2.gateway6 = Some("2001:db8:2::1".parse().unwrap());
        let topo = Topology {
            devices: vec![pc1, r1, pc2],
            links: vec![link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
        };
        let ev = simulate(&topo, &[Command::Ping { from: "PC1".into(), to: "2001:db8:2::10".parse().unwrap() }]).unwrap();
        let idx_ra = ev.iter().position(|e| matches!(&e.kind, Ev::Transmit { frame, .. } if matches!(frame.payload, Payload::RouterAdvert { .. }))).unwrap();
        let idx_slaac = ev.iter().position(|e| matches!(&e.kind, Ev::Slaac { device, .. } if device == "PC1")).unwrap();
        let idx_ns1 = ev.iter().position(|e| matches!(&e.kind, Ev::Transmit { frame, .. } if matches!(frame.payload, Payload::NdSolicit { target, .. } if target == "2001:db8:1::1".parse::<Ipv6Addr>().unwrap()) && frame.dst == "33:33:ff:00:00:01")).unwrap();
        let idx_fwd = ev.iter().position(|e| matches!(&e.kind, Ev::Forwarded { device, .. } if device == "R1")).unwrap();
        let idx_ns2 = ev.iter().position(|e| matches!(&e.kind, Ev::Transmit { frame, .. } if matches!(frame.payload, Payload::NdSolicit { target, .. } if target == "2001:db8:2::10".parse::<Ipv6Addr>().unwrap()) && frame.dst == "33:33:ff:00:00:10")).unwrap();
        let idx_ok = ev.iter().position(|e| matches!(&e.kind, Ev::PingSucceeded { device, .. } if device == "PC1")).unwrap();
        assert!(idx_ra < idx_slaac && idx_slaac < idx_ns1 && idx_ns1 < idx_fwd && idx_fwd < idx_ns2 && idx_ns2 < idx_ok);
    }
}

fn port(name: &str) -> Port {
    Port {
        name: name.into(),
        ip: None,
        prefix: 24,
        shutdown: false,
        vlan: 1,
        trunk: false,
        subs: vec![],
        ip6: None,
        prefix6: 64,
        cost: 10,
        routed: false,
        secondary: vec![],
    }
}

fn dev(id: &str, kind: Kind, ports: Vec<Port>) -> Device {
    Device {
        id: id.into(),
        kind,
        powered: true,
        ports,
        gateway: None,
        routes: vec![],
        dhcp_client: false,
        dhcp_pool: None,
        stp: true,
        dns: None,
        dns_records: vec![],
        web: false,
        nat_outside: None,
        acl: vec![],
        rip: false,
        ospf: false,
        ftp: false,
        mail: false,
        ntp: false,
        tftp: false,
        telephony: false,
        number: None,
        call_manager: None,
        dhcp_relay: None,
        acl_ports: vec![],
        gateway6: None,
        routes6: vec![],
        ip6_auto: false,
        wifi: None,
        svis: vec![],
        ip_routing: false,
    }
}

fn link(a: &str, ap: &str, b: &str, bp: &str) -> Link {
    Link {
        a: a.into(),
        a_port: ap.into(),
        b: b.into(),
        b_port: bp.into(),
        cable: "cat6".into(),
    }
}

fn ip_port(name: &str, ip: &str, prefix: u8) -> Port {
    let mut p = port(name);
    p.ip = Some(ip.parse().unwrap());
    p.prefix = prefix;
    p
}

#[test]
fn simulate_all_protocols_and_optionally_dump_pcaps() {
    let out_dir = std::env::var("PIGEON_PCAP_OUT").ok();
    let dump = |name: &str, events: &[Event], link_idx: usize| {
        let bytes = pcap::export(events, link_idx).unwrap_or_else(|e| panic!("{name} dışa aktarılamadı: {e}"));
        let recs = parse_pcap(&bytes);
        assert!(!recs.is_empty(), "{name} için en az bir kare bekleniyordu");
        for r in &recs {
            verify_ethernet_frame(&r.data);
        }
        if let Some(dir) = &out_dir {
            std::fs::create_dir_all(dir).unwrap();
            std::fs::write(Path::new(dir).join(format!("{name}.pcap")), &bytes).unwrap();
        }
    };

    // 1. Ping (ARP + ICMPv4) -> link 0 (PC1-SW1)
    {
        let topo = Topology {
            devices: vec![
                dev("PC1", Kind::Pc, vec![ip_port("eth0", "10.0.0.1", 24)]),
                dev("SW1", Kind::Switch, vec![port("Fa0/1"), port("Fa0/2")]),
                dev("PC2", Kind::Pc, vec![ip_port("eth0", "10.0.0.2", 24)]),
            ],
            links: vec![link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2")],
        };
        let ev = simulate(&topo, &[Command::Ping { from: "PC1".into(), to: "10.0.0.2".parse().unwrap() }]).unwrap();
        dump("01_ping", &ev, 0);
    }

    // 2. Tracert (ICMP TimeExceeded) -> link 0 (PC1-R1)
    {
        let mut pc1 = dev("PC1", Kind::Pc, vec![ip_port("eth0", "10.0.1.1", 24)]);
        pc1.gateway = Some("10.0.1.254".parse().unwrap());
        let mut pc2 = dev("PC2", Kind::Pc, vec![ip_port("eth0", "10.0.2.2", 24)]);
        pc2.gateway = Some("10.0.2.254".parse().unwrap());
        let r1 = dev("R1", Kind::Router, vec![ip_port("Gi0/0", "10.0.1.254", 24), ip_port("Gi0/1", "10.0.2.254", 24)]);
        let topo = Topology {
            devices: vec![pc1, r1, pc2],
            links: vec![link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
        };
        let ev = simulate(&topo, &[Command::Trace { from: "PC1".into(), to: "10.0.2.2".parse().unwrap() }]).unwrap();
        dump("02_tracert", &ev, 0);
    }

    // 3. Doğrudan DHCP -> link 0 (PC1-SRV1)
    {
        let mut pc1 = dev("PC1", Kind::Pc, vec![port("eth0")]);
        pc1.dhcp_client = true;
        let mut srv = dev("SRV1", Kind::Server, vec![ip_port("eth0", "10.0.0.10", 24)]);
        srv.dhcp_pool = Some(DhcpPool { start: "10.0.0.100".parse().unwrap(), end: "10.0.0.150".parse().unwrap() });
        let topo = Topology {
            devices: vec![pc1, srv],
            links: vec![link("PC1", "eth0", "SRV1", "eth0")],
        };
        let ev = simulate(&topo, &[]).unwrap();
        dump("03_dhcp", &ev, 0);
    }

    // 4. Relay'li DHCP -> link 1 (R1-SRV1)
    {
        let mut pc1 = dev("PC1", Kind::Pc, vec![port("eth0")]);
        pc1.dhcp_client = true;
        let mut r1 = dev("R1", Kind::Router, vec![ip_port("Gi0/0", "10.0.1.254", 24), ip_port("Gi0/1", "10.0.2.254", 24)]);
        r1.dhcp_relay = Some("10.0.2.10".parse().unwrap());
        let mut srv = dev("SRV1", Kind::Server, vec![ip_port("eth0", "10.0.2.10", 24)]);
        srv.gateway = Some("10.0.2.254".parse().unwrap());
        srv.dhcp_pool = Some(DhcpPool { start: "10.0.1.100".parse().unwrap(), end: "10.0.1.150".parse().unwrap() });
        let topo = Topology {
            devices: vec![pc1, r1, srv],
            links: vec![link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "SRV1", "eth0")],
        };
        let ev = simulate(&topo, &[]).unwrap();
        dump("04_dhcp_relay", &ev, 1);
    }

    // 5. DNS ve Web -> link 0 (PC1-SRV1)
    {
        let mut pc1 = dev("PC1", Kind::Pc, vec![ip_port("eth0", "10.0.0.1", 24)]);
        pc1.dns = Some("10.0.0.10".parse().unwrap());
        let mut srv = dev("SRV1", Kind::Server, vec![ip_port("eth0", "10.0.0.10", 24)]);
        srv.web = true;
        srv.dns_records = vec![DnsRecord { name: "okul.local".into(), ip: "10.0.0.10".parse().unwrap() }];
        let topo = Topology {
            devices: vec![pc1, srv],
            links: vec![link("PC1", "eth0", "SRV1", "eth0")],
        };
        let ev = simulate(&topo, &[Command::Web { from: "PC1".into(), host: "okul.local".into(), service: Service::Web }]).unwrap();
        dump("05_dns_web", &ev, 0);
    }

    // 6. VLAN trunk (802.1Q) -> link 2 (SW1-R1)
    {
        let mut pc1 = dev("PC1", Kind::Pc, vec![ip_port("eth0", "10.0.10.1", 24)]);
        pc1.gateway = Some("10.0.10.254".parse().unwrap());
        let mut pc2 = dev("PC2", Kind::Pc, vec![ip_port("eth0", "10.0.20.1", 24)]);
        pc2.gateway = Some("10.0.20.254".parse().unwrap());
        let mut p1 = port("Fa0/1");
        p1.vlan = 10;
        let mut p2 = port("Fa0/2");
        p2.vlan = 20;
        let mut tr = port("Gi0/1");
        tr.trunk = true;
        let sw1 = dev("SW1", Kind::Switch, vec![p1, p2, tr]);
        let mut rgi = port("Gi0/0");
        rgi.subs = vec![
            SubIf { vlan: 10, ip: "10.0.10.254".parse().unwrap(), prefix: 24 },
            SubIf { vlan: 20, ip: "10.0.20.254".parse().unwrap(), prefix: 24 },
        ];
        let r1 = dev("R1", Kind::Router, vec![rgi]);
        let topo = Topology {
            devices: vec![pc1, pc2, sw1, r1],
            links: vec![link("PC1", "eth0", "SW1", "Fa0/1"), link("PC2", "eth0", "SW1", "Fa0/2"), link("SW1", "Gi0/1", "R1", "Gi0/0")],
        };
        let ev = simulate(&topo, &[Command::Ping { from: "PC1".into(), to: "10.0.20.1".parse().unwrap() }]).unwrap();
        dump("06_vlan_trunk", &ev, 2);
    }

    // 7. STP (BPDU) -> link 0 (yalnız Fa0/7 kablosu)
    {
        let sw1 = dev("SW1", Kind::Switch, vec![port("Fa0/7"), port("Fa0/8")]);
        let sw2 = dev("SW2", Kind::Switch, vec![port("Fa0/7"), port("Fa0/8")]);
        let topo = Topology {
            devices: vec![sw1, sw2],
            links: vec![link("SW1", "Fa0/7", "SW2", "Fa0/7"), link("SW1", "Fa0/8", "SW2", "Fa0/8")],
        };
        let ev = simulate(&topo, &[]).unwrap();
        dump("07_stp", &ev, 0);
    }

    // 8. RIP ve 9. OSPF -> link 0 (R1-R2)
    for (name, use_ospf) in [("08_rip", false), ("09_ospf", true)] {
        let mut r1 = dev("R1", Kind::Router, vec![ip_port("Gi0/0", "10.0.1.1", 24), ip_port("Gi0/1", "10.0.2.1", 24)]);
        let mut r2 = dev("R2", Kind::Router, vec![ip_port("Gi0/0", "10.0.2.2", 24), ip_port("Gi0/1", "10.0.3.1", 24)]);
        r1.rip = !use_ospf;
        r2.rip = !use_ospf;
        r1.ospf = use_ospf;
        r2.ospf = use_ospf;
        let topo = Topology {
            devices: vec![r1, r2],
            links: vec![link("R1", "Gi0/1", "R2", "Gi0/0")],
        };
        let ev = simulate(&topo, &[]).unwrap();
        dump(name, &ev, 0);
    }

    // 10. IPv6 (RA + NS + NA + ICMPv6 Echo) -> link 0 (PC1-R1)
    {
        let mut pc1 = dev("PC1", Kind::Pc, vec![port("eth0")]);
        pc1.ip6_auto = true;
        let mut rgi0 = port("Gi0/0");
        rgi0.ip6 = Some("2001:db8:1::1".parse().unwrap());
        let mut rgi1 = port("Gi0/1");
        rgi1.ip6 = Some("2001:db8:2::1".parse().unwrap());
        let r1 = dev("R1", Kind::Router, vec![rgi0, rgi1]);
        let mut p2 = port("eth0");
        p2.ip6 = Some("2001:db8:2::10".parse().unwrap());
        let mut pc2 = dev("PC2", Kind::Pc, vec![p2]);
        pc2.gateway6 = Some("2001:db8:2::1".parse().unwrap());
        let topo = Topology {
            devices: vec![pc1, r1, pc2],
            links: vec![link("PC1", "eth0", "R1", "Gi0/0"), link("R1", "Gi0/1", "PC2", "eth0")],
        };
        let ev = simulate(&topo, &[Command::Ping { from: "PC1".into(), to: "2001:db8:2::10".parse().unwrap() }]).unwrap();
        dump("10_ipv6", &ev, 0);
    }

    // 11. SIP + 12. FTP + 13. SMTP + 14. NTP + 15. TFTP
    {
        let pc1 = dev("PC1", Kind::Pc, vec![ip_port("eth0", "10.0.0.1", 24)]);
        let sw1 = dev("SW1", Kind::Switch, vec![port("Fa0/1"), port("Fa0/2"), port("Fa0/3"), port("Fa0/4")]);
        let mut srv = dev("SRV1", Kind::Server, vec![ip_port("eth0", "10.0.0.10", 24)]);
        srv.ftp = true;
        srv.mail = true;
        srv.ntp = true;
        srv.tftp = true;
        srv.telephony = true;
        let mut ipt1 = dev("IPT1", Kind::IpPhone, vec![ip_port("eth0", "10.0.0.21", 24)]);
        ipt1.number = Some("101".into());
        ipt1.call_manager = Some("10.0.0.10".parse().unwrap());
        let mut ipt2 = dev("IPT2", Kind::IpPhone, vec![ip_port("eth0", "10.0.0.22", 24)]);
        ipt2.number = Some("102".into());
        ipt2.call_manager = Some("10.0.0.10".parse().unwrap());
        let topo = Topology {
            devices: vec![pc1, sw1, srv, ipt1, ipt2],
            links: vec![
                link("PC1", "eth0", "SW1", "Fa0/1"),
                link("SRV1", "eth0", "SW1", "Fa0/2"),
                link("IPT1", "eth0", "SW1", "Fa0/3"),
                link("IPT2", "eth0", "SW1", "Fa0/4"),
            ],
        };
        let ev_sip = simulate(&topo, &[Command::Call { from: "IPT1".into(), number: "102".into() }]).unwrap();
        dump("11_sip", &ev_sip, 1);

        for (name, svc) in [("12_ftp", Service::Ftp), ("13_smtp", Service::Mail), ("14_ntp", Service::Ntp), ("15_tftp", Service::Tftp)] {
            let ev = simulate(&topo, &[Command::Web { from: "PC1".into(), host: "10.0.0.10".into(), service: svc }]).unwrap();
            dump(name, &ev, 0);
        }
    }

    // 16. CAPWAP -> link 0 (WLC1-LAP1)
    {
        let mut wlc = dev("WLC1", Kind::Wlc, vec![ip_port("eth0", "10.0.0.5", 24)]);
        wlc.wifi = Some(Wifi { ssid: "Lab".into(), key: "".into() });
        let lap = dev("LAP1", Kind::Lap, vec![port("eth0"), port("wlan0")]);
        let topo = Topology {
            devices: vec![wlc, lap],
            links: vec![link("WLC1", "eth0", "LAP1", "eth0")],
        };
        let ev = simulate(&topo, &[]).unwrap();
        dump("16_capwap", &ev, 0);
    }
}
