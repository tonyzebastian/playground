"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppHeader from "@/components/shared/AppHeader";
import FluidCanvas from "./FluidCanvas";
import { DrawBar, LaneChips, Toolbar, ToolbarDivider, TopBar } from "./InkwellControls";
import { createInkwellEngine } from "./inkwellEngine";
import { makeLine, relayLines, shapeById } from "./geometry";
import { DEFAULT_KIT, kitById, laneDefaults, laneNotes } from "./inkwellKits";
import { kitGlobals, kitLanes, laneParams, spaceOf } from "./inkwellState";
import { loadImage, tracePicture } from "./pictureTrace";
import styles from "./InkwellStudio.module.css";

// Keys only act when you aren't typing or working a control.
const isControl = (el) => el?.closest?.("input, textarea, select, button, [role='slider'], [role='switch'], [role='radio'], [contenteditable]");

export default function InkwellStudio() {
  const sheetRef = useRef(null); // the playing area between the bars
  const [engine, setEngine] = useState(null);
  const [status, setStatus] = useState("idle");
  const [playing, setPlaying] = useState(false);
  const [kitId, setKitId] = useState(DEFAULT_KIT);
  const kit = kitById[kitId];
  const [globals, setGlobals] = useState(() => kitGlobals(kit));
  const [lanes, setLanes] = useState(() => kitLanes(kit));
  const [ink, setInk] = useState("plain");
  const [lines, setLines] = useState(() => [makeLine(shapeById.straight.make(), kit.lanes.length)]);
  const [picture, setPicture] = useState(null); // { url, image, detail, show, count, kind }
  const [error, setError] = useState(null);

  const aspect = () => {
    const sheet = sheetRef.current;
    return sheet ? sheet.clientWidth / sheet.clientHeight : 16 / 9;
  };

  // The engine lives outside React; state changes are pushed into it.
  useEffect(() => {
    const created = createInkwellEngine();
    const off = created.onStatus(setStatus);
    setEngine(created);
    if (process.env.NODE_ENV === "development") window.__inkwell = created; // for debugging, like window.__flock
    return () => { off(); created.dispose(); };
  }, []);

  useEffect(() => {
    if (!engine) return;
    engine.setKit(kit, kit.lanes.map(laneDefaults)).catch((failure) => {
      console.error(failure);
      setStatus("error");
    });
  }, [engine, kit]);

  // Picking a kit resets the music and every lane to that kit's own.
  const pickKit = useCallback((id) => {
    const next = kitById[id];
    if (!next || id === kitId) return;
    setKitId(id);
    setGlobals(kitGlobals(next));
    setLanes(kitLanes(next));
    setLines((current) => relayLines(current, next.lanes.length));
  }, [kitId]);

  const setGlobal = useCallback((key, value) => setGlobals((g) => ({ ...g, [key]: value })), []);
  const setLane = useCallback((index, patch) => setLanes((list) => list.map((lane, i) => (i === index ? { ...lane, ...patch } : lane))), []);

  const params = useMemo(() => laneParams(kit, lanes), [kit, lanes]);
  const music = useMemo(() => ({ key: globals.key, scale: globals.scale, swing: globals.swing }), [globals.key, globals.scale, globals.swing]);
  const notes = useMemo(() => kit.lanes.map((lane, i) => laneNotes(lane, params[i], music)), [kit, params, music]);
  const silent = useMemo(() => {
    const anySolo = params.some((p) => p.solo);
    return new Set(kit.lanes.filter((lane, i) => params[i].mute || (anySolo && !params[i].solo)).map((lane) => lane.id));
  }, [kit, params]);
  const space = useMemo(() => spaceOf(kit, globals), [kit, globals]);

  useEffect(() => { engine?.setLines(lines); }, [engine, lines]);
  useEffect(() => { engine?.setNotes(notes, kit.id); }, [engine, notes, kit]);
  useEffect(() => { engine?.setSilent(silent); }, [engine, silent, status]);
  useEffect(() => { if (status === "ready") engine?.setLaneParams(params); }, [engine, params, status]);
  useEffect(() => { engine?.setTempo(globals.tempo); }, [engine, globals.tempo]);
  useEffect(() => { engine?.setSnap(globals.snap); }, [engine, globals.snap]);
  useEffect(() => { if (status !== "idle") engine?.setSpace(space); }, [engine, space, status]);

  const togglePlay = useCallback(async () => {
    if (!engine) return;
    if (engine.isPlaying()) {
      engine.stop();
      setPlaying(false);
    } else {
      await engine.play();
      setPlaying(true);
    }
  }, [engine]);

  const addLine = useCallback((points) => setLines((current) => [...current, makeLine(points, kit.lanes.length, { ink, aspect: aspect() })]), [kit, ink]);
  const addShape = useCallback((id) => addLine(shapeById[id].make(aspect())), [addLine]);
  const undo = useCallback(() => setLines((current) => current.slice(0, -1)), []);

  // ---- pictures ----
  // A picture's strokes replace the last picture's; hand strokes stay.
  const tracePictureLines = useCallback((image, detail) => {
    const { strokes, kind } = tracePicture(image, aspect(), detail);
    setLines((current) => [
      ...current.filter((line) => line.source !== "picture"),
      ...strokes.map((points) => makeLine(points, kit.lanes.length, { source: "picture", aspect: aspect() })),
    ]);
    return { count: strokes.length, kind };
  }, [kit]);

  const openPicture = useCallback(async (file) => {
    try {
      setError(null);
      const { image, url } = await loadImage(file);
      const detail = picture?.detail ?? 0.4;
      const traced = tracePictureLines(image, detail);
      if (picture?.url) URL.revokeObjectURL(picture.url);
      setPicture({ url, image, detail, show: picture?.show ?? true, ...traced });
    } catch (failure) {
      setError(failure.message);
    }
  }, [picture, tracePictureLines]);

  const changePicture = useCallback((patch) => {
    if (!picture) return;
    const next = { ...picture, ...patch };
    if (patch.detail !== undefined && patch.detail !== picture.detail) Object.assign(next, tracePictureLines(picture.image, patch.detail));
    setPicture(next);
  }, [picture, tracePictureLines]);

  const removePicture = useCallback(() => {
    if (picture?.url) URL.revokeObjectURL(picture.url);
    setPicture(null);
    setLines((current) => current.filter((line) => line.source !== "picture"));
  }, [picture]);

  const clear = useCallback(() => {
    setLines([]);
    if (picture?.url) URL.revokeObjectURL(picture.url);
    setPicture(null);
  }, [picture]);

  useEffect(() => {
    const onKey = (event) => {
      if (isControl(event.target)) return;
      if (event.code === "Space") {
        event.preventDefault();
        togglePlay();
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, undo]);

  return (
    <main className={styles.page} style={{ "--paper": kit.palette.paper, "--ink": kit.palette.ink }}>
      <section
        className={styles.stage}
        aria-label="Inkwell: draw across the layers"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith("image/"));
          if (file) openPicture(file);
        }}
      >
        <div className={styles.area} style={{ "--lanes": kit.lanes.length }}>
        <div ref={sheetRef} className={styles.sheet}>
          <FluidCanvas
          engine={engine}
          kit={kit}
          lines={lines}
          notes={notes}
          silent={silent}
          ink={ink}
          picture={picture}
          onAddLine={addLine}
          label={`${kit.label} kit: ${kit.lanes.length} layers of notes sliding left. Draw lines across them; wherever a line meets a layer, that instrument plays.`}
        />

          <div className={styles.lanes}>
            <LaneChips kit={kit} lanes={lanes} onLane={setLane} silent={silent} />
          </div>
          {lines.length === 0 && <p className={styles.hint}>Draw a line across the layers, or drop in a picture</p>}
        </div>

        {/* one bar under the sheet: the music, then the drawing */}
        <div className={styles.bar}>
          <Toolbar>
            <TopBar playing={playing} onTogglePlay={togglePlay} kitId={kitId} onKit={pickKit} globals={globals} onGlobal={setGlobal} status={status} />
            <ToolbarDivider />
            <DrawBar
              kit={kit}
              ink={ink}
              onInk={setInk}
              onShape={addShape}
              onUndo={undo}
              onClear={clear}
              canUndo={lines.length > 0}
              picture={picture}
              onPicture={openPicture}
              onPictureChange={changePicture}
              onPictureRemove={removePicture}
            />
          </Toolbar>
        </div>
        </div>

        <div className={styles.header}>
          <AppHeader title="Inkwell" />
        </div>
        {status === "loading" && <p role="status" className={styles.status}>Loading the {kit.label} kit…</p>}
        {status === "error" && <p role="status" className={styles.status}>The {kit.label} kit didn&rsquo;t load. Try reloading the page.</p>}
        {error && <p role="alert" className={styles.status}>{error}</p>}
      </section>
    </main>
  );
}
