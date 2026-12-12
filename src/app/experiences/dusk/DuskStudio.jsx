"use client";

import { useEffect, useState } from "react";
import { DialRoot, useDialKitController } from "dialkit";
import {
  ArrowsOut as Maximize,
  ArrowsIn as Minimize,
  Pause,
  Play,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import AppHeader from "@/components/shared/AppHeader";
import Dusk from "./Dusk";
import { DUSK_CONFIG } from "./duskConfig";
import styles from "./DuskStudio.module.css";

export default function DuskStudio() {
  const { values } = useDialKitController("Dusk", DUSK_CONFIG, { id: "dusk" });
  const [controls, setControls] = useState(false);
  const [paused, setPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setPaused(preference.matches);
    syncMotion();
    preference.addEventListener("change", syncMotion);
    function key(event) {
      if (event.key === "Escape") {
        setExpanded(false);
        setControls(false);
      } else if (event.ctrlKey && event.altKey && event.shiftKey && event.code === "KeyD") {
        event.preventDefault();
        setControls((open) => !open);
      }
    }
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      preference.removeEventListener("change", syncMotion);
    };
  }, []);

  return (
    <main className={styles.page}>
      <AppHeader title="Dusk" />
      <div className={controls ? styles.withPanel : styles.layout}>
        <figure className={styles.gallery}>
          <div className={expanded ? styles.expanded : styles.stage}>
            <Dusk values={values} paused={paused} />
          </div>
          <figcaption className={styles.caption}>
            <div>
              <h1>Dusk, December 2026</h1>
              <p>Calicut, looking out over the Arabian Sea.</p>
            </div>
            <div className={styles.tools}>
              <button
                aria-label={paused ? "Play" : "Pause"}
                title={paused ? "Play" : "Pause"}
                onClick={() => setPaused(!paused)}
              >
                {paused ? <Play /> : <Pause />}
              </button>
              {!expanded && (
                <button
                  title="Settings (Ctrl + Option + Shift + D)"
                  aria-label="Settings"
                  aria-expanded={controls}
                  onClick={() => setControls(!controls)}
                >
                  <SlidersHorizontal />
                </button>
              )}
              <button
                title={expanded ? "Exit expanded view" : "Expand"}
                aria-label={expanded ? "Exit expanded view" : "Expand"}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <Minimize /> : <Maximize />}
              </button>
            </div>
          </figcaption>
        </figure>
        {controls && (
          <aside className={styles.panel} aria-label="Dusk settings">
            <DialRoot mode="inline" theme="light" productionEnabled />
          </aside>
        )}
      </div>
    </main>
  );
}
