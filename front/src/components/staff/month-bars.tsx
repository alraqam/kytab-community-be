"use client";

import { useState } from "react";
import { formatNumber } from "@/lib/format";

const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return { short: MONTHS[(m - 1) % 12], full: `${y}-yil ${MONTHS[(m - 1) % 12]}` };
}

/**
 * Single-series monthly bar chart (one hue, no legend: the card title names it).
 * Hover/focus shows the value; the last bar is labelled; a visually hidden table
 * carries the data for screen readers.
 */
export function MonthBars({ data, label, unit }: { data: { month: string; count: number }[]; label: string; unit: string }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.count));
  const H = 140;

  return (
    <figure className="m-0">
      <div className="relative" aria-hidden>
        {/* recessive grid: baseline + half line */}
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border" style={{ top: H / 2 }} />
        <div className="flex items-end gap-[2px] border-b border-border" style={{ height: H }}>
          {data.map((d, i) => {
            const h = Math.max(2, (d.count / max) * (H - 22));
            const last = i === data.length - 1;
            const show = active === i || (active === null && last);
            return (
              <div
                key={d.month}
                className="group relative flex h-full flex-1 cursor-default items-end justify-center"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
              >
                {show && (
                  <span className="absolute z-10 rounded-lg bg-dark px-2 py-1 text-xs font-semibold whitespace-nowrap text-on-dark shadow-pop tabular-nums" style={{ bottom: h + 6 }}>
                    {formatNumber(d.count)}
                  </span>
                )}
                <span
                  className="block w-full max-w-10 rounded-t-[4px] bg-primary transition-opacity"
                  style={{ height: h, opacity: active === null || active === i ? 1 : 0.45 }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-[2px]">
          {data.map((d) => (
            <span key={d.month} className="flex-1 text-center text-xs text-muted">
              {monthLabel(d.month).short}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Oy</th>
            <th scope="col">{unit}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.month}>
              <th scope="row">{monthLabel(d.month).full}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
