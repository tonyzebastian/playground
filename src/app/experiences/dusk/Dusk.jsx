"use client";

import { useEffect, useRef, useState } from "react";
import { DUSK_DEFAULTS } from "./duskConfig";

export default function Dusk({ values = DUSK_DEFAULTS, paused = false, preview = false }) {
  const canvas = useRef(null);
  const state = useRef(null);
  state.current = { values, paused };
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = canvas.current;
    let disposed = false;
    let stop;
    import("./renderer")
      .then(({ createDusk }) => {
        if (!disposed) stop = createDusk(node, () => state.current, preview);
      })
      .catch((error) => {
        if (!disposed) {
          console.error(error);
          setFailed(true);
        }
      });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [preview]);

  return (
    <div className="relative h-full w-full bg-[#151521]">
      <canvas
        ref={canvas}
        className="block h-full w-full"
        role="img"
        aria-label="Seed heads swaying above a golden reflection on the Arabian Sea at dusk"
      />
      {failed && (
        <p className="absolute inset-0 grid place-items-center text-sm text-white">
          Dusk requires WebGL 2.
        </p>
      )}
    </div>
  );
}
