'use client';
/**
 * One series as columns, oldest left. Thin columns (≤ 24 px, 4 px rounded caps, square on the
 * baseline), hairline grid, the latest value labelled on its cap, and a tooltip on hover or
 * keyboard focus. The page shows the same numbers in a table.
 */
import { useEffect, useRef, useState } from 'react';
import { fmtCompact, fmtUsd, fmtInt, niceTicks } from '../lib/format';

export interface Point {
  label: string;
  /** Longer label for the tooltip (defaults to `label`). */
  name?: string;
  value: number;
}

type Unit = 'int' | 'cents';
const fmt = (u: Unit, v: number) => (u === 'cents' ? fmtUsd(v) : fmtInt(v));

const H = 200;
const PAD = { top: 22, right: 8, bottom: 24, left: 44 };

/** Column path: square at the baseline, 4 px rounded at the data end. */
function column(x: number, w: number, y: number, base: number): string {
  const h = base - y;
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

export function ColumnChart({
  title,
  points,
  unit = 'int',
  tone = 'ice',
}: {
  title: string;
  points: Point[];
  unit?: Unit;
  tone?: 'ice' | 'ember';
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const max = Math.max(0, ...points.map((p) => p.value));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1]!;
  const plotW = width - PAD.left - PAD.right;
  const base = H - PAD.bottom;
  const band = points.length ? plotW / points.length : plotW;
  const barW = Math.max(2, Math.min(24, band * 0.62));
  const y = (v: number) => base - (v / top) * (base - PAD.top);
  const xOf = (i: number) => PAD.left + i * band + (band - barW) / 2;
  // x labels: as many as fit without touching (about 46 px each)
  const every = Math.max(1, Math.ceil(46 / band));
  const last = points.length - 1;
  const h = hover !== null ? points[hover] : null;

  return (
    <figure className="chart" aria-label={title}>
      <figcaption>{title}</figcaption>
      <div ref={box} className="chart-box" onPointerLeave={() => setHover(null)}>
        <svg width={width} height={H} role="img" aria-label={title}>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className={t === 0 ? 'axis' : 'grid'}
              />
              <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="tick">
                {fmtCompact(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) => (
            <g key={p.label + i}>
              <path
                d={column(xOf(i), barW, y(p.value), base)}
                className={`bar ${tone}${hover === i ? ' on' : ''}`}
              />
              {i % every === last % every && (
                <text x={xOf(i) + barW / 2} y={H - 6} textAnchor="middle" className="tick">
                  {p.label}
                </text>
              )}
              <rect
                x={PAD.left + i * band}
                y={PAD.top - 12}
                width={band}
                height={base - PAD.top + 12}
                fill="transparent"
                tabIndex={0}
                aria-label={`${p.name ?? p.label}: ${fmt(unit, p.value)}`}
                onPointerEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              />
            </g>
          ))}
          {last >= 0 && points[last]!.value > 0 && (
            <text x={xOf(last) + barW / 2} y={y(points[last]!.value) - 6} textAnchor="end" className="cap">
              {unit === 'cents' ? fmtUsd(points[last]!.value) : fmtInt(points[last]!.value)}
            </text>
          )}
        </svg>
        {h && hover !== null && (
          <div
            className="tip"
            style={{
              left: Math.min(width - 150, Math.max(0, xOf(hover) + barW / 2 - 70)),
              top: Math.max(0, y(h.value) - 54),
            }}
          >
            <strong>{fmt(unit, h.value)}</strong>
            <span>{h.name ?? h.label}</span>
          </div>
        )}
      </div>
    </figure>
  );
}
