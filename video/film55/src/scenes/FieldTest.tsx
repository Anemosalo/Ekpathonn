import React from "react";
import {
  AbsoluteFill,
  Easing,
  Freeze,
  interpolate,
  OffthreadVideo,
  Series,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Dial, DIAL_BOX, type Arc } from "../components/Dial";
import { CLIP_FRAMES, CLIPS, EXIT, FIELD_DUR, locate, type Clip } from "../field";
import { C, FONT, hazardColor } from "../theme";

// Act 3, kept quiet: the footage, one dial, one line saying what he heard, subtitles.

// Footage: the left half of the approved film (x 0-960), cropped below its old
// "WHAT YOU SEE" label and above its old footnote.
const CROP = { y: 90, w: 960, h: 920 };
const S = 1.04;
const CARD = { left: 64, top: 62, w: Math.round(CROP.w * S), h: Math.round(CROP.h * S) };

const COL = { left: 1140, w: 716 };
const DIAL = { cx: COL.left + COL.w / 2, cy: 360 };
// Where the dial lands to become the logo (the end card starts from here).
export const MARK = { cx: 960, cy: 430, scale: 0.42 };

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const inOut = Easing.bezier(0.65, 0, 0.35, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const Footage: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <Series>
      {CLIPS.flatMap((c, i) => {
        const dur = Math.round((c.out - c.in) * fps);
        const hold = CLIP_FRAMES[i].dur - dur;
        const style = { position: "absolute", left: 0, top: -CROP.y * S, width: 1920 * S, height: 1080 * S } as const;
        const items = [
          <Series.Sequence key={c.id} name={`Nikos · ${c.id}`} durationInFrames={dur}>
            <OffthreadVideo
              src={staticFile("compass_film.mp4")}
              trimBefore={Math.round(c.in * fps)}
              volume={(f) => interpolate(f, [0, 4, dur - 4, dur], [0, 1, 1, 0], clamp)}
              style={style}
            />
          </Series.Sequence>,
        ];
        if (hold > 0) {
          items.push(
            <Series.Sequence key={`${c.id}-hold`} name={`Nikos · ${c.id} (hold)`} durationInFrames={hold}>
              <Freeze frame={0}>
                <OffthreadVideo src={staticFile("compass_film.mp4")} trimBefore={Math.round(c.out * fps) - 1} muted style={style} />
              </Freeze>
            </Series.Sequence>,
          );
        }
        return items;
      })}
    </Series>
  );
};

const arcsFor = (clip: Clip, t: number): Arc[] => {
  const m = clip.marker;
  if (!m || m.noArc) return [];
  const bearing = m.move
    ? interpolate(t, [m.move.t0, m.move.t1], [m.bearing, m.move.to], { ...clamp, easing: inOut })
    : m.bearing;
  const grow = interpolate(t, [m.placed, m.placed + 0.35], [0, 1], { ...clamp, easing: ease });
  const s = clip.sound;
  const on = s ? interpolate(t, [s.t0, s.t0 + 0.15, s.t1 - 0.25, s.t1], [0, 1, 1, 0], clamp) : 0;
  return [
    {
      color: hazardColor(m.type),
      bearing,
      grow,
      strength: 0.35 + 0.65 * on,
      pulse: on,
      rate: m.type === "object" ? 2.0 : 1.2,
    },
  ];
};

const listenFor = (clip: Clip, t: number) => {
  if (clip.heard === undefined || !clip.marker || clip.heard >= clip.marker.placed) return 0;
  return interpolate(t, [clip.heard, clip.heard + 0.25, clip.marker.placed - 0.1, clip.marker.placed + 0.15], [0, 1, 1, 0], clamp);
};

// One line under the dial: the hazard (once the team confirms it) and his words.
const Heard: React.FC<{ clip: Clip; t: number }> = ({ clip, t }) => {
  const m = clip.marker;
  if (!m) return null;
  const placed = interpolate(t, [m.placed, m.placed + 0.3], [0, 1], clamp);
  const typed = interpolate(t, [m.typed, m.typed + 0.3], [0, 1], { ...clamp, easing: ease });
  return (
    <div
      style={{
        position: "absolute",
        left: COL.left,
        width: COL.w,
        top: DIAL.cy + 196,
        display: "flex",
        justifyContent: "center",
        alignItems: "baseline",
        gap: 14,
        fontFamily: FONT,
        fontSize: 30,
        letterSpacing: "-0.01em",
      }}
    >
      {typed > 0.01 ? (
        <span style={{ color: hazardColor(m.type), fontWeight: 600, opacity: typed }}>{m.label}</span>
      ) : null}
      {m.where && placed > 0.01 ? <span style={{ color: C.ink, opacity: placed }}>“{m.where}”</span> : null}
      {m.note && t >= (m.noteAt ?? m.placed) ? (
        <span style={{ color: C.mute, opacity: interpolate(t, [m.noteAt ?? m.placed, (m.noteAt ?? m.placed) + 0.3], [0, 1], clamp) }}>
          {m.note}
        </span>
      ) : null}
    </div>
  );
};

const Subtitle: React.FC<{ clip: Clip; t: number }> = ({ clip, t }) => {
  const sub = clip.subs.find((s) => t >= s.t0 && t < s.t1);
  if (!sub) return null;
  const t0 = Math.max(sub.t0, clip.in);
  const t1 = Math.min(sub.t1, clip.out + (clip.hold ?? 0));
  const a = interpolate(t, [t0, t0 + 0.12, t1 - 0.1, t1], [0, 1, 1, 0], clamp);
  return (
    <div style={{ position: "absolute", left: COL.left, width: COL.w, top: 742, fontFamily: FONT, opacity: a }}>
      <div style={{ fontSize: 19, fontWeight: 500, color: C.mute, marginBottom: 12 }}>
        {sub.who === "Nikos" ? "Nikos" : "Team"}
      </div>
      <div
        lang="el"
        style={{ fontSize: 36, lineHeight: 1.22, fontWeight: 500, color: C.ink, letterSpacing: "-0.012em", textWrap: "balance" }}
      >
        {sub.el}
      </div>
      <div lang="en" style={{ fontSize: 24, lineHeight: 1.35, color: C.mute, marginTop: 10, textWrap: "balance" }}>
        {sub.en}
      </div>
    </div>
  );
};

const NameCard: React.FC<{ frame: number }> = ({ frame }) => {
  const { fps } = useVideoConfig();
  const a = interpolate(frame, [0.5 * fps, 0.9 * fps, 3.8 * fps, 4.2 * fps], [0, 1, 1, 0], clamp);
  if (a <= 0) return null;
  return (
    <>
      <div style={{ position: "absolute", inset: 0, opacity: a, background: "linear-gradient(180deg, rgba(5,6,7,0) 62%, rgba(5,6,7,0.72) 100%)" }} />
      <div style={{ position: "absolute", left: 40, bottom: 36, fontFamily: FONT, opacity: a }}>
        <div lang="el" style={{ fontSize: 34, fontWeight: 600, color: C.ink, letterSpacing: "-0.01em" }}>
          Νίκος Αποστολίδης
        </div>
        <div style={{ fontSize: 21, color: "rgba(242,244,247,0.78)", marginTop: 4 }}>Blind tester · ΕΚΠΑ campus</div>
      </div>
    </>
  );
};

export const FieldTest: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { clip, t } = locate(frame);

  const enter = interpolate(frame, [0, 0.45 * fps], [0, 1], { ...clamp, easing: ease });
  const exit = interpolate(frame, [FIELD_DUR - EXIT, FIELD_DUR - 1], [0, 1], { ...clamp, easing: inOut });
  const fade = enter * (1 - interpolate(exit, [0, 0.7], [0, 1], clamp));

  const cx = DIAL.cx + (MARK.cx - DIAL.cx) * exit;
  const cy = DIAL.cy + (MARK.cy - DIAL.cy) * exit;
  const sc = 1 + (MARK.scale - 1) * exit;

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <div
        style={{
          position: "absolute",
          left: CARD.left,
          top: CARD.top,
          width: CARD.w,
          height: CARD.h,
          borderRadius: 16,
          overflow: "hidden",
          backgroundColor: C.panel,
          opacity: fade,
        }}
      >
        <Footage />
        <NameCard frame={frame} />
      </div>

      <div style={{ opacity: fade }}>
        <div style={{ position: "absolute", left: COL.left, top: 66, fontFamily: FONT, fontSize: 19, fontWeight: 500, color: C.mute }}>
          Compass Lite · real test
        </div>
        <Heard clip={clip} t={t} />
        <Subtitle clip={clip} t={t} />
        <div style={{ position: "absolute", left: COL.left, top: 990, fontFamily: FONT, fontSize: 15, color: "rgba(139,146,156,0.7)" }}>
          The ring shows where he says the sound is. Sounds re-created from the app.
        </div>
      </div>

      <Dial
        t={frame / fps}
        arcs={arcsFor(clip, t).map((a) => ({ ...a, strength: a.strength * (1 - exit) * enter }))}
        listen={listenFor(clip, t) * (1 - exit)}
        morph={exit}
        style={{
          position: "absolute",
          left: cx - DIAL_BOX / 2,
          top: cy - DIAL_BOX / 2,
          scale: `${sc}`,
          opacity: enter,
        }}
      />
    </AbsoluteFill>
  );
};
