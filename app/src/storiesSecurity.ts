// Kötü niyetliler grubu: savunmayı öğreten 6 güvenlik hikâyesi.
import type { Command } from "./engine";
import { ANY, at, host, link, pc, port, router, rule, sw } from "./exercises";
import { newDevice, withIp } from "./model";
import type { Story } from "./stories";

const wifi = (ssid: string, key: string) => ({ ssid, key });

// İki Wi-Fi ağı arasında geçiş gösterebilmek için telefona ikinci kablosuz port eklenir.
const dualPhone = (id: string, ssid: string, key: string) => {
  const base = newDevice("phone", id, { dhcpClient: true, wifi: wifi(ssid, key) });
  return { ...base, ports: [...base.ports, { ...base.ports[0], name: "wlan1" }] };
};

const sahteWifi: Story = {
  id: "sahte-wifi",
  group: "security",
  names: {
    Telefon: { tr: "Telefonunuz", en: "Your phone" },
    Sahte: { tr: "Sahte Wi-Fi", en: "Fake Wi-Fi" },
    Gercek: { tr: "Kafe Wi-Fi", en: "Cafe Wi-Fi" },
    SW1: { tr: "Switch", en: "Switch" },
    DNS: { tr: "Adres rehberi", en: "Address book" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    Site: { tr: "Site", en: "Site" },
  },
  tr: {
    title: "Kafedeki Wi-Fi gerçekten kafenin mi?",
    ask: "Listede iki ağ var, adları aynı. Hangisi kafenin?",
    model: "Gerçekte sitelerin çoğu şifrelidir. Yabancı sayfanın içini okuyamaz ama hangi siteye gittiğinizi görebilir.",
  },
  en: {
    title: "Is that really the cafe's Wi-Fi?",
    ask: "Two networks in the list, both with the same name. Which one is the cafe's?",
    model: "In reality most sites are encrypted. The stranger can't read the page, but can see which site you visit.",
  },
  doc: {
    version: 2,
    nodes: [
      at(-180, 260, dualPhone("Telefon", "Kafe", "misafir1")),
      at(40, 80, withIp(newDevice("homerouter", "Sahte", {
        wifi: wifi("Kafe", "misafir1"),
        svis: [{ vlan: 1, ip: "192.168.99.1", prefix: 24 }],
        dhcpPool: { start: "192.168.99.100", end: "192.168.99.150" },
        gateway: "198.51.100.1",
        dns: "198.51.100.53",
      }), "Internet", "198.51.100.10", 24)),
      at(40, 320, withIp(newDevice("homerouter", "Gercek", {
        wifi: wifi("Kafe", "misafir1"),
        gateway: "198.51.100.1",
        dns: "198.51.100.53",
      }), "Internet", "198.51.100.2", 24)),
      at(280, 180, sw("SW1")),
      at(280, 360, { ...host("server", "DNS", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "site.example", ip: "203.0.113.20" }] }),
      at(500, 180, router("ISP", ["198.51.100.1/24", "203.0.113.1/24"])),
      at(720, 180, { ...host("server", "Site", "203.0.113.20", "203.0.113.1"), web: true }),
    ],
    links: [
      link("Telefon", "wlan0", "Sahte", "wlan0", "wireless"),
      link("Telefon", "wlan1", "Gercek", "wlan0", "wireless"),
      link("Sahte", "Internet", "SW1", "Fa0/1"),
      link("Gercek", "Internet", "SW1", "Fa0/2"),
      link("DNS", "eth0", "SW1", "Fa0/3"),
      link("SW1", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "Site", "eth0"),
    ],
  },
  run: [{ type: "web", from: "Telefon", host: "site.example" }],
  steps: [
    {
      focus: ["Telefon", "Sahte", "Gercek"],
      tr: "Birini kafe kurdu, öbürünü bir yabancı. Adları da şifreleri de aynı.",
      en: "The cafe set up one, a stranger the other. Same name, same password.",
    },
    {
      focus: ["Telefon", "Sahte"],
      at: { link: 0, from: "Telefon", to: "Sahte", payload: "dhcp", nth: 0 },
      tr: "Telefonunuz sinyali güçlü olana bağlanıyor. O da yabancınınki.",
      en: "Your phone joins the stronger signal. It is the stranger's.",
    },
    {
      focus: ["Telefon", "Sahte", "Site"],
      at: { link: 2, from: "Sahte", to: "SW1", payload: "ip", nth: 0 },
      tr: "Artık açtığınız her site önce yabancının kutusundan geçiyor.",
      en: "Now every site you open goes through the stranger's box first.",
    },
    {
      focus: ["Telefon", "Gercek"],
      patch: { shutdown: [{ device: "Telefon", port: "wlan0", value: true }] },
      tr: "Görevliye sorup telefonu kafenin kendi ağına geçiriyorsunuz.",
      en: "You ask the staff and move your phone to the cafe's own network.",
    },
    {
      focus: ["Telefon", "Gercek", "Site"],
      at: { link: 3, from: "Gercek", to: "SW1", payload: "ip", nth: 0 },
      tr: "Trafiğiniz kafenin modeminden gidiyor. Yabancı artık bir şey görmüyor.",
      en: "Your traffic goes through the cafe's router. The stranger sees nothing.",
    },
  ],
  tryIt: [
    {
      tr: "Telefonunuzun kapalı Wi-Fi bağlantısını (wlan0) açın. Sayfalar yine yabancıdan geçer.",
      en: "Turn your phone's closed Wi-Fi link (wlan0) back on. Pages go through the stranger again.",
    },
    {
      tr: "Ardından Sahte Wi-Fi'ı kapatın. Telefon kendiliğinden kafenin ağına döner.",
      en: "Then turn off Fake Wi-Fi. The phone goes back to the cafe's network by itself.",
    },
  ],
};

const sahteAdres: Story = {
  id: "sahte-adres",
  group: "security",
  names: {
    PC: { tr: "Bilgisayarınız", en: "Your computer" },
    Modem: { tr: "Modem", en: "Modem" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    SahteR: { tr: "Sahte yol", en: "Fake route" },
    SahteDNS: { tr: "Sahte rehber", en: "Fake address book" },
    SahteSite: { tr: "Sahte site", en: "Fake site" },
    GercekR: { tr: "Gerçek yol", en: "Real route" },
    GercekDNS: { tr: "Gerçek rehber", en: "Real address book" },
    Banka: { tr: "Banka", en: "Bank" },
  },
  tr: {
    title: "Doğru adresi yazdınız, neden yanlış sitedesiniz?",
    ask: "Adresi harfi harfine yazdınız. Karşınıza neden başka bir site çıktı?",
    model: "Gerçekte tarayıcı böyle bir sitede sertifika uyarısı verir. O uyarıyı geçmeyin.",
  },
  en: {
    title: "Right address, wrong website?",
    ask: "You typed it letter for letter. So why did another site open?",
    model: "In reality your browser shows a certificate warning on a site like this. Never click past it.",
  },
  doc: {
    version: 2,
    nodes: [
      at(-220, 260, { ...pc("PC", "10.0.0.10", "10.0.0.1"), dns: "198.51.100.53" }),
      at(-40, 200, router("Modem", ["10.0.0.1/24", "192.0.2.2/30"], { natOutside: "Gi0/1", gateway: "192.0.2.1" })),
      at(160, 180, port(router("ISP", ["192.0.2.1/30", "192.0.2.5/30", "192.0.2.9/30"], { ospf: true }), "Gi0/2", { cost: 50 })),
      at(400, 40, router("SahteR", ["192.0.2.6/30", "198.51.100.1/24", "192.0.2.129/25"], { ospf: true })),
      at(620, -110, { ...host("server", "SahteDNS", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "banka.example", ip: "192.0.2.150" }] }),
      at(850, -10, withIp(newDevice("server", "SahteSite", { gateway: "192.0.2.129", web: true }), "eth0", "192.0.2.150", 25)),
      at(400, 300, port(router("GercekR", ["192.0.2.10/30", "198.51.100.1/24", "203.0.113.1/24"], { ospf: true }), "Gi0/0", { cost: 50 })),
      at(620, 230, { ...host("server", "GercekDNS", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "banka.example", ip: "203.0.113.80" }] }),
      at(850, 330, { ...host("server", "Banka", "203.0.113.80", "203.0.113.1"), web: true }),
    ],
    links: [
      link("PC", "eth0", "Modem", "Gi0/0"),
      link("Modem", "Gi0/1", "ISP", "Gi0/0"),
      link("ISP", "Gi0/1", "SahteR", "Gi0/0", "fiberSingle"),
      link("SahteR", "Gi0/1", "SahteDNS", "eth0"),
      link("SahteR", "Gi0/2", "SahteSite", "eth0"),
      link("ISP", "Gi0/2", "GercekR", "Gi0/0", "fiberSingle"),
      link("GercekR", "Gi0/1", "GercekDNS", "eth0"),
      link("GercekR", "Gi0/2", "Banka", "eth0"),
    ],
  },
  run: [{ type: "web", from: "PC", host: "banka.example" }],
  steps: [
    {
      focus: ["PC", "Modem"],
      at: { link: 0, from: "PC", to: "Modem", payload: "ip", nth: 0 },
      tr: "Bankanızın adını yazıyorsunuz. Bilgisayar adresini soruyor.",
      en: "You type your bank's name. Your computer asks for its address.",
    },
    {
      focus: ["ISP", "SahteDNS"],
      at: { link: 3, from: "SahteR", to: "SahteDNS", payload: "ip", nth: 0 },
      tr: "Biri yolu değiştirmiş. Soru sahte adres rehberine gidiyor.",
      en: "Someone has tampered with the route. The question goes to a fake address book.",
    },
    {
      focus: ["SahteSite", "PC"],
      at: { link: 4, from: "SahteSite", to: "SahteR", payload: "ip", nth: 1 },
      tr: "Sahte rehber yanlış adres veriyor. Açılan sayfa bankanın kopyası.",
      en: "The fake address book gives a wrong address. The page that opens is a copy.",
    },
    {
      focus: ["ISP", "GercekDNS"],
      patch: { shutdown: [{ device: "ISP", port: "Gi0/1", value: true }] },
      tr: "Sahte yol kapatılıyor. Soru artık gerçek rehbere gidecek.",
      en: "The fake route is closed. The question will now reach the real address book.",
    },
    {
      focus: ["Banka", "PC"],
      at: { link: 7, from: "Banka", to: "GercekR", payload: "ip", nth: 1 },
      tr: "Bu kez doğru adres geliyor ve gerçek banka açılıyor.",
      en: "This time the right address comes back and the real bank opens.",
    },
  ],
  tryIt: [
    {
      tr: "Gerçek rehberi kapatın. Adresi söyleyen kalmaz, banka açılmaz.",
      en: "Turn off the real address book. Nobody can give the address, so the bank won't open.",
    },
    {
      tr: "Sağlayıcı'nın Sahte yol'a giden portunu açın. Kopya site geri gelir.",
      en: "On Provider, turn on the port to Fake route. The copy comes back.",
    },
  ],
};

const dinleyen: Story = {
  id: "dinleyen",
  group: "security",
  names: {
    Siz: { tr: "Siz", en: "You" },
    YanMasa: { tr: "Yan masa", en: "Next desk" },
    Hub: { tr: "Eski hub", en: "Old hub" },
    Sunucu: { tr: "Sunucu", en: "Server" },
    Siz2: { tr: "Siz 2", en: "You 2" },
    YanMasa2: { tr: "Yan masa 2", en: "Next desk 2" },
    Switch: { tr: "Switch", en: "Switch" },
    Sunucu2: { tr: "Sunucu 2", en: "Server 2" },
  },
  tr: {
    title: "Yan masadaki sizi dinleyebilir mi?",
    ask: "İkiniz de aynı kutuya bağlısınız. Size gelen ona da gidiyor mu?",
    model: "Gerçekte sitelerin çoğu şifrelidir, dinleyen içeriği okuyamaz.",
  },
  en: {
    title: "Can the next desk listen in?",
    ask: "You are both plugged into the same box. Does what you receive reach them too?",
    model: "In reality most sites are encrypted, so a listener can't read the content.",
  },
  doc: {
    version: 2,
    nodes: [
      at(-220, 320, pc("Siz", "10.0.0.10")),
      at(-40, 340, host("laptop", "YanMasa", "10.0.0.20")),
      at(-40, 100, newDevice("hub", "Hub")),
      at(140, 320, { ...host("server", "Sunucu", "10.0.0.50"), web: true }),
      at(420, 320, pc("Siz2", "10.0.1.10")),
      at(600, 340, host("laptop", "YanMasa2", "10.0.1.20")),
      at(600, 100, sw("Switch")),
      at(780, 320, { ...host("server", "Sunucu2", "10.0.1.50"), web: true }),
    ],
    links: [
      link("Siz", "eth0", "Hub", "P1"),
      link("YanMasa", "eth0", "Hub", "P2"),
      link("Sunucu", "eth0", "Hub", "P3"),
      link("Siz2", "eth0", "Switch", "Fa0/1"),
      link("YanMasa2", "eth0", "Switch", "Fa0/2"),
      link("Sunucu2", "eth0", "Switch", "Fa0/3"),
    ],
  },
  run: [
    { type: "web", from: "Siz", host: "10.0.0.50" },
    { type: "web", from: "Siz2", host: "10.0.1.50" },
  ],
  steps: [
    {
      focus: ["Siz", "Hub", "Sunucu"],
      at: { link: 0, from: "Siz", to: "Hub", payload: "ip", nth: 0 },
      tr: "Solda eski bir hub var. Bilgisayarınız sunucudan bir sayfa istiyor.",
      en: "On the left is an old hub. Your computer asks the server for a page.",
    },
    {
      focus: ["Hub", "YanMasa"],
      at: { link: 1, from: "Hub", to: "YanMasa", payload: "ip", nth: 0 },
      tr: "Hub kimin nerede olduğunu bilmiyor. İsteği yan masaya da kopyalıyor.",
      en: "The hub doesn't know who is where. It copies the request to the next desk too.",
    },
    {
      focus: ["Hub", "YanMasa", "Sunucu"],
      at: { link: 1, from: "Hub", to: "YanMasa", payload: "ip", nth: 3 },
      tr: "Cevap da öyle. Size gelen sayfa yan masaya da düşüyor.",
      en: "The same goes for the answer. Your page lands on the next desk as well.",
    },
    {
      focus: ["Siz2", "Switch", "Sunucu2"],
      at: { link: 5, from: "Switch", to: "Sunucu2", payload: "ip", nth: 0 },
      tr: "Sağda hub yerine switch var. Kimin hangi portta olduğunu öğreniyor.",
      en: "On the right, a switch takes its place. It learns who is on which port.",
    },
    {
      focus: ["Switch", "YanMasa2", "Siz2"],
      at: { link: 3, from: "Switch", to: "Siz2", payload: "ip", nth: 1 },
      tr: "Cevap yalnız size geliyor. Yan masaya kopya gitmiyor.",
      en: "The answer comes only to you. The next desk gets no copy.",
    },
  ],
  tryIt: [
    {
      tr: "Siz'den Sunucu'ya ping atın. Mesajlar Yan masa'ya da gider.",
      en: "Ping Server from You. The messages reach Next desk too.",
    },
    {
      tr: "Siz 2'den Sunucu 2'ye ping atın. Mesajlar Yan masa 2'ye gitmez.",
      en: "Ping Server 2 from You 2. The messages don't reach Next desk 2.",
    },
  ],
};

const kamera: Story = {
  id: "kamera",
  group: "security",
  names: {
    Telefon: { tr: "Bilgisayarınız", en: "Your computer" },
    Kamera: { tr: "Bebek kamerası", en: "Baby camera" },
    SW1: { tr: "Ev ağı", en: "Home network" },
    Ev: { tr: "Açık modem", en: "Open router" },
    Duvar: { tr: "Güvenlik duvarı", en: "Firewall" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    Yabanci: { tr: "Yabancı", en: "Stranger" },
  },
  tr: {
    title: "Bebek kamerasını kim izliyor?",
    ask: "Bebek odasındaki kameranın görüntüsü evden dışarı çıkabilir mi?",
    model: "Gerçekte kameranın bir de parolası vardır, fabrika parolasını değiştirin. Kamera burada sunucu olarak çizildi.",
  },
  en: {
    title: "Who is watching the baby camera?",
    ask: "Can the picture from the baby's room leave the house?",
    model: "A real camera also has a password, so change the factory one. Here the camera is drawn as a server.",
  },
  doc: {
    version: 2,
    nodes: [
      at(-200, 120, host("laptop", "Telefon", "192.168.1.20", "192.168.1.1")),
      at(-200, 340, { ...host("server", "Kamera", "192.168.1.50", "192.168.1.1"), web: true }),
      at(0, 220, sw("SW1")),
      at(200, 180, port(router("Ev", ["192.168.1.1/24", "198.51.100.2/30", "198.51.100.6/30"], { ospf: true }), "Gi0/2", { cost: 50 })),
      at(400, 320, port(withIp(withIp(newDevice("firewall", "Duvar", { natOutside: "Gi0/1", ospf: true }), "Gi0/0", "198.51.100.5", 30), "Gi0/1", "198.51.100.10", 30), "Gi0/0", { cost: 50 })),
      at(560, 140, port(router("ISP", ["203.0.113.1/24", "198.51.100.1/30", "198.51.100.9/30"], { ospf: true }), "Gi0/2", { cost: 50 })),
      at(780, 180, pc("Yabanci", "203.0.113.99", "203.0.113.1")),
    ],
    links: [
      link("Telefon", "eth0", "SW1", "Fa0/1"),
      link("Kamera", "eth0", "SW1", "Fa0/2"),
      link("SW1", "Gi0/1", "Ev", "Gi0/0"),
      link("Ev", "Gi0/1", "ISP", "Gi0/1"),
      link("Ev", "Gi0/2", "Duvar", "Gi0/0"),
      link("Duvar", "Gi0/1", "ISP", "Gi0/2"),
      link("ISP", "Gi0/0", "Yabanci", "eth0"),
    ],
  },
  run: [
    { type: "web", from: "Yabanci", host: "192.168.1.50" },
    { type: "web", from: "Telefon", host: "192.168.1.50" },
  ],
  steps: [
    {
      focus: ["Kamera", "Ev", "Yabanci"],
      at: { link: 6, from: "Yabanci", to: "ISP", payload: "ip", nth: 0 },
      tr: "Evin dışından biri kameranızın adresini deniyor.",
      en: "Someone outside your home tries your camera's address.",
    },
    {
      focus: ["Ev", "Kamera"],
      at: { link: 3, from: "ISP", to: "Ev", payload: "ip", nth: 0 },
      tr: "Modem kapıyı açık bırakmış. İstek içeri giriyor.",
      en: "The router has left the door open. The request gets in.",
    },
    {
      focus: ["Kamera", "Yabanci"],
      at: { link: 1, from: "Kamera", to: "SW1", payload: "ip", nth: 1 },
      tr: "Kamera ayırt etmiyor. Görüntüyü yabancıya da gönderiyor.",
      en: "The camera can't tell the difference. It sends the picture to the stranger too.",
    },
    {
      focus: ["Ev", "Duvar", "ISP"],
      patch: { shutdown: [{ device: "Ev", port: "Gi0/1", value: true }] },
      tr: "Açık yolu kapatıyorsunuz. Dışarıdan gelenler artık güvenlik duvarına uğrayacak.",
      en: "You close the open path. Anything from outside now meets the firewall.",
    },
    {
      focus: ["Duvar", "Yabanci"],
      at: { link: 5, from: "ISP", to: "Duvar", payload: "ip", nth: 0 },
      tr: "Yabancı yeniden deniyor. Duvar onu içeri almıyor.",
      en: "The stranger tries again. The firewall keeps them out.",
    },
    {
      focus: ["Telefon", "Kamera"],
      at: { link: 0, from: "SW1", to: "Telefon", payload: "ip", nth: 1 },
      tr: "Siz evden kamerayı izlemeye devam ediyorsunuz.",
      en: "At home, you can still watch the camera.",
    },
  ],
  tryIt: [
    {
      tr: "Yabancı'dan 192.168.1.50 adresine ping atın. O da duvarda kalır.",
      en: "Ping 192.168.1.50 from Stranger. The firewall stops that too.",
    },
    {
      tr: "Açık modem'in Sağlayıcı'ya giden portunu açın. Yabancı kameraya yine ulaşır.",
      en: "On Open router, turn on the port to Provider. The stranger reaches the camera again.",
    },
  ],
};

const sel: Story = {
  id: "sel",
  group: "security",
  source: "https://www.sei.cmu.edu/blog/the-dyn-attack-who-participated-who-was-impacted/",
  names: {
    Siz: { tr: "Bilgisayarınız", en: "Your computer" },
    Modem: { tr: "Modem", en: "Home router" },
    Kamera1: { tr: "Kamera 1", en: "Camera 1" },
    Kamera2: { tr: "Kamera 2", en: "Camera 2" },
    SW1: { tr: "Switch", en: "Switch" },
    ISP: { tr: "Sağlayıcı", en: "Provider" },
    Dyn: { tr: "Adres rehberi", en: "Address book" },
    SW2: { tr: "Veri merkezi", en: "Data center" },
    Site: { tr: "Site", en: "Site" },
    YedekDNS: { tr: "Yedek rehber", en: "Spare address book" },
  },
  tr: {
    title: "Kameralar interneti nasıl çökertti?",
    ask: "2016'da Twitter bir anda açılmaz oldu. Suç neden kameralardaydı?",
    model: "Motor yoğunluk hesaplamaz, çöküş sunucunun kapanmasıyla gösterildi. Kameralar bilgisayar olarak çizildi. Kendi kameranızın fabrika parolasını değiştirin.",
  },
  en: {
    title: "How did cameras break the internet?",
    ask: "In 2016 Twitter suddenly stopped opening. Why were cameras to blame?",
    model: "The engine doesn't model heavy load, so a server that turns off stands in for the collapse. The cameras are drawn as computers. Change the factory password on your own camera.",
  },
  doc: {
    version: 2,
    nodes: [
      at(-220, 350, { ...pc("Siz", "10.0.0.10", "10.0.0.1"), dns: "198.51.100.53" }),
      at(-20, 290, router("Modem", ["10.0.0.1/24", "192.0.2.2/30"], { natOutside: "Gi0/1", gateway: "192.0.2.1" })),
      at(-40, 50, { ...pc("Kamera1", "192.0.2.130", "192.0.2.129"), dns: "198.51.100.53" }),
      at(140, 30, { ...pc("Kamera2", "192.0.2.131", "192.0.2.129"), dns: "198.51.100.53" }),
      at(190, 180, sw("SW1")),
      at(330, 260, withIp(router("ISP", ["192.0.2.1/30", "192.0.2.129/25", "198.51.100.1/24"]), "SFP0", "203.0.113.1", 24)),
      at(520, -60, { ...host("server", "Dyn", "198.51.100.53", "198.51.100.1"), dnsRecords: [{ name: "site.example", ip: "203.0.113.80" }] }),
      at(540, 280, sw("SW2")),
      at(760, 180, { ...host("server", "Site", "203.0.113.80", "203.0.113.1"), web: true }),
      at(780, 390, { ...host("server", "YedekDNS", "203.0.113.53", "203.0.113.1"), dnsRecords: [{ name: "site.example", ip: "203.0.113.80" }] }),
    ],
    links: [
      link("Siz", "eth0", "Modem", "Gi0/0"),
      link("Modem", "Gi0/1", "ISP", "Gi0/0"),
      link("Kamera1", "eth0", "SW1", "Fa0/1"),
      link("Kamera2", "eth0", "SW1", "Fa0/2"),
      link("SW1", "Gi0/1", "ISP", "Gi0/1"),
      link("ISP", "Gi0/2", "Dyn", "eth0"),
      link("ISP", "SFP0", "SW2", "SFP1", "fiberSingle"),
      link("Site", "eth0", "SW2", "Fa0/1"),
      link("YedekDNS", "eth0", "SW2", "Fa0/2"),
    ],
  },
  run: [
    { type: "dns", from: "Kamera1", name: "site.example" },
    { type: "dns", from: "Kamera2", name: "site.example" },
    { type: "web", from: "Siz", host: "site.example" },
  ],
  steps: [
    {
      focus: ["Kamera1", "Kamera2", "Dyn"],
      at: { link: 5, from: "ISP", to: "Dyn", payload: "ip", nth: 0 },
      tr: "21 Ekim 2016. Ele geçirilmiş çok sayıda kamera aynı adres rehberine yükleniyor.",
      en: "October 21, 2016. A huge number of hijacked cameras flood one address book.",
    },
    {
      focus: ["Kamera1", "Kamera2", "Dyn"],
      at: { link: 5, from: "ISP", to: "Dyn", payload: "ip", nth: 1 },
      tr: "Rehberi işleten Dyn bu kadar isteğe yetişemiyor.",
      en: "Dyn, the company running it, can't keep up.",
    },
    {
      focus: ["Dyn"],
      patch: { powered: { Dyn: false } },
      tr: "Rehber cevap veremez oluyor. Twitter ve Netflix ise hâlâ ayakta.",
      en: "The address book stops answering. Twitter and Netflix themselves are still up.",
    },
    {
      focus: ["Siz", "Dyn", "Site"],
      at: { link: 1, from: "Modem", to: "ISP", payload: "ip", nth: 0 },
      tr: "Siteyi açmak istiyorsunuz. Adresini söyleyecek kimse yok.",
      en: "You try to open a site. Nobody can tell you its address.",
    },
    {
      focus: ["Dyn", "YedekDNS", "Site"],
      tr: "İkinci bir rehber olsaydı siteler büyük olasılıkla açılırdı.",
      en: "With a second address book, the sites would most likely have opened.",
    },
  ],
  tryIt: [
    {
      tr: "Adı yazmak yerine 203.0.113.80 adresini açın. Site gelir, çünkü hiç çökmedi.",
      en: "Skip the name and open 203.0.113.80. The site loads, because it never went down.",
    },
    {
      tr: "Bilgisayarınızda DNS'i 203.0.113.53 yapın. Yedek rehber cevap verir, site adıyla da açılır.",
      en: "Set DNS on your computer to 203.0.113.53. The spare answers and the name works again.",
    },
  ],
};

const sizma: Story = {
  id: "sizma",
  group: "security",
  source: "https://www.commerce.senate.gov/services/files/24d3c229-4f2f-405d-b8db-a3a67f183883",
  names: {
    Tedarikci: { tr: "Klima firması", en: "AC company" },
    Yonetim: { tr: "Yönetim", en: "Management" },
    SW1: { tr: "Merkez", en: "Core switch" },
    Duvar: { tr: "Güvenlik duvarı", en: "Firewall" },
    KasaR: { tr: "Kasa yolu", en: "Checkout route" },
    Kasa: { tr: "Kasalar", en: "Checkouts" },
  },
  tr: {
    title: "Klimacıdan kasaya nasıl ulaştılar?",
    ask: "Bir mağazanın kart bilgileri klima firması üzerinden nasıl çalınır?",
    model: "Ağın çizimi temsilîdir. Burada yalnız ağları birbirinden ayırmanın etkisi görülür.",
  },
  en: {
    title: "How did they get from the air conditioning to the checkouts?",
    ask: "How do you steal a store's card data through its air conditioning company?",
    model: "The network drawn here is illustrative. It only shows what separating networks does.",
  },
  doc: {
    version: 2,
    nodes: [
      at(-220, 120, pc("Tedarikci", "10.10.0.10", "10.10.0.1")),
      at(-220, 340, pc("Yonetim", "10.30.0.10", "10.30.0.1")),
      at(
        20,
        200,
        port(
          port(
            port(
              port(
                newDevice("l3switch", "SW1", {
                  ipRouting: true,
                  ospf: true,
                  svis: [
                    { vlan: 10, ip: "10.10.0.1", prefix: 24 },
                    { vlan: 30, ip: "10.30.0.1", prefix: 24 },
                  ],
                }),
                "Gi0/1",
                { vlan: 10 }
              ),
              "Gi0/2",
              { vlan: 30 }
            ),
            "Gi0/7",
            { routed: true, ip: "172.16.0.1", prefix: 30 }
          ),
          "Gi0/8",
          { routed: true, ip: "172.16.0.5", prefix: 30, cost: 50 }
        )
      ),
      at(
        300,
        340,
        port(
          withIp(
            withIp(
              newDevice("firewall", "Duvar", {
                ospf: true,
                natOutside: null,
                acl: [rule(false, "any", "10.10.0.0/24", "10.20.0.0/24"), rule(true, "any", ANY, ANY)],
              }),
              "Gi0/0",
              "172.16.0.6",
              30
            ),
            "Gi0/1",
            "172.16.0.10",
            30
          ),
          "Gi0/0",
          { cost: 50 }
        )
      ),
      at(520, 180, port(router("KasaR", ["10.20.0.1/24", "172.16.0.2/30", "172.16.0.9/30"], { ospf: true }), "Gi0/2", { cost: 50 })),
      at(760, 220, { ...host("server", "Kasa", "10.20.0.10", "10.20.0.1"), web: true }),
    ],
    links: [
      link("Tedarikci", "eth0", "SW1", "Gi0/1"),
      link("Yonetim", "eth0", "SW1", "Gi0/2"),
      link("SW1", "Gi0/7", "KasaR", "Gi0/1"),
      link("SW1", "Gi0/8", "Duvar", "Gi0/0"),
      link("Duvar", "Gi0/1", "KasaR", "Gi0/2"),
      link("KasaR", "Gi0/0", "Kasa", "eth0"),
    ],
  },
  run: [
    { type: "web", from: "Tedarikci", host: "10.20.0.10" },
    { type: "web", from: "Yonetim", host: "10.20.0.10" },
  ],
  steps: [
    {
      focus: ["Tedarikci", "SW1"],
      at: { link: 0, from: "Tedarikci", to: "SW1", payload: "ip", nth: 0 },
      tr: "2013, Target mağazaları. Saldırganlar klima firmasının hesabıyla ağa giriyor.",
      en: "2013, Target stores. Attackers get in with the air conditioning company's login.",
    },
    {
      focus: ["SW1", "KasaR", "Kasa"],
      at: { link: 2, from: "SW1", to: "KasaR", payload: "ip", nth: 0 },
      tr: "Firmanın girdiği yerle kasalar arasında engel yok.",
      en: "Nothing stands between that login and the checkouts.",
    },
    {
      focus: ["Kasa", "Tedarikci"],
      at: { link: 5, from: "Kasa", to: "KasaR", payload: "ip", nth: 1 },
      tr: "Yaklaşık 40 milyon kartın bilgisi çalınıyor.",
      en: "Details of about 40 million cards are stolen.",
    },
    {
      focus: ["SW1", "Duvar"],
      patch: { shutdown: [{ device: "SW1", port: "Gi0/7", value: true }] },
      tr: "Şimdi araya bir güvenlik duvarı koyalım.",
      en: "Now let's put a firewall in between.",
    },
    {
      focus: ["Tedarikci", "Duvar"],
      at: { link: 3, from: "SW1", to: "Duvar", payload: "ip", nth: 0 },
      tr: "Klima firması kasalara ulaşamıyor. Yönetim hâlâ ulaşabiliyor.",
      en: "The AC company can't reach the checkouts. Management still can.",
    },
  ],
  tryIt: [
    {
      tr: "Yönetim'den 10.20.0.10 adresini açın. Duvar onu geçirir.",
      en: "Open 10.20.0.10 from Management. The firewall lets it through.",
    },
    {
      tr: "Merkez'in Kasa yolu'na giden portunu açın. Duvar atlanır, firma yine kasalara ulaşır.",
      en: "On Core switch, turn on the port to Checkout route. It bypasses the firewall and the company gets in again.",
    },
  ],
};

export const securityStories: Story[] = [sahteWifi, sahteAdres, dinleyen, kamera, sel, sizma];
