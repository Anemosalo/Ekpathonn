import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cancelRender, continueRender, delayRender, IFrame, staticFile } from "remotion";

// Renders a Three.js scene live inside the film, one exact frame per video frame,
// so camera moves stay smooth with no dropped or doubled frames.

type Vec = [number, number, number];
export type Cam = { tg: Vec; dir: Vec; d: number };
export type Views = {
  overview: { tg: Vec; dir: Vec; dAssembled: number; dExploded: number };
  fwd: Cam;
  down: Cam;
  cam: Cam;
  mic: Cam;
  spk: Cam;
  bat: Cam;
};
export type Shot = {
  lin: number; // 0 assembled .. 1 exploded
  exposure?: number;
  bg?: number; // the blue backdrop's brightness, 0..1
  alpha?: Record<string, number>; // per part, 1 = normal, ~0.15 = dimmed
  glow?: Record<string, number>;
  fx?: { fwd?: number; down?: number; rings?: number; fwdReach?: number; downReach?: number };
  cam: Cam;
  // numbered markers on the exploded hold; draw: 0..1, how far each one has drawn on
  marks?: { alpha: number; items: [key: string, n: number, name: string, draw: number][] };
  // a close-up's leader: from the part to the frame-side end of the rule over its callout, at `to`
  lead?: { key: string; to: [number, number]; q: number; alpha: number; color: string };
  // a point of light on a part
  glint?: { key: string; alpha: number; color: string; size?: number };
};

type SceneWindow = Window & {
  sceneReady?: boolean;
  sceneError?: string;
  sceneViews?: Views;
  drawAt?: (t: number, shot: Shot) => boolean;
};

// The exploded-view glasses (../glasses/scene/explode.js), drawn one exact frame per
// video frame. `shot` turns the scene's camera views into this frame's full state.
export const GlScene: React.FC<{
  t: number;
  shot: (views: Views) => Shot;
  style?: React.CSSProperties;
}> = ({ t, shot, style }) => {
  const ref = useRef<HTMLIFrameElement>(null);
  // Held until the scene has loaded AND its first frame has painted.
  const [loading] = useState(() =>
    delayRender("Loading the 3D glasses", { timeoutInMilliseconds: 120000 }),
  );
  const loadingOpen = useRef(true);
  const releaseLoading = () => {
    if (loadingOpen.current) {
      loadingOpen.current = false;
      continueRender(loading);
    }
  };
  const [ready, setReady] = useState(false);

  // Wait for the module inside the iframe to finish importing three.js and the scene.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = () => {
      if (cancelled) return;
      const w = ref.current?.contentWindow as SceneWindow | null | undefined;
      if (w?.sceneError) {
        cancelRender(new Error(`3D scene failed: ${w.sceneError}`));
        return;
      }
      if (w?.sceneReady) {
        setReady(true);
        return;
      }
      timer = setTimeout(poll, 50);
    };
    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      releaseLoading();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw synchronously with the frame change, and hold the frame until the iframe has painted.
  useLayoutEffect(() => {
    if (!ready) return undefined;
    const handle = delayRender(`Drawing the glasses at t=${t.toFixed(3)}`);
    const w = ref.current?.contentWindow as SceneWindow;
    if (!w.sceneViews || w.drawAt?.(t, shot(w.sceneViews)) !== true) {
      cancelRender(new Error(`3D scene could not draw at t=${t}: ${w.sceneError ?? "not ready"}`));
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      continueRender(handle);
      releaseLoading();
    };
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(finish);
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (!done) {
        done = true;
        continueRender(handle);
      }
    };
  });

  return (
    <IFrame
      ref={ref}
      title="Exploded glasses"
      src={staticFile("scene/film.html")}
      style={{ position: "absolute", left: 0, top: 0, width: 1920, height: 1080, border: 0, ...style }}
    />
  );
};
