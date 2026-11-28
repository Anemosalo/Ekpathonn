// One palette for the whole film. Colour only where it means a hazard type.
export const C = {
  bg: "#050607",
  panel: "#0B0E11",
  ink: "#F2F4F7",
  mute: "#8B929C",
  faint: "rgba(255,255,255,0.14)",
  hair: "rgba(255,255,255,0.08)",
  drop: "#FF3C32",
  object: "#FFA028",
  wall: "#5A96FF",
} as const;

export type HazardType = "wall" | "object" | "drop";

export const hazardColor = (t: HazardType) =>
  t === "wall" ? C.wall : t === "object" ? C.object : C.drop;

// System UI font: SF on the edit Mac, with Greek glyphs. No web font download needed.
export const FONT =
  'system-ui, -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
