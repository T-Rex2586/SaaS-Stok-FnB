"use client";

import { useMemo, useState } from "react";
import { formatRupiah } from "@/lib/formatters";

export interface TrendPoint {
  date: string;
  menuId: string;
  menuName: string;
  hppAmount: number;
}

const LINE_COLORS = ["#059669", "#e11d48", "#2563eb", "#d97706", "#7c3aed"];

export function HppTrendChart({ data }: { data: TrendPoint[] }) {
  const menus = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of data) {
      map.set(d.menuId, d.menuName);
    }
    return Array.from(map.entries()).map(([id, name], idx) => ({
      id,
      name,
      color: LINE_COLORS[idx % LINE_COLORS.length],
    }));
  }, [data]);

  const [selectedMenuId, setSelectedMenuId] = useState<string>("ALL");

  const filteredMenus =
    selectedMenuId === "ALL"
      ? menus
      : menus.filter((m) => m.id === selectedMenuId);

  const dates = useMemo(
    () => Array.from(new Set(data.map((d) => d.date))).sort(),
    [data]
  );

  if (data.length === 0 || dates.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        Belum ada data riwayat tren HPP pada periode ini.
      </div>
    );
  }

  const visiblePoints = data.filter(
    (d) => selectedMenuId === "ALL" || d.menuId === selectedMenuId
  );
  const amounts = visiblePoints.map((d) => d.hppAmount);
  const minVal = Math.max(0, Math.min(...amounts) * 0.9);
  const maxVal = Math.max(...amounts) * 1.08 || 10000;
  const range = Math.max(1000, maxVal - minVal);

  const width = 640;
  const height = 220;
  const padLeft = 58;
  const padRight = 20;
  const padTop = 16;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  function xForIndex(i: number) {
    if (dates.length <= 1) return padLeft + plotW / 2;
    return padLeft + (i / (dates.length - 1)) * plotW;
  }

  function yForVal(val: number) {
    return padTop + plotH - ((val - minVal) / range) * plotH;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {menus.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() =>
                setSelectedMenuId((prev) => (prev === m.id ? "ALL" : m.id))
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                selectedMenuId === "ALL" || selectedMenuId === m.id
                  ? "border-slate-300 bg-white text-slate-800"
                  : "border-slate-100 bg-slate-50 text-slate-400"
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: m.color }}
              />
              {m.name}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[320px] h-auto"
        >
          {[0, 0.5, 1].map((t) => {
            const val = minVal + range * t;
            const y = yForVal(val);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft - 6}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                >
                  {formatRupiah(val)}
                </text>
              </g>
            );
          })}

          {filteredMenus.map((menu) => {
            const pts = data
              .filter((d) => d.menuId === menu.id)
              .sort((a, b) => a.date.localeCompare(b.date));
            if (pts.length === 0) return null;

            const pathD = pts
              .map((p, idx) => {
                const dIdx = dates.indexOf(p.date);
                const x = xForIndex(dIdx);
                const y = yForVal(p.hppAmount);
                return `${idx === 0 ? "M" : "L"} ${x} ${y}`;
              })
              .join(" ");

            return (
              <g key={menu.id}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={menu.color}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {pts.map((p) => {
                  const dIdx = dates.indexOf(p.date);
                  const x = xForIndex(dIdx);
                  const y = yForVal(p.hppAmount);
                  return (
                    <circle
                      key={`${menu.id}-${p.date}`}
                      cx={x}
                      cy={y}
                      r={3.5}
                      fill={menu.color}
                    >
                      <title>{`${menu.name} (${p.date}): ${formatRupiah(p.hppAmount)}`}</title>
                    </circle>
                  );
                })}
              </g>
            );
          })}

          {dates.map((d, i) => {
            const showLabel =
              i === 0 ||
              i === dates.length - 1 ||
              i === Math.floor(dates.length / 2);
            if (!showLabel) return null;
            return (
              <text
                key={d}
                x={xForIndex(i)}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                {d.slice(5)}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
