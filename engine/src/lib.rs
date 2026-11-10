//! Pigeon simülasyon motoru.
//!
//! Arayüzü hiç bilmez: topoloji + komut listesi alır, zaman damgalı olay günlüğü döndürür.
//! Animasyon, adım adım mod ve tablolar bu günlükten üretilir.
//! Simülasyon her seferinde baştan oynatılır (deterministik): önce açılış (STP + DHCP), sonra komutlar.

mod cli;
mod sim;

pub use cli::{complete, exec, Mode, Reply, Session};

use serde::{Deserialize, Serialize};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

pub const BROADCAST: &str = "ff:ff:ff:ff:ff:ff";
/// Döngülü ağda yayın fırtınası sonsuza gitmesin diye komut başına üst sınır.
pub const MAX_TRANSMITS: usize = 2_000;
pub const INITIAL_TTL: u8 = 64;
pub const MAX_HOPS: u8 = 8;
/// Konsol kablosu veri taşımaz; yalnızca yönetim bağlantısıdır.
pub const CONSOLE_CABLE: &str = "console";
/// Kablosuz bağlantı: iki uçta ağ adı ve şifre aynı olmalı.
pub const WIRELESS_CABLE: &str = "wireless";

#[derive(Deserialize, Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Pc,
    Laptop,
    Server,
    /// "İnternet": her IP adresine gelen ping'e cevap verir.
    Cloud,
    Router,
    Switch,
    /// Kablosuz erişim noktası: VLAN ve STP bilmeyen köprü.
    Ap,
    Hub,
    /// Kablo modem: koaksiyel hat ile ağ kablosu arasında köprü.
    Modem,
    /// Yalnızca kablosuz bağlanan uç cihazlar.
    Phone,
    Tablet,
    Printer,
    /// Mesh düğümü: ötekilere kabloyla ya da kablosuz bağlanabilen erişim noktası.
    Mesh,
    /// Powerline adaptörü: elektrik hattı ile ağ kablosu arasında köprü.
    Powerline,
    /// Tekrarlayıcı: iki portlu hub.
    Repeater,
    /// Köprü: iki portlu, VLAN bilmeyen switch.
    Bridge,
}

impl Kind {
    pub fn is_host(self) -> bool {
        !matches!(self, Kind::Switch | Kind::Ap | Kind::Hub | Kind::Modem | Kind::Mesh | Kind::Powerline | Kind::Repeater | Kind::Bridge)
    }
}

fn yes() -> bool {
    true
}
fn prefix24() -> u8 {
    24
}
fn vlan1() -> u16 {
    1
}
fn cost10() -> u32 {
    10
}
fn prefix64() -> u8 {
    64
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct Port {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ip: Option<Ipv4Addr>,
    #[serde(default = "prefix24")]
    pub prefix: u8,
    #[serde(default)]
    pub shutdown: bool,
    /// Access portun VLAN'ı (yalnızca switch).
    #[serde(default = "vlan1")]
    pub vlan: u16,
    #[serde(default)]
    pub trunk: bool,
    /// Alt arayüzler (yalnızca router): trunk hattında VLAN başına bir IP, VLAN'lar arası yönlendirme için.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub subs: Vec<SubIf>,
    /// IPv6 adresi (IPv4 ile yan yana çalışır).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ip6: Option<Ipv6Addr>,
    #[serde(default = "prefix64")]
    pub prefix6: u8,
    /// Yol maliyeti: router'da OSPF, switch'te STP kullanır; küçük olan yol tercih edilir.
    #[serde(default = "cost10")]
    pub cost: u32,
    /// Aynı porttaki ek IPv4 adresleri (yalnızca router; `ip address … secondary`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub secondary: Vec<Addr>,
}

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Addr {
    pub ip: Ipv4Addr,
    pub prefix: u8,
}

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
pub struct SubIf {
    pub vlan: u16,
    pub ip: Ipv4Addr,
    pub prefix: u8,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct Wifi {
    pub ssid: String,
    pub key: String,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct DnsRecord {
    pub name: String,
    pub ip: Ipv4Addr,
}

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Proto {
    Any,
    Icmp,
    Tcp,
    Udp,
}

/// Erişim listesi satırı; ilk eşleşen kural geçerlidir, liste doluysa eşleşmeyen paket reddedilir.
#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AclRule {
    pub permit: bool,
    pub proto: Proto,
    pub src: Ipv4Addr,
    pub src_prefix: u8,
    pub dst: Ipv4Addr,
    pub dst_prefix: u8,
    /// Hedef port (yalnızca tcp/udp).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub port: Option<u16>,
}

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Route {
    pub net: Ipv4Addr,
    pub prefix: u8,
    pub via: Ipv4Addr,
}

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Route6 {
    pub net: Ipv6Addr,
    pub prefix: u8,
    pub via: Ipv6Addr,
}

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
pub struct DhcpPool {
    pub start: Ipv4Addr,
    pub end: Ipv4Addr,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub kind: Kind,
    #[serde(default = "yes")]
    pub powered: bool,
    pub ports: Vec<Port>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gateway: Option<Ipv4Addr>,
    #[serde(default)]
    pub routes: Vec<Route>,
    /// Açılışta IP'sini DHCP ile alır (bağlı ilk port).
    #[serde(default)]
    pub dhcp_client: bool,
    /// Bu cihaz DHCP sunucusudur (router veya sunucu).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dhcp_pool: Option<DhcpPool>,
    /// Döngü koruması (yalnızca switch).
    #[serde(default = "yes")]
    pub stp: bool,
    /// Ad çözmek için sorulan DNS sunucusu.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dns: Option<Ipv4Addr>,
    /// Bu cihaz DNS sunucusudur ve bu kayıtları bilir.
    #[serde(default)]
    pub dns_records: Vec<DnsRecord>,
    /// Web sunucusu açık (TCP 80).
    #[serde(default)]
    pub web: bool,
    /// NAT: bu porttan çıkan paketlerin kaynak adresi portun adresiyle değiştirilir.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nat_outside: Option<String>,
    #[serde(default)]
    pub acl: Vec<AclRule>,
    /// Komşu router'larla rota paylaşır.
    #[serde(default)]
    pub rip: bool,
    /// OSPF ile rota paylaşır; yol, port maliyetlerinin toplamına göre seçilir.
    #[serde(default)]
    pub ospf: bool,
    #[serde(default)]
    pub ftp: bool,
    #[serde(default)]
    pub mail: bool,
    /// DHCP aktarma: bu router'a gelen adres istekleri bu sunucuya iletilir.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dhcp_relay: Option<Ipv4Addr>,
    /// Erişim listesinin uygulandığı giriş portları; boşsa bütün portlara uygulanır.
    #[serde(default)]
    pub acl_ports: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gateway6: Option<Ipv6Addr>,
    #[serde(default)]
    pub routes6: Vec<Route6>,
    /// IPv6 adresini router duyurusundan kendisi üretir (SLAAC).
    #[serde(default)]
    pub ip6_auto: bool,
    /// Kablosuz ağ adı ve şifresi; erişim noktası ile istemcide aynı olmalı.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wifi: Option<Wifi>,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub a: String,
    pub a_port: String,
    pub b: String,
    pub b_port: String,
    /// Kablo türü (cat6, fiber...). Motor yalnızca konsol kablosunu ayırt eder; uyumluluğu arayüz denetler.
    #[serde(default)]
    pub cable: String,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct Topology {
    pub devices: Vec<Device>,
    pub links: Vec<Link>,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Command {
    Ping { from: String, to: IpAddr },
    Trace { from: String, to: IpAddr },
    /// Ad çözme (nslookup).
    Dns { from: String, name: String },
    /// Bir servise bağlanma (web, FTP, e-posta); `host` ad ya da IP olabilir.
    Web {
        from: String,
        host: String,
        #[serde(default)]
        service: Service,
    },
}

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Service {
    #[default]
    Web,
    Ftp,
    Mail,
}

impl Service {
    pub fn port(self) -> u16 {
        match self {
            Service::Web => 80,
            Service::Ftp => 21,
            Service::Mail => 25,
        }
    }
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum RouteProto {
    Rip,
    Ospf,
}

/// IP paketinin taşıdığı yük: ICMP iletisi ya da UDP/TCP parçası.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Body {
    EchoRequest { seq: u16 },
    EchoReply { seq: u16 },
    TimeExceeded,
    Udp { sport: u16, dport: u16, app: App },
    Tcp { sport: u16, dport: u16, app: App },
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum App {
    DnsQuery { name: String },
    DnsAnswer { name: String, ip: Option<Ipv4Addr> },
    Syn,
    SynAck,
    /// Bağlantı reddedildi (o portta servis yok).
    Rst,
    HttpGet { host: String },
    HttpOk,
    /// FTP ya da e-posta oturumu açma isteği ve sunucunun "hazır" cevabı.
    Hello { service: Service },
    Ready { service: Service },
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum DhcpOp {
    Discover,
    Offer,
    Request,
    Ack,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Payload {
    ArpRequest { sender_ip: Ipv4Addr, target_ip: Ipv4Addr },
    ArpReply { sender_ip: Ipv4Addr, target_ip: Ipv4Addr },
    /// IPv4 ya da IPv6 paketi; adresin biçimi hangisi olduğunu söyler.
    Ip { src: IpAddr, dst: IpAddr, ttl: u8, body: Body },
    /// IPv6 komşu keşfi: ARP'nin karşılığı.
    NdSolicit { sender: Ipv6Addr, target: Ipv6Addr },
    NdAdvert { sender: Ipv6Addr, target: Ipv6Addr },
    /// Router'ın ağ önekini duyurması; istemciler adreslerini bundan üretir.
    RouterAdvert { prefix: Ipv6Addr, prefix_len: u8, router: Ipv6Addr },
    Dhcp { op: DhcpOp, client: String, ip: Option<Ipv4Addr>, prefix: u8, gateway: Option<Ipv4Addr>, dns: Option<Ipv4Addr>, server: Option<Ipv4Addr>, relay: Option<Ipv4Addr> },
    /// Switch'lerin döngü koruması için birbirine gönderdiği ileti.
    Bpdu { root: String },
    /// Router'ların bildiği ağları komşularına duyurduğu ileti.
    RouteUpdate { proto: RouteProto, routes: usize },
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Frame {
    pub src: String,
    pub dst: String,
    /// Trunk hattında taşınan VLAN etiketi.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vlan: Option<u16>,
    pub payload: Payload,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum DropReason {
    /// Hedef MAC ya da IP bu cihaz değil (yayılan çerçeveyi alan diğer cihazlar).
    NotForMe,
    /// Switch, çerçeveyi geldiği porta geri göndermez.
    SamePort,
    NoIp,
    /// Hedef ağa giden rota yok (PC'de: farklı ağ ama ağ geçidi tanımsız).
    NoRoute,
    TtlExpired,
    TransmitLimit,
    /// Kablo var ama uçlardan biri kapalı (port kapalı ya da cihaz kapalı).
    LinkDown,
    PoweredOff,
    /// Etiketli çerçeve access porta geldi.
    VlanMismatch,
    PoolEmpty,
    /// Erişim listesi paketi reddetti.
    AclDenied,
    /// İnternet, özel (10.x, 172.16.x, 192.168.x) kaynak adresli paketi kabul etmez; NAT gerekir.
    PrivateSource,
    NoDns,
    /// O portta dinleyen servis yok.
    PortClosed,
}

/// Her olay `t` anında olur; `transmit` kabloda t → t+1 arasında yol alır.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Event {
    pub t: u32,
    #[serde(flatten)]
    pub kind: Ev,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Ev {
    Transmit { link: usize, from: String, to: String, frame: Frame },
    MacLearned { device: String, mac: String, port: String, vlan: u16 },
    ArpCached { device: String, ip: IpAddr, mac: String },
    Forwarded { device: String, dst: IpAddr, ttl: u8 },
    Dropped { device: String, reason: DropReason },
    PingSucceeded { device: String, from: IpAddr },
    PingFailed { device: String, to: IpAddr },
    DhcpBound { device: String, ip: Ipv4Addr, prefix: u8, gateway: Option<Ipv4Addr>, dns: Option<Ipv4Addr> },
    RouteLearned { device: String, proto: RouteProto, net: Ipv4Addr, prefix: u8, via: Ipv4Addr, metric: u32 },
    NatTranslated { device: String, from: IpAddr, to: IpAddr },
    /// İstemci IPv6 adresini router duyurusundan üretti.
    Slaac { device: String, ip: Ipv6Addr, prefix: u8, gateway: Ipv6Addr },
    /// Ad çözme sonucu; `ip` yoksa ad bulunamadı ya da cevap gelmedi.
    DnsResolved { device: String, name: String, ip: Option<Ipv4Addr> },
    /// Web isteği sonucu.
    WebDone { device: String, host: String, service: Service, ok: bool },
    StpRoot { device: String },
    StpBlocked { device: String, port: String },
    /// Tracert adımı; `from` yoksa o adımda cevap gelmedi.
    TraceHop { device: String, hop: u8, from: Option<IpAddr> },
    TraceDone { device: String, reached: bool },
}

pub fn mac_of(device: usize, port: usize) -> String {
    format!("02:00:00:00:{device:02x}:{port:02x}")
}

pub(crate) fn network(ip: Ipv4Addr, prefix: u8) -> Ipv4Addr {
    let mask = if prefix == 0 { 0 } else { u32::MAX << (32 - prefix as u32) };
    Ipv4Addr::from(u32::from(ip) & mask)
}

pub(crate) fn in_net(ip: Ipv4Addr, net: Ipv4Addr, prefix: u8) -> bool {
    let mask = if prefix == 0 { 0 } else { u32::MAX << (32 - prefix as u32) };
    u32::from(ip) & mask == u32::from(net) & mask
}

pub(crate) fn network6(ip: Ipv6Addr, prefix: u8) -> Ipv6Addr {
    let mask = if prefix == 0 { 0 } else { u128::MAX << (128 - prefix.min(128) as u32) };
    Ipv6Addr::from(u128::from(ip) & mask)
}

/// İki adres aynı ailedense (IPv4 ya da IPv6) ve aynı ağdaysa doğru.
pub(crate) fn in_net_any(ip: IpAddr, net: IpAddr, prefix: u8) -> bool {
    match (ip, net) {
        (IpAddr::V4(a), IpAddr::V4(b)) => in_net(a, b, prefix),
        (IpAddr::V6(a), IpAddr::V6(b)) => network6(a, prefix) == network6(b, prefix),
        _ => false,
    }
}

pub(crate) fn v4(ip: IpAddr) -> Option<Ipv4Addr> {
    match ip {
        IpAddr::V4(a) => Some(a),
        IpAddr::V6(_) => None,
    }
}

/// Önce açılış (STP hesabı, DHCP), sonra komutlar sırayla; tablolar komutlar arasında korunur.
pub fn simulate(topo: &Topology, cmds: &[Command]) -> Result<Vec<Event>, String> {
    Ok(sim::replay(topo, cmds)?.events)
}
