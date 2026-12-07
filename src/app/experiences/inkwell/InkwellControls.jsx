"use client";

import { useRef } from "react";
import { Menu } from "@base-ui/react/menu";
import { NumberField } from "@base-ui/react/number-field";
import {
  ArrowCounterClockwise,
  CaretDown,
  ImageSquare,
  Pause,
  Play,
  Scribble,
  SlidersHorizontal,
  Trash,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import Knob from "./Knob";
import { INKS, SHAPES } from "./geometry";
import { KITS, NOTE_NAMES, laneDefaults } from "./inkwellKits";
import { LANE_KNOBS, MOODS, SOUND_KNOBS } from "./inkwellState";
import { inkColor } from "./FluidCanvas";

// Floating bars in the Linear manner: white, a hairline border, a soft shadow.
const BAR = "pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/90 p-1 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_8px_24px_-10px_rgba(15,23,42,0.2)] backdrop-blur-md";
const ICON = "inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 disabled:pointer-events-none disabled:opacity-40 data-[popup-open]:bg-slate-100 data-[popup-open]:text-slate-900";
const GHOST_SELECT = "h-8 w-auto gap-1 border-0 bg-transparent px-2.5 text-[13px] font-medium text-slate-700 shadow-none hover:bg-slate-100 data-[popup-open]:bg-slate-100";
const Divider = () => <span aria-hidden className="mx-0.5 h-5 w-px bg-slate-200" />;

function Tip({ label, children }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent className="bg-slate-900 px-2 py-1 text-[11px]">{label}</TooltipContent>
    </Tooltip>
  );
}

// A row of options that reads as one control: the chosen one sits raised.
function Segmented({ label, value, options, onChange, className }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex rounded-lg bg-slate-100 p-0.5", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          aria-label={option.hint ? `${option.label}: ${option.hint}` : option.label}
          title={option.hint}
          onClick={() => onChange(option.value)}
          className={cn(
            "flex h-7 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[12px] font-medium text-slate-500 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
            value === option.value && "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.1)]",
          )}
        >
          {option.dot && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: option.dot }} />}
          <span className={option.iconOnly ? "sr-only sm:not-sr-only" : undefined}>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

// ---- one bar under the sheet: the music, then the drawing --------------------

export function Toolbar({ children }) {
  return (
    <div className={cn(BAR, "flex-wrap justify-center gap-y-1")} role="toolbar" aria-label="Inkwell">
      {children}
    </div>
  );
}

export const ToolbarDivider = () => <span aria-hidden className="mx-1.5 hidden h-5 w-px bg-slate-200 min-[860px]:block" />;

// ---- the music -----------------------------------------------------------------

export function TopBar({ playing, onTogglePlay, kitId, onKit, globals, onGlobal, status }) {
  const kitItems = KITS.map((k) => ({ value: k.id, label: k.label }));
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Music">
      <button
        type="button"
        onClick={onTogglePlay}
        disabled={status === "loading"}
        aria-label={playing ? "Stop (Space)" : "Play (Space)"}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 pl-2.5 pr-3 text-[13px] font-medium text-white transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-60"
      >
        {playing ? <Pause weight="fill" className="h-3.5 w-3.5" /> : <Play weight="fill" className="h-3.5 w-3.5" />}
        {playing ? "Stop" : "Play"}
      </button>

      <Select value={kitId} onValueChange={onKit} items={kitItems}>
        <SelectTrigger aria-label="Kit" className={GHOST_SELECT}><SelectValue /></SelectTrigger>
        <SelectContent>{kitItems.map((k) => <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>)}</SelectContent>
      </Select>

      <Divider />

      <NumberField.Root value={globals.tempo} min={50} max={170} step={1} onValueChange={(v) => v != null && onGlobal("tempo", v)} className="flex items-center">
        <NumberField.ScrubArea direction="horizontal" pixelSensitivity={3} className="flex h-8 cursor-ew-resize select-none items-center pl-2 pr-1 text-[11px] font-medium uppercase tracking-wide text-slate-400 hover:text-slate-600">
          <span title="Drag to change the tempo">BPM</span>
        </NumberField.ScrubArea>
        <NumberField.Group>
          <NumberField.Input aria-label="Tempo in beats per minute" className="h-8 w-10 rounded-md bg-transparent text-center text-[13px] font-medium tabular-nums text-slate-800 outline-none hover:bg-slate-100 focus:bg-slate-100" />
        </NumberField.Group>
      </NumberField.Root>

      <Divider />

      <Select value={globals.key} onValueChange={(v) => onGlobal("key", v)}>
        <SelectTrigger aria-label="Key" className={cn(GHOST_SELECT, "pr-1.5")}><SelectValue /></SelectTrigger>
        <SelectContent>{NOTE_NAMES.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent>
      </Select>
      <Select value={globals.scale} onValueChange={(v) => onGlobal("scale", v)} items={MOODS}>
        <SelectTrigger aria-label="Mood" className={cn(GHOST_SELECT, "hidden sm:flex")}><SelectValue /></SelectTrigger>
        <SelectContent>{MOODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
      </Select>

      <Divider />

      <Popover>
        <Tip label="Sound">
          <PopoverTrigger aria-label="Sound" className={ICON}><SlidersHorizontal weight="bold" className="h-4 w-4" /></PopoverTrigger>
        </Tip>
        <PopoverContent side="top" align="end" className="w-[292px]">
          <PopoverTitle className="mb-3 text-[13px] font-medium text-slate-900">Sound</PopoverTitle>
          <div className="flex justify-between">
            {SOUND_KNOBS.map((k) => (
              <Knob key={k.id} {...k} value={globals[k.id]} onChange={(v) => onGlobal(k.id, v)} accent="#0f172a" />
            ))}
          </div>
          <label className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <span className="flex flex-col">
              <span className="text-[12px] font-medium text-slate-800">Lock to the beat</span>
              <span className="text-[11px] text-slate-400">Strokes play on the nearest 16th</span>
            </span>
            <Switch checked={globals.snap} onCheckedChange={(v) => onGlobal("snap", v)} />
          </label>
        </PopoverContent>
      </Popover>
    </div>
  );
}

// ---- the drawing ----------------------------------------------------------------

export function DrawBar({ kit, ink, onInk, onShape, onUndo, onClear, canUndo, picture, onPicture, onPictureChange, onPictureRemove }) {
  const file = useRef(null);
  const inks = INKS.map((i) => ({ value: i.id, label: i.label, hint: i.hint, dot: i.id === "plain" ? "#1e293b" : inkColor(i.id, { ...kit.palette, dark: false }), iconOnly: true }));
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Drawing">
      <Segmented label="Ink" value={ink} options={inks} onChange={onInk} />

      <Divider />

      <Menu.Root>
        <Tip label="Add a shape">
          <Menu.Trigger aria-label="Add a shape" className={cn(ICON, "w-auto gap-0.5 px-2")}>
            <Scribble weight="bold" className="h-4 w-4" />
            <CaretDown weight="bold" className="h-3 w-3 opacity-50" />
          </Menu.Trigger>
        </Tip>
        <Menu.Portal>
          <Menu.Positioner side="top" sideOffset={8} className="z-50 outline-none">
            <Menu.Popup className="min-w-[140px] origin-[var(--transform-origin)] rounded-xl border border-slate-200/80 bg-white p-1 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)] outline-none transition-[opacity,transform] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
              {SHAPES.map((shape) => (
                <Menu.Item key={shape.id} onClick={() => onShape(shape.id)} className="flex h-8 cursor-default select-none items-center rounded-lg px-2.5 text-[13px] text-slate-700 outline-none data-[highlighted]:bg-slate-100 data-[highlighted]:text-slate-900">
                  {shape.label}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <input
        ref={file}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) onPicture(chosen);
          event.target.value = "";
        }}
      />
      <Popover>
        <Tip label="Play a picture">
          <PopoverTrigger aria-label="Play a picture" className={cn(ICON, picture && "text-slate-900")}>
            <ImageSquare weight="bold" className="h-4 w-4" />
          </PopoverTrigger>
        </Tip>
        <PopoverContent side="top" className="w-[280px]">
          <PopoverTitle className="text-[13px] font-medium text-slate-900">Play a picture</PopoverTitle>
          {!picture ? (
            <>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-500">A line drawing or a photo. Its lines become strokes, and the music follows them. You can also drop a picture on the sheet.</p>
              <button type="button" onClick={() => file.current?.click()} className="mt-3 h-8 w-full rounded-lg bg-slate-900 text-[13px] font-medium text-white hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                Choose a picture…
              </button>
            </>
          ) : (
            <>
              <div className="mt-3 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={picture.url} alt="" className="h-12 w-12 rounded-lg border border-slate-200 object-cover" />
                <p className="text-[12px] leading-relaxed text-slate-500">{picture.count} strokes traced from {picture.kind === "drawing" ? "the drawing's lines" : "the photo's edges"}.</p>
              </div>
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-[11px] text-slate-400"><span>Fewer lines</span><span>More lines</span></div>
                <Slider aria-label="Detail" value={picture.detail} min={0} max={1} step={0.05} onValueChange={(v) => onPictureChange({ detail: Array.isArray(v) ? v[0] : v })} />
              </div>
              <label className="mt-3 flex items-center justify-between text-[12px] font-medium text-slate-700">
                Show the picture
                <Switch checked={picture.show} onCheckedChange={(v) => onPictureChange({ show: v })} />
              </label>
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={() => file.current?.click()} className="h-8 flex-1 rounded-lg border border-slate-200 text-[12px] font-medium text-slate-700 hover:bg-slate-50">Replace…</button>
                <button type="button" onClick={onPictureRemove} className="h-8 flex-1 rounded-lg border border-slate-200 text-[12px] font-medium text-slate-700 hover:bg-slate-50">Remove</button>
              </div>
            </>
          )}
        </PopoverContent>
      </Popover>

      <Divider />

      <Tip label="Undo (⌘Z)">
        <button type="button" aria-label="Undo" onClick={onUndo} disabled={!canUndo} className={ICON}><ArrowCounterClockwise weight="bold" className="h-4 w-4" /></button>
      </Tip>
      <Tip label="Clear the sheet">
        <button type="button" aria-label="Clear the sheet" onClick={onClear} disabled={!canUndo} className={ICON}><Trash weight="bold" className="h-4 w-4" /></button>
      </Tip>
    </div>
  );
}

// ---- left: one chip per lane, opening its controls ---------------------------

export function LaneChips({ kit, lanes, onLane, silent }) {
  const count = kit.lanes.length;
  return kit.lanes.map((lane, i) => {
    const state = lanes[i];
    const color = kit.palette.colors[i % kit.palette.colors.length];
    const off = silent.has(lane.id);
    return (
      <Popover key={`${kit.id}-${lane.id}`}>
        <PopoverTrigger
          className={cn(
            "pointer-events-auto absolute left-3 inline-flex h-6 -translate-y-1/2 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/85 pl-2 pr-2.5 text-[11px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.06)] backdrop-blur transition-colors hover:border-slate-300 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 data-[popup-open]:border-slate-300 data-[popup-open]:text-slate-900",
            off && "text-slate-400",
          )}
          style={{ top: `${((i + 0.5) / count) * 100}%` }}
        >
          <span aria-hidden className={cn("h-2 w-2 rounded-full", off && "opacity-30")} style={{ background: color }} />
          <span className={off ? "line-through decoration-slate-300" : undefined}>{lane.name}</span>
          {state.solo && <span className="rounded bg-slate-900 px-1 text-[9px] leading-[14px] text-white">S</span>}
        </PopoverTrigger>
        <PopoverContent side="right" align="center" className="w-[272px]">
          <div className="flex items-center gap-2">
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
            <PopoverTitle className="flex-1 text-[13px] font-medium text-slate-900">{lane.name}</PopoverTitle>
            <button
              type="button"
              aria-pressed={state.mute}
              onClick={() => onLane(i, { mute: !state.mute })}
              className={cn("h-6 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-500 hover:text-slate-900", state.mute && "border-slate-300 bg-slate-100 text-slate-900")}
            >
              Mute
            </button>
            <button
              type="button"
              aria-pressed={state.solo}
              onClick={() => onLane(i, { solo: !state.solo })}
              className={cn("h-6 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-500 hover:text-slate-900", state.solo && "border-slate-900 bg-slate-900 text-white hover:text-white")}
            >
              Solo
            </button>
          </div>
          <Segmented
            label="Pattern"
            className="mt-3"
            value={state.pattern}
            options={lane.patterns.map((p) => ({ value: p.id, label: p.label }))}
            onChange={(pattern) => onLane(i, { pattern })}
          />
          <div className="mt-4 flex justify-between">
            {LANE_KNOBS.map((k) => (
              <Knob key={k.id} {...k} value={state[k.id]} defaultValue={laneDefaults(lane)[k.id]} onChange={(v) => onLane(i, { [k.id]: v })} accent={color} />
            ))}
          </div>
        </PopoverContent>
      </Popover>
    );
  });
}
