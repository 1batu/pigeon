// Gerçek hayattan 21 ağ hikâyesi. Her biri motorla doğrulanmış bir topoloji ve adım anlatımı içerir.
import type { Command } from "./engine";
import { ANY, at, host, link, pc, port, router, rule, sw } from "./exercises";
import { newDevice, withIp, type Doc } from "./model";
import { securityStories } from "./storiesSecurity";

// Adım sırasında ağın durumunu değiştirmek için (örneğin bir portu kapatmak).
export type StoryPatch = {
  powered?: Record<string, boolean>;
  shutdown?: { device: string; port: string; value: boolean }[];
};

// `at` alanı motorun `transmit` olayını süzer. `payload` değeri `frame.payload.type` ile eşleşir, `nth` 0 tabanlı sıradır.
export type StoryStep = {
  focus: string[];
  at?: { link?: number; from?: string; to?: string; payload?: string; nth?: number };
  patch?: StoryPatch;
  tr: string;
  en: string;
};

export type Story = {
  id: string;
  group: "home" | "internet" | "work" | "security";
  /** Cihazların sahnede görünen adı. Kimlikler `focus`, `at` ve `run` içinde kalır. */
  names: Record<string, { tr: string; en: string }>;
  doc: Doc;
  run: Command[];
  /** Ağı kurcala deyince cümlede hazır gelen komutun `run` içindeki yeri. Yazılmazsa sonuncusu. */
  ready?: number;
  steps: StoryStep[];
  tr: { title: string; ask: string; model: string };
  en: { title: string; ask: string; model: string };
  tryIt: { tr: string; en: string }[];
  source?: string;
};

const wifi = (ssid: string, key: string) => ({ ssid, key });

const film: Story = {
  id: "film",
  group: "home",
  source: "https://openconnect.netflix.com/Open-Connect-Overview.pdf",
  tr: {
    title: "Filme basınca ne oluyor?",
    ask: "Binlerce film, tek bir düğme. Film evinize nereden geliyor?",
    model: "Gerçekte film küçük parçalara bölünür ve şifreli gelir, burada tek istek görürsünüz. Televizyon dizüstü olarak çizildi.",
  },
  en: {
    title: "What happens when you press play?",
    ask: "Thousands of films, one button. Where does yours come from?",
    model: "In reality a film arrives encrypted and in small pieces. Here you see a single request. The TV is drawn as a laptop.",
  },
  names: {
    TV: { tr: "Televizyon", en: "TV" },
    EvR: { tr: "Modem", en: "Home router" },
    SW1: { tr: "Mahalle kutusu", en: "Street cabinet" },
    DNS: { tr: "Adres rehberi", en: "Address book" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    YakinR: { tr: "Yakın durak", en: "Nearby stop" },
    YakinSrv: { tr: "Yakın sunucu", en: "Nearby server" },
    UzakR: { tr: "Uzak durak", en: "Distant stop" },
    UzakSrv: { tr: "Uzak sunucu", en: "Distant server" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-140, 320, newDevice("laptop", "TV", { dhcpClient: true, wifi: wifi("ev", "12345678") })),
      at(80, 220, withIp(newDevice("homerouter", "EvR", { wifi: wifi("ev", "12345678"), gateway: "198.51.100.1", dns: "198.51.100.53" }), "Internet", "198.51.100.2", 24)),
      at(250, 60, sw("SW1")),
      at(260, 340, { ...host("server", "DNS", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "film.example", ip: "203.0.113.20" }] }),
      at(440, 120, port(router("ISP", ["198.51.100.1/24", "198.51.100.129/30", "198.51.100.133/30"], { ospf: true }), "Gi0/2", { cost: 50 })),
      at(640, 20, router("YakinR", ["198.51.100.130/30", "203.0.113.1/24"], { ospf: true })),
      at(840, 20, { ...host("server", "YakinSrv", "203.0.113.20", "203.0.113.1"), web: true }),
      at(640, 260, port(router("UzakR", ["198.51.100.134/30", "203.0.113.1/24"], { ospf: true }), "Gi0/0", { cost: 50 })),
      at(840, 260, { ...host("server", "UzakSrv", "203.0.113.20", "203.0.113.1"), web: true }),
    ],
    links: [
      link("TV", "wlan0", "EvR", "wlan0", "wireless"),
      link("EvR", "Internet", "SW1", "Fa0/1"),
      link("DNS", "eth0", "SW1", "Fa0/2"),
      link("SW1", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "YakinR", "Gi0/0", "fiberSingle"),
      link("YakinR", "Gi0/1", "YakinSrv", "eth0"),
      link("ISP", "Gi0/2", "UzakR", "Gi0/0", "fiberSingle"),
      link("UzakR", "Gi0/1", "UzakSrv", "eth0"),
    ],
  },
  run: [{ type: "web", from: "TV", host: "film.example" }],
  steps: [
    {
      focus: ["TV", "EvR"],
      at: { link: 0, from: "TV", to: "EvR", payload: "ip", nth: 0 },
      tr: "Televizyon önce adresi soruyor: Bu film nerede?",
      en: "Your TV starts with a question: where is this film?",
    },
    {
      focus: ["EvR", "SW1", "DNS"],
      at: { link: 2, from: "SW1", to: "DNS", payload: "ip", nth: 0 },
      tr: "Soru modemden çıkıyor ve adres rehberine ulaşıyor.",
      en: "The question leaves your router and reaches the address book.",
    },
    {
      focus: ["DNS", "EvR", "TV"],
      at: { link: 2, from: "DNS", to: "SW1", payload: "ip", nth: 0 },
      tr: "Netflix, size yakın bir sunucunun adresini veriyor.",
      en: "Netflix answers with the address of a server near you.",
    },
    {
      focus: ["ISP", "YakinR", "YakinSrv"],
      at: { link: 4, from: "ISP", to: "YakinR", payload: "ip", nth: 0 },
      tr: "O sunucu çoğu zaman sağlayıcınızın kendi binasında duruyor.",
      en: "That server often sits inside your provider's own building.",
    },
    {
      focus: ["YakinSrv", "EvR", "TV"],
      at: { link: 0, from: "EvR", to: "TV", payload: "ip", nth: 2 },
      tr: "Film okyanusu geçmeden, birkaç durakta evinize geliyor.",
      en: "No ocean to cross. A few stops and the film is home.",
    },
  ],
  tryIt: [
    {
      tr: "Yakın durağı kapatın. Film bu kez uzaktaki sunucudan gelir.",
      en: "Turn off the nearby stop. The film now comes from the distant server.",
    },
    {
      tr: "Adres rehberini kapatın. Televizyon filmin nerede olduğunu öğrenemez.",
      en: "Turn off the address book. The TV can't find out where the film is.",
    },
  ],
};

const arama: Story = {
  id: "arama",
  group: "home",
  source: "https://cloud.google.com/blog/products/networking/understanding-google-cloud-network-edge-points",
  tr: {
    title: "Google'da arayınca ne oluyor?",
    ask: "Sonuçlar neredeyse anında geliyor. Sorunuz nereye gidip dönüyor?",
    model: "Gerçekte bağlantı şifrelidir ve arkada dev bir arama dizini çalışır, burada tek sayfa gidip gelir.",
  },
  en: {
    title: "What happens when you search on Google?",
    ask: "Results show up almost instantly. Where did your question go?",
    model: "In reality the connection is encrypted and a huge search index does the work. Here one page goes back and forth.",
  },
  names: {
    Laptop: { tr: "Bilgisayarınız", en: "Your laptop" },
    EvR: { tr: "Modem", en: "Home router" },
    SW1: { tr: "Mahalle kutusu", en: "Street cabinet" },
    DNS: { tr: "Adres rehberi", en: "Address book" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    Kenar: { tr: "Yakın kapı", en: "Nearby edge" },
    AramaSrv: { tr: "Arama sunucusu", en: "Search server" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-140, 300, newDevice("laptop", "Laptop", { dhcpClient: true, wifi: wifi("ev", "12345678") })),
      at(60, 200, withIp(newDevice("homerouter", "EvR", { wifi: wifi("ev", "12345678"), gateway: "198.51.100.1", dns: "198.51.100.53" }), "Internet", "198.51.100.2", 24)),
      at(240, 50, sw("SW1")),
      at(240, 340, { ...host("server", "DNS", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "arama.example", ip: "203.0.113.10" }] }),
      at(440, 120, router("ISP", ["198.51.100.1/24", "192.0.2.1/30"], { ospf: true })),
      at(640, 120, router("Kenar", ["192.0.2.2/30", "203.0.113.1/24"], { ospf: true })),
      at(820, 280, { ...host("server", "AramaSrv", "203.0.113.10", "203.0.113.1"), web: true }),
    ],
    links: [
      link("Laptop", "wlan0", "EvR", "wlan0", "wireless"),
      link("EvR", "Internet", "SW1", "Fa0/1"),
      link("DNS", "eth0", "SW1", "Fa0/2"),
      link("SW1", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "Kenar", "Gi0/0", "fiberSingle"),
      link("Kenar", "Gi0/1", "AramaSrv", "eth0"),
    ],
  },
  run: [{ type: "web", from: "Laptop", host: "arama.example" }],
  steps: [
    {
      focus: ["Laptop", "EvR"],
      at: { link: 0, from: "Laptop", to: "EvR", payload: "dhcp", nth: 0 },
      tr: "Bilgisayarınız modeme bağlanıyor ve kendine bir adres istiyor.",
      en: "Your laptop joins the home router and asks for an address of its own.",
    },
    {
      focus: ["Laptop", "DNS"],
      at: { link: 2, from: "SW1", to: "DNS", payload: "ip", nth: 0 },
      tr: "Önce arama sitesinin yerini soruyor. Buna DNS denir.",
      en: "First it asks where the search site lives. That lookup is called DNS.",
    },
    {
      focus: ["EvR", "ISP"],
      at: { link: 3, from: "SW1", to: "ISP", payload: "ip", nth: 0 },
      tr: "Sorunuz evden çıkıyor ve internet sağlayıcınıza varıyor.",
      en: "Your question leaves home and reaches your internet provider.",
    },
    {
      focus: ["ISP", "Kenar"],
      at: { link: 4, from: "ISP", to: "Kenar", payload: "ip", nth: 0 },
      tr: "Google'ın ağı sizi yakın bir kapıda karşılıyor.",
      en: "Google's network picks you up at a door close to you.",
    },
    {
      focus: ["Kenar", "AramaSrv"],
      at: { link: 5, from: "AramaSrv", to: "Kenar", payload: "ip", nth: 1 },
      tr: "Arama sunucusu sonuç sayfasını hazırlayıp geri yolluyor.",
      en: "The search server puts the results page together and sends it back.",
    },
    {
      focus: ["EvR", "Laptop"],
      at: { link: 0, from: "EvR", to: "Laptop", payload: "ip", nth: 2 },
      tr: "Sayfa aynı yoldan dönüyor. Siz yalnız sonuçları görüyorsunuz.",
      en: "The page retraces the route. All you see is the results.",
    },
  ],
  tryIt: [
    {
      tr: "Arama sunucusunda web servisini kapatın. Sunucu ayakta kalır ama sayfa açılmaz.",
      en: "Turn off the web service on the search server. It stays up, but the page won't open.",
    },
    {
      tr: "Bilgisayarınızın Wi-Fi şifresini değiştirin. Soru evden bile çıkamaz.",
      en: "Change the Wi-Fi password on your laptop. The question never leaves home.",
    },
  ],
};

const mesaj: Story = {
  id: "mesaj",
  group: "home",
  source: "https://faq.whatsapp.com/820124435853543",
  tr: {
    title: "Mesajınız arkadaşınıza nasıl ulaşıyor?",
    ask: "Arkadaşınız şehrin öbür ucunda. Mesaj ona doğrudan mı gidiyor?",
    model: "Gerçekte mesaj şifrelidir ve telefona kendiliğinden düşer, burada iki telefon da sunucuya kendisi soruyor.",
  },
  en: {
    title: "How does your message reach a friend?",
    ask: "Your friend is across town. Does the message go straight there?",
    model: "In reality messages are encrypted and pop up on their own. Here both phones ask the server themselves.",
  },
  names: {
    Ali: { tr: "Telefonunuz", en: "Your phone" },
    Ev1: { tr: "Modeminiz", en: "Your router" },
    ISP1: { tr: "Sağlayıcınız", en: "Your provider" },
    Merkez: { tr: "Mesaj merkezi", en: "Message hub" },
    MesajSrv: { tr: "Mesaj sunucusu", en: "Message server" },
    ISP2: { tr: "Öteki sağlayıcı", en: "Other provider" },
    Ev2: { tr: "Arkadaşın modemi", en: "Friend's router" },
    Ayse: { tr: "Arkadaşınız", en: "Your friend" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-220, 320, newDevice("phone", "Ali", { dhcpClient: true, wifi: wifi("ev", "12345678") })),
      at(-40, 200, withIp(newDevice("homerouter", "Ev1", { wifi: wifi("ev", "12345678"), gateway: "198.51.100.1", dns: "203.0.113.53" }), "Internet", "198.51.100.2", 25)),
      at(150, 100, router("ISP1", ["198.51.100.1/25", "192.0.2.1/30"], { ospf: true })),
      at(360, 60, router("Merkez", ["192.0.2.2/30", "192.0.2.5/30", "203.0.113.1/24"], { ospf: true })),
      at(360, 320, { ...host("server", "MesajSrv", "203.0.113.53", "203.0.113.1"), web: true, dnsRecords: [{ name: "mesaj.example", ip: "203.0.113.53" }] }),
      at(570, 100, router("ISP2", ["192.0.2.6/30", "198.51.100.129/25"], { ospf: true })),
      at(760, 200, withIp(newDevice("homerouter", "Ev2", { wifi: wifi("ev2", "87654321"), gateway: "198.51.100.129", dns: "203.0.113.53" }), "Internet", "198.51.100.130", 25)),
      at(940, 320, newDevice("phone", "Ayse", { dhcpClient: true, wifi: wifi("ev2", "87654321") })),
    ],
    links: [
      link("Ali", "wlan0", "Ev1", "wlan0", "wireless"),
      link("Ev1", "Internet", "ISP1", "Gi0/0"),
      link("ISP1", "Gi0/1", "Merkez", "Gi0/0", "fiberSingle"),
      link("Merkez", "Gi0/2", "MesajSrv", "eth0"),
      link("Merkez", "Gi0/1", "ISP2", "Gi0/0", "fiberSingle"),
      link("ISP2", "Gi0/1", "Ev2", "Internet"),
      link("Ev2", "wlan0", "Ayse", "wlan0", "wireless"),
    ],
  },
  run: [
    { type: "web", from: "Ali", host: "mesaj.example" },
    { type: "web", from: "Ayse", host: "mesaj.example" },
  ],
  steps: [
    {
      focus: ["Ali", "Ayse"],
      tr: "İki telefon ayrı evlerde. Birbirlerini doğrudan göremiyorlar.",
      en: "Two phones, two homes. They can't see each other directly.",
    },
    {
      focus: ["Ali", "Ev1"],
      at: { link: 0, from: "Ali", to: "Ev1", payload: "ip", nth: 0 },
      tr: "Gönder'e basınca telefonunuz mesaj sunucusunun yerini soruyor.",
      en: "You hit send. Your phone asks where the message server is.",
    },
    {
      focus: ["ISP1", "Merkez"],
      at: { link: 2, from: "ISP1", to: "Merkez", payload: "ip", nth: 1 },
      tr: "İstek sağlayıcınızdan geçip WhatsApp'ın ağına varıyor.",
      en: "The request passes your provider and arrives at WhatsApp's network.",
    },
    {
      focus: ["Merkez", "MesajSrv"],
      at: { link: 3, from: "Merkez", to: "MesajSrv", payload: "ip", nth: 2 },
      tr: "Mesaj sunucuda. Şifreli olduğu için sunucu içini okuyamıyor.",
      en: "The server has the message but can't read it. It is encrypted.",
    },
    {
      focus: ["Ayse", "Ev2", "ISP2"],
      at: { link: 5, from: "Ev2", to: "ISP2", payload: "ip", nth: 1 },
      tr: "Arkadaşınızın telefonu da kendi evinden aynı sunucuya bağlanıyor.",
      en: "Your friend's phone connects to the same server from its own home.",
    },
    {
      focus: ["Ev2", "Ayse"],
      at: { link: 6, from: "Ev2", to: "Ayse", payload: "ip", nth: 2 },
      tr: "Mesaj arkadaşınızın ekranında. İki telefon hiç doğrudan konuşmadı.",
      en: "It's on your friend's screen. The two phones never spoke directly.",
    },
  ],
  tryIt: [
    {
      tr: "Mesaj sunucusunu kapatın. İki evde de internet var ama mesaj gitmez.",
      en: "Turn off the message server. Both homes are online, yet no message gets through.",
    },
    {
      tr: "Arkadaşın modemini kapatın. Siz sunucuya ulaşırsınız, arkadaşınız ulaşamaz.",
      en: "Turn off your friend's router. You still reach the server, your friend doesn't.",
    },
  ],
};

const goruntulu: Story = {
  id: "goruntulu",
  group: "home",
  source: "https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols",
  tr: {
    title: "Görüntülü arama nasıl bağlanıyor?",
    ask: "Karşı tarafın kapısı kapalıysa görüntünüz ona nasıl ulaşıyor?",
    model: "Gerçekte ses ve görüntü sürekli akar, burada yalnız bağlantı denemeleri var.",
  },
  en: {
    title: "How does a video call connect?",
    ask: "If the other side's door is closed, how does your picture get in?",
    model: "In reality sound and picture flow nonstop. Here you only see the attempts to connect.",
  },
  names: {
    Arayan: { tr: "Siz", en: "You" },
    Ev1: { tr: "Modeminiz", en: "Your router" },
    ISP: { tr: "İnternet", en: "Internet" },
    Aktarici: { tr: "Aktarıcı", en: "Relay" },
    FW2: { tr: "Güvenlik duvarı", en: "Firewall" },
    Aranan: { tr: "Arkadaşınız", en: "Your friend" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-180, 320, host("laptop", "Arayan", "10.0.1.10", "10.0.1.1")),
      at(40, 160, router("Ev1", ["10.0.1.1/24", "198.51.100.2/24"], { natOutside: "Gi0/1", ospf: true })),
      at(320, 60, router("ISP", ["198.51.100.1/24", "192.0.2.1/24", "203.0.113.1/24"], { ospf: true })),
      at(320, 320, { ...host("server", "Aktarici", "203.0.113.10", "203.0.113.1"), web: true }),
      at(600, 160, withIp(withIp(newDevice("firewall", "FW2", { natOutside: "Gi0/1", ospf: true }), "Gi0/0", "10.0.2.1", 24), "Gi0/1", "192.0.2.2", 24)),
      at(820, 320, host("laptop", "Aranan", "10.0.2.10", "10.0.2.1")),
    ],
    links: [
      link("Arayan", "eth0", "Ev1", "Gi0/0"),
      link("Ev1", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/2", "Aktarici", "eth0"),
      link("ISP", "Gi0/1", "FW2", "Gi0/1"),
      link("FW2", "Gi0/0", "Aranan", "eth0"),
    ],
  },
  run: [
    { type: "ping", from: "Arayan", to: "10.0.2.10" },
    { type: "web", from: "Arayan", host: "203.0.113.10" },
    { type: "web", from: "Aranan", host: "203.0.113.10" },
  ],
  steps: [
    {
      focus: ["Arayan", "Ev1"],
      at: { link: 0, from: "Arayan", to: "Ev1", payload: "ip", nth: 0 },
      tr: "Bilgisayarınız önce arkadaşınıza doğrudan ulaşmayı deniyor.",
      en: "Your computer first tries to reach your friend directly.",
    },
    {
      focus: ["ISP", "FW2"],
      at: { link: 3, from: "ISP", to: "FW2", payload: "ip", nth: 0 },
      tr: "Güvenlik duvarı bu davetsiz isteği içeri almıyor.",
      en: "The firewall doesn't let the uninvited request in.",
    },
    {
      focus: ["Arayan", "Aktarici"],
      at: { link: 2, from: "ISP", to: "Aktarici", payload: "ip", nth: 0 },
      tr: "Başka yol var: bilgisayarınız ortadaki bir aktarıcıya bağlanıyor.",
      en: "There is another way: your computer connects to a relay in the middle.",
    },
    {
      focus: ["Aranan", "FW2"],
      at: { link: 4, from: "Aranan", to: "FW2", payload: "ip", nth: 0 },
      tr: "Arkadaşınız da içeriden aynı aktarıcıya bağlanıyor.",
      en: "From the inside, your friend connects to the same relay.",
    },
    {
      focus: ["FW2", "Aktarici", "Aranan"],
      at: { link: 3, from: "ISP", to: "FW2", payload: "ip", nth: 2 },
      tr: "Konuşma içeriden başladığı için duvar cevabı geçiriyor. Ortada buluştunuz.",
      en: "It started from inside, so the reply gets in. You meet in the middle.",
    },
  ],
  tryIt: [
    {
      tr: "Aktarıcıyı kapatın. Buluşacak yer kalmaz, arama bağlanmaz.",
      en: "Turn off the relay. With nowhere to meet, the call can't connect.",
    },
    {
      tr: "Arkadaşınızdan 198.51.100.2 adresine ping atın. İçeriden çıkan istek geçer.",
      en: "Ping 198.51.100.2 from your friend. What starts inside gets out.",
    },
  ],
};

const oyun: Story = {
  id: "oyun",
  group: "home",
  tr: {
    title: "Oyunda ping neden yükseliyor?",
    ask: "İnternetiniz hızlı ama oyun takılıyor. Suçlu kim?",
    model: "Gerçekte gecikme milisaniyeyle ölçülür, burada yolun uzunluğu durak sayısıyla gösterildi.",
  },
  en: {
    title: "Why does your ping go up in a game?",
    ask: "Your internet is fast, but the game lags. Who's to blame?",
    model: "In reality lag is measured in milliseconds. Here the number of stops shows how long the route is.",
  },
  names: {
    Oyuncu: { tr: "Siz", en: "You" },
    EvR: { tr: "Modem", en: "Home router" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    Durak1: { tr: "Durak 1", en: "Stop 1" },
    Durak2: { tr: "Durak 2", en: "Stop 2" },
    OyunR: { tr: "Oyun girişi", en: "Game gateway" },
    OyunSrv: { tr: "Oyun sunucusu", en: "Game server" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-200, 320, pc("Oyuncu", "10.0.0.10", "10.0.0.1")),
      at(-20, 200, router("EvR", ["10.0.0.1/24", "198.51.100.2/24"], { ospf: true })),
      at(180, 140, port(router("ISP", ["198.51.100.1/24", "192.0.2.1/30", "192.0.2.13/30"], { ospf: true }), "Gi0/2", { shutdown: true })),
      at(380, 20, router("Durak1", ["192.0.2.2/30", "192.0.2.5/30"], { ospf: true })),
      at(580, 20, router("Durak2", ["192.0.2.6/30", "192.0.2.9/30"], { ospf: true })),
      at(610, 200, router("OyunR", ["192.0.2.10/30", "203.0.113.1/24", "192.0.2.14/30"], { ospf: true })),
      at(880, 320, host("server", "OyunSrv", "203.0.113.50", "203.0.113.1")),
    ],
    links: [
      link("Oyuncu", "eth0", "EvR", "Gi0/0"),
      link("EvR", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "Durak1", "Gi0/0", "fiberSingle"),
      link("Durak1", "Gi0/1", "Durak2", "Gi0/0", "fiberSingle"),
      link("Durak2", "Gi0/1", "OyunR", "Gi0/0", "fiberSingle"),
      link("ISP", "Gi0/2", "OyunR", "Gi0/2", "fiberSingle"),
      link("OyunR", "Gi0/1", "OyunSrv", "eth0"),
    ],
  },
  run: [
    { type: "trace", from: "Oyuncu", to: "203.0.113.50" },
    { type: "ping", from: "Oyuncu", to: "203.0.113.50" },
  ],
  ready: 0,
  steps: [
    {
      focus: ["Oyuncu", "EvR"],
      at: { link: 0, from: "Oyuncu", to: "EvR", payload: "ip", nth: 0 },
      tr: "Bilgisayarınız oyuna giden yolu durak durak yokluyor.",
      en: "Your computer feels out the route to the game, stop by stop.",
    },
    {
      focus: ["ISP", "Durak1"],
      at: { link: 2, from: "ISP", to: "Durak1", payload: "ip", nth: 0 },
      tr: "Kısa yol kapalı. Paket sağlayıcıdan sonra uzun yola sapıyor.",
      en: "The shortcut is closed, so your provider sends you the long way.",
    },
    {
      focus: ["Durak1", "Durak2"],
      at: { link: 3, from: "Durak1", to: "Durak2", payload: "ip", nth: 0 },
      tr: "Her durak pakete bakıp onu ilerletiyor. Her biri biraz zaman alıyor.",
      en: "Every stop reads the packet and passes it on. Each one takes a moment.",
    },
    {
      focus: ["Durak2", "OyunR", "OyunSrv"],
      at: { link: 6, from: "OyunR", to: "OyunSrv", payload: "ip", nth: 0 },
      tr: "Paket oyun sunucusuna varıyor. Ama bu, yolun yalnız yarısı.",
      en: "The packet reaches the game server. That's only half the trip.",
    },
    {
      focus: ["OyunSrv", "Oyuncu"],
      at: { link: 0, from: "EvR", to: "Oyuncu", payload: "ip", nth: 6 },
      tr: "Cevap size dönüyor. Bu gidiş dönüşün süresine ping deniyor.",
      en: "The answer comes back to you. That round trip is your ping.",
    },
  ],
  tryIt: [
    {
      tr: "Sağlayıcının kapalı portunu açın. Kısa yol açılır, durak sayısı düşer.",
      en: "Turn on the provider's closed port. The shortcut opens and there are fewer stops.",
    },
    {
      tr: "Kısa yol kapalıyken Durak 1'i kapatın. Oyuna artık ulaşılamaz.",
      en: "With the shortcut closed, turn off Stop 1. The game is out of reach.",
    },
  ],
};

const lamba: Story = {
  id: "lamba",
  group: "home",
  tr: {
    title: "Telefona dokununca lamba nasıl yanıyor?",
    ask: "Telefon ile lamba aynı odada. Komut neden evden çıkıp geri geliyor?",
    model: "Gerçekte bağlantı şifrelidir ve bazı lambalar evden çıkmadan da çalışır. Lamba burada tablet olarak çizildi.",
  },
  en: {
    title: "How does tapping your phone turn on a light?",
    ask: "Phone and bulb share a room. Why does the command leave the house?",
    model: "In reality the connection is encrypted, and some bulbs work without leaving home. The bulb is drawn as a tablet here.",
  },
  names: {
    Telefon: { tr: "Telefon", en: "Phone" },
    Lamba: { tr: "Lamba", en: "Bulb" },
    EvR: { tr: "Modem", en: "Home router" },
    SW1: { tr: "Mahalle kutusu", en: "Street cabinet" },
    DNS: { tr: "Adres rehberi", en: "Address book" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    Bulut: { tr: "Bulut sunucusu", en: "Cloud server" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-180, 320, newDevice("phone", "Telefon", { dhcpClient: true, wifi: wifi("ev", "12345678") })),
      at(20, 340, newDevice("tablet", "Lamba", { dhcpClient: true, wifi: wifi("ev", "12345678") })),
      at(40, 140, withIp(newDevice("homerouter", "EvR", { wifi: wifi("ev", "12345678"), gateway: "198.51.100.1", dns: "198.51.100.53" }), "Internet", "198.51.100.2", 24)),
      at(260, 30, sw("SW1")),
      at(260, 320, { ...host("server", "DNS", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "bulut.example", ip: "203.0.113.40" }] }),
      at(480, 100, router("ISP", ["198.51.100.1/24", "203.0.113.1/24"])),
      at(720, 240, { ...host("server", "Bulut", "203.0.113.40", "203.0.113.1"), web: true }),
    ],
    links: [
      link("Telefon", "wlan0", "EvR", "wlan0", "wireless"),
      link("Lamba", "wlan0", "EvR", "wlan1", "wireless"),
      link("EvR", "Internet", "SW1", "Fa0/1"),
      link("DNS", "eth0", "SW1", "Fa0/2"),
      link("SW1", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "Bulut", "eth0"),
    ],
  },
  run: [
    { type: "web", from: "Telefon", host: "bulut.example" },
    { type: "web", from: "Lamba", host: "bulut.example" },
  ],
  steps: [
    {
      focus: ["Telefon", "Lamba", "EvR"],
      at: { link: 0, from: "Telefon", to: "EvR", payload: "dhcp", nth: 0 },
      tr: "Telefon da lamba da aynı Wi-Fi'da. İkisi de modemden adres alıyor.",
      en: "Phone and bulb are on the same Wi-Fi. Both get an address from the router.",
    },
    {
      focus: ["Telefon", "DNS"],
      at: { link: 3, from: "SW1", to: "DNS", payload: "ip", nth: 0 },
      tr: "Düğmeye basıyorsunuz. Telefon üreticinin sunucusunun yerini soruyor.",
      en: "You tap the switch. Your phone asks where the maker's server is.",
    },
    {
      focus: ["EvR", "ISP", "Bulut"],
      at: { link: 5, from: "ISP", to: "Bulut", payload: "ip", nth: 0 },
      tr: "Komut evden çıkıyor ve üreticinin bulut sunucusuna gidiyor.",
      en: "The command leaves the house and goes to the maker's cloud server.",
    },
    {
      focus: ["Lamba", "EvR", "Bulut"],
      at: { link: 1, from: "Lamba", to: "EvR", payload: "ip", nth: 1 },
      tr: "Lamba da aynı sunucuya soruyor: Bana yeni bir komut var mı?",
      en: "The bulb asks that same server: anything new for me?",
    },
    {
      focus: ["Bulut", "Lamba"],
      at: { link: 1, from: "EvR", to: "Lamba", payload: "ip", nth: 2 },
      tr: "Cevap geliyor, lamba yanıyor. Komut bir oda için interneti dolaştı.",
      en: "The answer arrives and the light is on. All that way for one room.",
    },
  ],
  tryIt: [
    {
      tr: "Sağlayıcıyı kapatın. İnternet gidince komut buluta ulaşamaz.",
      en: "Turn off the provider. Without internet, the command can't reach the cloud.",
    },
    {
      tr: "Sağlayıcı kapalıyken telefondan lambaya ping atın. Ev içi yol hâlâ çalışır.",
      en: "With the provider off, ping the bulb from the phone. Inside the house it still works.",
    },
  ],
};

const eposta: Story = {
  id: "eposta",
  group: "internet",
  tr: {
    title: "E-postanız doğru kutuyu nasıl buluyor?",
    ask: "Gönder'e bastınız. Mektubunuz nereye gideceğini nereden biliyor?",
    model: "Gerçekte mektubu önce kendi posta servisiniz alır, alıcıya o iletir ve yol şifrelidir. Burada doğrudan gidiyor.",
  },
  en: {
    title: "How does your email find the right inbox?",
    ask: "You hit send. How does your letter know where to go?",
    model: "In reality your own mail service takes the letter first and passes it on, over an encrypted line. Here it goes direct.",
  },
  names: {
    Gonderen: { tr: "Siz", en: "You" },
    EvR: { tr: "Modem", en: "Home router" },
    SW1: { tr: "Mahalle kutusu", en: "Street cabinet" },
    DNS: { tr: "Adres rehberi", en: "Address book" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    PostaR: { tr: "Posta girişi", en: "Mail gateway" },
    PostaSrv: { tr: "Posta sunucusu", en: "Mail server" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-180, 300, { ...pc("Gonderen", "10.0.1.10", "10.0.1.1"), dns: "198.51.100.53" }),
      at(20, 180, router("EvR", ["10.0.1.1/24", "198.51.100.2/24"], { natOutside: "Gi0/1", gateway: "198.51.100.1" })),
      at(220, 120, sw("SW1")),
      at(220, 340, { ...host("server", "DNS", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "posta.example", ip: "203.0.113.25" }] }),
      at(420, 120, router("ISP", ["198.51.100.1/24", "192.0.2.1/30"], { ospf: true })),
      at(620, 120, router("PostaR", ["192.0.2.2/30", "203.0.113.1/24"], { ospf: true })),
      at(800, 280, { ...host("server", "PostaSrv", "203.0.113.25", "203.0.113.1"), mail: true }),
    ],
    links: [
      link("Gonderen", "eth0", "EvR", "Gi0/0"),
      link("EvR", "Gi0/1", "SW1", "Fa0/1"),
      link("DNS", "eth0", "SW1", "Fa0/2"),
      link("SW1", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "PostaR", "Gi0/0", "fiberSingle"),
      link("PostaR", "Gi0/1", "PostaSrv", "eth0"),
    ],
  },
  run: [{ type: "web", from: "Gonderen", host: "posta.example", service: "mail" }],
  steps: [
    {
      focus: ["Gonderen", "DNS"],
      at: { link: 2, from: "SW1", to: "DNS", payload: "ip", nth: 0 },
      tr: "Bilgisayarınız önce alıcının posta sunucusunun yerini soruyor.",
      en: "Your computer first asks where the recipient's mail server is.",
    },
    {
      focus: ["EvR", "ISP"],
      at: { link: 3, from: "SW1", to: "ISP", payload: "ip", nth: 0 },
      tr: "Yer belli oldu. Bağlantı evden çıkıp sağlayıcınıza gidiyor.",
      en: "Now it knows. The connection leaves home for your provider.",
    },
    {
      focus: ["ISP", "PostaR"],
      at: { link: 4, from: "ISP", to: "PostaR", payload: "ip", nth: 0 },
      tr: "Sağlayıcı yolu biliyor ve sizi alıcının posta ağına taşıyor.",
      en: "Your provider knows the way and carries you to the recipient's mail network.",
    },
    {
      focus: ["PostaR", "PostaSrv"],
      at: { link: 5, from: "PostaSrv", to: "PostaR", payload: "ip", nth: 1 },
      tr: "Posta sunucusu kapıyı açıyor ve kendini tanıtıyor.",
      en: "The mail server opens the door and introduces itself.",
    },
    {
      focus: ["EvR", "Gonderen"],
      at: { link: 0, from: "EvR", to: "Gonderen", payload: "ip", nth: 2 },
      tr: "Selam size ulaşıyor. Mektup artık teslim edilebilir.",
      en: "Its greeting reaches you. Now the letter can be handed over.",
    },
  ],
  tryIt: [
    {
      tr: "Posta sunucusunda e-posta servisini kapatın. Sunucu ayakta kalır ama mektup almaz.",
      en: "Turn off the mail service on the mail server. It stays up but takes no letters.",
    },
    {
      tr: "Adres rehberini kapatın. Posta sunucusu bulunamaz, mektup yola çıkmaz.",
      en: "Turn off the address book. The mail server can't be found, so the letter never leaves.",
    },
  ],
};

const okyanus: Story = {
  id: "okyanus",
  group: "internet",
  source: "https://blog.telegeography.com/2023-mythbusting-part-3",
  tr: {
    title: "Veriniz okyanusu nasıl geçiyor?",
    ask: "Başka kıtadaki bir siteyi açıyorsunuz. Uydudan mı, denizin altından mı?",
    model: "Yüzde 99 bir tahmindir, kesin hesabı yapılamıyor. Gerçekte pek çok kablo var, burada iki tane çizildi.",
  },
  en: {
    title: "How does your data cross the ocean?",
    ask: "You open a site on another continent. By satellite, or under the sea?",
    model: "The 99 percent is an estimate, an exact figure isn't possible. In reality there are many cables. Two are drawn here.",
  },
  names: {
    Istanbul: { tr: "İstanbul", en: "Istanbul" },
    AvrupaR: { tr: "Avrupa", en: "Europe" },
    Kiyi1: { tr: "Avrupa kıyısı", en: "European shore" },
    Kiyi2: { tr: "Amerika kıyısı", en: "American shore" },
    Yedek1: { tr: "Yedek kıyı 1", en: "Backup shore 1" },
    Yedek2: { tr: "Yedek kıyı 2", en: "Backup shore 2" },
    AmerikaR: { tr: "Amerika", en: "America" },
    NewYork: { tr: "New York", en: "New York" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-220, 260, pc("Istanbul", "10.1.0.10", "10.1.0.1")),
      at(-20, 180, router("AvrupaR", ["10.1.0.1/24", "192.0.2.1/30", "192.0.2.5/30"], { ospf: true })),
      at(180, 20, router("Kiyi1", ["192.0.2.2/30", "198.51.100.1/30"], { ospf: true })),
      at(490, 40, router("Kiyi2", ["198.51.100.2/30", "192.0.2.9/30"], { ospf: true })),
      at(200, 320, port(router("Yedek1", ["192.0.2.6/30", "198.51.100.5/30"], { ospf: true }), "Gi0/0", { cost: 40 })),
      at(460, 320, router("Yedek2", ["198.51.100.6/30", "192.0.2.13/30"], { ospf: true })),
      at(690, 180, router("AmerikaR", ["192.0.2.10/30", "192.0.2.14/30", "203.0.113.1/24"], { ospf: true })),
      at(910, 280, { ...host("server", "NewYork", "203.0.113.10", "203.0.113.1"), web: true }),
    ],
    links: [
      link("Istanbul", "eth0", "AvrupaR", "Gi0/0"),
      link("AvrupaR", "Gi0/1", "Kiyi1", "Gi0/0", "fiberSingle"),
      link("Kiyi1", "Gi0/1", "Kiyi2", "Gi0/0", "fiberSingle"),
      link("Kiyi2", "Gi0/1", "AmerikaR", "Gi0/0", "fiberSingle"),
      link("AvrupaR", "Gi0/2", "Yedek1", "Gi0/0", "fiberSingle"),
      link("Yedek1", "Gi0/1", "Yedek2", "Gi0/0", "fiberSingle"),
      link("Yedek2", "Gi0/1", "AmerikaR", "Gi0/1", "fiberSingle"),
      link("AmerikaR", "Gi0/2", "NewYork", "eth0"),
    ],
  },
  run: [{ type: "web", from: "Istanbul", host: "203.0.113.10" }],
  steps: [
    {
      focus: ["Kiyi1", "Kiyi2"],
      tr: "Kıtalar arası trafiğin yüzde 99'undan fazlası denizin altından gidiyor.",
      en: "More than 99 percent of traffic between continents goes under the sea.",
    },
    {
      focus: ["Istanbul", "AvrupaR"],
      at: { link: 0, from: "Istanbul", to: "AvrupaR", payload: "ip", nth: 0 },
      tr: "İstanbul'dan New York'taki bir siteyi açıyorsunuz. İstek yola çıkıyor.",
      en: "From Istanbul, you open a site in New York. The request sets off.",
    },
    {
      focus: ["AvrupaR", "Kiyi1"],
      at: { link: 1, from: "AvrupaR", to: "Kiyi1", payload: "ip", nth: 0 },
      tr: "Önünde iki kablo var. Yol, öncelikli olana dönüyor.",
      en: "Two cables lie ahead. The route takes the preferred one.",
    },
    {
      focus: ["Kiyi1", "Kiyi2"],
      at: { link: 2, from: "Kiyi1", to: "Kiyi2", payload: "ip", nth: 0 },
      tr: "İstek okyanusun dibindeki kabloda, ışık olarak ilerliyor.",
      en: "Down on the ocean floor, your request travels as light.",
    },
    {
      focus: ["AmerikaR", "NewYork"],
      at: { link: 7, from: "NewYork", to: "AmerikaR", payload: "ip", nth: 1 },
      tr: "New York'taki sunucu sayfayı aynı yoldan geri yolluyor.",
      en: "The server in New York sends the page back the same way.",
    },
    {
      focus: ["AvrupaR", "Istanbul"],
      at: { link: 0, from: "AvrupaR", to: "Istanbul", payload: "ip", nth: 1 },
      tr: "Sayfa açılıyor. Bu kablo kopsa bile yedeği hazır bekliyor.",
      en: "The page opens. If this cable ever breaks, a backup is waiting.",
    },
  ],
  tryIt: [
    {
      tr: "Avrupa kıyısını kapatın. Trafik kendiliğinden yedek kabloya geçer.",
      en: "Turn off the European shore. Traffic moves to the backup cable by itself.",
    },
    {
      tr: "Avrupa kıyısını da Yedek kıyı 1'i de kapatın. Karşıya yol kalmaz.",
      en: "Turn off both the European shore and Backup shore 1. No way across is left.",
    },
  ],
};

const kayip: Story = {
  id: "kayip",
  group: "internet",
  source: "https://engineering.fb.com/2021/10/05/networking-traffic/outage-details/",
  tr: {
    title: "Facebook internetten nasıl silindi?",
    ask: "Site yerinde duruyordu. Peki neden kimse bulamıyordu?",
    model: "Gerçekte yolları BGP adlı bir sistem duyurur, burada bir bağlantının kapanmasıyla gösterildi.",
  },
  en: {
    title: "How did Facebook vanish from the internet?",
    ask: "The site was still there. So why could nobody find it?",
    model: "In reality a system called BGP announces the routes. Here a closed link stands in for it.",
  },
  names: {
    Kisi: { tr: "Siz", en: "You" },
    EvR: { tr: "Modem", en: "Home router" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    Omurga1: { tr: "Omurga 1", en: "Backbone 1" },
    Omurga2: { tr: "Omurga 2", en: "Backbone 2" },
    SW1: { tr: "Switch", en: "Switch" },
    YetkiliDNS: { tr: "Adres sunucusu", en: "Address server" },
    Site: { tr: "Site", en: "Site" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-160, 300, { ...pc("Kisi", "10.0.0.10", "10.0.0.1"), dns: "203.0.113.53" }),
      at(40, 140, router("EvR", ["10.0.0.1/24", "198.51.100.2/24"], { natOutside: "Gi0/1", gateway: "198.51.100.1" })),
      at(230, 140, router("ISP", ["198.51.100.1/24", "192.0.2.1/30"], { routes: [{ net: "203.0.113.0", prefix: 24, via: "192.0.2.2" }] })),
      at(430, 100, router("Omurga1", ["192.0.2.2/30", "192.0.2.5/30"], { ospf: true, routes: [{ net: "198.51.100.0", prefix: 24, via: "192.0.2.1" }] })),
      at(630, 100, router("Omurga2", ["192.0.2.6/30", "203.0.113.1/24"], { ospf: true, gateway: "192.0.2.5" })),
      at(810, 140, sw("SW1")),
      at(660, 340, { ...host("server", "YetkiliDNS", "203.0.113.53", "203.0.113.1"), dnsRecords: [{ name: "sosyal.example", ip: "203.0.113.80" }] }),
      at(890, 340, { ...host("server", "Site", "203.0.113.80", "203.0.113.1"), web: true }),
    ],
    links: [
      link("Kisi", "eth0", "EvR", "Gi0/0"),
      link("EvR", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "Omurga1", "Gi0/0", "fiberSingle"),
      link("Omurga1", "Gi0/1", "Omurga2", "Gi0/0", "fiberSingle"),
      link("Omurga2", "Gi0/1", "SW1", "Gi0/1"),
      link("YetkiliDNS", "eth0", "SW1", "Fa0/1"),
      link("Site", "eth0", "SW1", "Fa0/2"),
    ],
  },
  run: [{ type: "web", from: "Kisi", host: "sosyal.example" }],
  steps: [
    {
      focus: ["Kisi", "YetkiliDNS"],
      at: { link: 0, from: "EvR", to: "Kisi", payload: "ip", nth: 0 },
      tr: "4 Ekim 2021. Facebook'un adresini soruyorsunuz, cevap geliyor.",
      en: "October 4, 2021. You ask for Facebook's address and get an answer.",
    },
    {
      focus: ["Omurga1", "Omurga2"],
      patch: { shutdown: [{ device: "Omurga1", port: "Gi0/1", value: true }] },
      tr: "Bakım sırasında verilen bir komut, şirketin kendi omurga ağını kesiyor.",
      en: "During maintenance, one command cuts the company's own backbone.",
    },
    {
      focus: ["ISP", "Omurga1", "YetkiliDNS"],
      at: { link: 2, from: "ISP", to: "Omurga1", payload: "ip", nth: 0 },
      tr: "Veri merkezine ulaşamayan adres sunucuları yayından çekiliyor. Sorunuz omurganın kapısında kalıyor.",
      en: "The address servers lose the data centers and go off the air. Your question stops at the backbone's door.",
    },
    {
      focus: ["Kisi", "YetkiliDNS", "Site"],
      tr: "Artık kimse adresi öğrenemiyor. Site duruyor ama yolu bilen yok.",
      en: "Now nobody can get the address. The site exists, but no one knows the way.",
    },
    {
      focus: ["Omurga1", "Omurga2", "Site"],
      patch: { shutdown: [{ device: "Omurga1", port: "Gi0/1", value: false }] },
      at: { link: 3, from: "Omurga2", to: "Omurga1", payload: "ip", nth: 1 },
      tr: "Bağlantı yaklaşık altı saat sonra geri geliyor. Site yeniden açılıyor.",
      en: "About six hours later, the connection comes back. The site opens again.",
    },
  ],
  tryIt: [
    {
      tr: "Omurga 1'in Gi0/1 portunu kapatın. Site yine kaybolur.",
      en: "Turn off port Gi0/1 on Backbone 1. The site vanishes again.",
    },
    {
      tr: "Port kapalıyken siteyi adıyla değil, 203.0.113.80 ile açmayı deneyin. O da açılmaz.",
      en: "With the port off, skip the name and open 203.0.113.80. That fails too.",
    },
  ],
};

const kart: Story = {
  id: "kart",
  group: "internet",
  tr: {
    title: "Kartınızı okutunca ne oluyor?",
    ask: "Kasadaki küçük cihaz, ödemenin geçeceğini nereden biliyor?",
    model: "Gerçekte bağlantı şifrelidir ve arada kart kuruluşu da vardır, burada cihaz doğrudan bankaya soruyor.",
  },
  en: {
    title: "What happens when you tap your card?",
    ask: "How does the little machine at the till know your payment is good?",
    model: "In reality the line is encrypted and a card network sits in between. Here the reader asks the bank directly.",
  },
  names: {
    POS: { tr: "Kart cihazı", en: "Card reader" },
    Musteri: { tr: "Müşteri", en: "Customer" },
    DukkanR: { tr: "Dükkân modemi", en: "Shop router" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    BankaFW: { tr: "Banka duvarı", en: "Bank firewall" },
    BankaSrv: { tr: "Banka", en: "Bank" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-180, 120, pc("POS", "10.10.0.10", "10.10.0.1")),
      at(-180, 340, pc("Musteri", "10.20.0.10", "10.20.0.1")),
      at(80, 200, router("DukkanR", ["10.10.0.1/24", "10.20.0.1/24", "198.51.100.2/24"], {
        ospf: true,
        acl: [rule(false, "any", "10.20.0.0/24", "203.0.113.0/24"), rule(true, "any", ANY, ANY)],
      })),
      at(340, 140, router("ISP", ["198.51.100.1/24", "192.0.2.1/30"], { ospf: true })),
      at(580, 140, withIp(withIp(newDevice("firewall", "BankaFW", {
        ospf: true,
        natOutside: null,
        acl: [
          rule(true, "tcp", "10.10.0.0/24", "203.0.113.80/32", 80),
          rule(true, "tcp", "203.0.113.80/32", "10.10.0.0/24"),
        ],
      }), "Gi0/0", "192.0.2.2", 30), "Gi0/1", "203.0.113.1", 24)),
      at(800, 240, { ...host("server", "BankaSrv", "203.0.113.80", "203.0.113.1"), web: true }),
    ],
    links: [
      link("POS", "eth0", "DukkanR", "Gi0/0"),
      link("Musteri", "eth0", "DukkanR", "Gi0/1"),
      link("DukkanR", "Gi0/2", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "BankaFW", "Gi0/0", "fiberSingle"),
      link("BankaFW", "Gi0/1", "BankaSrv", "eth0"),
    ],
  },
  run: [
    { type: "web", from: "POS", host: "203.0.113.80" },
    { type: "web", from: "Musteri", host: "203.0.113.80" },
  ],
  ready: 0,
  steps: [
    {
      focus: ["POS", "Musteri", "DukkanR"],
      tr: "Kart cihazı ile müşteriler aynı dükkânda ama ayrı ağlarda.",
      en: "The card reader and the customers share a shop, not a network.",
    },
    {
      focus: ["POS", "DukkanR", "ISP"],
      at: { link: 2, from: "DukkanR", to: "ISP", payload: "ip", nth: 0 },
      tr: "Kartı okutuyorsunuz. Cihaz bankaya soruyor: Bu ödeme olur mu?",
      en: "You tap your card. The reader asks the bank: is this payment OK?",
    },
    {
      focus: ["ISP", "BankaFW"],
      at: { link: 3, from: "ISP", to: "BankaFW", payload: "ip", nth: 0 },
      tr: "Bankanın güvenlik duvarı kimin sorduğuna bakıyor. Kart cihazına izin var.",
      en: "The bank's firewall checks who is asking. The card reader is allowed.",
    },
    {
      focus: ["BankaSrv", "POS"],
      at: { link: 4, from: "BankaSrv", to: "BankaFW", payload: "ip", nth: 1 },
      tr: "Banka onaylıyor ve cevap kasaya dönüyor.",
      en: "The bank says yes and the answer heads back to the till.",
    },
    {
      focus: ["Musteri", "DukkanR"],
      at: { link: 1, from: "Musteri", to: "DukkanR", payload: "ip", nth: 0 },
      tr: "Bir müşteri bankanın sunucusunu denerse daha dükkânda durduruluyor.",
      en: "If a customer tries the bank's server, they are stopped inside the shop.",
    },
  ],
  tryIt: [
    {
      tr: "Kart cihazından 203.0.113.80 adresine, yani Banka'ya ping atın. Duvar yalnız ödeme isteğini geçirir, ping düşer.",
      en: "Ping 203.0.113.80, the Bank, from the card reader. The firewall only lets payments through, so it fails.",
    },
    {
      tr: "Sağlayıcıyı kapatın. Kasa bankaya ulaşamaz, onay gelmez.",
      en: "Turn off the provider. The till can't reach the bank and no approval comes.",
    },
  ],
};

const sirket: Story = {
  id: "sirket",
  group: "work",
  tr: {
    title: "Koca şirkette kim nereye ulaşır?",
    ask: "Herkes aynı binada. Peki herkes her yere girebiliyor mu?",
    model: "Gerçekte şubeler arası hat şifrelidir, burada düz bir hat olarak çizildi.",
  },
  en: {
    title: "Who can reach what in a big company?",
    ask: "Everyone shares the building. Does everyone get into everything?",
    model: "In reality the line between branches is encrypted. Here it is drawn as a plain line.",
  },
  names: {
    Yazilim: { tr: "Yazılım", en: "Engineering" },
    Muhasebe: { tr: "Muhasebe", en: "Accounting" },
    Misafir: { tr: "Misafir", en: "Guest" },
    AP1: { tr: "Misafir Wi-Fi'ı", en: "Guest Wi-Fi" },
    SW1: { tr: "Ana switch", en: "Main switch" },
    MerkezR: { tr: "Merkez", en: "Head office" },
    Internet: { tr: "İnternet", en: "Internet" },
    FW1: { tr: "Güvenlik duvarı", en: "Firewall" },
    Sunucu: { tr: "Sunucu", en: "Server" },
    SubeR: { tr: "Şube", en: "Branch" },
    SubePC: { tr: "Şube çalışanı", en: "Branch employee" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-240, 340, pc("Yazilim", "10.10.0.10", "10.10.0.1")),
      at(-40, 340, pc("Muhasebe", "10.20.0.10", "10.20.0.1")),
      at(150, 360, withIp(newDevice("laptop", "Misafir", { wifi: wifi("misafir", "konuk123"), gateway: "10.30.0.1" }), "wlan0", "10.30.0.10")),
      at(150, 200, newDevice("ap", "AP1", { wifi: wifi("misafir", "konuk123") })),
      at(
        -20,
        60,
        port(
          port(
            port(
              port(
                newDevice("l3switch", "SW1", {
                  ipRouting: true,
                  ospf: true,
                  svis: [
                    { vlan: 10, ip: "10.10.0.1", prefix: 24 },
                    { vlan: 20, ip: "10.20.0.1", prefix: 24 },
                    { vlan: 30, ip: "10.30.0.1", prefix: 24 },
                  ],
                  acl: [
                    rule(false, "any", "10.10.0.0/24", "10.20.0.0/24"),
                    rule(false, "any", "10.30.0.0/24", "10.0.0.0/8"),
                    rule(true, "any", ANY, ANY),
                  ],
                }),
                "Gi0/1",
                { vlan: 10 }
              ),
              "Gi0/2",
              { vlan: 20 }
            ),
            "Gi0/3",
            { vlan: 30 }
          ),
          "Gi0/8",
          { routed: true, ip: "172.16.0.1", prefix: 30 }
        )
      ),
      at(260, 60, withIp(router("MerkezR", ["172.16.0.2/30", "172.16.0.5/30", "172.16.0.9/30"], { ospf: true, natOutside: "SFP0", gateway: "203.0.113.2" }), "SFP0", "203.0.113.1", 24)),
      at(260, -110, withIp(newDevice("cloud", "Internet", { gateway: "203.0.113.1" }), "SFP0", "203.0.113.2", 24)),
      at(
        500,
        -20,
        withIp(
          withIp(
            newDevice("firewall", "FW1", {
              ospf: true,
              natOutside: null,
              acl: [
                rule(true, "tcp", "10.10.0.0/24", "10.40.0.10/32", 80),
                rule(true, "tcp", "10.50.0.0/24", "10.40.0.10/32", 80),
                rule(true, "tcp", "10.40.0.10/32", "10.0.0.0/8"),
              ],
            }),
            "Gi0/0",
            "172.16.0.6",
            30
          ),
          "Gi0/1",
          "10.40.0.1",
          24
        )
      ),
      at(720, -20, { ...host("server", "Sunucu", "10.40.0.10", "10.40.0.1"), web: true }),
      at(500, 220, router("SubeR", ["172.16.0.10/30", "10.50.0.1/24"], { ospf: true })),
      at(720, 260, pc("SubePC", "10.50.0.10", "10.50.0.1")),
    ],
    links: [
      link("Yazilim", "eth0", "SW1", "Gi0/1"),
      link("Muhasebe", "eth0", "SW1", "Gi0/2"),
      link("Misafir", "wlan0", "AP1", "wlan0", "wireless"),
      link("AP1", "eth0", "SW1", "Gi0/3"),
      link("SW1", "Gi0/8", "MerkezR", "Gi0/0"),
      link("MerkezR", "Gi0/1", "FW1", "Gi0/0"),
      link("FW1", "Gi0/1", "Sunucu", "eth0"),
      link("MerkezR", "Gi0/2", "SubeR", "Gi0/0", "fiberSingle"),
      link("SubeR", "Gi0/1", "SubePC", "eth0"),
      link("MerkezR", "SFP0", "Internet", "SFP0", "fiberSingle"),
    ],
  },
  run: [
    { type: "web", from: "Yazilim", host: "10.40.0.10" },
    { type: "ping", from: "Yazilim", to: "10.20.0.10" },
    { type: "web", from: "Misafir", host: "203.0.113.2" },
    { type: "web", from: "SubePC", host: "10.40.0.10" },
  ],
  steps: [
    {
      focus: ["Yazilim", "Muhasebe", "Misafir", "SW1"],
      tr: "Yazılım, muhasebe ve misafirler aynı binada ama ayrı ağlarda.",
      en: "Engineering, accounting and guests share a building, not a network.",
    },
    {
      focus: ["Yazilim", "FW1", "Sunucu"],
      at: { link: 6, from: "Sunucu", to: "FW1", payload: "ip", nth: 1 },
      tr: "Yazılımcı kendi sunucusunu açıyor: izin var.",
      en: "A developer opens their own server: allowed.",
    },
    {
      focus: ["Yazilim", "SW1", "Muhasebe"],
      at: { link: 0, from: "Yazilim", to: "SW1", payload: "ip", nth: 2 },
      tr: "Aynı kişi muhasebenin dosyalarını istiyor: kapı kapalı.",
      en: "The same person asks for accounting's files: door closed.",
    },
    {
      focus: ["Misafir", "AP1", "Internet"],
      at: { link: 9, from: "MerkezR", to: "Internet", payload: "ip", nth: 0 },
      tr: "Misafir internete çıkıyor ama şirketin içini göremiyor.",
      en: "A guest gets online but can't see inside the company.",
    },
    {
      focus: ["SubePC", "SubeR", "Sunucu"],
      at: { link: 7, from: "SubeR", to: "MerkezR", payload: "ip", nth: 0 },
      tr: "Öteki şubedeki çalışan, sanki yan masadaymış gibi bağlanıyor.",
      en: "Someone at another branch connects as if they sat at the next desk.",
    },
  ],
  tryIt: [
    {
      tr: "Ana switch'teki muhasebe kuralını silin. Kimin içeri girdiğine bakın.",
      en: "Delete the accounting rule on the main switch. See who gets in.",
    },
    {
      tr: "Misafirden 10.40.0.10 sayfasını açmayı deneyin. İçeriye kapı kapalı kalır.",
      en: "Try the page at 10.40.0.10 from Guest. The way in stays closed.",
    },
  ],
};

const okul: Story = {
  id: "okul",
  group: "work",
  tr: {
    title: "Okulda öğrenci nereye girebiliyor?",
    ask: "Aynı okul, aynı switch. Yazıcı neden öğrenciye kapalı?",
    model: "Gerçekte kullanıcı girişi ve içerik filtresi de olabilir, burada yalnız ağların ayrılması var.",
  },
  en: {
    title: "Where can a student go on the school network?",
    ask: "Same school, same switch. Why is the printer closed to students?",
    model: "In reality there may be logins and content filters too. Here you only see the networks kept apart.",
  },
  names: {
    Ogr1: { tr: "Öğrenci 1", en: "Student 1" },
    Ogr2: { tr: "Öğrenci 2", en: "Student 2" },
    Ogretmen: { tr: "Öğretmen", en: "Teacher" },
    Yazici: { tr: "Yazıcı", en: "Printer" },
    SW1: { tr: "Switch", en: "Switch" },
    OkulSrv: { tr: "Okul sunucusu", en: "School server" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-240, 320, newDevice("pc", "Ogr1", { dhcpClient: true })),
      at(-40, 340, newDevice("pc", "Ogr2", { dhcpClient: true })),
      at(200, 340, { ...pc("Ogretmen", "10.20.0.10", "10.20.0.1"), dns: "10.30.0.10" }),
      at(420, 340, host("printer", "Yazici", "10.20.0.20", "10.20.0.1")),
      at(
        180,
        60,
        port(
          port(
            port(
              port(
                port(
                  newDevice("l3switch", "SW1", {
                    ipRouting: true,
                    dhcpRelay: "10.30.0.10",
                    svis: [
                      { vlan: 10, ip: "10.10.0.1", prefix: 24 },
                      { vlan: 20, ip: "10.20.0.1", prefix: 24 },
                      { vlan: 30, ip: "10.30.0.1", prefix: 24 },
                    ],
                    acl: [rule(false, "any", "10.10.0.0/24", "10.20.0.0/24"), rule(true, "any", ANY, ANY)],
                  }),
                  "Gi0/1",
                  { vlan: 10 }
                ),
                "Gi0/2",
                { vlan: 10 }
              ),
              "Gi0/3",
              { vlan: 20 }
            ),
            "Gi0/4",
            { vlan: 20 }
          ),
          "Gi0/5",
          { vlan: 30 }
        )
      ),
      at(560, 120, {
        ...host("server", "OkulSrv", "10.30.0.10", "10.30.0.1"),
        web: true,
        dhcpPool: { start: "10.10.0.100", end: "10.10.0.150" },
        dnsRecords: [{ name: "ders.okul.local", ip: "10.30.0.10" }],
      }),
    ],
    links: [
      link("Ogr1", "eth0", "SW1", "Gi0/1"),
      link("Ogr2", "eth0", "SW1", "Gi0/2"),
      link("Ogretmen", "eth0", "SW1", "Gi0/3"),
      link("Yazici", "eth0", "SW1", "Gi0/4"),
      link("OkulSrv", "eth0", "SW1", "Gi0/5"),
    ],
  },
  run: [
    { type: "web", from: "Ogr1", host: "ders.okul.local" },
    { type: "ping", from: "Ogr1", to: "10.20.0.20" },
  ],
  ready: 0,
  steps: [
    {
      focus: ["Ogr1", "SW1", "OkulSrv"],
      at: { link: 0, from: "Ogr1", to: "SW1", payload: "dhcp", nth: 0 },
      tr: "Öğrencinin bilgisayarı açılıyor ve okul ağından bir adres istiyor.",
      en: "A student's computer starts up and asks the school for an address.",
    },
    {
      focus: ["Ogr1", "OkulSrv"],
      at: { link: 4, from: "SW1", to: "OkulSrv", payload: "ip", nth: 0 },
      tr: "Öğrenci dersi açmak istiyor. Önce ders sayfasının yeri soruluyor.",
      en: "The student wants today's lesson. First: where is that page?",
    },
    {
      focus: ["OkulSrv", "Ogr1"],
      at: { link: 0, from: "SW1", to: "Ogr1", payload: "ip", nth: 2 },
      tr: "Ders sayfası açılıyor. Öğrencilere bu sunucu serbest.",
      en: "The lesson opens. Students are welcome on this server.",
    },
    {
      focus: ["Ogr1", "SW1", "Yazici"],
      at: { link: 0, from: "Ogr1", to: "SW1", payload: "ip", nth: 3 },
      tr: "Öğrenci bu kez öğretmenlerin yazıcısını deniyor.",
      en: "Next, the student tries the teachers' printer.",
    },
    {
      focus: ["SW1", "Ogretmen", "Yazici"],
      tr: "Kural devreye giriyor. Öğrenci ağından yazıcıya yol yok.",
      en: "A rule steps in. There is no way from the student network to the printer.",
    },
  ],
  tryIt: [
    {
      tr: "Öğretmenden yazıcıya ping atın. Aynı ağda oldukları için geçer.",
      en: "Ping the printer from the teacher. They share a network, so it works.",
    },
    {
      tr: "Okul sunucusunu kapatın. Öğrenci bilgisayarları adres alamaz.",
      en: "Turn off the school server. Student computers can't get an address.",
    },
  ],
};

const kafe: Story = {
  id: "kafe",
  group: "work",
  tr: {
    title: "Kafede Wi-Fi'a bağlanınca ne oluyor?",
    ask: "Şifreyi yazdınız ve internettesiniz. Arada ne oldu?",
    model: "Gerçekte bir giriş sayfası ve hız sınırı da olabilir, burada yalnız bağlanma var.",
  },
  en: {
    title: "What happens when you join cafe Wi-Fi?",
    ask: "You typed the password and you're online. What happened in between?",
    model: "In reality there may be a sign-in page and a speed limit. Here you only see the connection.",
  },
  names: {
    Konuk: { tr: "Telefonunuz", en: "Your phone" },
    AP1: { tr: "Kafe Wi-Fi'ı", en: "Cafe Wi-Fi" },
    SW1: { tr: "Switch", en: "Switch" },
    WLC: { tr: "Wi-Fi yöneticisi", en: "Wi-Fi manager" },
    KafeR: { tr: "Kafe modemi", en: "Cafe router" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    WebSrv: { tr: "Haber sitesi", en: "News site" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-220, 320, newDevice("phone", "Konuk", { dhcpClient: true, wifi: wifi("kafe", "hosgeldin") })),
      at(-20, 240, newDevice("lap", "AP1")),
      at(160, 100, sw("SW1")),
      at(160, 340, { ...host("wlc", "WLC", "10.0.0.5"), wifi: wifi("kafe", "hosgeldin") }),
      at(380, 100, router("KafeR", ["10.0.0.1/24", "198.51.100.2/24"], {
        dhcpPool: { start: "10.0.0.100", end: "10.0.0.150" },
        dns: "203.0.113.80",
        natOutside: "Gi0/1",
        gateway: "198.51.100.1",
      })),
      at(600, 100, router("ISP", ["198.51.100.1/24", "203.0.113.1/24"])),
      at(820, 260, { ...host("server", "WebSrv", "203.0.113.80", "203.0.113.1"), web: true, dnsRecords: [{ name: "haber.example", ip: "203.0.113.80" }] }),
    ],
    links: [
      link("Konuk", "wlan0", "AP1", "wlan0", "wireless"),
      link("AP1", "eth0", "SW1", "Fa0/1"),
      link("WLC", "eth0", "SW1", "Fa0/2"),
      link("SW1", "Gi0/1", "KafeR", "Gi0/0"),
      link("KafeR", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "WebSrv", "eth0"),
    ],
  },
  run: [{ type: "web", from: "Konuk", host: "haber.example" }],
  steps: [
    {
      focus: ["AP1", "WLC"],
      at: { link: 1, from: "AP1", to: "SW1", payload: "capwap", nth: 0 },
      tr: "Siz gelmeden önce Wi-Fi kutusu ayarlarını yöneticisinden alıyor.",
      en: "Before you walk in, the Wi-Fi box gets its settings from its manager.",
    },
    {
      focus: ["Konuk", "AP1", "KafeR"],
      at: { link: 0, from: "Konuk", to: "AP1", payload: "dhcp", nth: 0 },
      tr: "Telefonunuz bağlanıyor ve kafeden kendine bir adres istiyor.",
      en: "Your phone joins and asks the cafe for an address of its own.",
    },
    {
      focus: ["Konuk", "KafeR", "ISP"],
      at: { link: 4, from: "KafeR", to: "ISP", payload: "ip", nth: 0 },
      tr: "Bir haber sitesi açıyorsunuz. Önce sitenin yeri soruluyor.",
      en: "You open a news site. First: where does it live?",
    },
    {
      focus: ["ISP", "WebSrv"],
      at: { link: 5, from: "ISP", to: "WebSrv", payload: "ip", nth: 1 },
      tr: "Yer bulundu. Telefonunuz siteyle bağlantı kuruyor.",
      en: "Found it. Your phone connects to the site.",
    },
    {
      focus: ["WebSrv", "Konuk"],
      at: { link: 0, from: "AP1", to: "Konuk", payload: "ip", nth: 2 },
      tr: "Sayfa telefonunuzda. Site ise yalnız kafenin adresini görüyor.",
      en: "The page is on your phone. The site only ever saw the cafe's address.",
    },
  ],
  tryIt: [
    {
      tr: "Wi-Fi yöneticisini kapatın. Kafenin Wi-Fi'ı yayın yapamaz, telefon bağlanamaz.",
      en: "Turn off the Wi-Fi manager. The cafe Wi-Fi goes silent and your phone can't join.",
    },
    {
      tr: "Kafe modeminde DHCP havuzunu kapatın. Telefon Wi-Fi'a bağlanır ama adres alamaz.",
      en: "Turn off the DHCP pool on the cafe router. Your phone joins but gets no address.",
    },
  ],
};

const santral: Story = {
  id: "santral",
  group: "work",
  tr: {
    title: "Ofiste doğru telefon nasıl çalıyor?",
    ask: "200'ü tuşluyorsunuz. Santral o telefonun yerini nereden biliyor?",
    model: "Gerçekte konuşma sürekli akar, burada yalnız aramanın kurulması var.",
  },
  en: {
    title: "How does the right office phone ring?",
    ask: "You dial 200. How does the switchboard know where that phone is?",
    model: "In reality your voices flow nonstop. Here you only see the call being set up.",
  },
  names: {
    Masa1: { tr: "Masa 101", en: "Desk 101" },
    Masa2: { tr: "Masa 102", en: "Desk 102" },
    SW1: { tr: "Switch", en: "Switch" },
    Santral: { tr: "Santral", en: "Switchboard" },
    R1: { tr: "Kat geçişi", en: "Floor router" },
    Mudur: { tr: "Müdür 200", en: "Manager 200" },
  },
  doc: {
    version: 2,
    nodes: [
      at(-180, 320, { ...host("ipphone", "Masa1", "10.0.0.11", "10.0.0.1"), number: "101", callManager: "10.0.0.50" }),
      at(20, 340, { ...host("ipphone", "Masa2", "10.0.0.12", "10.0.0.1"), number: "102", callManager: "10.0.0.50" }),
      at(80, 120, sw("SW1")),
      at(260, 340, { ...host("server", "Santral", "10.0.0.50", "10.0.0.1"), telephony: true }),
      at(420, 120, router("R1", ["10.0.0.1/24", "10.0.1.1/24"])),
      at(660, 280, { ...host("ipphone", "Mudur", "10.0.1.15", "10.0.1.1"), number: "200", callManager: "10.0.0.50" }),
    ],
    links: [
      link("Masa1", "eth0", "SW1", "Fa0/1"),
      link("Masa2", "eth0", "SW1", "Fa0/2"),
      link("Santral", "eth0", "SW1", "Fa0/3"),
      link("SW1", "Gi0/1", "R1", "Gi0/0"),
      link("R1", "Gi0/1", "Mudur", "eth0"),
    ],
  },
  run: [{ type: "call", from: "Masa1", number: "200" }],
  steps: [
    {
      focus: ["Mudur", "R1", "Santral"],
      at: { link: 4, from: "Mudur", to: "R1", payload: "ip", nth: 0 },
      tr: "Müdürün telefonu açılınca santrale haber veriyor: 200 benim.",
      en: "When the manager's phone starts, it tells the switchboard: I'm 200.",
    },
    {
      focus: ["Masa1", "Santral"],
      at: { link: 0, from: "Masa1", to: "SW1", payload: "ip", nth: 0 },
      tr: "Öteki telefonlar da aynısını yapıyor. Santral böylece herkesi tanıyor.",
      en: "The other phones do the same. Now the switchboard knows everyone.",
    },
    {
      focus: ["Masa1", "Santral"],
      at: { link: 0, from: "Masa1", to: "SW1", payload: "ip", nth: 1 },
      tr: "Masa 101 şimdi 200'ü arıyor. İstek önce santrale gidiyor.",
      en: "Desk 101 dials 200. The request goes to the switchboard first.",
    },
    {
      focus: ["Santral", "R1", "Mudur"],
      at: { link: 4, from: "R1", to: "Mudur", payload: "ip", nth: 1 },
      tr: "Santral 200'ün yerini biliyor ve aramayı müdüre yolluyor.",
      en: "The switchboard knows where 200 is and passes the call to the manager.",
    },
    {
      focus: ["Mudur", "Masa1"],
      at: { link: 0, from: "SW1", to: "Masa1", payload: "ip", nth: 1 },
      tr: "Telefon açılıyor ve cevap arayana dönüyor. Konuşma başlayabilir.",
      en: "The phone is picked up and the caller gets the answer. Time to talk.",
    },
  ],
  tryIt: [
    {
      tr: "Masa 101'den 999'u arayın. Santral bu numarayı tanımaz.",
      en: "Dial 999 from Desk 101. The switchboard doesn't know that number.",
    },
    {
      tr: "Santrali kapatın. Telefonlar yerinde durur ama arama bağlanmaz.",
      en: "Turn off the switchboard. The phones are still there, but no call connects.",
    },
  ],
};

const kopan: Story = {
  id: "kopan",
  group: "work",
  tr: {
    title: "Kablo kopunca ağ nasıl ayakta kalıyor?",
    ask: "Yedek kablo hep takılı duruyor. Öyleyse neden kullanılmıyor?",
    model: "Gerçekte yedeğin açılması biraz sürebilir, burada hemen oluyor.",
  },
  en: {
    title: "How does a network survive a broken cable?",
    ask: "The spare cable is always plugged in. So why isn't it used?",
    model: "In reality the spare may take a moment to open. Here it happens at once.",
  },
  names: {
    SW1: { tr: "Switch 1", en: "Switch 1" },
    SW2: { tr: "Switch 2", en: "Switch 2" },
    SW3: { tr: "Switch 3", en: "Switch 3" },
    PC1: { tr: "Bilgisayar 1", en: "Computer 1" },
    PC2: { tr: "Bilgisayar 2", en: "Computer 2" },
    Sunucu: { tr: "Sunucu", en: "Server" },
  },
  doc: {
    version: 2,
    nodes: [
      at(300, 20, sw("SW1")),
      at(40, 200, sw("SW2")),
      at(560, 200, sw("SW3")),
      at(-140, 340, pc("PC1", "10.0.0.1")),
      at(160, 360, pc("PC2", "10.0.0.2")),
      at(690, 380, { ...host("server", "Sunucu", "10.0.0.10"), web: true }),
    ],
    links: [
      link("SW1", "Gi0/1", "SW2", "Gi0/1"),
      link("SW1", "Fa0/7", "SW3", "Fa0/7"),
      link("SW2", "Fa0/8", "SW3", "Fa0/8"),
      link("PC1", "eth0", "SW1", "Fa0/1"),
      link("PC2", "eth0", "SW2", "Fa0/1"),
      link("Sunucu", "eth0", "SW3", "Fa0/1"),
    ],
  },
  run: [{ type: "ping", from: "PC2", to: "10.0.0.10" }],
  steps: [
    {
      focus: ["SW1", "SW2", "SW3"],
      at: { link: 0, from: "SW1", to: "SW2", payload: "bpdu", nth: 0 },
      tr: "Switch'ler açılınca birbirine haber yolluyor ve bir lider seçiyor.",
      en: "The switches wake up, message each other and pick a leader.",
    },
    {
      focus: ["SW2", "SW3"],
      tr: "Yedek kablo bilerek kapalı. Açık kalsa mesajlar dönüp dururdu.",
      en: "The spare is closed on purpose. Left open, messages would circle forever.",
    },
    {
      focus: ["PC2", "SW2"],
      at: { link: 4, from: "PC2", to: "SW2", payload: "ip", nth: 0 },
      tr: "Bilgisayar 2 sunucuya sesleniyor. Kısa yol kapalı.",
      en: "Computer 2 calls the server. The short way is closed.",
    },
    {
      focus: ["SW2", "SW1", "SW3"],
      at: { link: 0, from: "SW2", to: "SW1", payload: "ip", nth: 0 },
      tr: "Mesaj liderin üstünden dolaşıp sunucuya gidiyor.",
      en: "So the message goes around, through the leader, to the server.",
    },
    {
      focus: ["Sunucu", "PC2"],
      at: { link: 4, from: "SW2", to: "PC2", payload: "ip", nth: 0 },
      tr: "Cevap aynı yoldan dönüyor. Yedek kablo sırasını bekliyor.",
      en: "The answer comes back the same way. The spare waits for its turn.",
    },
  ],
  tryIt: [
    {
      tr: "Switch 1'de Switch 3'e giden portu kapatın. Yedek kablo açılır, ping yine geçer.",
      en: "On Switch 1, turn off the port to Switch 3. The spare opens and ping still works.",
    },
    {
      tr: "Üç switch'te de döngü korumasını kapatın. Mesajlar dönüp durur, ağ tıkanır.",
      en: "Turn off loop protection on all three switches. Messages circle and flood the network.",
    },
  ],
};

export const stories: Story[] = [film, arama, mesaj, goruntulu, oyun, lamba, eposta, okyanus, kayip, kart, sirket, okul, kafe, santral, kopan, ...securityStories];

/** Yerleşimin genişletilmesi: gerçek boyutlu sunucular komşusunun portlarını örtmesin. */
const ROOM = { x: 1.3, y: 1.25 };

/** Hikâyeyi, cihazları o dildeki adlarıyla verir. Motor cihazı adından tanır, onun için ad her yerde birlikte değişir. */
export function localized(story: Story, lang: "tr" | "en"): Story {
  const name = (id: string) => story.names[id][lang];
  return {
    ...story,
    doc: {
      ...story.doc,
      nodes: story.doc.nodes.map((n) => ({ x: Math.round(n.x * ROOM.x), y: Math.round(n.y * ROOM.y), device: { ...n.device, id: name(n.device.id) } })),
      links: story.doc.links.map((l) => ({ ...l, a: name(l.a), b: name(l.b) })),
    },
    run: story.run.map((c) => ({ ...c, from: name(c.from) })),
    steps: story.steps.map((x) => ({
      ...x,
      focus: x.focus.map(name),
      ...(x.at && { at: { ...x.at, ...(x.at.from && { from: name(x.at.from) }), ...(x.at.to && { to: name(x.at.to) }) } }),
      ...(x.patch && {
        patch: {
          ...(x.patch.powered && { powered: Object.fromEntries(Object.entries(x.patch.powered).map(([id, on]) => [name(id), on])) }),
          ...(x.patch.shutdown && { shutdown: x.patch.shutdown.map((p) => ({ ...p, device: name(p.device) })) }),
        },
      }),
    })),
  };
}

/** Bu durakta ağın hâli: başlangıç belgesi ve buraya kadarki bütün değişiklikler. Geri sarınca değişiklik de geri alınır. */
export function docAt(story: Story, at: number): Doc {
  const patches = story.steps.slice(0, at + 1).flatMap((x) => x.patch ?? []);
  const nodes = story.doc.nodes.map((n) => {
    let device = n.device;
    for (const p of patches) {
      const powered = p.powered?.[device.id];
      if (powered !== undefined) device = { ...device, powered };
      for (const x of p.shutdown ?? []) if (x.device === device.id) device = port(device, x.port, { shutdown: x.value });
    }
    return { ...n, device };
  });
  return { ...story.doc, nodes };
}
