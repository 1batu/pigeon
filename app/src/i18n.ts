import type { DropReason, Kind, Payload, SimEvent } from "./engine";
import type { ExerciseId } from "./exercises";

export type Lang = "tr" | "en";

type Strings = {
  kind: Record<Kind, string>;
  cable: Record<string, string>;
  add: string;
  moreDevices: string;
  lan: string;
  lanHint: string;
  lanEmpty: string;
  lanFailed: string;
  me: string;
  newFile: string;
  open: string;
  save: string;
  exercises: string;
  freePlay: string;
  from: string;
  to: string;
  ping: string;
  trace: string;
  reset: string;
  play: string;
  pause: string;
  prev: string;
  next: string;
  power: string;
  console: string;
  consoleHint: string;
  close: string;
  ports: string;
  free: string;
  on: string;
  ip: string;
  prefix: string;
  gateway: string;
  dhcpClient: string;
  dhcpPending: string;
  dhcpPool: string;
  poolStart: string;
  poolEnd: string;
  stp: string;
  vlan: string;
  trunk: string;
  routes: string;
  routesHint: string;
  macTable: string;
  arpTable: string;
  empty: string;
  noSelection: string;
  noEvents: string;
  frame: string;
  source: string;
  destination: string;
  check: string;
  solved: string;
  notYet: string;
  invalidFile: string;
  newerFile: string;
  undo: string;
  redo: string;
  smaller: string;
  larger: string;
  activity: string;
  activityHint: string;
  activityTitle: string;
  activityText: string;
  activityGoals: string;
  goalsHint: string;
  badGoal: (line: string) => string;
  apply: string;
  removeActivity: string;
  score: (passed: number, total: number) => string;
  secondary: string;
  svis: string;
  phoneNumber: string;
  callManager: string;
  phoneOk: string;
  phoneFail: string;
  telephony: string;
  call: string;
  callHint: string;
  svisHint: string;
  ipRouting: string;
  routedPort: string;
  ntpServer: string;
  tftpServer: string;
  lapJoined: (controller: string) => string;
  lapOrphan: string;
  deviceName: string;
  badName: string;
  room: string;
  drawRoom: string;
  drawRoomHint: string;
  password: string;
  passwordHint: string;
  locked: string;
  unlock: string;
  wrongPassword: string;
  tampered: string;
  collab: string;
  collabHint: string;
  collabHost: string;
  collabJoin: string;
  collabAddress: string;
  collabHosting: (addr: string, peers: number) => string;
  collabJoined: (addr: string) => string;
  collabStop: string;
  collabFailed: string;
  collabClosed: string;
  secondaryHint: string;
  web: string;
  dns: string;
  ssid: string;
  wifiKey: string;
  services: string;
  webServer: string;
  dnsRecords: string;
  dnsRecordsHint: string;
  routing: string;
  rip: string;
  subs: string;
  subsHint: string;
  natOutside: string;
  off: string;
  acl: string;
  aclHint: string;
  addModule: string;
  module: Record<string, string>;
  moduleHint: string;
  remove: string;
  pickPorts: string;
  ospf: string;
  ip6: string;
  gateway6: string;
  slaac: string;
  slaacPending: string;
  routes6: string;
  routes6Hint: string;
  cost: string;
  ftpServer: string;
  mailServer: string;
  dhcpRelay: string;
  aclBind: string;
  physical: string;
  logical: string;
  defaultRoom: string;
  addRoom: string;
  roomName: string;
  moveTo: string;
  emptyRoom: string;
  cablesBetween: (a: string, b: string, n: number) => string;
  connectTitle: string;
  cableType: string;
  portOn: (device: string) => string;
  noFreePort: string;
  connect: string;
  cancel: string;
  speed: (mbps: number) => string;
  payload: (p: Payload) => string;
  drop: Record<DropReason, string>;
  event: (e: SimEvent) => string;
  exercise: Record<ExerciseId, { title: string; task: string }>;
};

const SERVICE_TR = { web: "Web", ftp: "FTP", mail: "E-posta", ntp: "Saat (NTP)", tftp: "TFTP" };
const SERVICE_EN = { web: "Web", ftp: "FTP", mail: "Mail", ntp: "Time (NTP)", tftp: "TFTP" };

/** Paket üstündeki kısa etiket; dilden bağımsız. */
export const chip = (p: Payload) => {
  if (p.type === "dhcp") return "DHCP";
  if (p.type === "bpdu") return "STP";
  if (p.type === "capwap") return "CAPWAP";
  if (p.type === "routeUpdate") return p.proto.toUpperCase();
  if (p.type === "ndSolicit" || p.type === "ndAdvert") return "NDP";
  if (p.type === "routerAdvert") return "RA";
  if (p.type !== "ip") return "ARP";
  if (p.body.type !== "udp" && p.body.type !== "tcp") return "ICMP";
  const app = p.body.app;
  if (app.type === "sip") return "SIP";
  if (app.type === "hello" || app.type === "ready") return app.service === "mail" ? "MAIL" : app.service.toUpperCase();
  return app.type.startsWith("dns") ? "DNS" : app.type.startsWith("http") ? "HTTP" : "TCP";
};

const mbps = (n: number) => (n >= 1000 ? `${n / 1000} Gb/s` : `${n} Mb/s`);

const tr: Strings = {
  kind: { pc: "Bilgisayar", laptop: "Dizüstü", server: "Sunucu", cloud: "İnternet", router: "Router", switch: "Switch", ap: "Erişim noktası", hub: "Hub", modem: "Modem", phone: "Telefon", tablet: "Tablet", printer: "Yazıcı", mesh: "Mesh düğümü", powerline: "Powerline adaptörü", repeater: "Tekrarlayıcı", bridge: "Köprü", l3switch: "L3 switch", homerouter: "Kablosuz router", firewall: "Güvenlik duvarı", wlc: "Kablosuz denetleyici", lap: "Hafif erişim noktası", ipphone: "IP telefon" },
  cable: {
    coax: "Koaksiyel",
    cat5: "Cat5 bakır (100 Mb/s)",
    cat5e: "Cat5e bakır (1 Gb/s)",
    cat6: "Cat6 bakır (1 Gb/s)",
    cat6a: "Cat6a bakır (10 Gb/s)",
    crossover: "Çapraz bakır",
    fiberMulti: "Fiber, çok modlu",
    fiberSingle: "Fiber, tek modlu",
    serial: "Seri (WAN)",
    console: "Konsol kablosu",
    wireless: "Kablosuz",
    powerline: "Elektrik hattı (powerline)",
  },
  add: "Ekle",
  moreDevices: "Diğer cihazlar",
  lan: "Ağım",
  lanHint: "Bu bilgisayarın bağlı olduğu gerçek ağı tuvale çizer: modem, bu bilgisayar ve yakın zamanda görülen cihazlar. Ağ taranmaz; yalnızca modeme tek bir yoklama paketi gider. Gerçek kablolama bilinemediği için cihazlar switch'lere dizilir.",
  lanEmpty: "Ağda başka cihaz görünmüyor. Yalnızca bu bilgisayarın yakın zamanda konuştuğu cihazlar listelenir. macOS yerel ağ izni sorduysa izin verip yeniden deneyin.",
  lanFailed: "Ağ okunamadı. Bilgisayarın bir ağa bağlı olduğunu kontrol edin.",
  me: "Ben",
  newFile: "Yeni",
  open: "Aç",
  save: "Kaydet",
  exercises: "Alıştırmalar",
  freePlay: "Serbest çalışma",
  from: "Kaynak",
  to: "Hedef (IP ya da ad)",
  ping: "Ping",
  trace: "Tracert",
  reset: "Sıfırla",
  play: "Oynat",
  pause: "Duraklat",
  prev: "Geri",
  next: "İleri",
  power: "Güç",
  console: "Konsol",
  consoleHint: "Tab komutu tamamlar, ? komutları listeler, ↑ önceki komutu getirir.",
  close: "Kapat",
  ports: "Portlar",
  free: "boş",
  on: "Açık",
  ip: "IP adresi",
  prefix: "Ağ maskesi (/)",
  gateway: "Ağ geçidi",
  dhcpClient: "IP adresini otomatik al (DHCP)",
  dhcpPending: "DHCP'den adres alınamadı",
  dhcpPool: "DHCP havuzu",
  poolStart: "İlk adres",
  poolEnd: "Son adres",
  stp: "Döngü koruması (STP)",
  vlan: "VLAN",
  trunk: "Trunk",
  routes: "Statik rotalar",
  routesHint: "Her satıra bir rota yazın. Örnek: 10.0.2.0/24 via 10.0.1.2",
  macTable: "MAC tablosu",
  arpTable: "ARP ve komşu tablosu",
  empty: "Henüz kayıt yok",
  noSelection:
    "Ayarlarını görmek için bir cihaz seçin, konsolunu açmak için çift tıklayın. Kablo çekmek için bir cihazın ortasından diğerine sürükleyin. Seçili cihazı veya kabloyu silmek için Delete tuşuna basın.",
  noEvents: "Henüz simülasyon yok. Kaynak ve hedef seçip Ping'e basın.",
  frame: "Çerçeve",
  source: "Kaynak",
  destination: "Hedef",
  check: "Kontrol et",
  solved: "Çözüldü. Hedefe ulaşıldı.",
  notYet: "Henüz olmadı. Olay günlüğü paketin nerede takıldığını gösterir.",
  invalidFile: "Dosya açılamadı: geçerli bir Pigeon dosyası değil.",
  newerFile: "Bu dosya Pigeon'ın daha yeni bir sürümüyle kaydedilmiş. Açmak için uygulamayı güncelleyin.",
  undo: "Geri al",
  redo: "Yinele",
  smaller: "Yazıları küçült",
  larger: "Yazıları büyüt",
  activity: "Etkinlik",
  activityHint: "Öğrencinin çözeceği görevi yazın, sonra dosyayı kaydedin. Dosyayı açan öğrenci görevi görür ve kendini kontrol eder.",
  activityTitle: "Başlık",
  activityText: "Görev metni",
  activityGoals: "Hedefler (her satıra bir tane)",
  goalsHint: "Her hedef ayrı puanlanır. Biçim: cihaz adı, ping ya da web, hedef.",
  badGoal: (line) => `Bu satır anlaşılmadı: ${line}`,
  apply: "Uygula",
  removeActivity: "Etkinliği kaldır",
  score: (passed, total) => `${total} hedeften ${passed} tanesi tamam`,
  secondary: "Ek adresler (aynı portta ikinci ağ)",
  svis: "VLAN arayüzleri (cihazın o ağdaki adresi)",
  phoneNumber: "Numara",
  callManager: "Çağrı yöneticisi (adres)",
  phoneOk: "Çağrı yöneticisine kayıtlı; aranabilir.",
  phoneFail: "Kayıtlı değil. Telefonun adresi, numarası ve çağrı yöneticisinin adresi olmalı; yönetici açık ve ulaşılabilir olmalı.",
  telephony: "Çağrı yöneticisi açık (telefonlar buraya kaydolur)",
  call: "Ara",
  callHint: "Hedef alanına yazdığınız numarayı arar",
  svisHint: "VLAN numarası ve adres. Örnek: Vlan10 10.0.10.254/24",
  ipRouting: "VLAN'lar arasında yönlendir (ip routing)",
  routedPort: "Yönlendirilen port (kendi IP adresi olur)",
  ntpServer: "Saat sunucusu açık (NTP)",
  tftpServer: "TFTP sunucusu açık",
  lapJoined: (controller) => `${controller} denetleyicisine katıldı; ağ adı ve şifre oradan geliyor.`,
  lapOrphan: "Denetleyici bulunamadı: kablosuz yayın kapalı. Aynı ağda açık bir kablosuz denetleyici olmalı.",
  deviceName: "Cihaz adı (değiştirmek için tıklayın)",
  badName: "Bu ad kullanılamıyor: boş olmamalı, boşluk içermemeli ve başka bir cihazda bulunmamalı.",
  room: "Oda",
  drawRoom: "Oda çiz",
  drawRoomHint: "Tuvale bir oda çizer. Adından tutup taşıyın, köşelerinden boyutlandırın, adını çift tıklayıp değiştirin. İçine bıraktığınız cihaz o odaya yerleşir.",
  password: "Düzenleme parolası (isteğe bağlı)",
  passwordHint: "Boş bırakırsanız etkinlik parolasız olur",
  locked: "Bu etkinlik parolayla korunuyor. Değiştirmek için parolayı yazın.",
  unlock: "Kilidi aç",
  wrongPassword: "Parola yanlış.",
  tampered: "Uyarı: Bu etkinlik Pigeon dışında değiştirilmiş. Hedefler eğitmenin yazdığından farklı olabilir.",
  collab: "Birlikte",
  collabHint: "Aynı ağdaki bilgisayarlar tek bir tuvalde birlikte çalışır. Biri oturum açar, ötekiler adresini yazıp katılır.",
  collabHost: "Oturum aç",
  collabJoin: "Katıl",
  collabAddress: "Oturum adresi",
  collabHosting: (addr, peers) => `Oturum açık. Katılacaklara bu adresi verin: ${addr}. Bağlı bilgisayar: ${peers}`,
  collabJoined: (addr) => `${addr} adresindeki oturuma bağlısınız. Yaptığınız değişiklikler herkese gider.`,
  collabStop: "Oturumu kapat",
  collabFailed: "Bağlanılamadı. Adresi ve iki bilgisayarın aynı ağda olduğunu kontrol edin.",
  collabClosed: "Oturum kapandı.",
  secondaryHint: "Port adı ve adres. Örnek: Gi0/0 10.0.5.254/24",
  web: "Web",
  dns: "DNS sunucusu",
  ssid: "Kablosuz ağ adı",
  wifiKey: "Kablosuz şifresi",
  services: "Servisler",
  webServer: "Web sunucusu açık",
  dnsRecords: "DNS kayıtları",
  dnsRecordsHint: "Her satıra bir kayıt yazın. Örnek: okul.local 10.0.0.10",
  routing: "Yönlendirme",
  rip: "Komşu router'larla rota paylaş (RIP)",
  subs: "Alt arayüzler (VLAN'lar arası yönlendirme)",
  subsHint: "Port adı, nokta, VLAN numarası ve adres. Örnek: Gi0/0.10 10.0.10.254/24",
  natOutside: "NAT dış portu (İnternet'e bakan port)",
  off: "Kapalı",
  acl: "Erişim listesi",
  aclHint: "Örnek: deny icmp any any, sonra permit any any any. İlk uyan kural geçerlidir; liste doluysa hiçbir kurala uymayan paket reddedilir.",
  addModule: "Modül tak…",
  module: { copper: "Bakır ağ portu", fiber: "Fiber portu", serial: "Seri (WAN) portu", wireless: "Kablosuz kart" },
  moduleHint: "Modül takmak ya da port çıkarmak için önce cihazı kapatın.",
  remove: "Çıkar",
  pickPorts: "Her cihazın ön panelinde kablonun takılacağı porta tıklayın.",
  ospf: "Rota paylaş (OSPF, maliyete göre)",
  ip6: "IPv6 adresi",
  gateway6: "IPv6 ağ geçidi",
  slaac: "IPv6 adresini otomatik üret (SLAAC)",
  slaacPending: "Router duyurusu gelmedi, IPv6 adresi üretilemedi",
  routes6: "IPv6 statik rotalar",
  routes6Hint: "Her satıra bir rota yazın. Örnek: 2001:db8:2::/64 via 2001:db8:12::2",
  cost: "Maliyet",
  ftpServer: "FTP sunucusu açık",
  mailServer: "E-posta sunucusu açık",
  dhcpRelay: "DHCP isteklerini şu sunucuya aktar",
  aclBind: "Liste",
  physical: "Fiziksel",
  logical: "Mantıksal",
  defaultRoom: "Ana oda",
  addRoom: "Konum ekle",
  roomName: "Konum adı",
  moveTo: "Konum",
  emptyRoom: "Bu konumda cihaz yok.",
  cablesBetween: (a, b, n) => `${a} ↔ ${b}: ${n} kablo`,
  connectTitle: "Kabloyu bağlayın",
  cableType: "Kablo türü",
  portOn: (d) => `${d} üzerindeki port`,
  noFreePort: "Bu kablo türüne uygun boş port yok",
  connect: "Bağla",
  cancel: "Vazgeç",
  speed: mbps,
  payload: (p) =>
    p.type === "ndSolicit"
      ? `Komşu sorgusu (IPv6): ${p.target} kimde?`
      : p.type === "ndAdvert"
        ? `Komşu cevabı (IPv6): ${p.sender} bende`
        : p.type === "routerAdvert"
          ? `Router duyurusu: ağ öneki ${p.prefix}/${p.prefixLen}`
          : p.type === "arpRequest"
      ? `ARP sorgusu: ${p.targetIp} kimde?`
      : p.type === "arpReply"
        ? `ARP cevabı: ${p.senderIp} bende`
        : p.type === "capwap"
          ? p.join ? "Denetleyici erişim noktasını kabul etti" : "Erişim noktası denetleyici arıyor"
        : p.type === "bpdu"
          ? `STP duyurusu: kök ${p.root}`
          : p.type === "routeUpdate"
            ? `${p.proto.toUpperCase()} duyurusu: ${p.routes} ağ`
            : p.type === "dhcp"
          ? p.relay && p.op === "discover"
            ? `DHCP keşif (${p.relay} üzerinden aktarıldı)`
            : { discover: "DHCP keşif: adres veren var mı?", offer: `DHCP teklif: ${p.ip}`, request: `DHCP istek: ${p.ip}`, ack: `DHCP onay: ${p.ip}` }[p.op]
          : p.body.type === "udp" || p.body.type === "tcp"
            ? `${
                {
                  dnsQuery: "DNS sorgusu",
                  dnsAnswer: "DNS cevabı",
                  syn: "TCP bağlantı isteği (SYN)",
                  synAck: "TCP bağlantı kabulü (SYN-ACK)",
                  rst: "TCP bağlantı reddi (RST)",
                  httpGet: "HTTP sayfa isteği",
                  httpOk: "HTTP cevabı: 200 OK",
                  sip: p.body.app.type === "sip" ? { register: "Telefon kaydı", registered: "Kayıt onayı", invite: "Arama isteği", ok: "Arama kabul edildi", notFound: "Numara bulunamadı" }[p.body.app.op] + `: ${p.body.app.number}` : "",
                  hello: `${"service" in p.body.app ? SERVICE_TR[p.body.app.service] : ""} isteği`,
                  ready: `${"service" in p.body.app ? SERVICE_TR[p.body.app.service] : ""} sunucusu cevap verdi`,
                }[p.body.app.type]
              }${"name" in p.body.app ? `: ${p.body.app.name}${p.body.app.type === "dnsAnswer" ? ` = ${p.body.app.ip ?? "bulunamadı"}` : ""}` : ""} ${p.src} → ${p.dst}`
            : p.body.type === "timeExceeded"
              ? `TTL bitti bildirimi ${p.src} → ${p.dst}`
              : `${p.body.type === "echoRequest" ? "Ping isteği" : "Ping cevabı"} ${p.src} → ${p.dst}`,
  drop: {
    notForMe: "çerçeveyi kendisine gelmediği için yok saydı",
    samePort: "çerçeveyi geldiği porta geri göndermedi",
    noIp: "IP adresi olmadığı için işlem yapamadı",
    noRoute: "hedef ağa giden yolu bulamadı (ağ geçidi veya rota eksik)",
    ttlExpired: "paketi düşürdü: TTL bitti",
    transmitLimit: "Gönderim sınırına ulaşıldı: ağda döngü var, yayın paketleri sonsuza kadar dönüyor",
    linkDown: "gönderemedi: bağlantı kapalı (port ya da karşı cihaz kapalı)",
    poweredOff: "kapalı olduğu için işlem yapamadı",
    vlanMismatch: "etiketli çerçeveyi access portta kabul etmedi",
    poolEmpty: "adres veremedi: DHCP havuzu doldu",
    aclDenied: "paketi erişim listesi nedeniyle reddetti",
    privateSource: "özel adresli paketi kabul etmedi: İnternet'e çıkmak için router'da NAT gerekir",
    noDns: "adı çözemedi: DNS sunucusu ayarlı değil",
    portClosed: "paketi düşürdü: o portta dinleyen servis yok",
    firewall: "paketi içeri almadı: güvenlik duvarı dışarıdan başlatılan konuşmayı engeller",
  },
  event(e) {
    switch (e.type) {
      case "transmit":
        return `${e.from} → ${e.to}: ${this.payload(e.frame.payload)}${e.frame.vlan ? ` [VLAN ${e.frame.vlan}]` : ""}`;
      case "macLearned":
        return `${e.device}, ${e.mac} adresini ${e.port} portunda öğrendi${e.vlan !== 1 ? ` (VLAN ${e.vlan})` : ""}`;
      case "arpCached":
        return `${e.device} ${e.ip.includes(":") ? "komşu" : "ARP"} tablosuna yazdı: ${e.ip} → ${e.mac}`;
      case "forwarded":
        return `${e.device} paketi ${e.dst} adresine yönlendirdi (TTL ${e.ttl})`;
      case "dropped":
        return e.device ? `${e.device} ${this.drop[e.reason]}` : this.drop[e.reason];
      case "pingSucceeded":
        return `${e.device}, ${e.from} adresinden cevap aldı`;
      case "pingFailed":
        return `${e.device}, ${e.to} adresine ulaşamadı`;
      case "dhcpBound":
        return `${e.device} DHCP'den adres aldı: ${e.ip}/${e.prefix}${e.gateway ? `, ağ geçidi ${e.gateway}` : ""}`;
      case "routeLearned":
        return `${e.proto.toUpperCase()}: ${e.device}, ${e.net}/${e.prefix} ağını ${e.via} üzerinden öğrendi (${e.proto === "rip" ? `${e.metric} atlama` : `maliyet ${e.metric}`})`;
      case "slaac":
        return `${e.device} IPv6 adresini üretti: ${e.ip}/${e.prefix}, ağ geçidi ${e.gateway}`;
      case "natTranslated":
        return `NAT: ${e.device} adresi çevirdi: ${e.from} → ${e.to}`;
      case "dnsResolved":
        return e.ip ? `${e.device}: ${e.name} adresi ${e.ip}` : `${e.device}, ${e.name} adını çözemedi`;
      case "webDone":
        return e.ok ? `${e.device}, ${e.host} adresindeki ${e.service === "web" ? "sayfayı açtı" : `${SERVICE_TR[e.service]} sunucusundan cevap aldı`}` : `${e.device}, ${e.host} adresine bağlanamadı`;
      case "phoneRegistered":
        return e.ok ? `${e.device}, ${e.number} numarasıyla çağrı yöneticisine kaydoldu` : `${e.device} çağrı yöneticisine kaydolamadı`;
      case "callDone":
        return e.ok ? `${e.device}, ${e.number} numarasını aradı: bağlantı kuruldu` : `${e.device}, ${e.number} numarasını arayamadı`;
      case "apJoined":
        return e.controller ? `${e.device}, ${e.controller} denetleyicisine katıldı` : `${e.device} denetleyici bulamadı: kablosuz yayını kapalı`;
      case "stpRoot":
        return `STP: kök switch ${e.device}`;
      case "stpBlocked":
        return `STP: ${e.device} döngüyü önlemek için ${e.port} portunu kapattı`;
      case "traceHop":
        return `${e.device} tracert ${e.hop}. adım: ${e.from ?? "cevap yok"}`;
      case "traceDone":
        return e.reached ? `${e.device} tracert tamamlandı` : `${e.device} tracert hedefe ulaşamadı`;
    }
  },
  exercise: {
    firstPing: {
      title: "İlk ping",
      task: "PC1'den PC2'ye ping atın. İlk paketin neden ping değil de ARP sorgusu olduğunu ve switch'in MAC tablosunu nasıl doldurduğunu izleyin.",
    },
    wrongSubnet: { title: "Yanlış ağ", task: "PC1, 10.0.0.2 adresine ulaşamıyor. PC2'nin ayarlarını inceleyin ve sorunu düzeltin." },
    missingGateway: {
      title: "Kayıp ağ geçidi",
      task: "PC1 kendi ağındaki cihazlara ulaşıyor ama router'ın arkasındaki PC2'ye (10.0.1.2) ulaşamıyor. PC1'de eksik olan ayarı tamamlayın.",
    },
    switchLoop: {
      title: "Döngü",
      task: "İki switch arasında iki kablo var ve yayın paketleri sonsuza kadar dönüyor. Kablolardan birini sökün ya da switch'lerde döngü korumasını açın, sonra PC1'den PC2'ye ping atın.",
    },
    staticRoute: {
      title: "Statik rota",
      task: "PC1, iki router ötedeki PC2'ye (10.0.2.2) ulaşamıyor. R1, 10.0.2.0/24 ağına nasıl gideceğini bilmiyor. R1'e eksik rotayı ekleyin.",
    },
    dhcp: {
      title: "Adres dağıtımı",
      task: "PC1 ve LT1 adreslerini otomatik almak istiyor ama ağda adres dağıtan yok. SRV1'e bir DHCP havuzu tanımlayın (örneğin 10.0.0.100 ile 10.0.0.150 arası), sonra PC1'den sunucuya ping atın.",
    },
    vlan: {
      title: "Ayrı VLAN'lar",
      task: "PC1 ve PC2 aynı switch'e bağlı ama birbirini göremiyor. Switch'in portlarını inceleyin ve iki bilgisayarı aynı VLAN'a alın.",
    },
    nat: {
      title: "İnternet'e çıkış",
      task: "PC1 İnternet'teki 8.8.8.8 adresine ulaşamıyor: İnternet, özel adresli paketleri kabul etmez. R1'de NAT'ı açın ve dış portu seçin.",
    },
    web: {
      title: "Site açılmıyor",
      task: "SRV1 hem web hem DNS sunucusu ve okul.local adını biliyor. Ama PC1 sayfayı açamıyor, çünkü adı kime soracağını bilmiyor. PC1'in eksik ayarını tamamlayın.",
    },
    interVlan: {
      title: "VLAN'lar arası",
      task: "PC1 VLAN 10'da, PC2 VLAN 20'de. İkisini konuşturacak olan R1, yalnızca VLAN 10 için alt arayüze sahip. R1'e VLAN 20 için alt arayüz ekleyin (PC2'nin ağ geçidi 10.0.20.254).",
    },
    ipv6: {
      title: "IPv6 ağ geçidi",
      task: "Bu ağda yalnızca IPv6 var. PC1 kendi ağındaki router'a ulaşıyor ama öteki ağdaki PC2'ye (2001:db8:2::10) ulaşamıyor. PC1'in eksik IPv6 ayarını tamamlayın ya da adresini otomatik üretmesini sağlayın.",
    },
    portDown: {
      title: "Kapalı port",
      task: "PC1, router'ın arkasındaki PC2'ye ulaşamıyor. Router'ın portlarından biri kapatılmış. Panelden ya da konsoldan (enable, configure terminal, interface gi0/1, no shutdown) portu açın.",
    },
  },
};

const en: Strings = {
  kind: { pc: "Computer", laptop: "Laptop", server: "Server", cloud: "Internet", router: "Router", switch: "Switch", ap: "Access point", hub: "Hub", modem: "Modem", phone: "Phone", tablet: "Tablet", printer: "Printer", mesh: "Mesh node", powerline: "Powerline adapter", repeater: "Repeater", bridge: "Bridge", l3switch: "L3 switch", homerouter: "Wireless router", firewall: "Firewall", wlc: "Wireless controller", lap: "Lightweight AP", ipphone: "IP phone" },
  cable: {
    coax: "Coaxial",
    cat5: "Cat5 copper (100 Mb/s)",
    cat5e: "Cat5e copper (1 Gb/s)",
    cat6: "Cat6 copper (1 Gb/s)",
    cat6a: "Cat6a copper (10 Gb/s)",
    crossover: "Copper crossover",
    fiberMulti: "Fiber, multi-mode",
    fiberSingle: "Fiber, single-mode",
    serial: "Serial (WAN)",
    console: "Console cable",
    wireless: "Wireless",
    powerline: "Power line (powerline)",
  },
  add: "Add",
  moreDevices: "More devices",
  lan: "My network",
  lanHint: "Draws the real network this computer is on: the modem, this computer and recently seen devices. The network is not scanned; only one probe packet goes to the modem. Real cabling cannot be known, so devices are lined up on switches.",
  lanEmpty: "No other devices are visible. Only devices this computer talked to recently are listed. If macOS asked for local network access, allow it and try again.",
  lanFailed: "Could not read the network. Check that the computer is connected to one.",
  me: "Me",
  newFile: "New",
  open: "Open",
  save: "Save",
  exercises: "Exercises",
  freePlay: "Free play",
  from: "From",
  to: "Target (IP or name)",
  ping: "Ping",
  trace: "Tracert",
  reset: "Reset",
  play: "Play",
  pause: "Pause",
  prev: "Back",
  next: "Next",
  power: "Power",
  console: "Console",
  consoleHint: "Tab completes a command, ? lists commands, ↑ recalls the previous one.",
  close: "Close",
  ports: "Ports",
  free: "free",
  on: "On",
  ip: "IP address",
  prefix: "Prefix length (/)",
  gateway: "Gateway",
  dhcpClient: "Get an IP address automatically (DHCP)",
  dhcpPending: "No address received from DHCP",
  dhcpPool: "DHCP pool",
  poolStart: "First address",
  poolEnd: "Last address",
  stp: "Loop protection (STP)",
  vlan: "VLAN",
  trunk: "Trunk",
  routes: "Static routes",
  routesHint: "One route per line. Example: 10.0.2.0/24 via 10.0.1.2",
  macTable: "MAC table",
  arpTable: "ARP and neighbor table",
  empty: "No entries yet",
  noSelection:
    "Select a device to see its settings, double-click it to open its console. Drag from the center of one device to another to connect a cable. Press Delete to remove the selected device or cable.",
  noEvents: "No simulation yet. Pick a source and target, then press Ping.",
  frame: "Frame",
  source: "Source",
  destination: "Destination",
  check: "Check",
  solved: "Solved. The target was reached.",
  notYet: "Not yet. The event log shows where the packet got stuck.",
  invalidFile: "Could not open the file: it is not a valid Pigeon file.",
  newerFile: "This file was saved with a newer version of Pigeon. Update the app to open it.",
  undo: "Undo",
  redo: "Redo",
  smaller: "Smaller text",
  larger: "Larger text",
  activity: "Activity",
  activityHint: "Write the task the student will solve, then save the file. A student who opens it sees the task and checks their own work.",
  activityTitle: "Title",
  activityText: "Task text",
  activityGoals: "Goals (one per line)",
  goalsHint: "Each goal is scored separately. Format: device name, ping or web, target.",
  badGoal: (line) => `This line was not understood: ${line}`,
  apply: "Apply",
  removeActivity: "Remove activity",
  score: (passed, total) => `${passed} of ${total} goals done`,
  secondary: "Extra addresses (a second network on one port)",
  svis: "VLAN interfaces (the device's address in that network)",
  phoneNumber: "Number",
  callManager: "Call manager (address)",
  phoneOk: "Registered with the call manager; can be called.",
  phoneFail: "Not registered. The phone needs an address, a number and the call manager's address; the manager must be on and reachable.",
  telephony: "Call manager on (phones register here)",
  call: "Call",
  callHint: "Calls the number typed in the target field",
  svisHint: "VLAN number and address. Example: Vlan10 10.0.10.254/24",
  ipRouting: "Route between VLANs (ip routing)",
  routedPort: "Routed port (gets its own IP address)",
  ntpServer: "Time server on (NTP)",
  tftpServer: "TFTP server on",
  lapJoined: (controller) => `Joined controller ${controller}; the network name and key come from it.`,
  lapOrphan: "No controller found: wireless is off. A powered wireless controller must be on the same network.",
  deviceName: "Device name (click to change)",
  badName: "This name cannot be used: it must not be empty, contain spaces, or belong to another device.",
  room: "Room",
  drawRoom: "Draw room",
  drawRoomHint: "Draws a room on the canvas. Drag it by its name, resize from the corners, double-click the name to rename. A device dropped inside is placed in that room.",
  password: "Editing password (optional)",
  passwordHint: "Leave empty for an activity without a password",
  locked: "This activity is protected by a password. Enter it to make changes.",
  unlock: "Unlock",
  wrongPassword: "Wrong password.",
  tampered: "Warning: this activity was changed outside Pigeon. The goals may differ from what the instructor wrote.",
  collab: "Together",
  collabHint: "Computers on the same network work on one canvas together. One starts a session, the others enter its address to join.",
  collabHost: "Start a session",
  collabJoin: "Join",
  collabAddress: "Session address",
  collabHosting: (addr, peers) => `Session is open. Give this address to the others: ${addr}. Connected computers: ${peers}`,
  collabJoined: (addr) => `You are connected to the session at ${addr}. Your changes go to everyone.`,
  collabStop: "Close the session",
  collabFailed: "Could not connect. Check the address and that both computers are on the same network.",
  collabClosed: "The session was closed.",
  secondaryHint: "Port name and address. Example: Gi0/0 10.0.5.254/24",
  web: "Web",
  dns: "DNS server",
  ssid: "Wi-Fi network name",
  wifiKey: "Wi-Fi password",
  services: "Services",
  webServer: "Web server on",
  dnsRecords: "DNS records",
  dnsRecordsHint: "One record per line. Example: school.local 10.0.0.10",
  routing: "Routing",
  rip: "Share routes with neighbor routers (RIP)",
  subs: "Subinterfaces (routing between VLANs)",
  subsHint: "Port name, dot, VLAN number and address. Example: Gi0/0.10 10.0.10.254/24",
  natOutside: "NAT outside port (the one facing the Internet)",
  off: "Off",
  acl: "Access list",
  aclHint: "Example: deny icmp any any, then permit any any any. The first matching rule wins; if the list is not empty, a packet that matches no rule is denied.",
  addModule: "Insert a module…",
  module: { copper: "Copper network port", fiber: "Fiber port", serial: "Serial (WAN) port", wireless: "Wireless card" },
  moduleHint: "Power the device off to insert a module or remove a port.",
  remove: "Remove",
  pickPorts: "On each device's front panel, click the port the cable plugs into.",
  ospf: "Share routes (OSPF, by cost)",
  ip6: "IPv6 address",
  gateway6: "IPv6 gateway",
  slaac: "Generate the IPv6 address automatically (SLAAC)",
  slaacPending: "No router advertisement received, no IPv6 address",
  routes6: "IPv6 static routes",
  routes6Hint: "One route per line. Example: 2001:db8:2::/64 via 2001:db8:12::2",
  cost: "Cost",
  ftpServer: "FTP server on",
  mailServer: "Mail server on",
  dhcpRelay: "Relay DHCP requests to this server",
  aclBind: "List",
  physical: "Physical",
  logical: "Logical",
  defaultRoom: "Main room",
  addRoom: "Add location",
  roomName: "Location name",
  moveTo: "Location",
  emptyRoom: "No devices in this location.",
  cablesBetween: (a, b, n) => `${a} ↔ ${b}: ${n} cable${n === 1 ? "" : "s"}`,
  connectTitle: "Connect the cable",
  cableType: "Cable type",
  portOn: (d) => `Port on ${d}`,
  noFreePort: "No free port fits this cable type",
  connect: "Connect",
  cancel: "Cancel",
  speed: mbps,
  payload: (p) =>
    p.type === "ndSolicit"
      ? `Neighbor solicitation (IPv6): who has ${p.target}?`
      : p.type === "ndAdvert"
        ? `Neighbor advertisement (IPv6): ${p.sender} is here`
        : p.type === "routerAdvert"
          ? `Router advertisement: prefix ${p.prefix}/${p.prefixLen}`
          : p.type === "arpRequest"
      ? `ARP request: who has ${p.targetIp}?`
      : p.type === "arpReply"
        ? `ARP reply: ${p.senderIp} is here`
        : p.type === "capwap"
          ? p.join ? "Controller accepted the access point" : "Access point is looking for a controller"
        : p.type === "bpdu"
          ? `STP announcement: root ${p.root}`
          : p.type === "routeUpdate"
            ? `${p.proto.toUpperCase()} update: ${p.routes} network${p.routes === 1 ? "" : "s"}`
            : p.type === "dhcp"
          ? p.relay && p.op === "discover"
            ? `DHCP discover (relayed via ${p.relay})`
            : { discover: "DHCP discover: any server out there?", offer: `DHCP offer: ${p.ip}`, request: `DHCP request: ${p.ip}`, ack: `DHCP ack: ${p.ip}` }[p.op]
          : p.body.type === "udp" || p.body.type === "tcp"
            ? `${
                {
                  dnsQuery: "DNS query",
                  dnsAnswer: "DNS answer",
                  syn: "TCP connection request (SYN)",
                  synAck: "TCP connection accepted (SYN-ACK)",
                  rst: "TCP connection refused (RST)",
                  httpGet: "HTTP page request",
                  httpOk: "HTTP response: 200 OK",
                  sip: p.body.app.type === "sip" ? { register: "Phone registration", registered: "Registration confirmed", invite: "Call request", ok: "Call accepted", notFound: "Number not found" }[p.body.app.op] + `: ${p.body.app.number}` : "",
                  hello: `${"service" in p.body.app ? SERVICE_EN[p.body.app.service] : ""} request`,
                  ready: `${"service" in p.body.app ? SERVICE_EN[p.body.app.service] : ""} server answered`,
                }[p.body.app.type]
              }${"name" in p.body.app ? `: ${p.body.app.name}${p.body.app.type === "dnsAnswer" ? ` = ${p.body.app.ip ?? "not found"}` : ""}` : ""} ${p.src} → ${p.dst}`
            : p.body.type === "timeExceeded"
              ? `TTL exceeded notice ${p.src} → ${p.dst}`
              : `${p.body.type === "echoRequest" ? "Ping request" : "Ping reply"} ${p.src} → ${p.dst}`,
  drop: {
    notForMe: "ignored a frame that was not addressed to it",
    samePort: "did not send the frame back out the port it came from",
    noIp: "has no IP address",
    noRoute: "found no route to the target network (gateway or route missing)",
    ttlExpired: "dropped the packet: TTL expired",
    transmitLimit: "Transmit limit reached: the network has a loop and broadcast frames circle forever",
    linkDown: "could not send: the link is down (port or peer device is off)",
    poweredOff: "is powered off",
    vlanMismatch: "rejected a tagged frame on an access port",
    poolEmpty: "could not hand out an address: the DHCP pool is full",
    aclDenied: "denied the packet because of its access list",
    privateSource: "rejected a packet from a private address: reaching the Internet needs NAT on the router",
    noDns: "could not resolve the name: no DNS server is configured",
    portClosed: "dropped the packet: nothing listens on that port",
    firewall: "kept the packet out: the firewall blocks conversations started from outside",
  },
  event(e) {
    switch (e.type) {
      case "transmit":
        return `${e.from} → ${e.to}: ${this.payload(e.frame.payload)}${e.frame.vlan ? ` [VLAN ${e.frame.vlan}]` : ""}`;
      case "macLearned":
        return `${e.device} learned ${e.mac} on ${e.port}${e.vlan !== 1 ? ` (VLAN ${e.vlan})` : ""}`;
      case "arpCached":
        return `${e.device} cached ${e.ip} → ${e.mac}`;
      case "forwarded":
        return `${e.device} forwarded the packet toward ${e.dst} (TTL ${e.ttl})`;
      case "dropped":
        return e.device ? `${e.device} ${this.drop[e.reason]}` : this.drop[e.reason];
      case "pingSucceeded":
        return `${e.device} got a reply from ${e.from}`;
      case "pingFailed":
        return `${e.device} could not reach ${e.to}`;
      case "dhcpBound":
        return `${e.device} got an address from DHCP: ${e.ip}/${e.prefix}${e.gateway ? `, gateway ${e.gateway}` : ""}`;
      case "routeLearned":
        return `${e.proto.toUpperCase()}: ${e.device} learned ${e.net}/${e.prefix} via ${e.via} (${e.proto === "rip" ? `${e.metric} hop${e.metric === 1 ? "" : "s"}` : `cost ${e.metric}`})`;
      case "slaac":
        return `${e.device} generated its IPv6 address: ${e.ip}/${e.prefix}, gateway ${e.gateway}`;
      case "natTranslated":
        return `NAT: ${e.device} translated ${e.from} → ${e.to}`;
      case "dnsResolved":
        return e.ip ? `${e.device}: ${e.name} is at ${e.ip}` : `${e.device} could not resolve ${e.name}`;
      case "webDone":
        return e.ok ? `${e.device} ${e.service === "web" ? "opened" : `got an answer from the ${SERVICE_EN[e.service]} server at`} ${e.host}` : `${e.device} could not connect to ${e.host}`;
      case "phoneRegistered":
        return e.ok ? `${e.device} registered with the call manager as ${e.number}` : `${e.device} could not register with the call manager`;
      case "callDone":
        return e.ok ? `${e.device} called ${e.number}: connected` : `${e.device} could not call ${e.number}`;
      case "apJoined":
        return e.controller ? `${e.device} joined controller ${e.controller}` : `${e.device} found no controller: its wireless is off`;
      case "stpRoot":
        return `STP: root switch is ${e.device}`;
      case "stpBlocked":
        return `STP: ${e.device} blocked ${e.port} to prevent a loop`;
      case "traceHop":
        return `${e.device} tracert hop ${e.hop}: ${e.from ?? "no reply"}`;
      case "traceDone":
        return e.reached ? `${e.device} tracert complete` : `${e.device} tracert did not reach the target`;
    }
  },
  exercise: {
    firstPing: {
      title: "First ping",
      task: "Ping PC2 from PC1. Watch why the first packet is an ARP request rather than a ping, and how the switch fills its MAC table.",
    },
    wrongSubnet: { title: "Wrong network", task: "PC1 cannot reach 10.0.0.2. Inspect PC2's settings and fix the problem." },
    missingGateway: {
      title: "Missing gateway",
      task: "PC1 reaches devices on its own network but not PC2 (10.0.1.2) behind the router. Fill in the setting PC1 is missing.",
    },
    switchLoop: {
      title: "Loop",
      task: "Two cables connect the two switches, so broadcast frames circle forever. Remove one cable or turn on loop protection on the switches, then ping PC2 from PC1.",
    },
    staticRoute: {
      title: "Static route",
      task: "PC1 cannot reach PC2 (10.0.2.2) two routers away. R1 does not know how to get to 10.0.2.0/24. Add the missing route to R1.",
    },
    dhcp: {
      title: "Handing out addresses",
      task: "PC1 and LT1 want their addresses automatically, but nothing on the network hands them out. Give SRV1 a DHCP pool (for example 10.0.0.100 to 10.0.0.150), then ping the server from PC1.",
    },
    vlan: {
      title: "Separate VLANs",
      task: "PC1 and PC2 share a switch but cannot see each other. Inspect the switch ports and put both computers in the same VLAN.",
    },
    nat: {
      title: "Reaching the Internet",
      task: "PC1 cannot reach 8.8.8.8 on the Internet: the Internet rejects packets from private addresses. Turn on NAT on R1 and pick its outside port.",
    },
    web: {
      title: "The site will not open",
      task: "SRV1 is both the web and the DNS server and knows the name okul.local. PC1 still cannot open the page, because it does not know whom to ask for the name. Fill in the setting PC1 is missing.",
    },
    interVlan: {
      title: "Between VLANs",
      task: "PC1 is in VLAN 10 and PC2 in VLAN 20. R1, which should let them talk, only has a subinterface for VLAN 10. Add one for VLAN 20 (PC2's gateway is 10.0.20.254).",
    },
    ipv6: {
      title: "IPv6 gateway",
      task: "This network is IPv6 only. PC1 reaches the router on its own network but not PC2 (2001:db8:2::10) on the other one. Fill in PC1's missing IPv6 setting, or let it generate its address automatically.",
    },
    portDown: {
      title: "Port shut down",
      task: "PC1 cannot reach PC2 behind the router. One of the router's ports is shut down. Turn it on from the panel or the console (enable, configure terminal, interface gi0/1, no shutdown).",
    },
  },
};

export const strings: Record<Lang, Strings> = { tr, en };
export type S = Strings;
