import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { MyComponent } from "../Composition";
import { geologica } from "../outlined-captions";
import { BRAND_YELLOW, KIND_COLOR, SENSOR, Scene3D, W, cameraFor, project } from "./Scene3D";
import {
  FAR,
  NSLICE,
  Phase,
  Pt,
  RANGE,
  SCENES,
  SPANS,
  Scene,
  agrees,
  directionWord,
  playing,
  poseAt,
  readSlices,
  spanAt,
  timeline,
  voice,
} from "./scenes";

// ---- layout (1920 x 1080) ----
const PAD = 32;
const VID_H = 1080 - PAD * 2; // 1016
const VID_W = 572; // 1016 * 9/16 = 571.5, rounded so the 3D canvas gets whole pixels
const RX = PAD + VID_W + 32; // right column x
const RW = 1920 - RX - PAD; // right column width
const VIEW_Y = 108;
const VIEW_H = 640;
const CARDS_Y = VIEW_Y + VIEW_H + 16;
const CARDS_H = 1080 - PAD - CARDS_Y - 30;

const BG = "#06080B";
const PANEL = "rgba(16, 22, 30, 0.86)";
const LINE = "rgba(150, 175, 205, 0.14)";
const TXT = "#E8EDF3";
const MUTED = "#8C99A8";

const fmt = (m: number) => m.toFixed(1).replace(".", ",");
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const SCENE_ORDER = [SCENES.WALL, SCENES.SWERVE, SCENES.LEDGE, SCENES.OBST, SCENES.OPEN];

type State = {
  phase: Phase;
  scene: Scene;
  st: number;
  spanStart: number; // composition frame where this shot began
};

// which scene and source time a composition frame shows
const stateAt = (frame: number): State => {
  const { phase, clip } = timeline(frame);
  const span = spanAt(clip);
  const st = span.scene.key === "open" ? 0 : clip + span.offset;
  // first composition frame of this span (for camera moves and transitions)
  let f0 = 190 + span.t0 * 30;
  if (span.t0 >= 21) f0 = 980 + (span.t0 - 21) * 30;
  if (phase === "intro") f0 = 0;
  return { phase, scene: span.scene, st, spanStart: f0 };
};

const Label: React.FC<{ x: number; y: number; text: string; sub?: string; color: string; strong?: boolean; opacity?: number; below?: boolean }> = ({
  x,
  y,
  text,
  sub,
  color,
  strong,
  opacity = 1,
  below,
}) => (
  <div style={{ position: "absolute", left: x, top: y, transform: below ? "translate(-50%, 0)" : "translate(-50%, -100%)", opacity, pointerEvents: "none" }}>
    <div
      style={{
        display: "flex",
        flexDirection: below ? "column-reverse" : "column",
        alignItems: "center",
        gap: 0,
      }}
    >
      <div
        style={{
          background: strong ? color : "rgba(10,14,19,0.82)",
          color: strong ? "#081018" : TXT,
          border: strong ? "none" : `1px solid ${LINE}`,
          borderRadius: 8,
          padding: strong ? "7px 12px 8px" : "4px 9px 5px",
          fontSize: strong ? 20 : 15,
          fontWeight: strong ? 700 : 500,
          whiteSpace: "nowrap",
          lineHeight: 1.15,
          textAlign: "center",
          boxShadow: strong ? `0 0 24px ${color}55` : "none",
        }}
      >
        {text}
        {sub ? <div style={{ fontSize: 15, fontWeight: 500, opacity: 0.85, marginTop: 2 }}>{sub}</div> : null}
      </div>
      <div style={{ width: 1.5, height: strong ? 26 : 14, background: strong ? color : "rgba(200,215,230,0.45)" }} />
    </div>
  </div>
);

const Card: React.FC<{ x: number; w: number; title: string; children: React.ReactNode; accent?: string; opacity: number }> = ({
  x,
  w,
  title,
  children,
  accent,
  opacity,
}) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: CARDS_Y,
      width: w,
      height: CARDS_H,
      background: PANEL,
      border: `1px solid ${LINE}`,
      borderRadius: 16,
      padding: "18px 22px",
      boxSizing: "border-box",
      opacity,
      overflow: "hidden",
    }}
  >
    <div style={{ display: "flex", alignItems: "center", gap: 10, color: MUTED, fontSize: 15, fontWeight: 600, letterSpacing: 1.6, textTransform: "uppercase" }}>
      <div style={{ width: 8, height: 8, borderRadius: 4, background: accent ?? SENSOR }} />
      {title}
    </div>
    <div style={{ marginTop: 14 }}>{children}</div>
  </div>
);

// top-down radar of the 9 slices (what the depth sensor reports)
const SliceRadar: React.FC<{ slices: ReturnType<typeof readSlices>; playId: string | null; playKind: keyof typeof KIND_COLOR | null; size: number }> = ({
  slices,
  playId,
  playKind,
  size,
}) => {
  const cx = size / 2;
  const cy = size * 0.9;
  const R = size * 0.82;
  const P = (a: number, r: number) => [cx + (r / RANGE) * R * Math.sin((a * Math.PI) / 180), cy - (r / RANGE) * R * Math.cos((a * Math.PI) / 180)];
  const wedge = (a0: number, a1: number, r: number) => {
    const pts: string[] = [];
    const [x0, y0] = P(a0, 0.25);
    pts.push(`M${x0},${y0}`);
    for (let i = 0; i <= 8; i++) {
      const [x, y] = P(a0 + ((a1 - a0) * i) / 8, r);
      pts.push(`L${x},${y}`);
    }
    const [x1, y1] = P(a1, 0.25);
    pts.push(`L${x1},${y1}Z`);
    return pts.join(" ");
  };
  const arc = (r: number) => {
    const [x0, y0] = P(-30, r);
    const [x1, y1] = P(30, r);
    const rr = (r / RANGE) * R;
    return `M${x0},${y0} A${rr},${rr} 0 0 1 ${x1},${y1}`;
  };
  return (
    <svg width={size + 60} height={size * 0.95} viewBox={`-30 0 ${size + 60} ${size * 0.95}`} style={{ display: "block" }}>
      {slices.map((s, i) => {
        const r = s.hit ? s.hit.dist : RANGE;
        const isPlay = !!(s.hit && s.hit.dist <= FAR && playId && s.hit.obj.id === playId);
        const col = isPlay && playKind ? KIND_COLOR[playKind] : SENSOR;
        return <path key={i} d={wedge(s.a0 + 0.6, s.a1 - 0.6, r)} fill={col} fillOpacity={isPlay ? 0.75 : s.hit ? 0.32 : 0.1} />;
      })}
      <path d={arc(RANGE)} stroke={SENSOR} strokeOpacity={0.6} fill="none" strokeWidth={1.5} />
      <path d={arc(FAR)} stroke="#FFFFFF" strokeOpacity={0.8} fill="none" strokeWidth={1.5} strokeDasharray="5 4" />
      {[-30, 30].map((a) => {
        const [x, y] = P(a, RANGE);
        return <line key={a} x1={cx} y1={cy} x2={x} y2={y} stroke={SENSOR} strokeOpacity={0.5} strokeWidth={1.2} />;
      })}
      <circle cx={cx} cy={cy} r={6} fill={BRAND_YELLOW} />
      <text x={P(31, FAR)[0] + 6} y={P(31, FAR)[1] + 4} fill="#FFFFFF" fontSize={13} fontFamily={geologica} opacity={0.85}>
        2,6 m
      </text>
      <text x={P(31, RANGE)[0] + 6} y={P(31, RANGE)[1] + 4} fill={SENSOR} fontSize={13} fontFamily={geologica} opacity={0.85}>
        5 m
      </text>
    </svg>
  );
};

export const CompassTryOutWide: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / 30;
  const s = stateAt(frame);
  const { scene, st, phase } = s;
  const pose = poseAt(scene, st);
  const slices = readSlices(scene, st, pose);
  const play = playing(slices, pose);

  // panel visibility: builds in during the intro, out during the logo
  const panelIn = interpolate(frame, [40, 70], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const cardsIn = interpolate(frame, [90, 130], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const out = interpolate(frame, [1166, 1186], [1, 0], clamp);
  const sensorOn = Math.min(interpolate(frame, [150, 185], [0, 1], clamp), out);

  // camera: slow crane-in during the intro, gentle drift on every shot, held still on freezes
  const local = frame - s.spanStart;
  const freeze = phase === "carFreeze" || phase === "openFreeze";
  const drift = freeze ? 0 : local * 0.05;
  const introPull = interpolate(frame, [0, 185], [1.45, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const introYaw = interpolate(frame, [0, 185], [-35, 0], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const freezeOrbit = phase === "carFreeze" ? interpolate(frame, [820, 980], [0, 10], clamp) : phase === "openFreeze" ? interpolate(frame, [1045, 1170], [0, 8], clamp) : 0;
  const freezeDolly = phase === "carFreeze" ? interpolate(frame, [820, 870], [1, 0.9], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 1;
  const outroPull = interpolate(frame, [1170, 1268], [1, 1.3], clamp);
  const cam = cameraFor(scene, pose, drift + introYaw + freezeOrbit, introPull * freezeDolly * outroPull);

  // cut flash between shots, like the footage
  const cutFade = phase === "intro" ? 1 : interpolate(local, [0, 7], [0.35, 1], clamp);

  // trail: where he has walked in this shot so far
  const trail: Pt[] = [...(scene.path ?? []), ...scene.pose.filter((k) => k[0] <= st).map((k) => [k[1], k[2]] as Pt)];

  // labels
  const VW = RW;
  const VH = VIEW_H;
  const proj = (x: number, y: number, h: number) => project(cam, VW, VH, W(x, y, h));
  const nikos = proj(pose.x, pose.y, 0);
  const playP = play ? proj(play.x, play.y, 0.75) : null;

  const objLabels = scene.objects
    .filter((o) => !o.track && o.style !== "bed")
    .filter((o, i, arr) => arr.findIndex((p) => p.label === o.label) === i || o.style === "car")
    .map((o) => {
      const xs = o.poly.map((p) => p[0]);
      const ys = o.poly.map((p) => p[1]);
      // anchor: point of the object nearest to him, so labels sit where it matters
      let best: Pt = o.poly[0];
      let bd = Infinity;
      for (const p of o.poly) {
        const d = Math.hypot(p[0] - pose.x, p[1] - pose.y);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      const ax = o.style === "building" ? Math.max(Math.min(pose.x + 1.2, Math.max(...xs)), Math.min(...xs)) : (best[0] + (Math.min(...xs) + Math.max(...xs)) / 2) / 2;
      const ay = o.style === "building" ? Math.max(Math.min(pose.y + 2, Math.max(...ys)), Math.min(...ys)) : (best[1] + (Math.min(...ys) + Math.max(...ys)) / 2) / 2;
      return { o, p: proj(ax, ay, Math.min(o.height, 2.4) + 0.15) };
    });

  const v = play ? voice(play.dist) : null;
  const playAngle = play ? play.angle : 0;

  // what Nikos says in this shot (source time window)
  const said = phase === "intro" ? undefined : scene.said.find((q) => st >= q.t0 - 0.2 && st <= q.t1 + 1.5);

  const sceneIdx = SCENE_ORDER.indexOf(scene) + 1;
  const statusOn = !!play && sensorOn > 0.5;

  return (
    <AbsoluteFill style={{ backgroundColor: BG, fontFamily: geologica, color: TXT }}>
      {/* subtle backdrop */}
      <AbsoluteFill
        style={{
          background: "radial-gradient(1200px 700px at 72% 40%, rgba(40,70,110,0.20), rgba(0,0,0,0) 70%)",
        }}
      />

      {/* ---- left: the vertical film, rendered live so text stays sharp ---- */}
      <div
        style={{
          position: "absolute",
          left: interpolate(frame, [1168, 1194], [PAD, (1920 - VID_W) / 2], { ...clamp, easing: Easing.inOut(Easing.cubic) }),
          top: PAD,
          width: VID_W,
          height: VID_H,
          borderRadius: 18,
          overflow: "hidden",
          boxShadow: `0 0 0 1px rgba(255,255,255,${0.07 * out}), 0 24px 60px rgba(0,0,0,${0.55 * out})`,
        }}
      >
        <div style={{ width: 1080, height: 1920, transform: `scale(${VID_H / 1920})`, transformOrigin: "0 0" }}>
          <MyComponent />
        </div>
      </div>

      {/* ---- right column ---- */}
      <div style={{ position: "absolute", left: RX, top: 0, width: RW, height: 1080, opacity: out }}>
        {/* header */}
        <div style={{ position: "absolute", top: PAD, left: 0, right: 0, height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", opacity: panelIn }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width={34} height={34} viewBox="0 0 130 130">
              <path d="M65.00,65.00 L37.22,22.23 A51.00,51.00 0 0 1 92.78,22.23 Z" fill="#33548F" />
              <path d="M 65 5 A 60 60 0 1 1 64.99 5" fill="none" stroke="#FFFFFF" strokeWidth={7} />
              <circle cx={65} cy={65} r={10} fill="#FFFFFF" />
            </svg>
            <div>
              <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: 0.2 }}>Τι «βλέπει» το Compass</div>
              <div style={{ fontSize: 15, color: MUTED, marginTop: 2 }}>Ο χώρος γύρω από τον Νίκο σε 3D, κάθε στιγμή του βίντεο</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ fontSize: 16, color: MUTED, fontVariantNumeric: "tabular-nums" }}>
              {phase === "intro" ? "" : `Σημείο ${sceneIdx} / ${SCENE_ORDER.length}`}
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 9,
                padding: "8px 14px",
                borderRadius: 999,
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: 1.2,
                background: statusOn ? `${KIND_COLOR[play!.obj.kind]}22` : "rgba(140,153,168,0.12)",
                border: `1px solid ${statusOn ? KIND_COLOR[play!.obj.kind] : "rgba(140,153,168,0.35)"}`,
                color: statusOn ? KIND_COLOR[play!.obj.kind] : MUTED,
                opacity: sensorOn,
              }}
            >
              <div style={{ width: 9, height: 9, borderRadius: 5, background: statusOn ? KIND_COLOR[play!.obj.kind] : MUTED, opacity: statusOn ? 0.55 + 0.45 * Math.abs(Math.sin(t * Math.PI * (v?.breathHz ?? 0.4))) : 1 }} />
              {statusOn ? "ΗΧΟΣ" : "ΣΙΩΠΗ"}
            </div>
          </div>
        </div>

        {/* 3D viewport */}
        <div
          style={{
            position: "absolute",
            top: VIEW_Y,
            left: 0,
            width: RW,
            height: VIEW_H,
            borderRadius: 18,
            overflow: "hidden",
            background: "linear-gradient(180deg, #0B1119 0%, #0A0F15 100%)",
            boxShadow: `inset 0 0 0 1px ${LINE}`,
            opacity: panelIn * cutFade,
          }}
        >
          <Scene3D width={RW} height={VIEW_H} scene={scene} st={st} t={t} frame={frame} pose={pose} slices={slices} play={play} cam={cam} sensorOn={sensorOn} trail={trail} />

          {/* object labels */}
          {objLabels.map(({ o, p }) =>
            p.behind || p.x < 40 || p.x > VW - 40 || p.y < 30 || p.y > VH - 10 ? null : (
              <Label key={o.id} x={p.x} y={p.y} text={o.label} color={KIND_COLOR[o.kind]} opacity={(play && play.obj.id === o.id) || (playP && sensorOn > 0 && Math.hypot(playP.x - p.x, playP.y - p.y) < 170) ? 0 : 0.9 * panelIn} />
            ),
          )}
          {!nikos.behind ? <Label below x={nikos.x} y={nikos.y + 30} text="Νίκος" color={BRAND_YELLOW} opacity={panelIn} /> : null}
          {play && sensorOn > 0
            ? (() => {
                const p = proj(play.x, play.y, 0.75);
                return (
                  <Label
                    x={p.x}
                    y={p.y}
                    strong
                    color={KIND_COLOR[play.obj.kind]}
                    text={`${play.obj.label} · ${fmt(play.dist)} m`}
                    sub={directionWord(playAngle)}
                    opacity={sensorOn}
                  />
                );
              })()
            : null}

          {/* viewport chrome */}
          <div style={{ position: "absolute", left: 22, top: 18, display: "flex", gap: 10, alignItems: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{scene.title}</div>
          </div>
          <div style={{ position: "absolute", left: 14, bottom: 10, display: "flex", gap: 18, fontSize: 14, color: MUTED, padding: "6px 10px", borderRadius: 8, background: "rgba(8,12,17,0.72)" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 14, height: 3, background: SENSOR, borderRadius: 2 }} />
              Πεδίο LiDAR 5 m · 60°
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 14, height: 0, borderTop: "2px dashed #FFFFFF" }} />
              Όριο ήχου 2,6 m
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: KIND_COLOR.wall }} />
              Τοίχος
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: KIND_COLOR.object }} />
              Αντικείμενο
            </span>
          </div>
          {freeze ? (
            <div
              style={{
                position: "absolute",
                right: 20,
                top: 18,
                padding: "6px 12px",
                borderRadius: 8,
                background: "rgba(255,212,0,0.12)",
                border: `1px solid ${BRAND_YELLOW}66`,
                color: BRAND_YELLOW,
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: 1.4,
              }}
            >
              ΠΑΥΣΗ
            </div>
          ) : null}
        </div>

        {/* cards */}
        {(() => {
          const gap = 16;
          const w1 = 330;
          const w3 = 360;
          const w2 = RW - w1 - w3 - gap * 2;
          return (
            <>
              <Card x={0} w={w1} title={`Αισθητήρας · ${NSLICE} τομείς`} opacity={cardsIn * sensorOn}>
                <div style={{ marginTop: -6, display: "flex", justifyContent: "center" }}>
                  <SliceRadar slices={slices} playId={play?.obj.id ?? null} playKind={play?.obj.kind ?? null} size={200} />
                </div>
              </Card>
              <Card x={w1 + gap} w={w2} title="Τι ακούει τώρα" accent={play ? KIND_COLOR[play.obj.kind] : MUTED} opacity={cardsIn * sensorOn}>
                {play && v ? (
                  <div style={{ display: "flex", gap: 26, alignItems: "flex-start" }}>
                    <div style={{ minWidth: 190 }}>
                      <div style={{ fontSize: 30, fontWeight: 700, color: KIND_COLOR[play.obj.kind], lineHeight: 1.05 }}>{play.obj.label}</div>
                      <div style={{ fontSize: 15, color: MUTED, marginTop: 6 }}>Συνεχές χαμηλό βουητό · 3D ήχος</div>
                      <div style={{ fontSize: 62, fontWeight: 700, marginTop: 10, fontVariantNumeric: "tabular-nums", letterSpacing: -1 }}>
                        {fmt(play.dist)}
                        <span style={{ fontSize: 26, fontWeight: 500, color: MUTED, marginLeft: 6 }}>m</span>
                      </div>
                    </div>
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14, paddingTop: 4 }}>
                      <Meter label="Κατεύθυνση" value={directionWord(playAngle)} detail={`${playAngle > 0 ? "+" : ""}${Math.round(playAngle)}°`} />
                      <Bar label="Ένταση" frac={v.loud} color={KIND_COLOR[play.obj.kind]} detail={`${Math.round(v.loud * 100)}%`} />
                      <Pan angle={playAngle} color={KIND_COLOR[play.obj.kind]} />
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: 30, fontWeight: 700, color: TXT }}>Σιωπή</div>
                    <div style={{ fontSize: 17, color: MUTED, marginTop: 10, lineHeight: 1.4, maxWidth: 380 }}>
                      Τίποτα πιο κοντά από 2,6 m μέσα στο πεδίο. Η εφαρμογή δεν παίζει ήχο.
                    </div>
                    {(() => {
                      const nearest = slices.map((x) => x.hit).filter(Boolean).sort((a, b) => a!.dist - b!.dist)[0];
                      return (
                        <div style={{ fontSize: 15, color: MUTED, marginTop: 14 }}>
                          {nearest ? `Πιο κοντινό: ${nearest.obj.label.toLowerCase()}, ${fmt(nearest.dist)} m` : "Κανένα εμπόδιο μέσα σε 5 m"}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </Card>
              <Card x={w1 + gap + w2 + gap} w={w3} title="Τι λέει ο Νίκος" accent={BRAND_YELLOW} opacity={cardsIn}>
                {said ? (
                  <div>
                    <div style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.3 }}>{said.text}</div>
                    {said.dir && play && agrees(said.dir, playAngle) ? (
                      <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, fontSize: 15, color: "#7EE2A8" }}>
                        <svg width={16} height={16} viewBox="0 0 16 16">
                          <path d="M3 8.5 L6.5 12 L13 4.5" stroke="#7EE2A8" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Ίδια κατεύθυνση με τον αισθητήρα
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div style={{ fontSize: 17, color: MUTED, lineHeight: 1.4 }}>
                    {phase === "intro" ? "Ο Νίκος κρατά το iPhone στο στήθος. Ακούει τα εμπόδια στα ακουστικά του." : "…"}
                  </div>
                )}
              </Card>
            </>
          );
        })()}

        {/* footnote */}
        <div style={{ position: "absolute", left: 2, bottom: PAD - 4, fontSize: 13, color: "#66727F", opacity: cardsIn }}>
          Ανακατασκευή από το βίντεο, όχι καταγραφή της εφαρμογής · θέσεις κατά προσέγγιση (±0,5 m) · πεδίο, τομείς, απόσταση και ένταση όπως στον κώδικα του Compass
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Meter: React.FC<{ label: string; value: string; detail: string }> = ({ label, value, detail }) => (
  <div>
    <div style={{ fontSize: 13, color: MUTED, letterSpacing: 1.2, textTransform: "uppercase" }}>{label}</div>
    <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 3 }}>
      <span style={{ fontSize: 21, fontWeight: 600 }}>{value}</span>
      <span style={{ fontSize: 15, color: MUTED, fontVariantNumeric: "tabular-nums" }}>{detail}</span>
    </div>
  </div>
);

const Bar: React.FC<{ label: string; frac: number; color: string; detail: string }> = ({ label, frac, color, detail }) => (
  <div>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: MUTED, letterSpacing: 1.2, textTransform: "uppercase" }}>
      <span>{label}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{detail}</span>
    </div>
    <div style={{ height: 8, borderRadius: 4, background: "rgba(140,153,168,0.18)", marginTop: 6 }}>
      <div style={{ width: `${Math.max(2, frac * 100)}%`, height: "100%", borderRadius: 4, background: color }} />
    </div>
  </div>
);

// where the sound sits around his head: the app places it in 3D (HRTF) at the hazard's real angle
const Pan: React.FC<{ angle: number; color: string }> = ({ angle, color }) => {
  const a = (angle * Math.PI) / 180;
  const R = 34;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <svg width={84} height={50} viewBox="-42 -44 84 50">
        <path d={`M${-R},0 A${R},${R} 0 0 1 ${R},0`} fill="none" stroke="rgba(140,153,168,0.35)" strokeWidth={1.5} />
        <path d={`M0,0 L${-R * Math.sin(Math.PI / 6)},${-R * Math.cos(Math.PI / 6)} A${R},${R} 0 0 1 ${R * Math.sin(Math.PI / 6)},${-R * Math.cos(Math.PI / 6)} Z`} fill={SENSOR} fillOpacity={0.12} />
        <circle cx={0} cy={0} r={8} fill="#2A3346" stroke="rgba(200,215,230,0.6)" strokeWidth={1.2} />
        <line x1={0} y1={0} x2={R * Math.sin(a)} y2={-R * Math.cos(a)} stroke={color} strokeWidth={2} />
        <circle cx={R * Math.sin(a)} cy={-R * Math.cos(a)} r={6} fill={color} />
      </svg>
      <div style={{ fontSize: 13, color: MUTED, letterSpacing: 1.2, textTransform: "uppercase", lineHeight: 1.35 }}>
        Θέση ήχου
        <br />
        στα ακουστικά
      </div>
    </div>
  );
};

export { SPANS };
