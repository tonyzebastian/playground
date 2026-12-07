"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

// A soft white knob in a ring of ticks; the ticks up to the value take the
// accent colour. Drag up or right to turn it (hold Shift for fine moves), use
// the arrow keys, or double-click to put it back.

const SWEEP = 270; // degrees from min to max
const TICKS = 25;
const DRAG = 180; // pixels of drag for the whole range

export default function Knob({ label, value, min = 0, max = 1, step = 0.01, defaultValue, onChange, format, accent = "#2f49ff", size = 48 }) {
  const [active, setActive] = useState(false);
  const drag = useRef(null);
  const span = max - min;
  const t = Math.min(1, Math.max(0, (value - min) / span));
  const angle = -SWEEP / 2 + t * SWEEP;
  const text = format ? format(value) : String(value);

  const set = (next) => {
    const snapped = Math.round(Math.min(max, Math.max(min, next)) / step) * step;
    if (snapped !== value) onChange(Number(snapped.toFixed(4)));
  };

  const onPointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    drag.current = { x: event.clientX, y: event.clientY, value };
    setActive(true);
  };
  const onPointerMove = (event) => {
    if (!drag.current) return;
    const moved = (event.clientX - drag.current.x) - (event.clientY - drag.current.y);
    set(drag.current.value + (moved / DRAG) * span * (event.shiftKey ? 0.2 : 1));
  };
  const onPointerUp = () => {
    drag.current = null;
    setActive(false);
  };
  const onKeyDown = (event) => {
    const big = event.shiftKey ? 10 : 1;
    const keys = { ArrowUp: step * big, ArrowRight: step * big, ArrowDown: -step * big, ArrowLeft: -step * big, PageUp: span / 10, PageDown: -span / 10 };
    if (event.key in keys) set(value + keys[event.key]);
    else if (event.key === "Home") set(min);
    else if (event.key === "End") set(max);
    else return;
    event.preventDefault();
  };

  const c = size / 2;
  const inner = size * 0.62;
  return (
    <div className="flex w-14 flex-col items-center gap-1.5">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        className="group relative cursor-ns-resize touch-none select-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-slate-400/60 focus-visible:ring-offset-2"
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => defaultValue !== undefined && set(defaultValue)}
        onKeyDown={onKeyDown}
      >
        <svg width={size} height={size} className="absolute inset-0" aria-hidden>
          {Array.from({ length: TICKS }, (_, i) => {
            const u = i / (TICKS - 1);
            const a = ((-SWEEP / 2 + u * SWEEP - 90) * Math.PI) / 180;
            const on = u <= t + 1e-6;
            const r1 = c - 1.5;
            const r2 = c - (i % 6 === 0 ? 5 : 3.5);
            return (
              <line
                key={i}
                x1={c + Math.cos(a) * r1}
                y1={c + Math.sin(a) * r1}
                x2={c + Math.cos(a) * r2}
                y2={c + Math.sin(a) * r2}
                stroke={on ? accent : "#cbd5e1"}
                strokeWidth={1.2}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
        <div
          className={cn("absolute rounded-full transition-shadow duration-150", active && "shadow-none")}
          style={{
            width: inner,
            height: inner,
            left: (size - inner) / 2,
            top: (size - inner) / 2,
            background: "linear-gradient(180deg, #ffffff 0%, #f1f3f6 100%)",
            boxShadow: active
              ? "0 1px 2px rgba(15,23,42,0.14), inset 0 1px 0 #fff"
              : "0 1px 1px rgba(15,23,42,0.08), 0 3px 8px rgba(15,23,42,0.12), inset 0 1px 0 #fff, inset 0 -1px 1px rgba(15,23,42,0.05)",
            transform: `rotate(${angle}deg)`,
          }}
        >
          <span className="absolute left-1/2 top-[14%] h-[26%] w-[2px] -translate-x-1/2 rounded-full" style={{ background: accent }} />
        </div>
      </div>
      <div className="flex h-8 flex-col items-center leading-tight">
        <span className="text-[11px] font-medium text-slate-700">{label}</span>
        <span className="text-[10px] tabular-nums text-slate-400">{text}</span>
      </div>
    </div>
  );
}
