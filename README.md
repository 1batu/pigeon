# Pigeon

[Türkçe](README.tr.md)

A network simulator you can see. Put devices on the table, plug in the cables, run a ping and watch every packet travel. It runs in your browser and there is nothing to sign up for.

**[Open Pigeon](https://1batu.github.io/pigeon/)**

![Moving a computer, running a ping and opening the switch in Pigeon](docs/img/demo.gif)

I wanted a way to show someone how a network works without asking them to install anything or create an account first. Pigeon plays a ping one step at a time and says what is happening in plain words: PC1 asks who has 10.0.0.2, the switch passes the question to every other port, PC2 answers. When something fails, it tells you why.

## What you can do

Build a network from 22 devices and drag them around. Click one to look at its front panel, plug a cable into a real port, change its settings or open its console.

Run a ping, a traceroute, a web request or a phone call and step through it. Every step opens up to show the frame, layer by layer, along with the MAC and ARP tables at that moment.

Follow a story. What happens when you press play on a film, how a message reaches a friend, how Facebook dropped off the internet in 2021, who might be watching your baby camera. There are 21 of them, a few sentences each, and you can take the network apart when it ends.

Fix broken networks. There are 12 labs and 12 puzzles, four of them hard, and you can break a network yourself and send it to a friend as a link. They open it, repair it and tell you how many moves it took.

Take the packets with you. Download the traffic on a cable as a `.pcap` file and open it in Wireshark.

Share your work. A whole network fits in a link, and you can embed a live one in your own page. Wi-Fi passwords stay out of the link unless you choose to include them.

![The 22 devices in Pigeon](docs/img/devices.webp)

## What it simulates

| | |
|---|---|
| Switching | MAC learning, VLANs, trunks, STP |
| Routing | static routes, RIP, OSPF, inter-VLAN routing, SVIs |
| Addressing | IPv4, IPv6 with SLAAC, DHCP and relay, NAT |
| Security | access lists, a stateful firewall |
| Wireless | network names and passwords, a wireless controller |
| Services | DNS, HTTP, FTP, mail, NTP, TFTP, IP phones |

The router and switch console understands the commands you would expect from a CCNA course: `enable`, `configure terminal`, `interface`, `ip route`, `router ospf`, `access-list`, `show` and so on, with Tab and `?`.

It is a teaching tool and it simplifies some things. Routing protocols and STP settle once at startup, TCP shows the handshake and a single exchange, and cable type doesn't change timing. If you need to run real router images, use GNS3 or EVE-NG.

## Run it yourself

You need Node 22 or newer and Rust installed through rustup.

```sh
npm install
npm run dev:web    # in the browser, http://localhost:5173
npm run dev        # desktop app
npm test           # engine tests
```

If Homebrew's own `rust` package comes first in your PATH, the WebAssembly build will fail. Put rustup's version ahead of it.

## How it is built

The simulation engine is written in Rust and knows nothing about the interface. It takes a network and a list of commands and returns a list of events. The browser runs it as WebAssembly, and everything you see on screen, from the moving packets to the tables, is drawn from those events.

| Folder | |
|---|---|
| `engine/` | the simulator, the console and the pcap writer |
| `engine-wasm/` | a thin bridge to the browser |
| `app/` | the interface, in React |
| `src-tauri/` | the desktop shell |
| `art/` | the devices, modelled in Blender with Python |

The devices are original designs. To render one again, run `blender -b -P art/build.py -- switch --final`.

## Contributing

Found a network that behaves differently from the real thing? Open an issue and paste the share link. That is enough to reproduce it.

## License

[MIT](LICENSE). The bundled font, Hanken Grotesk, is under the [SIL Open Font License](app/src/font/OFL.txt).
