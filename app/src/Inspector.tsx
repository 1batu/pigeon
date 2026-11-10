import { useEffect, useState, type InputHTMLAttributes, useReducer } from "react";
import type { AclRule, Device, Port, SimEvent, Transmit } from "./engine";
import { Faceplate } from "./Faceplate";
import type { S } from "./i18n";
import { addModule, hasConsole, isHost, isHybrid, isRouter, MODULES, portMedia, portOf, wireMbps, wiresOf, wireUp, type DeviceNode, type Wire } from "./model";

type Props = {
  s: S;
  node?: DeviceNode;
  byId: Map<string, DeviceNode>;
  edges: Wire[];
  /** Şu ana kadar olmuş olaylar; tablolar bunlardan türetilir. */
  past: SimEvent[];
  picked?: Transmit;
  onChange: (d: Device) => void;
  onRename: (old: string, next: string) => void;
  onConsole: () => void;
};

/** Yazarken değil, alandan çıkınca (ya da Enter'da) kaydeder: yarım IP motoru hataya düşürmesin. */
function Field({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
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
      <small className="muted">{hint}</small>
    </label>
  );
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
  if (!unique.length) return <p className="muted">{empty}</p>;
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

function FrameView({ s, e }: { s: S; e: Transmit }) {
  const p = e.frame.payload;
  const eth: (readonly [string, string])[] = [[s.source, e.frame.src], [s.destination, e.frame.dst]];
  if (e.frame.vlan) eth.push(["VLAN", String(e.frame.vlan)]);
  const layers: [string, (readonly [string, string])[]][] = [["Ethernet", eth]];
  if (p.type === "ip") {
    layers.push(["IP", [[s.source, p.src], [s.destination, p.dst], ["TTL", String(p.ttl)]]]);
    const b = p.body;
    if (b.type === "udp" || b.type === "tcp") {
      layers.push([b.type.toUpperCase(), [[s.source, String(b.sport)], [s.destination, String(b.dport)]]]);
      const app = b.app;
      if (app.type === "dnsQuery" || app.type === "dnsAnswer") layers.push(["DNS", [["Name", app.name], ...(app.type === "dnsAnswer" ? [["Address", app.ip ?? "—"] as const] : [])]]);
      else if (app.type === "httpGet") layers.push(["HTTP", [["GET", app.host]]]);
      else if (app.type === "httpOk") layers.push(["HTTP", [["Status", "200 OK"]]]);
      else if (app.type === "sip") layers.push(["SIP", [["Message", app.op.toUpperCase()], ["Number", app.number]]]);
      else if (app.type === "hello" || app.type === "ready") layers.push([app.service.toUpperCase(), [["Message", app.type === "hello" ? "HELLO" : "220 Ready"]]]);
      else layers[layers.length - 1][1].push(["Flag", app.type.toUpperCase()]);
    } else layers.push(["ICMP", [["Type", b.type], ...("seq" in b ? [["Seq", String(b.seq)] as const] : [])]]);
  } else if (p.type === "dhcp") {
    layers.push(["DHCP", [["Op", p.op], ["Client", p.client], ["IP", p.ip ?? "—"], [s.gateway, p.gateway ?? "—"], ["DNS", p.dns ?? "—"], ["Server", p.server ?? "—"], ["Relay", p.relay ?? "—"]]]);
  } else if (p.type === "ndSolicit" || p.type === "ndAdvert") {
    layers.push(["ICMPv6", [["Type", p.type === "ndSolicit" ? "Neighbor solicitation" : "Neighbor advertisement"], ["Sender", p.sender], ["Target", p.target]]]);
  } else if (p.type === "routerAdvert") {
    layers.push(["ICMPv6", [["Type", "Router advertisement"], ["Prefix", `${p.prefix}/${p.prefixLen}`], ["Router", p.router]]]);
  } else if (p.type === "bpdu") {
    layers.push(["STP", [["Root", p.root]]]);
  } else if (p.type === "capwap") {
    layers.push(["CAPWAP", [["Type", p.join ? "Join response" : "Discovery request"]]]);
  } else if (p.type === "routeUpdate") {
    layers.push([p.proto.toUpperCase(), [["Networks", String(p.routes)]]]);
  } else {
    layers.push(["ARP", [["Sender IP", p.senderIp], ["Target IP", p.targetIp]]]);
  }
  return (
    <section>
      <h4>
        {s.frame} · {e.from} → {e.to}
      </h4>
      {layers.map(([name, rows]) => (
        <div className="layer" key={name}>
          <div className="layer-name">{name}</div>
          <Rows rows={rows} empty="" />
        </div>
      ))}
    </section>
  );
}

export function Inspector({ s, node, byId, edges, past, picked, onChange, onRename, onConsole }: Props) {
  // Ad kabul edilmezse alan eski ada dönsün diye her denemede yeniden kurulur.
  const [nameTry, retryName] = useReducer((n: number) => n + 1, 0);
  if (!node && !picked) return <p className="muted">{s.noSelection}</p>;
  const d = node?.data;
  const wires = d ? wiresOf(d.id, edges) : [];
  const setPort = (name: string, patch: Partial<Port>) => onChange({ ...d!, ports: d!.ports.map((p) => (p.name === name ? { ...p, ...patch } : p)) });
  const lease = d && past.findLast((e) => e.type === "dhcpBound" && e.device === d.id);
  const auto6 = d && past.findLast((e) => e.type === "slaac" && e.device === d.id);
  const host = d && isHost(d.kind);
  const registered = d && past.findLast((e) => e.type === "phoneRegistered" && e.device === d.id);
  const joined = d && past.findLast((e) => e.type === "apJoined" && e.device === d.id);
  const check = (label: string, checked: boolean, set: (v: boolean) => void) => (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );

  return (
    <>
      {d && (
        <>
          <header className="row head">
            <h3 className="grow">
              <Field key={d.id + nameTry} className="room-name device-rename" value={d.id} onCommit={(v) => (onRename(d.id, v), retryName())} aria-label={s.deviceName} title={s.deviceName} />
              <span className="muted">{s.kind[d.kind]}</span>
            </h3>
            {hasConsole(d.kind) && <button onClick={onConsole}>{s.console}</button>}
          </header>
          {check(s.power, d.powered, (powered) => onChange({ ...d, powered }))}
          {["pc", "laptop", "phone", "tablet", "printer", "ipphone"].includes(d.kind) && check(s.dhcpClient, d.dhcpClient, (dhcpClient) => onChange({ ...d, dhcpClient }))}
          {d.dhcpClient && (
            <p className={lease ? "ok" : "muted"}>
              {lease?.type === "dhcpBound" ? `${lease.ip}/${lease.prefix}${lease.gateway ? ` · ${s.gateway} ${lease.gateway}` : ""}` : s.dhcpPending}
            </p>
          )}
          {host && !isRouter(d.kind) && !d.dhcpClient && (
            <div className="row">
              <label className="field grow">
                {s.gateway}
                <Field value={d.gateway ?? ""} onCommit={(v) => onChange({ ...d, gateway: v || null })} placeholder="10.0.0.254" />
              </label>
              <label className="field grow">
                {s.dns}
                <Field value={d.dns ?? ""} onCommit={(v) => onChange({ ...d, dns: v || null })} placeholder="8.8.8.8" />
              </label>
            </div>
          )}
          {host && !isRouter(d.kind) && (
            <>
              {d.kind !== "cloud" && check(s.slaac, d.ip6Auto, (ip6Auto) => onChange({ ...d, ip6Auto }))}
              {d.ip6Auto ? (
                <p className={auto6 ? "ok" : "muted"}>{auto6?.type === "slaac" ? `${auto6.ip}/${auto6.prefix} · ${s.gateway6} ${auto6.gateway}` : s.slaacPending}</p>
              ) : (
                <label className="field">
                  {s.gateway6}
                  <Field value={d.gateway6 ?? ""} onCommit={(v) => onChange({ ...d, gateway6: v || null })} placeholder="2001:db8:1::1" />
                </label>
              )}
            </>
          )}
          {d.kind === "ipphone" && (
            <>
              <div className="row">
                <label className="field grow">
                  {s.phoneNumber}
                  <Field value={d.number ?? ""} onCommit={(v) => onChange({ ...d, number: v || null })} placeholder="101" />
                </label>
                <label className="field grow">
                  {s.callManager}
                  <Field value={d.callManager ?? ""} onCommit={(v) => onChange({ ...d, callManager: v || null })} placeholder="10.0.0.10" />
                </label>
              </div>
              <p className={registered?.type === "phoneRegistered" && registered.ok ? "ok" : "bad"}>{registered?.type === "phoneRegistered" && registered.ok ? s.phoneOk : s.phoneFail}</p>
            </>
          )}
          {(d.kind === "switch" || d.kind === "l3switch") && check(s.stp, d.stp, (stp) => onChange({ ...d, stp }))}
          {d.kind === "l3switch" && check(s.ipRouting, !!d.ipRouting, (ipRouting) => onChange({ ...d, ipRouting }))}
          {d.kind === "lap" && <p className={joined?.type === "apJoined" && joined.controller ? "ok" : "bad"}>{joined?.type === "apJoined" && joined.controller ? s.lapJoined(joined.controller) : s.lapOrphan}</p>}
          {d.kind !== "lap" && d.ports.some((p) => portMedia(p.name) === "wireless") && (
            <div className="row">
              {(["ssid", "key"] as const).map((k) => (
                <label className="field grow" key={k}>
                  {k === "ssid" ? s.ssid : s.wifiKey}
                  <Field
                    value={d.wifi?.[k] ?? ""}
                    onCommit={(v) => {
                      const wifi = { ssid: d.wifi?.ssid ?? "", key: d.wifi?.key ?? "", [k]: v };
                      onChange({ ...d, wifi: wifi.ssid || wifi.key ? wifi : null });
                    }}
                  />
                </label>
              ))}
            </div>
          )}

          <h4>{s.ports}</h4>
          <Faceplate device={d} edges={edges} byId={byId} />
          {d.ports.map((p) => {
            const wire = wires.find((w) => portOf(d.id, w) === p.name);
            const peer = wire && (wire.source === d.id ? wire.target : wire.source);
            const data = portMedia(p.name) !== "console";
            return (
              <div className="port" key={p.name}>
                <div className="row port-head">
                  <span className={`dot ${wire ? (wireUp(byId, wire) ? "up" : "down") : ""}`} />
                  <b>{p.name}</b>
                  <span className="muted grow">{wire ? `→ ${peer} · ${wire.data!.cable === "console" ? s.cable.console : s.speed(wireMbps(wire))}` : s.free}</span>
                  {!d.powered && !wire && d.ports.length > 1 && (
                    <button className="mini" onClick={() => onChange({ ...d, ports: d.ports.filter((x) => x.name !== p.name) })}>
                      {s.remove}
                    </button>
                  )}
                  {data && (
                    <label className="check small">
                      <input type="checkbox" checked={!p.shutdown} onChange={(e) => setPort(p.name, { shutdown: !e.target.checked })} />
                      {s.on}
                    </label>
                  )}
                </div>
                {data && isHybrid(d.kind) && d.kind === "l3switch" && wire && (
                  <label className="check small">
                    <input type="checkbox" checked={!!p.routed} onChange={(e) => setPort(p.name, { routed: e.target.checked, ...(e.target.checked ? {} : { ip: null }) })} />
                    {s.routedPort}
                  </label>
                )}
                {data && (host || p.routed) && !d.dhcpClient && (wire || p.ip) && (
                  <div className="row">
                    <label className="field grow">
                      {s.ip}
                      <Field value={p.ip ?? ""} onCommit={(v) => setPort(p.name, { ip: v || null })} placeholder="10.0.0.1" />
                    </label>
                    <label className="field narrow">
                      /
                      <Field type="number" min={0} max={32} aria-label={s.prefix} value={String(p.prefix)} onCommit={(v) => setPort(p.name, { prefix: Number(v) })} />
                    </label>
                  </div>
                )}
                {data && host && !d.ip6Auto && (wire || p.ip6) && (
                  <div className="row">
                    <label className="field grow">
                      {s.ip6}
                      <Field value={p.ip6 ?? ""} onCommit={(v) => setPort(p.name, { ip6: v || null })} placeholder="2001:db8:1::10" />
                    </label>
                    <label className="field narrow">
                      /
                      <Field type="number" min={0} max={128} aria-label={s.prefix} value={String(p.prefix6 ?? 64)} onCommit={(v) => setPort(p.name, { prefix6: Number(v) })} />
                    </label>
                  </div>
                )}
                {data && (isRouter(d.kind) || ((d.kind === "switch" || d.kind === "l3switch") && d.stp && !p.routed)) && wire && (
                  <div className="row">
                    <label className="field narrow">
                      {s.cost}
                      <Field type="number" min={1} value={String(p.cost ?? 10)} onCommit={(v) => setPort(p.name, { cost: Math.max(1, Number(v)) })} />
                    </label>
                    {d.acl.length > 0 && (
                      <label className="check small">
                        <input
                          type="checkbox"
                          checked={d.aclPorts.includes(p.name)}
                          onChange={(e) => onChange({ ...d, aclPorts: e.target.checked ? [...d.aclPorts, p.name] : d.aclPorts.filter((x) => x !== p.name) })}
                        />
                        {s.aclBind}
                      </label>
                    )}
                  </div>
                )}
                {data && (d.kind === "switch" || d.kind === "l3switch") && !p.routed && wire && (
                  <div className="row">
                    <label className="field narrow">
                      {s.vlan}
                      <Field type="number" min={1} max={4094} value={String(p.vlan)} onCommit={(v) => setPort(p.name, { vlan: Number(v) })} disabled={p.trunk} />
                    </label>
                    <label className="check small">
                      <input type="checkbox" checked={p.trunk} onChange={(e) => setPort(p.name, { trunk: e.target.checked })} />
                      {s.trunk}
                    </label>
                  </div>
                )}
              </div>
            );
          })}
          {Object.keys(MODULES).some((m) => MODULES[m].kinds.includes(d.kind)) &&
            (d.powered ? (
              <p className="muted small">{s.moduleHint}</p>
            ) : (
              <select value="" onChange={(e) => e.target.value && onChange(addModule(d, e.target.value))} aria-label={s.addModule} className="wide">
                <option value="">{s.addModule}</option>
                {Object.keys(MODULES)
                  .filter((m) => MODULES[m].kinds.includes(d.kind))
                  .map((m) => (
                    <option key={m} value={m}>
                      {s.module[m]}
                    </option>
                  ))}
              </select>
            ))}

          {(isRouter(d.kind) || isHybrid(d.kind) || d.kind === "server") && (
            <>
              <h4>{s.dhcpPool}</h4>
              <div className="row">
                {(["start", "end"] as const).map((k) => (
                  <label className="field grow" key={k}>
                    {k === "start" ? s.poolStart : s.poolEnd}
                    <Field
                      value={d.dhcpPool?.[k] ?? ""}
                      placeholder={k === "start" ? "10.0.0.100" : "10.0.0.150"}
                      onCommit={(v) => {
                        const pool = { start: d.dhcpPool?.start ?? "", end: d.dhcpPool?.end ?? "", [k]: v };
                        // Tek alan doluysa havuz tek adreslik sayılır; ikisi de boşsa havuz kalkar.
                        onChange({ ...d, dhcpPool: pool.start || pool.end ? { start: pool.start || pool.end, end: pool.end || pool.start } : null });
                      }}
                    />
                  </label>
                ))}
              </div>
            </>
          )}
          {d.kind === "server" && (
            <>
              <h4>{s.services}</h4>
              {check(s.webServer, d.web, (web) => onChange({ ...d, web }))}
              {check(s.ftpServer, d.ftp, (ftp) => onChange({ ...d, ftp }))}
              {check(s.mailServer, d.mail, (mail) => onChange({ ...d, mail }))}
              {check(s.ntpServer, !!d.ntp, (ntp) => onChange({ ...d, ntp }))}
              {check(s.tftpServer, !!d.tftp, (tftp) => onChange({ ...d, tftp }))}
              {check(s.telephony, !!d.telephony, (telephony) => onChange({ ...d, telephony }))}
              <Lines
                label={s.dnsRecords}
                hint={s.dnsRecordsHint}
                items={d.dnsRecords}
                format={(r) => `${r.name} ${r.ip}`}
                parse={(l) => {
                  const m = match(`(\\S+)\\s+(${IP})`, l);
                  return m && { name: m[1], ip: m[2] };
                }}
                onCommit={(dnsRecords) => onChange({ ...d, dnsRecords })}
              />
            </>
          )}
          {isHybrid(d.kind) && (
            <Lines
              label={s.svis}
              hint={s.svisHint}
              items={d.svis ?? []}
              format={(x) => `Vlan${x.vlan} ${x.ip}/${x.prefix}`}
              parse={(l) => {
                const m = match(`vlan\\s*(\\d+)\\s+(${IP})/(\\d+)`, l);
                return m && { vlan: Number(m[1]), ip: m[2], prefix: Number(m[3]) };
              }}
              onCommit={(svis) => onChange({ ...d, svis })}
            />
          )}
          {(isRouter(d.kind) || isHybrid(d.kind)) && (
            <>
              <h4>{s.routing}</h4>
              {check(s.rip, d.rip, (rip) => onChange({ ...d, rip }))}
              {check(s.ospf, d.ospf, (ospf) => onChange({ ...d, ospf }))}
              <label className="field">
                {s.dhcpRelay}
                <Field value={d.dhcpRelay ?? ""} onCommit={(v) => onChange({ ...d, dhcpRelay: v || null })} placeholder="10.0.9.10" />
              </label>
              <Lines
                label={s.routes}
                hint={s.routesHint}
                items={d.routes}
                format={(r) => `${r.net}/${r.prefix} via ${r.via}`}
                parse={(l) => {
                  const m = match(`(${IP})/(\\d+)\\s+(?:via\\s+)?(${IP})`, l);
                  return m && { net: m[1], prefix: Number(m[2]), via: m[3] };
                }}
                onCommit={(routes) => onChange({ ...d, routes })}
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
                onCommit={(routes6) => onChange({ ...d, routes6 })}
              />
              {isRouter(d.kind) && (
                <>
              <Lines
                label={s.subs}
                hint={s.subsHint}
                items={d.ports.flatMap((p) => (p.subs ?? []).map((sub) => ({ port: p.name, ...sub })))}
                format={(x) => `${x.port}.${x.vlan} ${x.ip}/${x.prefix}`}
                parse={(l) => {
                  const m = match(`(\\S+)\\.(\\d+)\\s+(${IP})/(\\d+)`, l);
                  const port = m && d.ports.find((p) => p.name.toLowerCase() === m[1].toLowerCase());
                  return m && port ? { port: port.name, vlan: Number(m[2]), ip: m[3], prefix: Number(m[4]) } : null;
                }}
                onCommit={(subs) => onChange({ ...d, ports: d.ports.map((p) => ({ ...p, subs: subs.filter((x) => x.port === p.name).map(({ port: _, ...sub }) => sub) })) })}
              />
              <Lines
                label={s.secondary}
                hint={s.secondaryHint}
                items={d.ports.flatMap((p) => (p.secondary ?? []).map((x) => ({ port: p.name, ...x })))}
                format={(x) => `${x.port} ${x.ip}/${x.prefix}`}
                parse={(l) => {
                  const m = match(`(\\S+)\\s+(${IP})/(\\d+)`, l);
                  const port = m && d.ports.find((p) => p.name.toLowerCase() === m[1].toLowerCase() && p.ip);
                  return m && port ? { port: port.name, ip: m[2], prefix: Number(m[3]) } : null;
                }}
                onCommit={(all) => onChange({ ...d, ports: d.ports.map((p) => ({ ...p, secondary: all.filter((x) => x.port === p.name).map(({ port: _, ...x }) => x) })) })}
              />
                </>
              )}
              <label className="field">
                {s.natOutside}
                <select value={d.natOutside ?? ""} onChange={(e) => onChange({ ...d, natOutside: e.target.value || null })} className="wide">
                  <option value="">{s.off}</option>
                  {d.ports
                    .filter((p) => portMedia(p.name) !== "console")
                    .map((p) => (
                      <option key={p.name}>{p.name}</option>
                    ))}
                </select>
              </label>
              <Lines
                label={s.acl}
                hint={s.aclHint}
                items={d.acl}
                format={(r) => `${r.permit ? "permit" : "deny"} ${r.proto} ${showNet(r.src, r.srcPrefix)} ${showNet(r.dst, r.dstPrefix)}${r.port ? ` ${r.port}` : ""}`}
                parse={parseAcl}
                onCommit={(acl) => onChange({ ...d, acl })}
              />
            </>
          )}

          {!["hub", "modem", "repeater"].includes(d.kind) && (
            <>
              <h4>{host ? s.arpTable : s.macTable}</h4>
              <Rows
                empty={s.empty}
                rows={past.flatMap((e) =>
                  e.type === "macLearned" && e.device === d.id && !host
                    ? [[e.mac, e.vlan === 1 ? e.port : `${e.port} · VLAN ${e.vlan}`] as const]
                    : e.type === "arpCached" && e.device === d.id
                      ? [[e.ip, e.mac] as const]
                      : [],
                )}
              />
            </>
          )}
        </>
      )}
      {picked && <FrameView s={s} e={picked} />}
    </>
  );
}
