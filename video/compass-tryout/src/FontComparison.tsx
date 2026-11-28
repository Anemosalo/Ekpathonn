import { loadFont as loadComfortaa } from "@remotion/google-fonts/Comfortaa";
import { loadFont as loadCommissioner } from "@remotion/google-fonts/Commissioner";
import { loadFont as loadFiraSans } from "@remotion/google-fonts/FiraSans";
import { loadFont as loadGeologica } from "@remotion/google-fonts/Geologica";
import { loadFont as loadManrope } from "@remotion/google-fonts/Manrope";
import { loadFont as loadNotoSans } from "@remotion/google-fonts/NotoSans";
import { loadFont as loadSofiaSans } from "@remotion/google-fonts/SofiaSans";
import { loadFont as loadUbuntu } from "@remotion/google-fonts/Ubuntu";
import { AbsoluteFill, Img, staticFile } from "remotion";

const opts = {
  weights: ["400", "700"] as ("400" | "700")[],
  subsets: ["greek"] as "greek"[],
};

// Candidate fonts with Greek support, shown on the 21.00s freeze frame
const candidates = [
  { name: "Geologica (slides)", fontFamily: loadGeologica("normal", opts).fontFamily },
  { name: "Commissioner", fontFamily: loadCommissioner("normal", opts).fontFamily },
  { name: "Manrope", fontFamily: loadManrope("normal", opts).fontFamily },
  { name: "Noto Sans", fontFamily: loadNotoSans("normal", opts).fontFamily },
  { name: "Fira Sans", fontFamily: loadFiraSans("normal", opts).fontFamily },
  { name: "Ubuntu", fontFamily: loadUbuntu("normal", opts).fontFamily },
  { name: "Sofia Sans", fontFamily: loadSofiaSans("normal", opts).fontFamily },
  { name: "Comfortaa", fontFamily: loadComfortaa("normal", opts).fontFamily },
];

const Tile: React.FC<{ name: string; fontFamily: string; index: number }> = ({
  name,
  fontFamily,
  index,
}) => (
  <div
    style={{
      position: "absolute",
      width: 1080,
      height: 1920,
      left: (index % 4) * 540,
      top: Math.floor(index / 4) * 960,
      scale: "0.5",
      transformOrigin: "0 0",
      overflow: "hidden",
    }}
  >
    <Img
      src={staticFile("freeze-21s.png")}
      style={{ width: "100%", height: "100%" }}
    />
    <div
      style={{
        position: "absolute",
        top: 500,
        left: 90,
        width: 900,
        textAlign: "center",
        backgroundColor: "#FFD400",
        color: "#111111",
        fontFamily,
        fontSize: 64,
        fontWeight: 700,
        borderRadius: 24,
        padding: "16px 24px",
        boxSizing: "border-box",
      }}
    >
      Κέντρο και λίγο αριστερά
    </div>
    <div
      style={{
        position: "absolute",
        bottom: 360,
        left: 60,
        width: 960,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          backgroundColor: "rgba(64, 64, 64, 0.75)",
          color: "#ffffff",
          fontFamily,
          fontSize: 64,
          fontWeight: 400,
          lineHeight: 1.2,
          padding: "14px 22px",
          textAlign: "center",
          textWrap: "balance",
        }}
      >
        Τώρα έχω ελευθερία, δεν ακούω κάτι
      </div>
    </div>
    <div
      style={{
        position: "absolute",
        top: 60,
        left: 60,
        backgroundColor: "#000000",
        color: "#ffffff",
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: 72,
        fontWeight: 700,
        padding: "12px 28px",
        borderRadius: 16,
      }}
    >
      {index + 1}. {name}
    </div>
  </div>
);

export const FontComparison: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: "black" }}>
    {candidates.map((c, i) => (
      <Tile key={c.name} name={c.name} fontFamily={c.fontFamily} index={i} />
    ))}
  </AbsoluteFill>
);
