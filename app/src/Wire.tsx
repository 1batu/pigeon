// Kablo: uçlarda bağlantı ışığı ve port adı, ortada IP etiketi; kablo türüne göre çizgi stili.
import { BaseEdge, type EdgeProps } from "@xyflow/react";
import { CABLES, type Wire } from "./model";

export type WireView = { label: string; a: "up" | "down" | "blocked"; b: "up" | "down" | "blocked" };

export function WireEdge({ sourceX: sx, sourceY: sy, targetX: tx, targetY: ty, data, selected }: EdgeProps<Wire & { data: Wire["data"] & Partial<WireView> }>) {
  const len = Math.hypot(tx - sx, ty - sy) || 1;
  // Uçtan `d` piksel içeride, çizgiden `off` piksel yana kaymış nokta (cihaz görseli ve adının dışına düşsün).
  const at = (d: number, fromEnd: boolean, off = 0) => {
    const k = (fromEnd ? len - d : d) / len;
    return { x: sx + (tx - sx) * k - ((ty - sy) / len) * off, y: sy + (ty - sy) * k + ((tx - sx) / len) * off };
  };
  const short = len < 190;
  const ends = [
    { led: at(58, false), text: at(72, false, 13), state: data?.a, port: data?.aPort },
    { led: at(58, true), text: at(72, true, 13), state: data?.b, port: data?.bPort },
  ];
  const media = CABLES[data?.cable ?? "cat6"]?.media ?? "copper";
  return (
    <>
      <BaseEdge path={`M ${sx},${sy} L ${tx},${ty}`} className={`wire ${media} ${data?.cable} ${selected ? "selected" : ""}`} />
      {ends.map((e, i) => (
        <g key={i}>
          <circle cx={e.led.x} cy={e.led.y} r={3.5} className={`led ${e.state}`} />
          {!short && (
            <text x={e.text.x} y={e.text.y + 3} className="port-name" textAnchor="middle">
              {e.port}
            </text>
          )}
        </g>
      ))}
      {data?.label && (
        <text x={(sx + tx) / 2} y={(sy + ty) / 2 - 8} className="wire-label" textAnchor="middle">
          {data.label}
        </text>
      )}
    </>
  );
}
