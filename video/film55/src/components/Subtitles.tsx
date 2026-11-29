import React, { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";

// Spoken lines as subtitles, styled like Act 3's (the team's try-out film): Geologica Bold,
// white, with a black outline drawn behind the letters. There it's 68 px with a 12 px outline in
// the vertical film, shown at 0.53 scale, so on screen about 36 px with a 6 px outline.
// The font comes from Google Fonts at render time (like three.js from jsDelivr).
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Geologica:wght@700&display=block";
const FAMILY = "Geologica";

let fontReady: Promise<void> | null = null;
const loadGeologica = () => {
  fontReady ??= new Promise<void>((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONT_CSS;
    link.onload = () => {
      document.fonts.load(`700 38px ${FAMILY}`, "Αα").then(() => resolve(), reject);
    };
    link.onerror = () => reject(new Error("Could not load Geologica from Google Fonts"));
    document.head.appendChild(link);
  });
  return fontReady;
};

export type SubtitleLine = { at: number; until: number; text: string };

// A spoken line as a subtitle: first letter up, no trailing comma or full stop (as in Act 3).
export const subtitleText = (s: string) => {
  const t = s.trim().replace(/[,.]$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1); // keeps the accent (the "el" locale drops it)
};

export const Subtitles: React.FC<{ lines: SubtitleLine[]; bottom?: number; size?: number }> = ({ lines, bottom = 150, size = 38 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [handle] = useState(() => delayRender("Loading the subtitle font"));
  useEffect(() => {
    loadGeologica().then(() => continueRender(handle), (e: Error) => cancelRender(e));
  }, [handle]);
  const t = frame / fps;
  const line = lines.find((l) => t >= l.at && t < l.until);
  if (!line) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom,
        textAlign: "center",
        color: "#ffffff",
        fontFamily: `${FAMILY}, system-ui, sans-serif`,
        fontSize: size,
        fontWeight: 700,
        lineHeight: 1.2,
        WebkitTextStroke: `${Math.round(size / 6)}px #000000`,
        paintOrder: "stroke fill",
        strokeLinejoin: "round",
      }}
    >
      {subtitleText(line.text)}
    </div>
  );
};
