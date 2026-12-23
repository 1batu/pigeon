//! Simülasyon karelerini klasik libpcap (.pcap) baytlarına çevirir.

use crate::{App, Body, DhcpOp, Ev, Event, Frame, Payload, RouteProto, Service, SipOp};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

const PCAP_MAGIC: u32 = 0xa1b2c3d4;
const PCAP_MAJOR: u16 = 2;
const PCAP_MINOR: u16 = 4;
const SNAPLEN: usize = 65535;
const LINKTYPE_ETHERNET: u32 = 1;
const MIN_ETH_LEN: usize = 60;
// Saat okunmadığı için tüm dışa aktarmalar sabit bir başlangıç anından başlar.
const BASE_SEC: u32 = 1_700_000_000;

const ETHERTYPE_IPV4: u16 = 0x0800;
const ETHERTYPE_ARP: u16 = 0x0806;
const ETHERTYPE_VLAN: u16 = 0x8100;
const ETHERTYPE_IPV6: u16 = 0x86dd;

const PROTO_ICMP: u8 = 1;
const PROTO_TCP: u8 = 6;
const PROTO_UDP: u8 = 17;
const PROTO_ICMPV6: u8 = 58;
const PROTO_OSPF: u8 = 89;

const ALL_NODES_V6: Ipv6Addr = Ipv6Addr::new(0xff02, 0, 0, 0, 0, 0, 0, 1);
const RIP_MCAST: Ipv4Addr = Ipv4Addr::new(224, 0, 0, 9);
const OSPF_MCAST: Ipv4Addr = Ipv4Addr::new(224, 0, 0, 5);

/// Verilen kablo sırasından geçen kareleri libpcap biçiminde bayt dizisine yazar.
pub fn export(events: &[Event], link: usize) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(24);
    write_global_header(&mut out);

    let mut last_us: Option<u64> = None;
    let mut seq_id: u16 = 1;

    for ev in events {
        let Ev::Transmit { link: ev_link, frame, .. } = &ev.kind else {
            continue;
        };
        if *ev_link != link {
            continue;
        }

        let raw = encode_frame(frame, seq_id)?;
        seq_id = seq_id.wrapping_add(1);

        // Aynı tikteki karelerin zaman damgası çakışmasın diye en az 1 ms aralık bırakılır.
        let tick_us = u64::from(ev.t).saturating_mul(100_000);
        let us = match last_us {
            Some(prev) => tick_us.max(prev.saturating_add(1_000)),
            None => tick_us,
        };
        last_us = Some(us);

        let ts_sec = BASE_SEC.saturating_add((us / 1_000_000) as u32);
        let ts_usec = (us % 1_000_000) as u32;
        let orig_len = u32::try_from(raw.len()).map_err(|_| "kare boyutu sınırı aşıyor".to_string())?;
        let incl_len = raw.len().min(SNAPLEN);

        out.extend_from_slice(&ts_sec.to_le_bytes());
        out.extend_from_slice(&ts_usec.to_le_bytes());
        out.extend_from_slice(&(incl_len as u32).to_le_bytes());
        out.extend_from_slice(&orig_len.to_le_bytes());
        out.extend_from_slice(&raw[..incl_len]);
    }

    Ok(out)
}

fn write_global_header(out: &mut Vec<u8>) {
    out.extend_from_slice(&PCAP_MAGIC.to_le_bytes());
    out.extend_from_slice(&PCAP_MAJOR.to_le_bytes());
    out.extend_from_slice(&PCAP_MINOR.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&(SNAPLEN as u32).to_le_bytes());
    out.extend_from_slice(&LINKTYPE_ETHERNET.to_le_bytes());
}

fn encode_frame(frame: &Frame, ip_id: u16) -> Result<Vec<u8>, String> {
    let dst_mac = parse_mac(&frame.dst)?;
    let src_mac = parse_mac(&frame.src)?;

    let mut eth = Vec::with_capacity(128);
    eth.extend_from_slice(&dst_mac);
    eth.extend_from_slice(&src_mac);

    if let Some(vid) = frame.vlan {
        eth.extend_from_slice(&ETHERTYPE_VLAN.to_be_bytes());
        eth.extend_from_slice(&(vid & 0x0fff).to_be_bytes());
    }

    match &frame.payload {
        Payload::Bpdu { root } => {
            // STP kareleri Ethernet II yerine IEEE 802.3 uzunluk ve LLC başlığı kullanır.
            let llc_bpdu = build_stp_bpdu(src_mac, root);
            eth.extend_from_slice(&(llc_bpdu.len() as u16).to_be_bytes());
            eth.extend_from_slice(&llc_bpdu);
        }
        Payload::ArpRequest { sender_ip, target_ip } => {
            eth.extend_from_slice(&ETHERTYPE_ARP.to_be_bytes());
            eth.extend_from_slice(&build_arp(1, src_mac, *sender_ip, [0; 6], *target_ip));
        }
        Payload::ArpReply { sender_ip, target_ip } => {
            eth.extend_from_slice(&ETHERTYPE_ARP.to_be_bytes());
            eth.extend_from_slice(&build_arp(2, src_mac, *sender_ip, dst_mac, *target_ip));
        }
        Payload::Ip { src, dst, ttl, body } => {
            let (ethertype, l3) = build_ip_packet(*src, *dst, *ttl, body, ip_id)?;
            eth.extend_from_slice(&ethertype.to_be_bytes());
            eth.extend_from_slice(&l3);
        }
        Payload::NdSolicit { sender, target } => {
            let dst_ip = solicited_node_ip(*target);
            let icmp6 = build_nd_solicit(*sender, dst_ip, *target, src_mac);
            let l3 = build_ipv6(*sender, dst_ip, 255, PROTO_ICMPV6, &icmp6)?;
            eth.extend_from_slice(&ETHERTYPE_IPV6.to_be_bytes());
            eth.extend_from_slice(&l3);
        }
        Payload::NdAdvert { sender, target } => {
            let icmp6 = build_nd_advert(*sender, *target, src_mac);
            let l3 = build_ipv6(*sender, *target, 255, PROTO_ICMPV6, &icmp6)?;
            eth.extend_from_slice(&ETHERTYPE_IPV6.to_be_bytes());
            eth.extend_from_slice(&l3);
        }
        Payload::RouterAdvert { prefix, prefix_len, router } => {
            let icmp6 = build_router_advert(*router, ALL_NODES_V6, *prefix, *prefix_len, src_mac);
            let l3 = build_ipv6(*router, ALL_NODES_V6, 255, PROTO_ICMPV6, &icmp6)?;
            eth.extend_from_slice(&ETHERTYPE_IPV6.to_be_bytes());
            eth.extend_from_slice(&l3);
        }
        Payload::Dhcp { op, client, ip, prefix, gateway, dns, server, relay } => {
            let l3 = build_dhcp(*op, client, &frame.dst, *ip, *prefix, *gateway, *dns, *server, *relay, ip_id)?;
            eth.extend_from_slice(&ETHERTYPE_IPV4.to_be_bytes());
            eth.extend_from_slice(&l3);
        }
        Payload::RouteUpdate { proto, routes } => {
            let l3 = build_route_update(*proto, *routes, src_mac, ip_id)?;
            eth.extend_from_slice(&ETHERTYPE_IPV4.to_be_bytes());
            eth.extend_from_slice(&l3);
        }
        Payload::Capwap { join } => {
            let l3 = build_capwap(*join, src_mac, dst_mac, ip_id)?;
            eth.extend_from_slice(&ETHERTYPE_IPV4.to_be_bytes());
            eth.extend_from_slice(&l3);
        }
    }

    // Ethernet en küçük kare boyutu FCS hariç 60 bayttır.
    if eth.len() < MIN_ETH_LEN {
        eth.resize(MIN_ETH_LEN, 0);
    }

    Ok(eth)
}

fn parse_mac(s: &str) -> Result<[u8; 6], String> {
    let mut out = [0u8; 6];
    let mut parts = s.split(':');
    for slot in &mut out {
        let hex = parts.next().ok_or_else(|| format!("geçersiz MAC adresi: {s}"))?;
        if hex.len() != 2 {
            return Err(format!("geçersiz MAC adresi: {s}"));
        }
        *slot = u8::from_str_radix(hex, 16).map_err(|_| format!("geçersiz MAC adresi: {s}"))?;
    }
    if parts.next().is_some() {
        return Err(format!("geçersiz MAC adresi: {s}"));
    }
    Ok(out)
}

/// RFC 1071 birin tümleyeni sağlama toplamını ardışık dilimler üzerinde hesaplar.
struct Checksum {
    sum: u32,
    pending: Option<u8>,
}

impl Checksum {
    fn new() -> Self {
        Self { sum: 0, pending: None }
    }

    fn update(&mut self, data: &[u8]) {
        let mut i = 0;
        if let Some(prev) = self.pending.take() {
            if let Some(&first) = data.first() {
                self.sum += u32::from(u16::from_be_bytes([prev, first]));
                i = 1;
            } else {
                self.pending = Some(prev);
                return;
            }
        }
        while i + 1 < data.len() {
            self.sum += u32::from(u16::from_be_bytes([data[i], data[i + 1]]));
            i += 2;
        }
        if i < data.len() {
            self.pending = Some(data[i]);
        }
    }

    fn finish(mut self) -> u16 {
        if let Some(last) = self.pending {
            self.sum += u32::from(u16::from_be_bytes([last, 0]));
        }
        while (self.sum >> 16) != 0 {
            self.sum = (self.sum & 0xffff) + (self.sum >> 16);
        }
        !(self.sum as u16)
    }
}

fn pseudo_checksum(src: IpAddr, dst: IpAddr, proto: u8, payload: &[u8]) -> u16 {
    let mut c = Checksum::new();
    match (src, dst) {
        (IpAddr::V4(s), IpAddr::V4(d)) => {
            c.update(&s.octets());
            c.update(&d.octets());
            c.update(&[0, proto]);
            c.update(&(payload.len() as u16).to_be_bytes());
        }
        (IpAddr::V6(s), IpAddr::V6(d)) => {
            c.update(&s.octets());
            c.update(&d.octets());
            c.update(&(payload.len() as u32).to_be_bytes());
            c.update(&[0, 0, 0, proto]);
        }
        _ => {}
    }
    c.update(payload);
    c.finish()
}

fn build_arp(op: u16, sha: [u8; 6], spa: Ipv4Addr, tha: [u8; 6], tpa: Ipv4Addr) -> [u8; 28] {
    let mut buf = [0u8; 28];
    buf[0..2].copy_from_slice(&1u16.to_be_bytes());
    buf[2..4].copy_from_slice(&ETHERTYPE_IPV4.to_be_bytes());
    buf[4] = 6;
    buf[5] = 4;
    buf[6..8].copy_from_slice(&op.to_be_bytes());
    buf[8..14].copy_from_slice(&sha);
    buf[14..18].copy_from_slice(&spa.octets());
    buf[18..24].copy_from_slice(&tha);
    buf[24..28].copy_from_slice(&tpa.octets());
    buf
}

fn build_ipv4(src: Ipv4Addr, dst: Ipv4Addr, ttl: u8, proto: u8, ip_id: u16, payload: &[u8]) -> Result<Vec<u8>, String> {
    let total = 20usize.checked_add(payload.len()).ok_or_else(|| "IPv4 paketi çok büyük".to_string())?;
    let total_u16 = u16::try_from(total).map_err(|_| "IPv4 paketi 65535 baytı aşıyor".to_string())?;
    let mut buf = Vec::with_capacity(total);
    buf.push(0x45);
    buf.push(0x00);
    buf.extend_from_slice(&total_u16.to_be_bytes());
    buf.extend_from_slice(&ip_id.to_be_bytes());
    buf.extend_from_slice(&0x4000u16.to_be_bytes());
    buf.push(ttl);
    buf.push(proto);
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&src.octets());
    buf.extend_from_slice(&dst.octets());

    let mut c = Checksum::new();
    c.update(&buf[..20]);
    buf[10..12].copy_from_slice(&c.finish().to_be_bytes());

    buf.extend_from_slice(payload);
    Ok(buf)
}

fn build_ipv6(src: Ipv6Addr, dst: Ipv6Addr, hop_limit: u8, next_hdr: u8, payload: &[u8]) -> Result<Vec<u8>, String> {
    let plen = u16::try_from(payload.len()).map_err(|_| "IPv6 yükü 65535 baytı aşıyor".to_string())?;
    let mut buf = Vec::with_capacity(40 + payload.len());
    buf.extend_from_slice(&0x6000_0000u32.to_be_bytes());
    buf.extend_from_slice(&plen.to_be_bytes());
    buf.push(next_hdr);
    buf.push(hop_limit);
    buf.extend_from_slice(&src.octets());
    buf.extend_from_slice(&dst.octets());
    buf.extend_from_slice(payload);
    Ok(buf)
}

fn build_ip_packet(src: IpAddr, dst: IpAddr, ttl: u8, body: &Body, ip_id: u16) -> Result<(u16, Vec<u8>), String> {
    match (src, dst) {
        (IpAddr::V4(s4), IpAddr::V4(d4)) => {
            let (proto, upper) = match body {
                Body::EchoRequest { seq } => (PROTO_ICMP, build_icmpv4_echo(8, *seq)),
                Body::EchoReply { seq } => (PROTO_ICMP, build_icmpv4_echo(0, *seq)),
                Body::TimeExceeded => (PROTO_ICMP, build_icmpv4_time_exceeded(d4, s4)),
                Body::Udp { sport, dport, app } => {
                    let app_bytes = encode_app(app, src, dst);
                    (PROTO_UDP, build_udp(src, dst, *sport, *dport, &app_bytes)?)
                }
                Body::Tcp { sport, dport, app } => (PROTO_TCP, build_tcp(src, dst, *sport, *dport, app)?),
            };
            Ok((ETHERTYPE_IPV4, build_ipv4(s4, d4, ttl, proto, ip_id, &upper)?))
        }
        (IpAddr::V6(s6), IpAddr::V6(d6)) => {
            let (proto, upper) = match body {
                Body::EchoRequest { seq } => (PROTO_ICMPV6, build_icmpv6_echo(s6, d6, 128, *seq)),
                Body::EchoReply { seq } => (PROTO_ICMPV6, build_icmpv6_echo(s6, d6, 129, *seq)),
                Body::TimeExceeded => (PROTO_ICMPV6, build_icmpv6_time_exceeded(s6, d6)),
                Body::Udp { sport, dport, app } => {
                    let app_bytes = encode_app(app, src, dst);
                    (PROTO_UDP, build_udp(src, dst, *sport, *dport, &app_bytes)?)
                }
                Body::Tcp { sport, dport, app } => (PROTO_TCP, build_tcp(src, dst, *sport, *dport, app)?),
            };
            Ok((ETHERTYPE_IPV6, build_ipv6(s6, d6, ttl, proto, &upper)?))
        }
        _ => Err("IPv4 ve IPv6 adresleri aynı pakette karıştırılamaz".into()),
    }
}

fn build_icmpv4_echo(kind: u8, seq: u16) -> Vec<u8> {
    let mut buf = Vec::with_capacity(16);
    buf.push(kind);
    buf.push(0);
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&1u16.to_be_bytes());
    buf.extend_from_slice(&seq.to_be_bytes());
    buf.extend_from_slice(b"pigeon00");

    let mut c = Checksum::new();
    c.update(&buf);
    buf[2..4].copy_from_slice(&c.finish().to_be_bytes());
    buf
}

fn build_icmpv4_time_exceeded(orig_src: Ipv4Addr, router_ip: Ipv4Addr) -> Vec<u8> {
    // RFC 792 gereği özgün IPv4 başlığı ve 8 baytlık ICMP başlığı gömülür.
    let mut orig_icmp = [8, 0, 0, 0, 0, 1, 0, 1];
    let mut ic = Checksum::new();
    ic.update(&orig_icmp);
    orig_icmp[2..4].copy_from_slice(&ic.finish().to_be_bytes());
    let orig_ip = build_ipv4(orig_src, router_ip, 1, PROTO_ICMP, 0, &orig_icmp).unwrap_or_default();

    let mut buf = Vec::with_capacity(8 + orig_ip.len());
    buf.push(11);
    buf.push(0);
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&0u32.to_be_bytes());
    buf.extend_from_slice(&orig_ip);

    let mut c = Checksum::new();
    c.update(&buf);
    buf[2..4].copy_from_slice(&c.finish().to_be_bytes());
    buf
}

fn build_icmpv6_echo(src: Ipv6Addr, dst: Ipv6Addr, kind: u8, seq: u16) -> Vec<u8> {
    let mut buf = Vec::with_capacity(16);
    buf.push(kind);
    buf.push(0);
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&1u16.to_be_bytes());
    buf.extend_from_slice(&seq.to_be_bytes());
    buf.extend_from_slice(b"pigeon00");

    let csum = pseudo_checksum(IpAddr::V6(src), IpAddr::V6(dst), PROTO_ICMPV6, &buf);
    buf[2..4].copy_from_slice(&csum.to_be_bytes());
    buf
}

fn build_icmpv6_time_exceeded(src: Ipv6Addr, dst: Ipv6Addr) -> Vec<u8> {
    let mut orig_icmp = [128, 0, 0, 0, 0, 1, 0, 1];
    let ic = pseudo_checksum(IpAddr::V6(dst), IpAddr::V6(src), PROTO_ICMPV6, &orig_icmp);
    orig_icmp[2..4].copy_from_slice(&ic.to_be_bytes());
    let orig_ip = build_ipv6(dst, src, 1, PROTO_ICMPV6, &orig_icmp).unwrap_or_default();

    let mut buf = Vec::with_capacity(8 + orig_ip.len());
    buf.push(3);
    buf.push(0);
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&0u32.to_be_bytes());
    buf.extend_from_slice(&orig_ip);

    let csum = pseudo_checksum(IpAddr::V6(src), IpAddr::V6(dst), PROTO_ICMPV6, &buf);
    buf[2..4].copy_from_slice(&csum.to_be_bytes());
    buf
}

fn solicited_node_ip(target: Ipv6Addr) -> Ipv6Addr {
    // RFC 4861 gereği ND sorgusu hedefin son 24 bitiyle solicited-node adresine gider.
    let o = target.octets();
    Ipv6Addr::from([0xff, 0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0xff, o[13], o[14], o[15]])
}

fn build_nd_solicit(src: Ipv6Addr, dst: Ipv6Addr, target: Ipv6Addr, src_mac: [u8; 6]) -> Vec<u8> {
    let mut buf = Vec::with_capacity(32);
    buf.push(135);
    buf.push(0);
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&0u32.to_be_bytes());
    buf.extend_from_slice(&target.octets());
    // Kaynak bağlantı katmanı adresi seçeneği (Tip 1, Uzunluk 1 = 8 bayt).
    buf.push(1);
    buf.push(1);
    buf.extend_from_slice(&src_mac);

    let csum = pseudo_checksum(IpAddr::V6(src), IpAddr::V6(dst), PROTO_ICMPV6, &buf);
    buf[2..4].copy_from_slice(&csum.to_be_bytes());
    buf
}

fn build_nd_advert(src: Ipv6Addr, dst: Ipv6Addr, src_mac: [u8; 6]) -> Vec<u8> {
    let mut buf = Vec::with_capacity(32);
    buf.push(136);
    buf.push(0);
    buf.extend_from_slice(&0u16.to_be_bytes());
    // Solicited ve Override bayrakları açık.
    buf.extend_from_slice(&0x6000_0000u32.to_be_bytes());
    buf.extend_from_slice(&src.octets());
    // Hedef bağlantı katmanı adresi seçeneği (Tip 2, Uzunluk 1 = 8 bayt).
    buf.push(2);
    buf.push(1);
    buf.extend_from_slice(&src_mac);

    let csum = pseudo_checksum(IpAddr::V6(src), IpAddr::V6(dst), PROTO_ICMPV6, &buf);
    buf[2..4].copy_from_slice(&csum.to_be_bytes());
    buf
}

fn build_router_advert(src: Ipv6Addr, dst: Ipv6Addr, prefix: Ipv6Addr, prefix_len: u8, src_mac: [u8; 6]) -> Vec<u8> {
    let mut buf = Vec::with_capacity(56);
    buf.push(134);
    buf.push(0);
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.push(64);
    buf.push(0);
    buf.extend_from_slice(&1800u16.to_be_bytes());
    buf.extend_from_slice(&0u32.to_be_bytes());
    buf.extend_from_slice(&0u32.to_be_bytes());

    // Kaynak bağlantı katmanı adresi seçeneği.
    buf.push(1);
    buf.push(1);
    buf.extend_from_slice(&src_mac);

    // Önek bilgisi seçeneği (Tip 3, Uzunluk 4 = 32 bayt, L ve A bayrakları açık).
    buf.push(3);
    buf.push(4);
    buf.push(prefix_len.min(128));
    buf.push(0xc0);
    buf.extend_from_slice(&86400u32.to_be_bytes());
    buf.extend_from_slice(&14400u32.to_be_bytes());
    buf.extend_from_slice(&0u32.to_be_bytes());
    buf.extend_from_slice(&prefix.octets());

    let csum = pseudo_checksum(IpAddr::V6(src), IpAddr::V6(dst), PROTO_ICMPV6, &buf);
    buf[2..4].copy_from_slice(&csum.to_be_bytes());
    buf
}

fn build_udp(src: IpAddr, dst: IpAddr, sport: u16, dport: u16, payload: &[u8]) -> Result<Vec<u8>, String> {
    let len = 8usize.checked_add(payload.len()).ok_or_else(|| "UDP yükü çok büyük".to_string())?;
    let len_u16 = u16::try_from(len).map_err(|_| "UDP paketi 65535 baytı aşıyor".to_string())?;
    let mut buf = Vec::with_capacity(len);
    buf.extend_from_slice(&sport.to_be_bytes());
    buf.extend_from_slice(&dport.to_be_bytes());
    buf.extend_from_slice(&len_u16.to_be_bytes());
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(payload);

    // RFC 768 gereği sıfır çıkan UDP sağlama toplamı 0xffff olarak yazılır.
    let mut csum = pseudo_checksum(src, dst, PROTO_UDP, &buf);
    if csum == 0 {
        csum = 0xffff;
    }
    buf[6..8].copy_from_slice(&csum.to_be_bytes());
    Ok(buf)
}

fn build_tcp(src: IpAddr, dst: IpAddr, sport: u16, dport: u16, app: &App) -> Result<Vec<u8>, String> {
    let (flags, seq, ack, payload): (u8, u32, u32, Vec<u8>) = match app {
        App::Syn => (0x02, 1000, 0, Vec::new()),
        App::SynAck => (0x12, 2000, 1001, Vec::new()),
        App::Rst => (0x14, 0, 1001, Vec::new()),
        App::HttpGet { .. } | App::Hello { .. } => (0x18, 1001, 2001, encode_app(app, src, dst)),
        App::HttpOk | App::Ready { .. } => (0x18, 2001, 1001, encode_app(app, src, dst)),
        other => (0x18, 1001, 2001, encode_app(other, src, dst)),
    };

    let len = 20usize.checked_add(payload.len()).ok_or_else(|| "TCP yükü çok büyük".to_string())?;
    if len > u16::MAX as usize {
        return Err("TCP parçası çok büyük".into());
    }
    let mut buf = Vec::with_capacity(len);
    buf.extend_from_slice(&sport.to_be_bytes());
    buf.extend_from_slice(&dport.to_be_bytes());
    buf.extend_from_slice(&seq.to_be_bytes());
    buf.extend_from_slice(&ack.to_be_bytes());
    buf.push(0x50);
    buf.push(flags);
    buf.extend_from_slice(&65535u16.to_be_bytes());
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&payload);

    let csum = pseudo_checksum(src, dst, PROTO_TCP, &buf);
    buf[16..18].copy_from_slice(&csum.to_be_bytes());
    Ok(buf)
}

fn encode_app(app: &App, src: IpAddr, dst: IpAddr) -> Vec<u8> {
    match app {
        App::DnsQuery { name } => build_dns(name, None, false),
        App::DnsAnswer { name, ip } => build_dns(name, *ip, true),
        App::HttpGet { host } => {
            let safe = sanitize_header_value(host, 255, "localhost");
            format!("GET / HTTP/1.1\r\nHost: {safe}\r\nConnection: close\r\n\r\n").into_bytes()
        }
        App::HttpOk => b"HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\nOK\r\n".to_vec(),
        App::Hello { service } => match service {
            Service::Web => b"GET / HTTP/1.1\r\nHost: localhost\r\n\r\n".to_vec(),
            Service::Ftp => b"USER anonymous\r\n".to_vec(),
            Service::Mail => b"EHLO pigeon.local\r\n".to_vec(),
            Service::Ntp => build_ntp(false),
            Service::Tftp => build_tftp_rrq(),
        },
        App::Ready { service } => match service {
            Service::Web => b"HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\nOK\r\n".to_vec(),
            Service::Ftp => b"220 Pigeon FTP Ready\r\n".to_vec(),
            Service::Mail => b"220 pigeon.local ESMTP Ready\r\n".to_vec(),
            Service::Ntp => build_ntp(true),
            Service::Tftp => build_tftp_data(),
        },
        App::Sip { op, number, caller } => build_sip(*op, number, *caller, src, dst),
        App::Syn | App::SynAck | App::Rst => Vec::new(),
    }
}

fn sanitize_header_value(raw: &str, max_len: usize, fallback: &str) -> String {
    // Başlık enjeksiyonunu ve taşmayı önlemek için denetim karakterleri ayıklanıp uzunluk sınırlanır.
    let mut out = String::new();
    for ch in raw.chars() {
        if !ch.is_ascii() || ch.is_ascii_control() {
            continue;
        }
        if out.len() >= max_len {
            break;
        }
        out.push(ch);
    }
    if out.is_empty() {
        fallback.into()
    } else {
        out
    }
}

fn sanitize_sip_user(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.' | '+' | '*') {
            if out.len() >= 64 {
                break;
            }
            out.push(ch);
        }
    }
    if out.is_empty() {
        "0".into()
    } else {
        out
    }
}

fn encode_dns_name(name: &str) -> Vec<u8> {
    // RFC 1035 sınırları: her etiket en çok 63 bayt, kök sıfırı dahil toplam en çok 255 bayt.
    let mut out = Vec::new();
    for label in name.split('.') {
        if label.is_empty() {
            continue;
        }
        let bytes = label.as_bytes();
        let take = bytes.len().min(63);
        if out.len() + 1 + take > 254 {
            break;
        }
        out.push(take as u8);
        out.extend_from_slice(&bytes[..take]);
    }
    out.push(0);
    out
}

fn build_dns(name: &str, answer: Option<Ipv4Addr>, is_response: bool) -> Vec<u8> {
    let mut buf = Vec::with_capacity(64);
    buf.extend_from_slice(&0x1234u16.to_be_bytes());
    let flags: u16 = match (is_response, answer) {
        (false, _) => 0x0100,
        (true, Some(_)) => 0x8180,
        (true, None) => 0x8183,
    };
    let ancount: u16 = u16::from(is_response && answer.is_some());
    buf.extend_from_slice(&flags.to_be_bytes());
    buf.extend_from_slice(&1u16.to_be_bytes());
    buf.extend_from_slice(&ancount.to_be_bytes());
    buf.extend_from_slice(&0u16.to_be_bytes());
    buf.extend_from_slice(&0u16.to_be_bytes());

    let qname = encode_dns_name(name);
    buf.extend_from_slice(&qname);
    buf.extend_from_slice(&1u16.to_be_bytes());
    buf.extend_from_slice(&1u16.to_be_bytes());

    if let (true, Some(ip)) = (is_response, answer) {
        // 0xc00c sıkıştırma işaretçisi 12. bayttaki soru adına döner.
        buf.extend_from_slice(&0xc00cu16.to_be_bytes());
        buf.extend_from_slice(&1u16.to_be_bytes());
        buf.extend_from_slice(&1u16.to_be_bytes());
        buf.extend_from_slice(&300u32.to_be_bytes());
        buf.extend_from_slice(&4u16.to_be_bytes());
        buf.extend_from_slice(&ip.octets());
    }
    buf
}

fn build_ntp(server: bool) -> Vec<u8> {
    let mut buf = vec![0u8; 48];
    buf[0] = if server { 0x24 } else { 0x23 };
    buf[1] = if server { 2 } else { 0 };
    buf[2] = 6;
    buf[3] = 0xec;
    if server {
        // Sabit başlangıç zamanına karşılık gelen deterministik NTP saniyesi.
        let ntp_sec = BASE_SEC.wrapping_add(2_208_988_800);
        buf[40..44].copy_from_slice(&ntp_sec.to_be_bytes());
    }
    buf
}

fn build_tftp_rrq() -> Vec<u8> {
    let mut buf = Vec::with_capacity(20);
    buf.extend_from_slice(&1u16.to_be_bytes());
    buf.extend_from_slice(b"config.txt\0octet\0");
    buf
}

fn build_tftp_data() -> Vec<u8> {
    let mut buf = Vec::with_capacity(6);
    buf.extend_from_slice(&3u16.to_be_bytes());
    buf.extend_from_slice(&1u16.to_be_bytes());
    buf.extend_from_slice(b"OK");
    buf
}

fn format_sip_host(ip: IpAddr) -> String {
    match ip {
        IpAddr::V4(v4) => v4.to_string(),
        IpAddr::V6(v6) => format!("[{v6}]"),
    }
}

fn build_sip(op: SipOp, number: &str, caller: Option<IpAddr>, src: IpAddr, dst: IpAddr) -> Vec<u8> {
    let num = sanitize_sip_user(number);
    let src_h = format_sip_host(src);
    let dst_h = format_sip_host(dst);
    let caller_h = format_sip_host(caller.unwrap_or(src));

    let msg = match op {
        SipOp::Register => format!(
            "REGISTER sip:{dst_h} SIP/2.0\r\n\
             Via: SIP/2.0/UDP {src_h}:5060;branch=z9hG4bKpigeon\r\n\
             From: <sip:{num}@{dst_h}>;tag=pigeon\r\n\
             To: <sip:{num}@{dst_h}>\r\n\
             Call-ID: pigeon-reg@{src_h}\r\n\
             CSeq: 1 REGISTER\r\n\
             Contact: <sip:{num}@{src_h}:5060>\r\n\
             Content-Length: 0\r\n\r\n"
        ),
        SipOp::Registered => format!(
            "SIP/2.0 200 OK\r\n\
             Via: SIP/2.0/UDP {dst_h}:5060;branch=z9hG4bKpigeon\r\n\
             From: <sip:{num}@{src_h}>;tag=pigeon\r\n\
             To: <sip:{num}@{src_h}>;tag=srv\r\n\
             Call-ID: pigeon-reg@{dst_h}\r\n\
             CSeq: 1 REGISTER\r\n\
             Content-Length: 0\r\n\r\n"
        ),
        SipOp::Invite => format!(
            "INVITE sip:{num}@{dst_h} SIP/2.0\r\n\
             Via: SIP/2.0/UDP {src_h}:5060;branch=z9hG4bKpigeon\r\n\
             From: <sip:caller@{caller_h}>;tag=pigeon\r\n\
             To: <sip:{num}@{dst_h}>\r\n\
             Call-ID: pigeon-call@{caller_h}\r\n\
             CSeq: 1 INVITE\r\n\
             Content-Length: 0\r\n\r\n"
        ),
        SipOp::Ok => format!(
            "SIP/2.0 200 OK\r\n\
             Via: SIP/2.0/UDP {dst_h}:5060;branch=z9hG4bKpigeon\r\n\
             From: <sip:caller@{dst_h}>;tag=pigeon\r\n\
             To: <sip:{num}@{src_h}>;tag=callee\r\n\
             Call-ID: pigeon-call@{dst_h}\r\n\
             CSeq: 1 INVITE\r\n\
             Content-Length: 0\r\n\r\n"
        ),
        SipOp::NotFound => format!(
            "SIP/2.0 404 Not Found\r\n\
             Via: SIP/2.0/UDP {dst_h}:5060;branch=z9hG4bKpigeon\r\n\
             From: <sip:caller@{dst_h}>;tag=pigeon\r\n\
             To: <sip:{num}@{src_h}>;tag=srv\r\n\
             Call-ID: pigeon-call@{dst_h}\r\n\
             CSeq: 1 INVITE\r\n\
             Content-Length: 0\r\n\r\n"
        ),
    };
    msg.into_bytes()
}

#[allow(clippy::too_many_arguments)]
fn build_dhcp(
    op: DhcpOp,
    client: &str,
    frame_dst: &str,
    ip: Option<Ipv4Addr>,
    prefix: u8,
    gateway: Option<Ipv4Addr>,
    dns: Option<Ipv4Addr>,
    server: Option<Ipv4Addr>,
    relay: Option<Ipv4Addr>,
    ip_id: u16,
) -> Result<Vec<u8>, String> {
    let chaddr = parse_mac(client)?;
    let is_request = matches!(op, DhcpOp::Discover | DhcpOp::Request);

    let (src_ip, dst_ip, sport, dport) = if is_request {
        match relay {
            Some(r) => (r, server.unwrap_or(Ipv4Addr::BROADCAST), 67, 67),
            None => (Ipv4Addr::UNSPECIFIED, Ipv4Addr::BROADCAST, 68, 67),
        }
    } else {
        let s = server.unwrap_or(Ipv4Addr::UNSPECIFIED);
        match relay {
            Some(r) if frame_dst != client => (s, r, 67, 67),
            _ => (s, ip.unwrap_or(Ipv4Addr::BROADCAST), 67, 68),
        }
    };

    let mut bootp = vec![0u8; 236];
    bootp[0] = if is_request { 1 } else { 2 };
    bootp[1] = 1;
    bootp[2] = 6;
    bootp[3] = u8::from(relay.is_some());
    bootp[4..8].copy_from_slice(&0x5049_474eu32.to_be_bytes());
    if is_request && relay.is_none() {
        bootp[10..12].copy_from_slice(&0x8000u16.to_be_bytes());
    }
    if !is_request {
        if let Some(yi) = ip {
            bootp[16..20].copy_from_slice(&yi.octets());
        }
    }
    if let Some(si) = server {
        bootp[20..24].copy_from_slice(&si.octets());
    }
    if let Some(gi) = relay {
        bootp[24..28].copy_from_slice(&gi.octets());
    }
    bootp[28..34].copy_from_slice(&chaddr);

    // DHCP sihirli çerezi ve seçenekler.
    bootp.extend_from_slice(&[99, 130, 83, 99]);
    let msg_type = match op {
        DhcpOp::Discover => 1,
        DhcpOp::Offer => 2,
        DhcpOp::Request => 3,
        DhcpOp::Ack => 5,
    };
    bootp.extend_from_slice(&[53, 1, msg_type]);

    match op {
        DhcpOp::Discover => {}
        DhcpOp::Request => {
            if let Some(req) = ip {
                bootp.extend_from_slice(&[50, 4]);
                bootp.extend_from_slice(&req.octets());
            }
            if let Some(srv) = server {
                bootp.extend_from_slice(&[54, 4]);
                bootp.extend_from_slice(&srv.octets());
            }
        }
        DhcpOp::Offer | DhcpOp::Ack => {
            if let Some(srv) = server {
                bootp.extend_from_slice(&[54, 4]);
                bootp.extend_from_slice(&srv.octets());
            }
            bootp.extend_from_slice(&[51, 4]);
            bootp.extend_from_slice(&3600u32.to_be_bytes());
            if prefix > 0 && prefix <= 32 {
                let mask = u32::MAX << (32 - u32::from(prefix));
                bootp.extend_from_slice(&[1, 4]);
                bootp.extend_from_slice(&mask.to_be_bytes());
            }
            if let Some(gw) = gateway {
                bootp.extend_from_slice(&[3, 4]);
                bootp.extend_from_slice(&gw.octets());
            }
            if let Some(d) = dns {
                bootp.extend_from_slice(&[6, 4]);
                bootp.extend_from_slice(&d.octets());
            }
        }
    }
    bootp.push(255);

    let udp = build_udp(IpAddr::V4(src_ip), IpAddr::V4(dst_ip), sport, dport, &bootp)?;
    build_ipv4(src_ip, dst_ip, 64, PROTO_UDP, ip_id, &udp)
}

fn build_stp_bpdu(src_mac: [u8; 6], root: &str) -> Vec<u8> {
    let root_mac = parse_mac(root).unwrap_or_else(|_| mac_from_name(root));
    let mut buf = Vec::with_capacity(38);
    // IEEE 802.2 LLC başlığı (DSAP 0x42, SSAP 0x42, Control 0x03).
    buf.extend_from_slice(&[0x42, 0x42, 0x03]);
    // STP yapılandırma BPDU'su (35 bayt).
    buf.extend_from_slice(&0x0000u16.to_be_bytes());
    buf.push(0x00);
    buf.push(0x00);
    buf.push(0x00);
    buf.extend_from_slice(&0x8000u16.to_be_bytes());
    buf.extend_from_slice(&root_mac);
    buf.extend_from_slice(&0u32.to_be_bytes());
    buf.extend_from_slice(&0x8000u16.to_be_bytes());
    buf.extend_from_slice(&src_mac);
    buf.extend_from_slice(&0x8001u16.to_be_bytes());
    buf.extend_from_slice(&0x0000u16.to_be_bytes());
    buf.extend_from_slice(&0x1400u16.to_be_bytes());
    buf.extend_from_slice(&0x0200u16.to_be_bytes());
    buf.extend_from_slice(&0x0f00u16.to_be_bytes());
    buf
}

fn mac_from_name(name: &str) -> [u8; 6] {
    // Kök switch adı MAC tutmadığı için deterministik yerel MAC üretilir.
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in name.as_bytes() {
        hash ^= u64::from(*b);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    let bytes = hash.to_be_bytes();
    [0x02, bytes[3], bytes[4], bytes[5], bytes[6], bytes[7]]
}

fn ip_from_mac(mac: [u8; 6]) -> Ipv4Addr {
    // 0 ve 255 değerlerinden kaçınarak her cihaz ve port çiftine ayrı 169.254/16 adresi verilir.
    Ipv4Addr::new(169, 254, (mac[4] % 254) + 1, (mac[5] % 254) + 1)
}

fn build_route_update(proto: RouteProto, routes: usize, src_mac: [u8; 6], ip_id: u16) -> Result<Vec<u8>, String> {
    let src_ip = ip_from_mac(src_mac);
    match proto {
        RouteProto::Rip => {
            // RFC 2453 gereği bir RIPv2 paketinde en çok 25 rota girdisi bulunur.
            let count = routes.min(25);
            let mut rip = Vec::with_capacity(4 + count * 20);
            rip.push(2);
            rip.push(2);
            rip.extend_from_slice(&0u16.to_be_bytes());
            for i in 0..count {
                rip.extend_from_slice(&2u16.to_be_bytes());
                rip.extend_from_slice(&0u16.to_be_bytes());
                rip.extend_from_slice(&[10, 0, (i as u8) + 1, 0]);
                rip.extend_from_slice(&[255, 255, 255, 0]);
                rip.extend_from_slice(&[0, 0, 0, 0]);
                rip.extend_from_slice(&1u32.to_be_bytes());
            }
            let udp = build_udp(IpAddr::V4(src_ip), IpAddr::V4(RIP_MCAST), 520, 520, &rip)?;
            build_ipv4(src_ip, RIP_MCAST, 1, PROTO_UDP, ip_id, &udp)
        }
        RouteProto::Ospf => {
            let mut ospf = vec![0u8; 44];
            ospf[0] = 2;
            ospf[1] = 1;
            ospf[2..4].copy_from_slice(&44u16.to_be_bytes());
            ospf[4..8].copy_from_slice(&src_ip.octets());
            ospf[8..12].copy_from_slice(&[0, 0, 0, 0]);
            // Hello gövdesi: ağ maskesi, aralıklar, seçenekler ve öncelik.
            ospf[24..28].copy_from_slice(&[255, 255, 255, 0]);
            ospf[28..30].copy_from_slice(&10u16.to_be_bytes());
            ospf[30] = 0x02;
            ospf[31] = 1;
            ospf[32..36].copy_from_slice(&40u32.to_be_bytes());

            // RFC 2328 gereği 8 baytlık kimlik doğrulama alanı sağlama toplamına katılmaz.
            let mut c = Checksum::new();
            c.update(&ospf[..16]);
            c.update(&ospf[24..]);
            ospf[12..14].copy_from_slice(&c.finish().to_be_bytes());

            build_ipv4(src_ip, OSPF_MCAST, 1, PROTO_OSPF, ip_id, &ospf)
        }
    }
}

fn build_capwap(join: bool, src_mac: [u8; 6], dst_mac: [u8; 6], ip_id: u16) -> Result<Vec<u8>, String> {
    let src_ip = ip_from_mac(src_mac);
    let (dst_ip, sport, dport) = if join {
        (ip_from_mac(dst_mac), 5246, 50001)
    } else {
        (Ipv4Addr::BROADCAST, 50001, 5246)
    };

    let mut elem = Vec::new();
    if join {
        // AC Name ileti öğesi (Tip 4).
        elem.extend_from_slice(&4u16.to_be_bytes());
        elem.extend_from_slice(&3u16.to_be_bytes());
        elem.extend_from_slice(b"WLC");
    } else {
        // Discovery Type ileti öğesi (Tip 20, değer 0 = bilinmiyor).
        elem.extend_from_slice(&20u16.to_be_bytes());
        elem.extend_from_slice(&1u16.to_be_bytes());
        elem.push(0);
    }

    let mut capwap = Vec::with_capacity(16 + elem.len());
    // 8 baytlık CAPWAP genel başlığı (HLEN = 2, WBID = 1 IEEE 802.11).
    capwap.extend_from_slice(&[0x00, 0x10, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00]);
    // 8 baytlık CAPWAP denetim başlığı: Discovery Request (1) veya Discovery Response (2).
    let msg_type: u32 = if join { 2 } else { 1 };
    let msg_elem_len = (3 + elem.len()) as u16;
    capwap.extend_from_slice(&msg_type.to_be_bytes());
    capwap.push(0);
    capwap.extend_from_slice(&msg_elem_len.to_be_bytes());
    capwap.push(0);
    capwap.extend_from_slice(&elem);

    let udp = build_udp(IpAddr::V4(src_ip), IpAddr::V4(dst_ip), sport, dport, &capwap)?;
    build_ipv4(src_ip, dst_ip, 64, PROTO_UDP, ip_id, &udp)
}
