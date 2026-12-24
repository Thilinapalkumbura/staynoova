"use client";

import { useState } from "react";

type Point = { label: string; value: number; bookings: number };

const SERIES = "#257de0"; // validated single-series color
const H = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 56 };

const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;
const short = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : `$${n}`);

/** Monthly revenue column chart with hover tooltip and a table view. */
export function RevenueChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  // Nice round top of the axis.
  const step = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / step) * step;
  const ticks = [0, top / 2, top];

  const W = 720;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / data.length;
  const barW = Math.min(24, slot - 2); // thin bars, ≥2px gap
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);

  return (
    <figure className="rounded-2xl border border-gray-200 p-5">
      <figcaption className="mb-3">
        <p className="font-semibold text-gray-900">Confirmed hotel revenue by check-in month</p>
        <p className="text-sm text-gray-600">Last 12 months and the next 3 (upcoming confirmed stays), in USD</p>
      </figcaption>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Monthly revenue column chart">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-gray-500 text-[11px]">
                {short(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = PAD.left + i * slot + (slot - barW) / 2;
            const h = Math.max(0, y(0) - y(d.value));
            const r = Math.min(4, h); // 4px rounded data end, square at the baseline
            return (
              <g key={d.label}>
                {h > 0 && (
                  <path
                    d={`M${x},${y(0)} V${y(d.value) + r} Q${x},${y(d.value)} ${x + r},${y(d.value)} H${x + barW - r} Q${x + barW},${y(d.value)} ${x + barW},${y(d.value) + r} V${y(0)} Z`}
                    fill={SERIES}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                  />
                )}
                <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="fill-gray-500 text-[11px]">
                  {d.label}
                </text>
                {i === peak && d.value > 0 && (
                  <text x={x + barW / 2} y={y(d.value) - 6} textAnchor="middle" className="fill-gray-700 text-[11px] font-semibold">
                    {short(d.value)}
                  </text>
                )}
                {/* Hit target bigger than the bar */}
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${d.label}: ${fmt(d.value)}, ${d.bookings} bookings`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                />
              </g>
            );
          })}
          <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="#9ca3af" strokeWidth={1} />
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%` }}
          >
            <p className="font-semibold text-gray-900">{data[hover].label}</p>
            <p className="text-gray-700">{fmt(data[hover].value)}</p>
            <p className="text-gray-500">{data[hover].bookings} bookings</p>
          </div>
        )}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-gray-700">Show as table</summary>
        <table className="mt-2 w-full max-w-md text-left">
          <thead className="text-xs uppercase text-gray-500">
            <tr>
              <th className="py-1">Month</th>
              <th className="py-1 text-right">Revenue</th>
              <th className="py-1 text-right">Bookings</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-t border-gray-100">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right">{fmt(d.value)}</td>
                <td className="py-1 text-right">{d.bookings}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
