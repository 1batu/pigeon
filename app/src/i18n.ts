import type { DropReason, Kind, Payload, SimEvent, Transmit } from "./engine";
import type { ExerciseId, PuzzleId } from "./exercises";

export type Lang = "tr" | "en";

export type Verb = "ping" | "trace" | "web" | "mail" | "call";
export type Tone = "" | "ok" | "bad";
/** Kaynağın adresi olmamasının sebebi. */
export type Why = "off" | "none" | "none4" | "none6" | "slaac" | "dhcpLink" | "dhcpNone" | "dhcpSilent" | "dhcpFull";
/** Adım cümlesinin bilmesi gerekenler: komut, kaynak, hedef cihazlarda var mı ve paketin çıktığı port. */
type Tell = { from: string; to: string; known: boolean; why: Why | null; relay: (id: string) => boolean; out: (e: Transmit) => string };

/** Paket katmanlarındaki alan adları ve tür değerleri. */
type LayerField = "name" | "address" | "status" | "message" | "number" | "flag" | "type" | "seq" | "client" | "server" | "relay" | "sender" | "target" | "senderIp" | "targetIp" | "prefix" | "root" | "networks";
type LayerValue =
  | "echoRequest" | "echoReply" | "timeExceeded" | "ndSolicit" | "ndAdvert" | "routerAdvert" | "capwapJoin" | "capwapDiscovery"
  | "discover" | "offer" | "request" | "ack" | "register" | "registered" | "invite" | "ok" | "notFound" | "hello" | "ready" | "httpOk";

/** Yeni cihazın adındaki kısaltma. İki dilde ayrılanlar yalnız yazıcı ve telefon. */
const SHORT = {
  pc: "PC", laptop: "LT", server: "SRV", cloud: "NET", router: "R", switch: "SW", ap: "AP", hub: "HUB", modem: "MDM",
  tablet: "TAB", mesh: "MESH", powerline: "PLC", repeater: "REP", bridge: "BR",
  l3switch: "MLS", homerouter: "WR", firewall: "FW", wlc: "WLC", lap: "LAP", ipphone: "IPT",
};

/** Cümleyi noktayla bitirir, soru işaretiyle bitene dokunmaz. */
const stop = (text: string) => (/[.?!]$/.test(text) ? text : `${text}.`);

type Strings = {
  shortName: Record<Kind, string>;
  fileName: string;
  /** Motordan ya da sistemden gelen ham hatanın kullanıcıya söylenen hâli. */
  failure: (raw: string) => string;
  layerField: Record<LayerField, string>;
  layerValue: Record<LayerValue, string>;
  settings: string;
  tables: string;
  addDevice: string;
  kindNote: Record<Kind, string>;
  emptyStage: string;
  ladderHide: string;
  shareSecret: string;
  shareWith: string;
  copyLink: string;
  run: string;
  again: string;
  done: string;
  sentence: (call: boolean) => string[];
  verb: Record<Verb, string>;
  verbNote: Record<Verb, string>;
  otherAddress: string;
  otherNumber: string;
  pickFrom: string;
  noHost: string;
  connected: (device: string, port: string) => string;
  freePort: string;
  plugIn: string;
  noPeer: string;
  unplug: string;
  pullCable: string;
  pickSecond: string;
  removeDevice: string;
  removeRoom: string;
  moveHint: string;
  watchBoot: string;
  fromBoot: string;
  wider: string;
  narrower: string;
  more: string;
  less: string;
  textSize: string;
  turnOn: string;
  turnOff: string;
  menu: string;
  portOpen: string;
  why: Record<Why, (device: string) => string>;
  noTarget: string;
  tell: (group: SimEvent[], ctx: Tell) => { text: string; tone: Tone };
  kind: Record<Kind, string>;
  cable: Record<string, string>;
  labs: string;
  labsHint: string;
  writeActivity: string;
  editActivity: string;
  help: string;
  helpLines: string[];
  shelfGroups: Record<"end" | "switching" | "routing" | "wireless", string>;
  ladder: string;
  time: string;
  playSpeed: string;
  fit: string;
  unnamed: string;
  networkName: string;
  share: string;
  shareHint: string;
  linkCopied: string;
  linkManual: string;
  linkLong: string;
  badLink: string;
  linkTitle: string;
  linkText: (name: string, devices: number) => string;
  linkWarning: string;
  linkOpen: string;
  linkSaveOpen: string;
  linkKeep: string;
  resizeTrace: string;
  task: string;
  lan: string;
  lanHint: string;
  lanEmpty: string;
  lanFailed: string;
  me: string;
  newFile: string;
  open: string;
  save: string;
  freePlay: string;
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
  cableType: string;
  cableShort: (cable: string) => string;
  linkSpeed: string;
  port: string;
  noPort: (media?: string) => string;
  /** "cable" parçasının yerine kablo türü düğmesi gelir. */
  pulling: (device: string, port: string, air: boolean) => string[];
  connect: string;
  cancel: string;
  speed: (mbps: number) => string;
  payload: (p: Payload) => string;
  drop: Record<DropReason, string>;
  event: (e: SimEvent) => string;
  exercise: Record<ExerciseId, { title: string; task: string }>;
  stories: string;
  storiesHint: string;
  storyGroup: Record<"home" | "internet" | "work" | "security", string>;
  stepOf: (n: number, of: number) => string;
  tryIt: string;
  tinker: string;
  nextStory: (title: string) => string;
  watchAgain: string;
  leaveStory: string;
  storyCopied: string;
  noStory: string;
  tinkering: string;
  storySource: string;
  simplified: string;
  puzzles: string;
  puzzlesHint: string;
  puzzleMenu: string;
  hard: string;
  hardHint: string;
  reference: (n: number) => string;
  best: (n: number) => string;
  /** Kontrolün hedef satırı. `off`: bu cihaz kapalıyken. */
  goal: (from: string, verb: string, to: string, not: boolean, off?: string) => string;
  writePuzzle: string;
  editPuzzle: string;
  puzzleHint: string;
  puzzleStory: string;
  puzzleLink: string;
  removePuzzle: string;
  puzzleWorks: string;
  puzzleCopied: string;
  start: string;
  saveAndStart: string;
  shareResult: string;
  resultCard: string;
  resultCopied: string;
  embed: string;
  embedHint: string;
  copyCode: string;
  codeCopied: string;
  openInPigeon: string;
  github: string;
  moves: (n: number) => string;
  atLeast: (n: number) => string;
  fixed: (n: number) => string;
  repaired: (n: number, ms: number) => string;
  brag: (n: number) => string;
  wireshark: string;
  whichCable: string;
  packets: (n: number) => string;
  download: string;
  puzzle: Record<PuzzleId, { title: string; text: string }>;
};

const SERVICE_TR = { web: "Web", ftp: "FTP", mail: "E-posta", ntp: "Saat (NTP)", tftp: "TFTP" };
const SERVICE_EN = { web: "Web", ftp: "FTP", mail: "Mail", ntp: "Time (NTP)", tftp: "TFTP" };

/** Paket üstündeki kısa etiket, dilden bağımsız. */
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

/** Süre: saatleri de dakika olarak yazar. */
const clock = (ms: number, min: string, sec: string) => {
  const all = Math.max(1, Math.round(ms / 1000));
  return `${all >= 60 ? `${Math.floor(all / 60)} ${min} ` : ""}${all % 60} ${sec}`;
};

/** Kablo adının cümlede geçen kısa hâli: "Cat6 bakır (1 Gb/s)" yerine "Cat6". */
const short = (name: string) => name.replace(/ (?:bakır |copper )?\(.*/, "");
const tr: Strings = {
  shortName: { ...SHORT, phone: "TEL", printer: "YZC" },
  fileName: "ag",
  failure(raw) {
    const [, what, device] = raw.match(/^invalid (prefix|vlan) on (.+)$/) ?? [];
    if (what === "prefix" || /expected u8\b/.test(raw)) return `${device ? `${device}: ağ` : "Ağ"} öneki geçersiz. IPv4 için en çok 32, IPv6 için en çok 128 yazın.`;
    if (what === "vlan") return `${device}: VLAN numarası geçersiz. 1 ile 4094 arasında bir sayı yazın.`;
    return `İşlem tamamlanamadı. Ayrıntı: ${raw}`;
  },
  layerField: {
    name: "Ad", address: "Adres", status: "Durum", message: "İleti", number: "Numara", flag: "Bayrak (flag)", type: "Tür", seq: "Sıra no (sequence)",
    client: "İstemci (client)", server: "Sunucu (server)", relay: "Aktaran (relay)", sender: "Gönderen (sender)", target: "Aranan (target)",
    senderIp: "Gönderen IP (sender IP)", targetIp: "Aranan IP (target IP)", prefix: "Önek (prefix)", root: "Kök (root)", networks: "Ağ sayısı",
  },
  layerValue: {
    echoRequest: "Yankı isteği (echo request)", echoReply: "Yankı cevabı (echo reply)", timeExceeded: "Süre aşıldı (time exceeded)",
    ndSolicit: "Komşu sorgusu (neighbor solicitation)", ndAdvert: "Komşu cevabı (neighbor advertisement)", routerAdvert: "Router duyurusu (router advertisement)",
    capwapJoin: "Katılma cevabı (join response)", capwapDiscovery: "Denetleyici arama (discovery request)",
    discover: "Keşif (discover)", offer: "Teklif (offer)", request: "İstek (request)", ack: "Onay (acknowledgment)",
    register: "Kayıt isteği (REGISTER)", registered: "Kayıt onayı (200 OK)", invite: "Arama isteği (INVITE)", ok: "Arama kabulü (200 OK)", notFound: "Numara bulunamadı (404 Not Found)",
    hello: "İstek (request)", ready: "Hazır (ready)", httpOk: "Başarılı (200 OK)",
  },
  settings: "Ayarlar",
  tables: "Tablolar",
  addDevice: "Cihaz ekle",
  kindNote: {
    pc: "Ağın kullanıcısı, bir adresi olur", laptop: "Kabloyla ya da kablosuz bağlanır", server: "Sayfa, ad ve dosya sunar", printer: "Ağdaki herkes yazdırır", phone: "Kablosuz bağlanır", tablet: "Kablosuz bağlanır", ipphone: "Ağ üzerinden arama yapar",
    switch: "Aynı ağdaki cihazları bağlar", l3switch: "Bağlar, ağlar arası yol bulur", hub: "Geleni bütün portlara yollar", bridge: "İki ağ parçasını birleştirir", repeater: "Sinyali güçlendirip uzatır",
    router: "Ağları birbirine bağlar", firewall: "Trafiği kurala göre süzer", modem: "Hattı ağa çevirir", cloud: "Dışarıdaki ağ",
    homerouter: "Evdeki ağın tamamı tek kutuda", ap: "Kablosuz yayın yapar", lap: "Denetleyiciden yönetilir", wlc: "Erişim noktalarını yönetir", mesh: "Kablosuz ağı eve yayar", powerline: "Ağı elektrik hattından taşır",
  },
  emptyStage: "Sahne boş. Cihaz ekleyerek başlayın.",
  ladderHide: "Adımları gizle",
  shareSecret: "Bu ağda kablosuz şifresi var. Şifreler linke yazılmaz, linki açan kendisi girer.",
  shareWith: "Şifreleri de ekle",
  copyLink: "Linki kopyala",
  run: "Çalıştır",
  again: "Yeniden çalıştır",
  done: "Bitir",
  sentence: (call) => ["from", " cihazından ", "to", call ? " numarasına " : " adresine ", "verb"],
  verb: { ping: "ping", trace: "yol izleme", web: "web isteği", mail: "e-posta isteği", call: "arama" },
  verbNote: { ping: "Ulaşılıyor mu", trace: "Hangi yoldan gidiyor", web: "Sayfa açılıyor mu", mail: "Posta sunucusu cevap veriyor mu", call: "Telefon çalıyor mu" },
  otherAddress: "Başka bir adres ya da ad yazın",
  otherNumber: "Başka bir numara yazın",
  pickFrom: "cihaz seçin",
  noHost: "Ping atmak için ağa bir bilgisayar ekleyin.",
  connected: (device, port) => `${device} cihazının ${port} portuna bağlı`,
  freePort: "Boş port",
  plugIn: "Kablo tak",
  noPeer: "Bu kablonun takılacağı boş port başka hiçbir cihazda yok. Cihaz ekle'den yeni bir cihaz ekleyin, kablo ona bağlanır.",
  unplug: "Kabloyu çıkar",
  pullCable: "Kablo çek",
  pickSecond: "Kablonun gideceği cihaza dokunun. Vazgeçmek için boş yere dokunun.",
  removeDevice: "Sil",
  removeRoom: "Odayı sil",
  moveHint: "Ok tuşlarıyla taşınır, Delete ile silinir",
  watchBoot: "Açılışı izle",
  fromBoot: "Açılıştan başlayarak göster",
  wider: "Genişlet",
  narrower: "Daralt",
  more: "Tamamı",
  less: "Kısalt",
  textSize: "Yazı boyutu",
  turnOn: "Aç",
  turnOff: "Kapat",
  menu: "Ağ menüsü",
  portOpen: "Port açık",
  why: {
    off: (d) => `${d} kapalı.`,
    none: (d) => `${d} cihazının IP adresi yok.`,
    none4: (d) => `${d} cihazının IPv4 adresi yok.`,
    none6: (d) => `${d} cihazının IPv6 adresi yok.`,
    slaac: (d) => `${d} IPv6 adresi üretemedi, router duyurusu gelmedi.`,
    dhcpLink: (d) => `${d} adres alamadı, ağa bağlı değil.`,
    dhcpNone: (d) => `${d} adres alamadı, ağda DHCP sunucusu yok.`,
    dhcpSilent: (d) => `${d} adres alamadı, DHCP sunucusundan cevap gelmedi.`,
    dhcpFull: (d) => `${d} adres alamadı, DHCP havuzu doldu.`,
  },
  noTarget: "Ağda adresi olan başka cihaz yok. Hedefi elle yazabilirsiniz.",
  tell(group, { from, to, known, why, relay, out }) {
    const end = group.find((e) => ["pingSucceeded", "pingFailed", "traceDone", "webDone", "callDone"].includes(e.type));
    const failed = !!end && (end.type === "pingFailed" || ("reached" in end && !end.reached) || ("ok" in end && !end.ok));
    if (failed && why) return { text: this.why[why](from), tone: "bad" };
    if (end?.type === "pingFailed" && !known) return { text: `${from} cevap alamadı, ${to} adresinde cihaz yok.`, tone: "bad" };
    if (end) return { text: stop(this.event(end)), tone: failed ? "bad" : "ok" };
    const sent = group.filter((e) => e.type === "transmit");
    const t = sent[0];
    if (!t) return { text: stop(this.event(group.find((e) => !(e.type === "dropped" && e.reason === "notForMe")) ?? group[0])), tone: group.some((e) => e.type === "dropped" && e.reason !== "notForMe" && e.reason !== "samePort") ? "bad" : "" };
    const f = t.frame.payload;
    const [what, own] =
      f.type === "arpRequest" ? ["soruyu", `${t.from} soruyor: ${f.targetIp} kimde?`]
      : f.type === "arpReply" ? ["cevabı", `${t.from} cevaplıyor: ${f.senderIp} bende.`]
      : f.type === "ip" && f.body.type === "echoRequest" ? ["isteği", `${t.from} ping isteğini gönderiyor.`]
      : f.type === "ip" && f.body.type === "echoReply" ? ["cevabı", `${t.from} ping cevabını gönderiyor.`]
      : ["paketi", stop(`${t.from}: ${this.payload(f)}`)];
    if (!relay(t.from)) return { text: own, tone: "" };
    return { text: sent.filter((e) => e.from === t.from).length > 1 ? `${t.from} ${what} diğer bütün portlara iletiyor.` : `${t.from} ${what} yalnız ${out(t)} portuna iletiyor.`, tone: "" };
  },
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
  labs: "Laboratuvarlar",
  labsHint: "Her biri bozuk ya da eksik bir ağ. Sorunu bulup düzeltin, sonra kontrol edin.",
  writeActivity: "Etkinlik hazırla",
  editActivity: "Etkinliği düzenle",
  help: "Yardım",
  helpLines: [
    "Cihaz ekle'ye dokunun, bir cihaz seçin ya da sahneye sürükleyin.",
    "Kablo çekmek için cihazı açıp boş bir porta tıklayın, sonra öteki cihaza tıklayın. Ya da cihazın yanında beliren yuvarlak ucu sürükleyin. Kabloya tıklayınca türü görünür ve değişir.",
    "Ayarlar için cihaza tıklayın, konsol için çift tıklayın. Sağ tık bütün işlemleri açar.",
    "Cihazı tutup taşıyın. Boş yeri sürükleyince sahne kayar, iki parmakla ya da Cmd / Ctrl ile teker çevirince yakınlaşır.",
    "Klavye: Tab ile cihaz seçin, ok tuşlarıyla taşıyın, Enter ile açın, Delete ile silin. + ve - yakınlaştırır, 0 bütün ağı gösterir.",
    "Cmd / Ctrl + Z geri alır, Shift ile yineler.",
    "Çalıştırdıktan sonra Bütün adımlar'ı açın. Bir satıra dokununca paketin katmanları görünür.",
    "Oynatma hızı için oynat düğmesine uzun basın ya da sağ tıklayın.",
    "Bulmacada hamle, ağı değiştiren her işlemdir (ayar, kablo, güç, cihaz ekleme ya da silme, konsoldan yapılandırma); taşımak, bakmak ve ping atmak sayılmaz, geri almak hamleyi geri vermez.",
  ],
  shelfGroups: { end: "Uç cihazlar", switching: "Anahtarlama", routing: "Yönlendirme", wireless: "Kablosuz ve ev" },
  ladder: "Bütün adımlar",
  time: "Adım",
  playSpeed: "Hız",
  fit: "Bütün ağı göster",
  unnamed: "Adsız ağ",
  networkName: "Ağın adı",
  share: "Paylaş",
  shareHint: "Ağın tamamını içeren bir link kopyalar",
  linkCopied: "Link kopyalandı. Ağın tamamı linkin içinde, bir sunucuya yüklenmedi.",
  linkManual: "Tarayıcı panoya yazmaya izin vermedi. Linki buradan kopyalayın.",
  linkLong: "Bu ağ büyük olduğu için link uzun, bazı mesaj uygulamaları keser. Kesilirse dosyayı kaydedip gönderin.",
  badLink: "Linkteki ağ açılamadı. Link eksik kopyalanmış ya da bozulmuş olabilir, gönderenden yeniden isteyin.",
  linkTitle: "Linkteki ağ açılsın mı?",
  linkText: (name, devices) => `Linkte "${name}" var, ${devices} cihazlı.`,
  linkWarning: "Açarsanız şu anki ağınızın yerine geçer.",
  linkOpen: "Linktekini aç",
  linkSaveOpen: "Ağımı kaydet ve aç",
  linkKeep: "Kendi ağımda kal",
  resizeTrace: "Adım listesinin yüksekliği",
  task: "Görev",
  lan: "Ağım",
  lanHint: "Bu bilgisayarın bağlı olduğu gerçek ağı sahneye çizer: modem, bu bilgisayar ve yakın zamanda görülen cihazlar. Ağ taranmaz; yalnızca modeme tek bir yoklama paketi gider. Gerçek kablolama bilinemediği için cihazlar switch'lere dizilir.",
  lanEmpty: "Ağda başka cihaz görünmüyor. Yalnızca bu bilgisayarın yakın zamanda konuştuğu cihazlar listelenir. macOS yerel ağ izni sorduysa izin verip yeniden deneyin.",
  lanFailed: "Ağ okunamadı. Bilgisayarın bir ağa bağlı olduğunu kontrol edin.",
  me: "Ben",
  newFile: "Yeni",
  open: "Aç",
  save: "Kaydet",
  freePlay: "Serbest çalışma",
  play: "Oynat",
  pause: "Duraklat",
  prev: "Önceki adım",
  next: "Sonraki adım",
  power: "Güç",
  console: "Konsol",
  consoleHint: "Tab komutu tamamlar, ? komutları listeler, ↑ önceki komutu getirir.",
  close: "Kapat",
  ports: "Portlar",
  free: "boş",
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
  empty: "Henüz kayıt yok. Bir ping çalıştırınca burası dolar.",
  source: "Kaynak",
  destination: "Hedef",
  check: "Kontrol et",
  solved: "Çözüldü. Hedefe ulaşıldı.",
  notYet: "Henüz olmadı. Bütün adımlar, paketin nerede takıldığını gösterir.",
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
  goalsHint: "Her hedef ayrı puanlanır. Biçim: cihaz adı, ping ya da web, hedef. Ulaşılmaması gerekiyorsa noping ya da noweb. Bir cihaz kapalıyken de geçmesi gerekiyorsa sona without SW2.",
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
  drawRoomHint: "Sahneye bir oda çizer. Adından tutup taşıyın, köşesinden boyutlandırın, adına dokunup değiştirin. İçine bıraktığınız cihaz o odaya yerleşir.",
  password: "Düzenleme parolası (isteğe bağlı)",
  passwordHint: "Boş bırakırsanız etkinlik parolasız olur",
  locked: "Bu etkinlik parolayla korunuyor. Değiştirmek için parolayı yazın.",
  unlock: "Kilidi aç",
  wrongPassword: "Parola yanlış.",
  tampered: "Uyarı: Bu etkinlik Pigeon dışında değiştirilmiş. Hedefler eğitmenin yazdığından farklı olabilir.",
  collab: "Birlikte",
  collabHint: "Aynı ağdaki bilgisayarlar tek bir sahnede birlikte çalışır. Biri oturum açar, ötekiler adresini yazıp katılır.",
  collabHost: "Oturum aç",
  collabJoin: "Katıl",
  collabAddress: "Oturum adresi",
  collabHosting: (addr, peers) => `Oturum açık. Katılacaklara bu adresi verin: ${addr}. Bağlı bilgisayar: ${peers}`,
  collabJoined: (addr) => `${addr} adresindeki oturuma bağlısınız. Yaptığınız değişiklikler herkese gider.`,
  collabStop: "Oturumu kapat",
  collabFailed: "Bağlanılamadı. Adresi ve iki bilgisayarın aynı ağda olduğunu kontrol edin.",
  collabClosed: "Oturum kapandı.",
  secondaryHint: "Port adı ve adres. Örnek: Gi0/0 10.0.5.254/24",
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
  addModule: "Modül tak",
  module: { copper: "Bakır ağ portu", fiber: "Fiber portu", serial: "Seri (WAN) portu", wireless: "Kablosuz kart" },
  moduleHint: "Modül takmak ya da port çıkarmak için önce cihazı kapatın.",
  remove: "Çıkar",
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
  aclBind: "Erişim listesi uygulansın",
  physical: "Fiziksel görünüm",
  logical: "Sahneye dön",
  defaultRoom: "Ana oda",
  addRoom: "Konum ekle",
  roomName: "Konum adı",
  moveTo: "Konum",
  emptyRoom: "Bu konumda cihaz yok.",
  cablesBetween: (a, b, n) => `${a} ↔ ${b}: ${n} kablo`,
  cableType: "Kablo türü",
  cableShort: (c) => short(tr.cable[c]),
  linkSpeed: "Hız",
  port: "Port",
  noPort: (m) => (m ? `boş ${{ copper: "bakır", fiber: "fiber", serial: "seri", coax: "koaksiyel", console: "konsol", wireless: "kablosuz", power: "elektrik hattı" }[m]} portu yok` : "uygun boş portu yok"),
  pulling: (d, p, air) => (air ? [`${d} ${p} portundan, `, "cable"] : [`${d} ${p} portundan, `, "cable", " ile"]),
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
  stories: "Nasıl çalışır?",
  storiesHint: "Her gün kullandığınız şeylerin arkasındaki ağlar, birkaç cümlede.",
  storyGroup: { home: "Evde", internet: "İnternette", work: "İşte", security: "Kötü niyetliler" },
  stepOf: (n, of) => `${n} / ${of}`,
  tryIt: "Şimdi siz deneyin",
  tinker: "Ağı kurcala",
  nextStory: (title) => `Sıradaki: ${title}`,
  watchAgain: "Baştan izle",
  leaveStory: "Hikâyeden çık",
  storyCopied: "Hikâyenin linki kopyalandı.",
  noStory: "Linkteki hikâye bulunamadı. Bütün hikâyeler menüde, Nasıl çalışır? altında.",
  tinkering: "Bu ağ artık sizin, istediğinizi değiştirin. Önceki ağınıza menüdeki Geri al ile dönersiniz.",
  storySource: "Kaynak",
  simplified: "Sadeleştirilmiş model",
  puzzles: "Bu ağı tamir et",
  puzzleMenu: "Bulmacalar",
  hard: "Zor",
  hardHint: "Birden çok sorun var. Kapalı kalması gereken de kontrol edilir.",
  reference: (n) => `Bilinen çözüm ${n} hamle`,
  best: (n) => `En iyiniz ${n} hamle`,
  goal: (from, verb, to, not, off) => `${off ? `${off} kapalıyken ` : ""}${from}, ${to}: ${verb}${not ? " geçmemeli" : ""}`,
  puzzlesHint: "Bozuk ağı az hamleyle düzeltin.",
  writePuzzle: "Bulmaca hazırla",
  editPuzzle: "Bulmacayı düzenle",
  puzzleHint: "Ağı kurun, bir şeyi bozun, sonra ulaşılması gereken hedefleri yazın. Linki açan kişi ağı sizin bozduğunuz hâliyle görür.",
  puzzleStory: "Kısa hikâye (tek cümle, nedeni söylemeden)",
  puzzleLink: "Linki hazırla",
  removePuzzle: "Bulmacayı kaldır",
  puzzleWorks: "Bu ağda bütün hedeflere zaten ulaşılıyor, tamir edilecek bir şey yok. Önce ağı bozun.",
  puzzleCopied: "Bulmaca linki kopyalandı. Linkte çözüm yok.",
  start: "Başla",
  saveAndStart: "Ağımı kaydet ve başla",
  shareResult: "Sonucu paylaş",
  resultCard: "Kartı indir",
  resultCopied: "Sonuç ve bulmaca linki kopyalandı.",
  embed: "Siteye göm",
  embedHint: "Bu kodu sayfanıza yapıştırın, ağ orada oynar.",
  copyCode: "Kodu kopyala",
  codeCopied: "Kod kopyalandı.",
  openInPigeon: "Pigeon'da aç",
  github: "GitHub'da gör",
  moves: (n) => `${n} hamle`,
  atLeast: (n) => `En az ${n} hamle`,
  repaired: (n, ms) => `Tamir edildi: ${n} hamle, ${clock(ms, "dk", "sn")}`,
  fixed: (n) => `${n} hamlede tamir ettim`,
  brag: (n) => `${n} hamlede tamir ettim. Sen kaç hamlede yaparsın?`,
  wireshark: "Wireshark için indir",
  whichCable: "Hangi kablodan yakalansın?",
  packets: (n) => `${n} paket`,
  download: "İndir",
  puzzle: {
    mask: { title: "Sessiz yazıcı", text: "Yeni kurulan PC1 ortak yazıcıya (10.0.0.150) ulaşamıyor, yan masadaki PC2 ise sorunsuz yazdırıyor." },
    gateway: { title: "Taşınan masa", text: "PC1 bu sabah başka bir odadan taşındı, yanındaki PC2'yi görüyor ama sunucuya (10.0.1.10) ulaşamıyor." },
    maintenance: { title: "Bakımdan sonra", text: "Dün gece switch'te bakım yapıldı, sabahtan beri kimse dosya sunucusuna (10.0.0.10) ulaşamıyor." },
    newcomer: { title: "Yeni çalışan", text: "Muhasebeye yeni başlayan kişinin bilgisayarı PC3, ekipteki herkesin kullandığı sunucuyu (10.0.0.10) göremiyor." },
    floors: { title: "İki kat, iki ekip", text: "Satış (PC1, PC3) ve destek (PC2, PC4) iki kata dağıldı, iki ekip de öteki kattaki arkadaşına ulaşamıyor." },
    branch: { title: "Cevapsız şube", text: "Yeni şubenin hattı çekildi ama merkezdeki PC1, şubedeki sunucudan (10.0.2.10) hiç cevap alamıyor." },
    movedSite: { title: "Taşınan site", text: "Okulun sitesi dün yeni sunucuya (WEB1) taşındı, bugün www.okul.local açılmıyor." },
    noPage: { title: "Ping var, sayfa yok", text: "PC1 sunucuya (10.0.1.10) ping atabiliyor ama aynı sunucudaki sayfa bir türlü açılmıyor." },
    twoBranches: { title: "İki şube", text: "Merkezdeki HQ1'e herkes ulaşmalı ama PC1, ikinci şubedeki SRV2'nin sayfasını (10.2.0.10) açamıyor. İkinci şubenin misafir bilgisayarı PC9 (10.2.0.200), birinci şubedeki dosya sunucusu FS1'e hiçbir zaman ulaşmamalı." },
    ring: { title: "Yedekli hat", text: "Üç switch, biri kapansa da öteki ikisi haberleşsin diye halka kuruldu ama personel (PC1, PC2) SRV1'e (10.0.10.10) ulaşamıyor. Misafir PC3 yalnız yazıcıyı (10.0.10.51) kullanabilmeli, sunucuyu değil." },
    noAddress: { title: "Adres yok", text: "Öğrenci bilgisayarları PC2 ve PC3 adreslerini SRV1'den alıp www.okul.local'i açmalı, sabahtan beri ikisinin de adresi yok. Öğretmen PC1 yazıcıyı (10.0.10.20) kullanıyor, öğrenciler o yazıcıya ulaşmamalı." },
    outage: { title: "İnternet yok", text: "Ofiste (PC1, PC2) www.haber.com açılmıyor. Şirket kuralı: içeriden dışarıya yalnız web açık, ping kapalı, dışarıdaki PC9 da içerideki SRV1'in sayfasını (192.168.1.5) hiç açamamalı." },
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
  shortName: { ...SHORT, phone: "PHN", printer: "PRT" },
  fileName: "network",
  failure(raw) {
    const [, what, device] = raw.match(/^invalid (prefix|vlan) on (.+)$/) ?? [];
    if (what === "prefix" || /expected u8\b/.test(raw)) return `${device ? `${device}: the` : "The"} prefix is not valid. Enter at most 32 for IPv4 or 128 for IPv6.`;
    if (what === "vlan") return `${device}: the VLAN number is not valid. Enter a number from 1 to 4094.`;
    return `That did not work. Details: ${raw}`;
  },
  layerField: {
    name: "Name", address: "Address", status: "Status", message: "Message", number: "Number", flag: "Flag", type: "Type", seq: "Sequence",
    client: "Client", server: "Server", relay: "Relay", sender: "Sender", target: "Target",
    senderIp: "Sender IP", targetIp: "Target IP", prefix: "Prefix", root: "Root", networks: "Networks",
  },
  layerValue: {
    echoRequest: "Echo request", echoReply: "Echo reply", timeExceeded: "Time exceeded",
    ndSolicit: "Neighbor solicitation", ndAdvert: "Neighbor advertisement", routerAdvert: "Router advertisement",
    capwapJoin: "Join response", capwapDiscovery: "Discovery request",
    discover: "Discover", offer: "Offer", request: "Request", ack: "Acknowledgment",
    register: "REGISTER", registered: "200 OK", invite: "INVITE", ok: "200 OK", notFound: "404 Not Found",
    hello: "Request", ready: "Ready", httpOk: "200 OK",
  },
  settings: "Settings",
  tables: "Tables",
  addDevice: "Add device",
  kindNote: {
    pc: "Uses the network, has an address", laptop: "Connects by cable or wireless", server: "Serves pages, names and files", printer: "Everyone on the network prints", phone: "Connects over wireless", tablet: "Connects over wireless", ipphone: "Makes calls over the network",
    switch: "Joins devices on one network", l3switch: "Joins devices and routes between networks", hub: "Repeats everything to every port", bridge: "Joins two network segments", repeater: "Boosts and extends the signal",
    router: "Joins networks together", firewall: "Filters traffic by rules", modem: "Turns the line into a network", cloud: "The network outside",
    homerouter: "A whole home network in one box", ap: "Provides wireless", lap: "Managed by a controller", wlc: "Manages access points", mesh: "Spreads wireless through the house", powerline: "Carries the network over power lines",
  },
  emptyStage: "The stage is empty. Start by adding a device.",
  ladderHide: "Hide steps",
  shareSecret: "This network has a wireless password. Passwords are left out of the link, whoever opens it types them in.",
  shareWith: "Include the passwords",
  copyLink: "Copy link",
  run: "Run",
  again: "Run again",
  done: "Finish",
  sentence: () => ["verb", " from ", "from", " to ", "to"],
  verb: { ping: "ping", trace: "trace", web: "web request", mail: "mail request", call: "call" },
  verbNote: { ping: "Can it be reached", trace: "Which way does it go", web: "Does the page open", mail: "Does the mail server answer", call: "Does the phone ring" },
  otherAddress: "Type another address or name",
  otherNumber: "Type another number",
  pickFrom: "pick a device",
  noHost: "Add a computer to the network to send a ping.",
  connected: (device, port) => `Connected to ${port} on ${device}`,
  freePort: "Free port",
  plugIn: "Plug in a cable",
  noPeer: "No other device has a free port for this cable. Use Add device, and the cable connects to the new one.",
  unplug: "Unplug the cable",
  pullCable: "Run a cable",
  pickSecond: "Tap the device the cable goes to. Tap empty space to cancel.",
  removeDevice: "Remove",
  removeRoom: "Remove room",
  moveHint: "Arrow keys move it, Delete removes it",
  watchBoot: "Watch the startup",
  fromBoot: "Show from startup",
  wider: "Widen",
  narrower: "Narrow",
  more: "Show all",
  less: "Show less",
  textSize: "Text size",
  turnOn: "Turn on",
  turnOff: "Turn off",
  menu: "Network menu",
  portOpen: "Port on",
  why: {
    off: (d) => `${d} is turned off.`,
    none: (d) => `${d} has no IP address.`,
    none4: (d) => `${d} has no IPv4 address.`,
    none6: (d) => `${d} has no IPv6 address.`,
    slaac: (d) => `${d} could not make an IPv6 address, no router advertisement arrived.`,
    dhcpLink: (d) => `${d} got no address, it is not connected to the network.`,
    dhcpNone: (d) => `${d} got no address, there is no DHCP server on the network.`,
    dhcpSilent: (d) => `${d} got no address, the DHCP server did not answer.`,
    dhcpFull: (d) => `${d} got no address, the DHCP pool is full.`,
  },
  noTarget: "No other device on the network has an address. You can type a destination.",
  tell(group, { from, to, known, why, relay, out }) {
    const end = group.find((e) => ["pingSucceeded", "pingFailed", "traceDone", "webDone", "callDone"].includes(e.type));
    const failed = !!end && (end.type === "pingFailed" || ("reached" in end && !end.reached) || ("ok" in end && !end.ok));
    if (failed && why) return { text: this.why[why](from), tone: "bad" };
    if (end?.type === "pingFailed" && !known) return { text: `${from} got no answer, there is no device at ${to}.`, tone: "bad" };
    if (end) return { text: stop(this.event(end)), tone: failed ? "bad" : "ok" };
    const sent = group.filter((e) => e.type === "transmit");
    const t = sent[0];
    if (!t) return { text: stop(this.event(group.find((e) => !(e.type === "dropped" && e.reason === "notForMe")) ?? group[0])), tone: group.some((e) => e.type === "dropped" && e.reason !== "notForMe" && e.reason !== "samePort") ? "bad" : "" };
    const f = t.frame.payload;
    const [what, own] =
      f.type === "arpRequest" ? ["question", `${t.from} asks: who has ${f.targetIp}?`]
      : f.type === "arpReply" ? ["answer", `${t.from} answers: I have ${f.senderIp}.`]
      : f.type === "ip" && f.body.type === "echoRequest" ? ["request", `${t.from} sends the ping request.`]
      : f.type === "ip" && f.body.type === "echoReply" ? ["reply", `${t.from} sends the ping reply.`]
      : ["packet", stop(`${t.from}: ${this.payload(f)}`)];
    if (!relay(t.from)) return { text: own, tone: "" };
    return { text: sent.filter((e) => e.from === t.from).length > 1 ? `${t.from} passes the ${what} to every other port.` : `${t.from} passes the ${what} to ${out(t)} only.`, tone: "" };
  },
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
  labs: "Labs",
  labsHint: "Each one is a broken or incomplete network. Find the problem, fix it, then check your work.",
  writeActivity: "Write an activity",
  editActivity: "Edit the activity",
  help: "Help",
  helpLines: [
    "Tap Add device and pick one, or drag it onto the stage.",
    "To run a cable, open a device, click an empty port, then click the other device. Or drag the round end that appears beside a device. Click a cable to see or change its type.",
    "Click a device for its settings, double-click for its console. Right-click opens every action.",
    "Drag a device to move it. Drag empty space to pan, pinch or scroll with Cmd / Ctrl to zoom.",
    "Keyboard: Tab picks a device, arrow keys move it, Enter opens it, Delete removes it. + and - zoom, 0 shows the whole network.",
    "Cmd / Ctrl + Z undoes, add Shift to redo.",
    "After a run, open All steps. Tap a row to see the layers of the packet.",
    "For playback speed, press and hold the play button or right-click it.",
    "In a puzzle, a move is anything that changes the network (a setting, a cable, power, adding or removing a device, console configuration); moving things, looking and pinging do not count, and undo does not give a move back.",
  ],
  shelfGroups: { end: "End devices", switching: "Switching", routing: "Routing", wireless: "Wireless and home" },
  ladder: "All steps",
  time: "Step",
  playSpeed: "Speed",
  fit: "Show the whole network",
  unnamed: "Unnamed network",
  networkName: "Network name",
  share: "Share",
  shareHint: "Copies a link that contains the whole network",
  linkCopied: "Link copied. The whole network is inside the link, nothing was uploaded.",
  linkManual: "The browser did not allow copying. Copy the link from here.",
  linkLong: "This network is large, so the link is long and some messaging apps cut it. If that happens, save the file and send it instead.",
  badLink: "Could not open the network in the link. The link may be incomplete or damaged, ask the sender for it again.",
  linkTitle: "Open the network in the link?",
  linkText: (name, devices) => `The link has "${name}" with ${devices} ${devices === 1 ? "device" : "devices"}.`,
  linkWarning: "Opening it replaces your current network.",
  linkOpen: "Open from link",
  linkSaveOpen: "Save mine and open",
  linkKeep: "Keep my network",
  resizeTrace: "Height of the step list",
  task: "Task",
  lan: "My network",
  lanHint: "Draws the real network this computer is on: the modem, this computer and recently seen devices. The network is not scanned; only one probe packet goes to the modem. Real cabling cannot be known, so devices are lined up on switches.",
  lanEmpty: "No other devices are visible. Only devices this computer talked to recently are listed. If macOS asked for local network access, allow it and try again.",
  lanFailed: "Could not read the network. Check that the computer is connected to one.",
  me: "Me",
  newFile: "New",
  open: "Open",
  save: "Save",
  freePlay: "Free play",
  play: "Play",
  pause: "Pause",
  prev: "Previous step",
  next: "Next step",
  power: "Power",
  console: "Console",
  consoleHint: "Tab completes a command, ? lists commands, ↑ recalls the previous one.",
  close: "Close",
  ports: "Ports",
  free: "free",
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
  empty: "Nothing yet. Run a ping and this fills up.",
  source: "Source",
  destination: "Destination",
  check: "Check",
  solved: "Solved. The target was reached.",
  notYet: "Not yet. All steps shows where the packet got stuck.",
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
  goalsHint: "Each goal is scored separately. Format: device name, ping or web, target. Use noping or noweb when it must not get through. End with without SW2 when it must work with that device off.",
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
  drawRoom: "Draw a room",
  drawRoomHint: "Draws a room on the stage. Drag its name to move it, its corner to resize it, tap the name to rename it. Devices you drop inside belong to that room.",
  password: "Editing password (optional)",
  passwordHint: "Leave empty for an activity without a password",
  locked: "This activity is protected by a password. Enter it to make changes.",
  unlock: "Unlock",
  wrongPassword: "Wrong password.",
  tampered: "Warning: this activity was changed outside Pigeon. The goals may differ from what the instructor wrote.",
  collab: "Together",
  collabHint: "Computers on the same network work on one stage together. One hosts a session, the others type its address to join.",
  collabHost: "Start a session",
  collabJoin: "Join",
  collabAddress: "Session address",
  collabHosting: (addr, peers) => `Session is open. Give this address to the others: ${addr}. Connected computers: ${peers}`,
  collabJoined: (addr) => `You are connected to the session at ${addr}. Your changes go to everyone.`,
  collabStop: "Close the session",
  collabFailed: "Could not connect. Check the address and that both computers are on the same network.",
  collabClosed: "The session was closed.",
  secondaryHint: "Port name and address. Example: Gi0/0 10.0.5.254/24",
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
  addModule: "Add a module",
  module: { copper: "Copper network port", fiber: "Fiber port", serial: "Serial (WAN) port", wireless: "Wireless card" },
  moduleHint: "Power the device off to insert a module or remove a port.",
  remove: "Remove",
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
  aclBind: "Apply the access list",
  physical: "Physical view",
  logical: "Back to the stage",
  defaultRoom: "Main room",
  addRoom: "Add a location",
  roomName: "Location name",
  moveTo: "Location",
  emptyRoom: "No devices in this location.",
  cablesBetween: (a, b, n) => `${a} ↔ ${b}: ${n} cable${n === 1 ? "" : "s"}`,
  cableType: "Cable type",
  cableShort: (c) => short(en.cable[c]),
  linkSpeed: "Speed",
  port: "Port",
  noPort: (m) => (m ? `no free ${{ copper: "copper", fiber: "fiber", serial: "serial", coax: "coaxial", console: "console", wireless: "wireless", power: "power line" }[m]} port` : "no free port that fits"),
  pulling: (d, p, air) => (air ? [`From ${d} ${p}, `, "cable"] : [`From ${d} ${p}, with `, "cable"]),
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
  stories: "How does it work?",
  storiesHint: "The networks behind things you use every day, in a few sentences.",
  storyGroup: { home: "At home", internet: "On the internet", work: "At work", security: "When someone means harm" },
  stepOf: (n, of) => `${n} / ${of}`,
  tryIt: "Now try it yourself",
  tinker: "Play with this network",
  nextStory: (title) => `Next: ${title}`,
  watchAgain: "Watch again",
  leaveStory: "Leave the story",
  storyCopied: "Story link copied.",
  noStory: "The story in the link was not found. All stories are in the menu, under How does it work?",
  tinkering: "This network is yours now, change anything you like. Undo in the menu brings back your previous network.",
  storySource: "Source",
  simplified: "Simplified model",
  puzzles: "Fix this network",
  puzzleMenu: "Puzzles",
  hard: "Hard",
  hardHint: "More than one fault. What must stay closed is checked too.",
  reference: (n) => `Known solution: ${n} moves`,
  best: (n) => `Your best: ${n === 1 ? "1 move" : `${n} moves`}`,
  goal: (from, verb, to, not, off) => `${from}, ${to}: ${verb}${not ? " must fail" : ""}${off ? ` with ${off} off` : ""}`,
  puzzlesHint: "Fix the broken network in few moves.",
  writePuzzle: "Make a puzzle",
  editPuzzle: "Edit the puzzle",
  puzzleHint: "Build the network, break one thing, then write the goals to reach. Whoever opens the link sees the network as you broke it.",
  puzzleStory: "Short story (one sentence, without the cause)",
  puzzleLink: "Make the link",
  removePuzzle: "Remove puzzle",
  puzzleWorks: "Every goal is already reached on this network, so there is nothing to fix. Break something first.",
  puzzleCopied: "Puzzle link copied. The link does not contain a solution.",
  start: "Start",
  saveAndStart: "Save mine and start",
  shareResult: "Share result",
  resultCard: "Download card",
  resultCopied: "Result and puzzle link copied.",
  embed: "Embed on a site",
  embedHint: "Paste this code into your page and the network plays there.",
  copyCode: "Copy code",
  codeCopied: "Code copied.",
  openInPigeon: "Open in Pigeon",
  github: "View on GitHub",
  moves: (n) => (n === 1 ? "1 move" : `${n} moves`),
  atLeast: (n) => `At least ${n === 1 ? "1 move" : `${n} moves`}`,
  repaired: (n, ms) => `Fixed: ${n === 1 ? "1 move" : `${n} moves`}, ${clock(ms, "min", "s")}`,
  fixed: (n) => `I fixed it in ${n === 1 ? "1 move" : `${n} moves`}`,
  brag: (n) => `I fixed it in ${n === 1 ? "1 move" : `${n} moves`}. How many will you need?`,
  wireshark: "Download for Wireshark",
  whichCable: "Which cable should be captured?",
  packets: (n) => (n === 1 ? "1 packet" : `${n} packets`),
  download: "Download",
  puzzle: {
    mask: { title: "The silent printer", text: "The newly installed PC1 cannot reach the shared printer (10.0.0.150), yet PC2 at the next desk prints fine." },
    gateway: { title: "The moved desk", text: "PC1 moved here from another room this morning and sees PC2 beside it, but cannot reach the server (10.0.1.10)." },
    maintenance: { title: "After maintenance", text: "The switch had maintenance last night, and since this morning nobody can reach the file server (10.0.0.10)." },
    newcomer: { title: "The new hire", text: "PC3 belongs to someone who just joined accounting, and it cannot see the server (10.0.0.10) the whole team uses." },
    floors: { title: "Two floors, two teams", text: "Sales (PC1, PC3) and support (PC2, PC4) are spread over two floors, and neither team can reach its colleague on the other floor." },
    branch: { title: "The branch that never answers", text: "The line to the new branch is in, but PC1 at head office gets no answer from the branch server (10.0.2.10)." },
    movedSite: { title: "The site that moved", text: "The school site moved to a new server (WEB1) yesterday, and today www.okul.local does not open." },
    noPage: { title: "Ping works, the page does not", text: "PC1 can ping the server (10.0.1.10), but the page on that same server will not open." },
    twoBranches: { title: "Two branches", text: "Everyone should reach HQ1 at head office, but PC1 cannot open the page on SRV2 (10.2.0.10) in the second branch. PC9 (10.2.0.200), the guest computer there, must never reach the file server FS1 in the first branch." },
    ring: { title: "The backup line", text: "Three switches form a ring so that if one goes down the other two still connect, but staff (PC1, PC2) cannot reach SRV1 (10.0.10.10). The guest PC3 may use only the printer (10.0.10.51), not the server." },
    noAddress: { title: "No address", text: "The student computers PC2 and PC3 should get an address from SRV1 and open www.okul.local, but neither has had one since this morning. The teacher PC1 uses the printer (10.0.10.20), and students must not reach it." },
    outage: { title: "No internet", text: "In the office (PC1, PC2) www.haber.com does not open. Company rule: only web is allowed out, ping is not, and PC9 on the outside must never open the page on SRV1 (192.168.1.5)." },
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
