// Cihaz ekranının sağ sütunu: ayarlar, tablolar ve konsol. Port ayarları ön yüzde seçilen portundur.
import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from "react";
import type { AclRule, Device, DhcpPool, Port, SimEvent } from "./engine";
import type { S } from "./i18n";
import { Icon } from "./Icon";
import { addModule, hasConsole, isHost, isHybrid, isRouter, MODULES, portMedia, portOf, wireMbps, wiresOf, type DeviceNode, type Wire } from "./model";

export type Tab = "settings" | "tables" | "console";
type Props = {
  s: S;
  node: DeviceNode;
  edges: Wire[];
  /** Şu ana kadar olmuş olaylar, tablolar bunlardan türetilir. */
  past: SimEvent[];
  tab: Tab;
  onTab: (t: Tab) => void;
  /** Ön yüzde seçili port. */
  port: string;
  onChange: (d: Device) => void;
  onPort: (port: string) => void;
  onPlug: (port: string) => void;
  onUnplug: (wire: Wire) => void;
  console: ReactNode;
  wide: boolean;
  onWide: () => void;
};

/** Yazarken değil, alandan çıkınca (ya da Enter'da) kaydeder: yarım IP motoru hataya düşürmesin. */
export function Field({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      {...rest}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft.trim() !== value && onCommit(draft.trim())}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

/** Satır satır düzenlenen liste (rotalar, DNS kayıtları, erişim listesi...). Anlaşılmayan satır atılır. */
function Lines<T>({ label, hint, items, format, parse, onCommit }: { label: string; hint: string; items: T[]; format: (x: T) => string; parse: (line: string) => T | null; onCommit: (x: T[]) => void }) {
  const text = items.map(format).join("\n");
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const commit = () => {
    const parsed = draft.split("\n").flatMap((line) => parse(line.trim()) ?? []);
    if (parsed.map(format).join("\n") !== text) onCommit(parsed);
    else setDraft(text);
  };
  return (
    <label className="field">
      {label}
      <textarea rows={Math.max(2, items.length + 1)} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} spellCheck={false} />
      <small>{hint}</small>
    </label>
  );
}

/** Tek alan doluysa havuz tek adreslik sayılır, ikisi de boşsa havuz kalkar. */
function Pool({ s, pool, onCommit }: { s: S; pool: DhcpPool | null; onCommit: (p: DhcpPool | null) => void }) {
  /** Kullanıcının boşalttığı alan. Öbürünün değeri buraya geri yazılırsa havuz hiç kapatılamaz. */
  const [blank, setBlank] = useState<"start" | "end" | null>(null);
  // Uçlar farklıysa havuz dışarıdan (geri al, konsol) değişmiştir, iki değer de gösterilir.
  const shown = (k: "start" | "end") => (!pool || (blank === k && pool.start === pool.end) ? "" : pool[k]);
  return (["start", "end"] as const).map((k) => (
    <label className="row" key={k}>
      {k === "start" ? s.poolStart : s.poolEnd}
      <Field
        value={shown(k)}
        placeholder={k === "start" ? "10.0.0.100" : "10.0.0.150"}
        onCommit={(v) => {
          const next = { start: shown("start"), end: shown("end"), [k]: v };
          setBlank(v ? null : k);
          onCommit(next.start || next.end ? { start: next.start || next.end, end: next.end || next.start } : null);
        }}
      />
    </label>
  ));
}

const IP = String.raw`\d+\.\d+\.\d+\.\d+`;
const match = (re: string, line: string) => new RegExp(`^${re}$`, "i").exec(line);
const net = (s: string): [string, number] | null => (/^any$/i.test(s) ? ["0.0.0.0", 0] : match(`(${IP})(?:/(\\d+))?`, s) ? [s.split("/")[0], Number(s.split("/")[1] ?? 32)] : null);
const showNet = (ip: string, prefix: number) => (prefix === 0 ? "any" : `${ip}/${prefix}`);

function parseAcl(line: string): AclRule | null {
  const m = match(String.raw`(permit|deny)\s+(any|ip|icmp|tcp|udp)\s+(\S+)\s+(\S+)(?:\s+(\d+))?`, line);
  const src = m && net(m[3]);
  const dst = m && net(m[4]);
  if (!m || !src || !dst) return null;
  const proto = m[2].toLowerCase() === "ip" ? "any" : (m[2].toLowerCase() as AclRule["proto"]);
  return { permit: m[1].toLowerCase() === "permit", proto, src: src[0], srcPrefix: src[1], dst: dst[0], dstPrefix: dst[1], port: m[5] ? Number(m[5]) : null };
}

function Rows({ rows, empty }: { rows: (readonly [string, string])[]; empty: string }) {
  // Map: aynı anahtar yeniden öğrenilirse son değer kalır.
  const unique = [...new Map(rows)];
  if (!unique.length) return <p className="note">{empty}</p>;
  return (
    <table>
      <tbody>
        {unique.map(([k, v]) => (
          <tr key={k}>
            <td>{k}</td>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="section">
    <summary>
      {title}
      <Icon name="open" />
    </summary>
    {children}
  </details>
);

export function Inspector({ s, node, edges, past, tab, onTab, port, onPort, onChange, onPlug, onUnplug, console, wide, onWide }: Props) {
  const d = node.data;
  const wires = wiresOf(d.id, edges);
  const host = isHost(d.kind);
  const router = isRouter(d.kind);
  const hybrid = isHybrid(d.kind);
  const switching = d.kind === "switch" || d.kind === "l3switch";
  const p = d.ports.find((x) => x.name === port) ?? d.ports[0];
  const wire = p && wires.find((w) => portOf(d.id, w) === p.name);
  const set = (patch: Partial<Device>) => onChange({ ...d, ...patch });
  const setPort = (patch: Partial<Port>) => set({ ports: d.ports.map((x) => (x.name === p.name ? { ...x, ...patch } : x)) });
  const last = <T extends SimEvent["type"]>(type: T) => past.findLast((e): e is Extract<SimEvent, { type: T }> => e.type === type && "device" in e && e.device === d.id);
  const [lease, auto6, registered, joined] = [last("dhcpBound"), last("slaac"), last("phoneRegistered"), last("apJoined")];
  const check = (label: string, checked: boolean, on: (v: boolean) => void) => (
    <label className="row">
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => on(e.target.checked)} />
    </label>
  );
  const field = (label: string, value: string, on: (v: string) => void, more: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> = {}) => (
    <label className="row">
      {label}
      <Field value={value} onCommit={on} spellCheck={false} autoCapitalize="off" {...more} />
    </label>
  );
  const tabs: [Tab, string][] = [["settings", s.settings]];
  if (!["hub", "modem", "repeater"].includes(d.kind)) tabs.push(["tables", s.tables]);
  if (hasConsole(d.kind)) tabs.push(["console", s.console]);

  const portPart = () => {
    if (!p) return null;
    const media = portMedia(p.name);
    const data = media !== "console";
    const peer = wire && (wire.source === d.id ? wire.target : wire.source);
    return (
      <section>
        <h2>
          <select aria-label={s.port} value={p.name} onChange={(e) => onPort(e.target.value)}>
            {d.ports.map((x) => {
              const w = wires.find((w) => portOf(d.id, w) === x.name);
              return (
                <option key={x.name} value={x.name} label={w ? `${x.name}, ${w.source === d.id ? w.target : w.source}` : x.name} />
              );
            })}
          </select>
        </h2>
        <p className="note">
          {wire ? `${s.connected(peer!, portOf(peer!, wire))}. ${s.cable[wire.data.cable]}${wire.data.cable === "console" ? "" : `, ${s.speed(wireMbps(wire))}`}` : s.freePort}
        </p>
        <div className="links">
          {wire ? (
            <button type="button" onClick={() => onUnplug(wire)}>
              {s.unplug}
            </button>
          ) : (
            <button type="button" onClick={() => onPlug(p.name)}>
              {media === "wireless" ? s.connect : s.plugIn}
            </button>
          )}
          {!d.powered && !wire && d.ports.length > 1 && (
            <button type="button" onClick={() => set({ ports: d.ports.filter((x) => x.name !== p.name) })}>
              {s.remove}
            </button>
          )}
        </div>
        {data && check(s.portOpen, !p.shutdown, (v) => setPort({ shutdown: !v }))}
        {data && d.kind === "l3switch" && check(s.routedPort, !!p.routed, (routed) => setPort({ routed, ...(routed ? {} : { ip: null }) }))}
        {data && (host || p.routed) && !d.dhcpClient && (
          <>
            {field(s.ip, p.ip ?? "", (v) => setPort({ ip: v || null }), { placeholder: "10.0.0.1" })}
            {field(s.prefix, String(p.prefix), (v) => setPort({ prefix: Number(v) }), { type: "number", min: 0, max: 32 })}
          </>
        )}
        {data && host && !d.ip6Auto && (
          <>
            {field(s.ip6, p.ip6 ?? "", (v) => setPort({ ip6: v || null }), { placeholder: "2001:db8:1::10", className: "long" })}
            {p.ip6 && field(`${s.ip6}, ${s.prefix}`, String(p.prefix6 ?? 64), (v) => setPort({ prefix6: Number(v) }), { type: "number", min: 0, max: 128 })}
          </>
        )}
        {data && switching && !p.routed && (
          <>
            {check(s.trunk, p.trunk, (trunk) => setPort({ trunk }))}
            {!p.trunk && field(s.vlan, String(p.vlan), (v) => setPort({ vlan: Number(v) }), { type: "number", min: 1, max: 4094 })}
          </>
        )}
        {data && (router || (switching && d.stp && !p.routed)) && field(s.cost, String(p.cost ?? 10), (v) => setPort({ cost: Math.max(1, Number(v)) }), { type: "number", min: 1 })}
        {data && d.acl.length > 0 && check(s.aclBind, d.aclPorts.includes(p.name), (v) => set({ aclPorts: v ? [...d.aclPorts, p.name] : d.aclPorts.filter((x) => x !== p.name) }))}
      </section>
    );
  };

  const settings = () => (
    <>
      {check(s.power, d.powered, (powered) => set({ powered }))}
      {switching && check(s.stp, d.stp, (stp) => set({ stp }))}
      {d.kind === "l3switch" && check(s.ipRouting, !!d.ipRouting, (ipRouting) => set({ ipRouting }))}
      {["pc", "laptop", "phone", "tablet", "printer", "ipphone"].includes(d.kind) && check(s.dhcpClient, d.dhcpClient, (dhcpClient) => set({ dhcpClient }))}
      {d.dhcpClient && <p className={lease ? "ok" : "note"}>{lease ? `${lease.ip}/${lease.prefix}${lease.gateway ? `, ${s.gateway.toLocaleLowerCase(document.documentElement.lang)} ${lease.gateway}` : ""}` : s.dhcpPending}</p>}
      {host && !router && !d.dhcpClient && (
        <>
          {field(s.gateway, d.gateway ?? "", (v) => set({ gateway: v || null }), { placeholder: "10.0.0.254" })}
          {field(s.dns, d.dns ?? "", (v) => set({ dns: v || null }), { placeholder: "8.8.8.8" })}
        </>
      )}
      {host && !router && d.kind !== "cloud" && check(s.slaac, d.ip6Auto, (ip6Auto) => set({ ip6Auto }))}
      {host && !router && (d.ip6Auto ? <p className={auto6 ? "ok" : "note"}>{auto6 ? `${auto6.ip}/${auto6.prefix}, ${s.gateway6} ${auto6.gateway}` : s.slaacPending}</p> : field(s.gateway6, d.gateway6 ?? "", (v) => set({ gateway6: v || null }), { placeholder: "2001:db8:1::1", className: "long" }))}
      {d.kind === "ipphone" && (
        <>
          {field(s.phoneNumber, d.number ?? "", (v) => set({ number: v || null }), { placeholder: "101" })}
          {field(s.callManager, d.callManager ?? "", (v) => set({ callManager: v || null }), { placeholder: "10.0.0.10" })}
          <p className={registered?.ok ? "ok" : "bad"}>{registered?.ok ? s.phoneOk : s.phoneFail}</p>
        </>
      )}
      {d.kind === "lap" && <p className={joined?.controller ? "ok" : "bad"}>{joined?.controller ? s.lapJoined(joined.controller) : s.lapOrphan}</p>}
      {(d.kind === "wlc" || (d.kind !== "lap" && d.ports.some((x) => portMedia(x.name) === "wireless"))) &&
        (["ssid", "key"] as const).map((k) => (
          <label className="row" key={k}>
            {k === "ssid" ? s.ssid : s.wifiKey}
            <Field
              value={d.wifi?.[k] ?? ""}
              spellCheck={false}
              autoCapitalize="off"
              onCommit={(v) => {
                const wifi = { ssid: d.wifi?.ssid ?? "", key: d.wifi?.key ?? "", [k]: v };
                set({ wifi: wifi.ssid || wifi.key ? wifi : null });
              }}
            />
          </label>
        ))}

      {portPart()}

      <div className="sections">
        {d.kind === "server" && (
          <Section title={s.services}>
            {check(s.webServer, d.web, (web) => set({ web }))}
            {check(s.ftpServer, d.ftp, (ftp) => set({ ftp }))}
            {check(s.mailServer, d.mail, (mail) => set({ mail }))}
            {check(s.ntpServer, !!d.ntp, (ntp) => set({ ntp }))}
            {check(s.tftpServer, !!d.tftp, (tftp) => set({ tftp }))}
            {check(s.telephony, !!d.telephony, (telephony) => set({ telephony }))}
            <Lines
              label={s.dnsRecords}
              hint={s.dnsRecordsHint}
              items={d.dnsRecords}
              format={(r) => `${r.name} ${r.ip}`}
              parse={(l) => {
                const m = match(`(\\S+)\\s+(${IP})`, l);
                return m && { name: m[1], ip: m[2] };
              }}
              onCommit={(dnsRecords) => set({ dnsRecords })}
            />
          </Section>
        )}
        {(router || hybrid || d.kind === "server") && (
          <Section title={s.dhcpPool}>
            <Pool s={s} pool={d.dhcpPool ?? null} onCommit={(dhcpPool) => set({ dhcpPool })} />
            {(router || hybrid) && field(s.dhcpRelay, d.dhcpRelay ?? "", (v) => set({ dhcpRelay: v || null }), { placeholder: "10.0.9.10" })}
          </Section>
        )}
        {hybrid && (
          <Section title={s.svis}>
            <Lines
              label={s.svis}
              hint={s.svisHint}
              items={d.svis ?? []}
              format={(x) => `Vlan${x.vlan} ${x.ip}/${x.prefix}`}
              parse={(l) => {
                const m = match(`vlan\\s*(\\d+)\\s+(${IP})/(\\d+)`, l);
                return m && { vlan: Number(m[1]), ip: m[2], prefix: Number(m[3]) };
              }}
              onCommit={(svis) => set({ svis })}
            />
          </Section>
        )}
        {(router || hybrid) && (
          <>
            <Section title={s.routing}>
              {check(s.rip, d.rip, (rip) => set({ rip }))}
              {check(s.ospf, d.ospf, (ospf) => set({ ospf }))}
              <Lines
                label={s.routes}
                hint={s.routesHint}
                items={d.routes}
                format={(r) => `${r.net}/${r.prefix} via ${r.via}`}
                parse={(l) => {
                  const m = match(`(${IP})/(\\d+)\\s+(?:via\\s+)?(${IP})`, l);
                  return m && { net: m[1], prefix: Number(m[2]), via: m[3] };
                }}
                onCommit={(routes) => set({ routes })}
              />
              <Lines
                label={s.routes6}
                hint={s.routes6Hint}
                items={d.routes6}
                format={(r) => `${r.net}/${r.prefix} via ${r.via}`}
                parse={(l) => {
                  const m = match("([0-9a-f:]+)/(\\d+)\\s+(?:via\\s+)?([0-9a-f:]+)", l);
                  return m && { net: m[1], prefix: Number(m[2]), via: m[3] };
                }}
                onCommit={(routes6) => set({ routes6 })}
              />
            </Section>
            {router && (
              <Section title={s.subs}>
                <Lines
                  label={s.subs}
                  hint={s.subsHint}
                  items={d.ports.flatMap((x) => (x.subs ?? []).map((sub) => ({ port: x.name, ...sub })))}
                  format={(x) => `${x.port}.${x.vlan} ${x.ip}/${x.prefix}`}
                  parse={(l) => {
                    const m = match(`(\\S+)\\.(\\d+)\\s+(${IP})/(\\d+)`, l);
                    const on = m && d.ports.find((x) => x.name.toLowerCase() === m[1].toLowerCase());
                    return m && on ? { port: on.name, vlan: Number(m[2]), ip: m[3], prefix: Number(m[4]) } : null;
                  }}
                  onCommit={(subs) => set({ ports: d.ports.map((o) => ({ ...o, subs: subs.filter((x) => x.port === o.name).map(({ port: _, ...sub }) => sub) })) })}
                />
                <Lines
                  label={s.secondary}
                  hint={s.secondaryHint}
                  items={d.ports.flatMap((o) => (o.secondary ?? []).map((x) => ({ port: o.name, ...x })))}
                  format={(x) => `${x.port} ${x.ip}/${x.prefix}`}
                  parse={(l) => {
                    const m = match(`(\\S+)\\s+(${IP})/(\\d+)`, l);
                    const on = m && d.ports.find((x) => x.name.toLowerCase() === m[1].toLowerCase() && x.ip);
                    return m && on ? { port: on.name, ip: m[2], prefix: Number(m[3]) } : null;
                  }}
                  onCommit={(all) => set({ ports: d.ports.map((o) => ({ ...o, secondary: all.filter((x) => x.port === o.name).map(({ port: _, ...x }) => x) })) })}
                />
              </Section>
            )}
            <Section title="NAT">
              <label className="row">
                {s.natOutside}
                <select value={d.natOutside ?? ""} onChange={(e) => set({ natOutside: e.target.value || null })}>
                  <option value="">{s.off}</option>
                  {d.ports
                    .filter((x) => portMedia(x.name) !== "console")
                    .map((x) => (
                      <option key={x.name}>{x.name}</option>
                    ))}
                </select>
              </label>
            </Section>
            <Section title={s.acl}>
              <Lines
                label={s.acl}
                hint={s.aclHint}
                items={d.acl}
                format={(r) => `${r.permit ? "permit" : "deny"} ${r.proto} ${showNet(r.src, r.srcPrefix)} ${showNet(r.dst, r.dstPrefix)}${r.port ? ` ${r.port}` : ""}`}
                parse={parseAcl}
                onCommit={(acl) => set({ acl })}
              />
            </Section>
          </>
        )}
        {Object.values(MODULES).some((m) => m.kinds.includes(d.kind)) && (
          <Section title={s.addModule}>
            {d.powered ? (
              <p className="note">{s.moduleHint}</p>
            ) : (
              <div className="links">
                {Object.keys(MODULES)
                  .filter((m) => MODULES[m].kinds.includes(d.kind))
                  .map((m) => (
                    <button key={m} type="button" onClick={() => onChange(addModule(d, m))}>
                      {s.module[m]}
                    </button>
                  ))}
              </div>
            )}
          </Section>
        )}
      </div>
    </>
  );

  return (
    <>
      <div
        className="tabs"
        role="tablist"
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (!step) return;
          const next = tabs[(tabs.findIndex(([t]) => t === tab) + step + tabs.length) % tabs.length][0];
          onTab(next);
          e.currentTarget.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
        }}
      >
        {tabs.map(([t, name]) => (
          <button key={t} type="button" role="tab" data-tab={t} aria-selected={t === tab} tabIndex={t === tab ? 0 : -1} onClick={() => onTab(t)}>
            {name}
          </button>
        ))}
        {tab === "console" && (
          <button type="button" className="widen" onClick={onWide}>
            {wide ? s.narrower : s.wider}
          </button>
        )}
      </div>
      <div role="tabpanel" className="panel">
        {tab === "settings" && settings()}
        {tab === "tables" && (
          <>
            <h2>{host ? s.arpTable : s.macTable}</h2>
            <Rows
              empty={s.empty}
              rows={past.flatMap((e) =>
                e.type === "macLearned" && e.device === d.id && !host
                  ? [[e.mac, e.vlan === 1 ? e.port : `${e.port}, VLAN ${e.vlan}`] as const]
                  : e.type === "arpCached" && e.device === d.id
                    ? [[e.ip, e.mac] as const]
                    : [],
              )}
            />
          </>
        )}
        {tab === "console" && console}
      </div>
    </>
  );
}
