"use client";

import { useMemo } from "react";
import FluidCanvas from "./FluidCanvas";
import { makeLine, shapeById } from "./geometry";
import { kitById, laneDefaults, laneNotes } from "./inkwellKits";

// The gallery card: a silent Ambient sheet with a slanted stroke and a circle,
// dropping colour into the water as the notes pass under them.
const kit = kitById.ambient;

export default function InkwellPreview() {
  const lines = useMemo(() => [
    makeLine(shapeById.diagonal.make(), kit.lanes.length, { aspect: 1.4 }),
    makeLine(shapeById.circle.make(1.4), kit.lanes.length, { ink: "echo", aspect: 1.4 }),
  ], []);
  const notes = useMemo(() => kit.lanes.map((lane) => laneNotes(lane, laneDefaults(lane), { key: kit.key, scale: kit.scale, swing: kit.swing })), []);
  return (
    <div className="relative h-full w-full" style={{ background: kit.palette.paper }}>
      <FluidCanvas preview kit={kit} lines={lines} notes={notes} label="Inkwell preview" />
    </div>
  );
}
