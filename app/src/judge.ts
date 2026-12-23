// Hedeflerin denenmesi: her hedef temiz bir ağda ayrı koşulur, biri kalsa da ötekilerin puanı sayılır.
import type { Command, SimEvent, Topology } from "./engine";
import type { Goal } from "./model";

export const commandOf = ({ not: _, without: __, ...c }: Goal) => c as Command;

export async function judge(topology: Topology, goals: Goal[], simulate: (t: Topology, c: Command[]) => Promise<SimEvent[]>) {
  const res: boolean[] = [];
  for (const goal of goals) {
    // Silinen cihaz "ulaşamıyor" sayılmaz, yoksa ulaşılmaması gereken hedef cihaz silinerek geçilirdi.
    const there = topology.devices.some((d) => d.id === goal.from && d.powered);
    const net = goal.without ? { ...topology, devices: topology.devices.map((d) => (d.id === goal.without ? { ...d, powered: false } : d)) } : topology;
    const ev = await simulate(net, [commandOf(goal)]).catch(() => []);
    // Yayın fırtınası çıkan ağ hedefe ulaşsa da çalışıyor sayılmaz.
    const storm = ev.some((e) => e.type === "dropped" && e.reason === "transmitLimit");
    const reached = ev.some((e) => e.type === "pingSucceeded" || ((e.type === "webDone" || e.type === "callDone") && e.ok));
    res.push(there && !storm && reached === !goal.not);
  }
  return res;
}
