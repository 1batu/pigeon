# Pigeon

[English](README.md)

Ağ temellerini görselleştirerek öğreten simülatör. Tarayıcıda kayıt olmadan açılır, masaüstü sürümü de var (macOS, Windows, Linux).
Cihazları yerleştirin, kabloyla bağlayın, ping atın; paketlerin kabloda nasıl yürüdüğünü,
ARP'nin nasıl çözüldüğünü ve switch'in MAC tablosunu nasıl öğrendiğini adım adım izleyin.

## Özellikler

- **Cihazlar (22):** bilgisayar, dizüstü, sunucu, router, switch, L3 switch, hub, kablosuz erişim noktası, modem,
  İnternet bulutu, kablosuz ev router'ı, güvenlik duvarı, kablosuz denetleyici ve hafif erişim noktası, IP telefon,
  telefon, tablet, yazıcı, mesh düğümü, powerline adaptörü, tekrarlayıcı, köprü
- **Portlar ve kablolar:** adlandırılmış portlar, cihazın ön panelinde porta tıklayarak kablo takma, kablo türleri
  (Cat5, Cat5e, Cat6, Cat6a, çapraz, fiber, koaksiyel, seri, konsol, kablosuz, elektrik hattı), uçlarda bağlantı ışığı ve hız
- **Donanım:** cihazı ve portları açıp kapatma, kapalı cihaza modül takma (bakır, fiber, seri, kablosuz), port çıkarma
- **Fiziksel görünüm ve odalar:** sahneye oda çizme, cihazları konumlara yerleştirme, konumlar arası kablo özeti
- **Protokoller:** ARP, IPv4 ve IPv6 (alt ağ, ağ geçidi, statik rota, TTL; IPv6 komşu keşfi ve otomatik adres / SLAAC),
  ICMP ping ve tracert, UDP, TCP el sıkışması,
  DHCP ve DHCP aktarma, DNS, HTTP, FTP, e-posta, VLAN (access / trunk), VLAN'lar arası yönlendirme (alt arayüz),
  VLAN arayüzü (SVI) ile yönlendirme, STP (port maliyeti), RIP, OSPF, NAT, erişim listesi (porta bağlanabilir),
  durum bilgili güvenlik duvarı, NTP, TFTP, kablosuz ağ adı ve şifresi, kablosuz denetleyiciye katılma, IP telefon kaydı ve arama
- **Konsol:** her cihazda terminal, Türkçe ya da İngilizce çıktı. Bilgisayarda `ping`, `tracert`, `nslookup`, `curl`,
  `ftp`, `mail`, `ipconfig`, `arp -a`; router ve switch'te kademeli komut satırı (`enable`, `configure terminal`,
  `interface gi0/0.10`, `ip address`, `ip route`, `ip nat outside`, `router rip`, `router ospf`, `ip ospf cost`,
  `access-list`, `ip access-group in`, `ip helper-address`, `ipv6 address`, `ipv6 route`, `switchport`, `show ...`,
  `interface range`, `interface vlan`, `ip routing`, `no switchport`, `spanning-tree cost`, `ip address ... secondary`,
  `show ... | include`), kısaltma, Tab ve `?`
- **Görsel öğretim:** paket animasyonu, adım adım zaman çizgisi, olay günlüğü, çerçeve katmanları, MAC ve ARP tabloları
- **Alıştırmalar:** on iki bozuk ağ görevi ve otomatik kontrol
- **Nasıl çalışır?:** günlük hayattan 21 kısa hikâye. Filme basınca ne oluyor, mesajınız arkadaşınıza nasıl ulaşıyor, kafedeki Wi-Fi gerçekten kafenin mi. Bitince ağı kurcalayabilirsiniz
- **Bulmacalar:** on iki bozuk ağ, dördü zor. Kendi bozuk ağınızı da link olarak yollayabilirsiniz, açan kişi onarıp kaç hamlede yaptığını paylaşır
- **Wireshark:** seçilen kablodan geçen paketleri `.pcap` dosyası olarak indirme
- **Paylaşma:** ağın tamamı tek linke sığar, canlı hâli başka bir sayfaya gömülebilir
- **Eğitmen etkinliği:** dosyaya görev ve hedef ekleme, hedef başına puan, düzenleme parolası
- **Birlikte çalışma:** aynı ağdaki bilgisayarlar tek sahnede (masaüstü)
- **Ağım:** bilgisayarın bağlı olduğu gerçek ağı sahneye çizme (masaüstü)
- **Düzen:** geri al / yinele, cihaz adını değiştirme, yazı boyutu, pencereye duyarlı yerleşim
- **Dosya:** `.pigeon` aç / kaydet, otomatik kayıt
- **Dil:** Türkçe ve İngilizce

## Mimari

| Klasör | Ne |
|---|---|
| `engine/` | Rust simülasyon motoru (`sim.rs` simülasyon, `cli.rs` konsol, `pcap.rs` paket dosyası). Arayüzü bilmez. |
| `engine-wasm/` | Motoru WASM'a açan ince köprü (JSON giriş/çıkış). |
| `app/` | React arayüzü. Animasyon ve tablolar olay günlüğünden üretilir. |
| `src-tauri/` | Masaüstü kabuğu (Tauri 2), dosya pencereleri. |
| `art/` | Cihaz görsellerini üreten Blender betiği: `blender -b -P art/build.py -- switch --final` |

Motor ayrık olay simülasyonudur: her kablo atlaması 1 tik sürer. Her çalıştırmada ağ baştan oynatılır:
önce açılış (STP ağacı, RIP, DHCP), sonra komutlar sırayla; ARP, MAC ve NAT tabloları komutlar arasında korunur.
Cihaz ayarı tek bir veridir: panel de konsol da aynı ayarı değiştirir.

Bilinen sadeleştirmeler:

- STP, RIP ve OSPF açılışta bir kez hesaplanır; her komşuya tek duyuru paketi gösterilir (zamanlayıcı, yeniden yakınsama yok).
- DHCP aktarmada sunucu, aktaran router'a doğrudan bağlı bir ağda olmalıdır; sunucu tek havuz tutar.
- TCP yalnızca bağlantı kurulumunu ve tek istek-cevabı gösterir; yeniden gönderim ve pencere yok.
- FTP ve e-posta yalnızca oturum açılışını gösterir (dosya ya da ileti aktarımı yok).
- İnternet bulutu her adı çözer ve her servisten cevap verir.
- Kablo türü hızı etiketler ama süreyi değiştirmez; konsol kablosu takılmadan da konsol açılır.
- Fiziksel görünüm yerleşimi anlatır, kablo uzunluğu gibi fiziksel sınırları hesaplamaz.
- Güç açılışındaki animasyon yalnızca görseldir; simülasyonu bekletmez.
- Hafif erişim noktası denetleyiciyi yalnızca aynı ağda ve açılışta bir kez arar.
- IP telefonda yalnızca sinyalleşme vardır (kayıt, arama, kabul); ses akışı ve ses VLAN'ı yok.
- Güvenlik duvarında yalnızca iç ve dış taraf vardır (ayrı bölge / DMZ kuralı yok).
- Birlikte çalışmada son yazan kazanır; oturum şifresizdir ve yalnızca yerel ağ içindir.
- Etkinlik parolası ve mührü caydırıcıdır; sınav güvencesi sağlamaz.

- IPv6: bağlantı-yerel (fe80::) adresler ve yinelenen adres denetimi yok. NAT, DHCP, DNS kayıtları, erişim listesi,
  RIP ve OSPF yalnızca IPv4 içindir; IPv6'da yönlendirme statik rotalarla yapılır.

## Gereksinimler

- Node 22+
- Rust, **rustup** ile (WASM hedefi gerekir; `rust-toolchain.toml` hedefi otomatik ekler).
  Homebrew'un `rust` paketi WASM hedefi içermez; `rustup` PATH'te önce gelmelidir.

## Komutlar

```sh
npm install
npm run dev        # masaüstü uygulaması (Tauri)
npm run dev:web    # sadece tarayıcıda, http://localhost:5173
npm test           # motor testleri
npm run build      # kurulum paketi (bulunduğunuz işletim sistemi için)
```

Windows paketi Windows'ta derlenir; `.github/workflows/build.yml` macOS, Windows ve Linux için paket üretir.

## Lisans

MIT. Ayrıntı için [LICENSE](LICENSE).
