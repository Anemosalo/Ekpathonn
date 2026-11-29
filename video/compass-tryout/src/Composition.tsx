import { OutlinedCaptions, geologica } from "./outlined-captions";
import { Audio, Video } from "@remotion/media";
import {
  AbsoluteFill,
  Composition,
  Easing,
  Img,
  Interactive,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

type Props = {};

export const MyComposition = () => {
  return (
    <Composition
      id="CompassTryOut"
      component={MyComponent}
      durationInFrames={1268}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{}}
    />
  );
};

// 6.3-second intro: who is in the video, and why
const IntroCard: React.FC = () => {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill style={{ backgroundColor: "#050607" }}>
      <Interactive.Div
        name="Intro name"
        style={{
          position: "absolute",
          top: 780,
          left: 60,
          width: 960,
          textAlign: "center",
          color: "#FFFFFF",
          fontFamily: geologica,
          fontSize: 92,
          fontWeight: 700,
          opacity: interpolate(frame, [6, 20, 178, 190], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(frame, [6, 22], ["0px 40px", "0px 0px"], {
            easing: Easing.out(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        Νίκος Αποστολίδης
      </Interactive.Div>
      <Interactive.Div
        name="Intro accent line"
        style={{
          position: "absolute",
          top: 910,
          left: 440,
          width: 200,
          height: 8,
          borderRadius: 4,
          backgroundColor: "#FFD400",
          scale: interpolate(frame, [14, 30], [0, 1], {
            easing: Easing.out(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          opacity: interpolate(frame, [178, 190], [1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      />
      <Interactive.Div
        name="Intro subtitle"
        style={{
          position: "absolute",
          top: 950,
          left: 60,
          width: 960,
          textAlign: "center",
          color: "#D6D8DB",
          fontFamily: geologica,
          fontSize: 40,
          fontWeight: 400,
          lineHeight: 1.3,
          opacity: interpolate(frame, [20, 34, 178, 190], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(frame, [20, 36], ["0px 30px", "0px 0px"], {
            easing: Easing.out(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        Ολική απώλεια όρασης · Δοκιμάζει το Compass
      </Interactive.Div>
      <Audio
        name="Intro whoosh"
        from={6}
        src="https://remotion.media/whoosh.wav"
        volume={0.5}
      />
      <Audio
        name="Narration: intro"
        from={8}
        src={staticFile("narration/intro.mp3")}
      />
    </AbsoluteFill>
  );
};

// 3.3-second ending: the Compass logo builds itself, in the video's style
const LogoEnding: React.FC = () => {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#050607",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Interactive.Svg
        name="Compass mark"
        width={420}
        height={420}
        viewBox="0 0 130 130"
        style={{
          position: "absolute",
          top: 620,
          left: 330,
          scale: interpolate(frame, [0, 16], [0.6, 1], {
            easing: Easing.out(Easing.back(1.6)),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          opacity: interpolate(frame, [88, 98], [1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        <Interactive.Path
          name="Needle"
          d="M65.00,65.00 L37.22,22.23 A51.00,51.00 0 0 1 92.78,22.23 Z"
          fill="#33548F"
          style={{
            transformOrigin: "65px 65px",
            rotate: interpolate(frame, [6, 26], ["-140deg", "0deg"], {
              easing: Easing.out(Easing.back(1.8)),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            opacity: interpolate(frame, [6, 10], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        />
        <Interactive.Path
          name="Ring"
          d="M 65 5 A 60 60 0 1 1 64.99 5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={4.5}
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={interpolate(frame, [0, 20], [1, 0], {
            easing: Easing.inOut(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
        <Interactive.Path
          name="Centre dot"
          d="M 56 65 A 9 9 0 1 1 74 65 A 9 9 0 1 1 56 65 Z"
          fill="#FFFFFF"
          style={{
            transformOrigin: "65px 65px",
            scale: interpolate(frame, [14, 24], [0, 1], {
              easing: Easing.out(Easing.back(2)),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        />
      </Interactive.Svg>
      <Img
        name="Compass wordmark"
        src={staticFile("compass-wordmark.svg")}
        style={{
          position: "absolute",
          top: 1110,
          left: 240,
          width: 600,
          opacity: interpolate(frame, [20, 32, 88, 98], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(frame, [20, 34], ["0px 40px", "0px 0px"], {
            easing: Easing.out(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      />
      <Interactive.Div
        name="Slogan"
        style={{
          position: "absolute",
          top: 1330,
          left: 90,
          width: 900,
          textAlign: "center",
          color: "#FFFFFF",
          fontFamily: geologica,
          fontSize: 58,
          fontWeight: 400,
          opacity: interpolate(frame, [30, 42, 88, 98], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(frame, [30, 44], ["0px 30px", "0px 0px"], {
            easing: Easing.out(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        Άκου το επόμενό σου βήμα.
      </Interactive.Div>
      <Audio
        name="Logo whoosh"
        src="https://remotion.media/whoosh.wav"
        volume={0.7}
      />
      <Audio
        name="Logo ding"
        from={16}
        src="https://remotion.media/ding.wav"
        volume={0.35}
      />
      <Audio
        name="Narration: Compass"
        from={22}
        src={staticFile("narration/compass.mp3")}
      />
      <Audio
        name="Narration: slogan"
        from={44}
        src={staticFile("narration/slogan.mp3")}
      />
    </AbsoluteFill>
  );
};

// Typed on screen during the second freeze (also read by the narrator)
const OPEN_SPACE_TEXT =
  "Μπροστά υπάρχει απόσταση, οπότε η εφαρμογή μένει σιωπηλή.";

// 4.2-second freeze at 23.17s: explains why Compass stays silent here
const OpenSpacePause: React.FC = () => {
  const frame = useCurrentFrame();
  const typed = Math.round(
    interpolate(frame, [8, 80], [0, OPEN_SPACE_TEXT.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

  return (
    <AbsoluteFill>
      <Img
        name="Freeze frame at 23.17s"
        src={staticFile("freeze-23s.png")}
        style={{ width: "100%", height: "100%" }}
      />
      <Interactive.Div
        name="Pause dim"
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "rgba(0,0,0,0.45)",
          opacity: interpolate(frame, [2, 10], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 110,
          left: 90,
          width: 900,
          textAlign: "left",
          color: "#ffffff",
          fontFamily: geologica,
          fontSize: 80,
          fontWeight: 700,
          lineHeight: 1.2,
          WebkitTextStroke: "12px #000000",
          paintOrder: "stroke fill",
        }}
      >
        {OPEN_SPACE_TEXT.slice(0, typed)}
        <span
          style={{
            color: "#FFD400",
            WebkitTextStroke: "0px",
            opacity: frame < 100 && Math.floor(frame / 8) % 2 === 0 ? 1 : 0,
          }}
        >
          |
        </span>
        <span style={{ opacity: 0 }}>{OPEN_SPACE_TEXT.slice(typed)}</span>
      </div>
      <Interactive.Div
        name="Fade to black"
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "#050607",
          opacity: interpolate(frame, [112, 125], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      />
      <Audio
        name="Pause shutter"
        src="https://remotion.media/shutter-modern.wav"
      />
      <Audio
        name="Typing"
        from={8}
        src={staticFile("sfx/typing.wav")}
        volume={0.35}
      />
      <Audio
        name="Narration: open space"
        from={8}
        src={staticFile("narration/open-space.mp3")}
      />
    </AbsoluteFill>
  );
};

// 5.3-second freeze at 21.00s highlighting the car at centre-left
const CarSpotlight: React.FC = () => {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill>
      <Img
        name="Freeze frame at 21.00s"
        src={staticFile("freeze-21s.png")}
        style={{ width: "100%", height: "100%" }}
      />
      <Interactive.Div
        name="Spotlight dim"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 380px 280px at 345px 1010px, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 80%, rgba(0,0,0,0.7) 100%)",
          opacity: interpolate(frame, [3, 15], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      />
      <Interactive.Svg
        name="Car outline"
        width={1080}
        height={1920}
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", inset: 0 }}
      >
        <Interactive.Path
          name="Car outline ellipse"
          d="M -15 1010 A 360 260 0 1 0 705 1010 A 360 260 0 1 0 -15 1010"
          fill="none"
          stroke="#FFD400"
          strokeWidth={10}
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={interpolate(frame, [8, 26], [1, 0], {
            easing: Easing.inOut(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
      </Interactive.Svg>
      <Interactive.Svg
        name="Arrow to car"
        width={1080}
        height={1920}
        viewBox="0 0 1080 1920"
        style={{
          position: "absolute",
          inset: 0,
          opacity: interpolate(frame, [18, 22], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(frame, [18, 30], ["0px -40px", "0px 0px"], {
            easing: Easing.out(Easing.back(2)),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        <Interactive.Path
          name="Arrow shaft"
          d="M 480 640 L 400 755"
          fill="none"
          stroke="#FFD400"
          strokeWidth={14}
          strokeLinecap="round"
        />
        <Interactive.Path
          name="Arrow head"
          d="M 438.6 748.9 L 390 770 L 392.6 717.1 Z"
          fill="#FFD400"
          stroke="#FFD400"
          strokeWidth={8}
          strokeLinejoin="round"
        />
      </Interactive.Svg>
      <Interactive.Div
        name="Car label"
        style={{
          position: "absolute",
          top: 430,
          left: 50,
          width: 980,
          textAlign: "center",
          backgroundColor: "#FFD400",
          color: "#111111",
          fontFamily: geologica,
          fontSize: 60,
          fontWeight: 700,
          borderRadius: 24,
          padding: "18px 24px",
          lineHeight: 1.2,
          scale: interpolate(frame, [16, 28], [0, 1], {
            easing: Easing.out(Easing.back(1.6)),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        <Interactive.Div name="Car label: what">
          Παρκαρισμένο αυτοκίνητο
        </Interactive.Div>
        <Interactive.Div
          name="Car label: where"
          style={{ fontSize: 40, fontWeight: 400, marginTop: 6 }}
        >
          περίπου 3 μέτρα · κέντρο και λίγο αριστερά
        </Interactive.Div>
      </Interactive.Div>
      <Audio
        name="Freeze shutter"
        src="https://remotion.media/shutter-modern.wav"
      />
      <Audio
        name="Spotlight whoosh"
        from={3}
        src="https://remotion.media/whoosh.wav"
        volume={0.7}
      />
      <Audio
        name="Label ding"
        from={18}
        src="https://remotion.media/ding.wav"
        volume={0.35}
      />
      <Audio
        name="Narration: car description"
        from={12}
        src={staticFile("narration/car-description.mp3")}
      />
    </AbsoluteFill>
  );
};

export const MyComponent: React.FC<Props> = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "black",
        translate: "-4px 0px",
      }}
    >
      <Sequence name="Intro – Νίκος Αποστολίδης" durationInFrames={190}>
        <IntroCard />
      </Sequence>
      <Sequence name="Main video" from={190}>
        <Sequence name="Part 1 (0–21.00s)" durationInFrames={21 * fps}>
          <Video
            name="Compass try-out footage (part 1)"
            src={staticFile("compass-tryout.mp4")}
            objectFit="cover"
            style={{
              width: "100%",
              height: "100%",
              opacity: interpolate(frame, [190, 205], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
            }}
            volume={interpolate(frame, [190, 205], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })}
          />
          <OutlinedCaptions
            name="Greek captions (part 1)"
            width={960}
            combineTokensWithinMilliseconds={5000}
            style={{ position: "absolute", bottom: 360, translate: "60px 0px" }}
            captions={[
              {
                text: "Και",
                startMs: 440,
                endMs: 600,
                timestampMs: 520,
                confidence: null,
              },
              {
                text: " πείτε",
                startMs: 600,
                endMs: 820,
                timestampMs: 710,
                confidence: null,
              },
              {
                text: " μας",
                startMs: 820,
                endMs: 1020,
                timestampMs: 920,
                confidence: null,
              },
              {
                text: " ότι",
                startMs: 1020,
                endMs: 1220,
                timestampMs: 1120,
                confidence: null,
              },
              {
                text: " ακούτε",
                startMs: 1220,
                endMs: 1460,
                timestampMs: 1340,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Τώρα",
                startMs: 2200,
                endMs: 2540,
                timestampMs: 2370,
                confidence: null,
              },
              {
                text: " άκουσα",
                startMs: 2540,
                endMs: 2793,
                timestampMs: 2667,
                confidence: null,
              },
              {
                text: " έναν",
                startMs: 2793,
                endMs: 3047,
                timestampMs: 2920,
                confidence: null,
              },
              {
                text: " ήχο",
                startMs: 3047,
                endMs: 3300,
                timestampMs: 3174,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Τι",
                startMs: 3720,
                endMs: 3920,
                timestampMs: 3820,
                confidence: null,
              },
              {
                text: " ακούτε",
                startMs: 3920,
                endMs: 4140,
                timestampMs: 4030,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Κέντρο",
                startMs: 5460,
                endMs: 5740,
                timestampMs: 5600,
                confidence: null,
              },
              {
                text: " και",
                startMs: 5740,
                endMs: 5880,
                timestampMs: 5810,
                confidence: null,
              },
              {
                text: " δεξιά",
                startMs: 5880,
                endMs: 6300,
                timestampMs: 6090,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Έστριψα",
                startMs: 6700,
                endMs: 7120,
                timestampMs: 6910,
                confidence: null,
              },
              {
                text: " για",
                startMs: 7120,
                endMs: 7200,
                timestampMs: 7160,
                confidence: null,
              },
              {
                text: " να",
                startMs: 7200,
                endMs: 7380,
                timestampMs: 7290,
                confidence: null,
              },
              {
                text: " αποφύγω",
                startMs: 7380,
                endMs: 7760,
                timestampMs: 7570,
                confidence: null,
              },
              {
                text: " τον",
                startMs: 7760,
                endMs: 7920,
                timestampMs: 7840,
                confidence: null,
              },
              {
                text: " τοίχο",
                startMs: 7920,
                endMs: 8160,
                timestampMs: 8040,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Άρα",
                startMs: 8360,
                endMs: 8400,
                timestampMs: 8380,
                confidence: null,
              },
              {
                text: " ακούσατε",
                startMs: 8400,
                endMs: 8700,
                timestampMs: 8550,
                confidence: null,
              },
              {
                text: " τον",
                startMs: 8700,
                endMs: 9180,
                timestampMs: 8940,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " τοίχο",
                startMs: 9540,
                endMs: 9680,
                timestampMs: 9610,
                confidence: null,
              },
              {
                text: " άρα",
                startMs: 9680,
                endMs: 9680,
                timestampMs: 9680,
                confidence: null,
              },
              {
                text: " αυτό",
                startMs: 9680,
                endMs: 9740,
                timestampMs: 9710,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Τώρα",
                startMs: 10020,
                endMs: 10380,
                timestampMs: 10200,
                confidence: null,
              },
              {
                text: " ακούω",
                startMs: 10380,
                endMs: 10780,
                timestampMs: 10580,
                confidence: null,
              },
              {
                text: " έναν",
                startMs: 10780,
                endMs: 11360,
                timestampMs: 11070,
                confidence: null,
              },
              {
                text: " ελάχιστο",
                startMs: 11360,
                endMs: 11820,
                timestampMs: 11590,
                confidence: null,
              },
              {
                text: " βόμβο",
                startMs: 11820,
                endMs: 12160,
                timestampMs: 11990,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Κέντρο",
                startMs: 12600,
                endMs: 12880,
                timestampMs: 12740,
                confidence: null,
              },
              {
                text: " και",
                startMs: 12880,
                endMs: 13000,
                timestampMs: 12940,
                confidence: null,
              },
              {
                text: " αριστερά",
                startMs: 13000,
                endMs: 13480,
                timestampMs: 13240,
                confidence: null,
              },
              {
                text: " μου",
                startMs: 13480,
                endMs: 13520,
                timestampMs: 13500,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Τώρα",
                startMs: 14040,
                endMs: 14380,
                timestampMs: 14210,
                confidence: null,
              },
              {
                text: " θέλω",
                startMs: 14380,
                endMs: 14600,
                timestampMs: 14490,
                confidence: null,
              },
              {
                text: " να",
                startMs: 14600,
                endMs: 14720,
                timestampMs: 14660,
                confidence: null,
              },
              {
                text: " μου",
                startMs: 14720,
                endMs: 14800,
                timestampMs: 14760,
                confidence: null,
              },
              {
                text: " πείτε",
                startMs: 14800,
                endMs: 15040,
                timestampMs: 14920,
                confidence: null,
              },
              {
                text: " πότε",
                startMs: 15040,
                endMs: 15440,
                timestampMs: 15240,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " ακούσετε",
                startMs: 15440,
                endMs: 15820,
                timestampMs: 15630,
                confidence: null,
              },
              {
                text: " το",
                startMs: 15820,
                endMs: 15940,
                timestampMs: 15880,
                confidence: null,
              },
              {
                text: " πρώτο",
                startMs: 15940,
                endMs: 16140,
                timestampMs: 16040,
                confidence: null,
              },
              {
                text: " εμπόδιο",
                startMs: 16140,
                endMs: 16500,
                timestampMs: 16320,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Τώρα",
                startMs: 17600,
                endMs: 17760,
                timestampMs: 17680,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Ακούω",
                startMs: 18060,
                endMs: 18600,
                timestampMs: 18330,
                confidence: null,
              },
              {
                text: " το",
                startMs: 18600,
                endMs: 18800,
                timestampMs: 18700,
                confidence: null,
              },
              {
                text: " *βββ*",
                startMs: 18800,
                endMs: 19180,
                timestampMs: 18990,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Κέντρο",
                startMs: 19580,
                endMs: 19760,
                timestampMs: 19670,
                confidence: null,
              },
              {
                text: " και",
                startMs: 19760,
                endMs: 19900,
                timestampMs: 19830,
                confidence: null,
              },
              {
                text: " λίγο",
                startMs: 19900,
                endMs: 20080,
                timestampMs: 19990,
                confidence: null,
              },
              {
                text: " αριστερά",
                startMs: 20080,
                endMs: 20580,
                timestampMs: 20330,
                confidence: null,
              },
              {
                text: " μου",
                startMs: 20580,
                endMs: 20640,
                timestampMs: 20610,
                confidence: null,
                pageBreakAfter: true,
              },
            ]}
          />
        </Sequence>
        <Sequence
          name="Freeze – centre-left car"
          from={21 * fps}
          durationInFrames={160}
        >
          <CarSpotlight />
        </Sequence>
        <Sequence
          name="Part 2 (21.00–23.17s)"
          from={790}
          trimBefore={21 * fps}
          durationInFrames={65}
        >
          <Video
            name="Compass try-out footage (part 2)"
            src={staticFile("compass-tryout.mp4")}
            objectFit="cover"
            style={{
              width: "100%",
              height: "100%",
            }}
          />
          <OutlinedCaptions
            name="Greek captions (part 2)"
            width={960}
            combineTokensWithinMilliseconds={5000}
            style={{ position: "absolute", bottom: 360, translate: "60px 0px" }}
            captions={[
              {
                text: " Ωραία",
                startMs: 21220,
                endMs: 21540,
                timestampMs: 21380,
                confidence: null,
              },
              {
                text: " τέλεια",
                startMs: 21540,
                endMs: 21840,
                timestampMs: 21690,
                confidence: null,
                pageBreakAfter: true,
              },
              {
                text: " Εκεί",
                startMs: 22220,
                endMs: 22500,
                timestampMs: 22360,
                confidence: null,
              },
              {
                text: " δεν",
                startMs: 22500,
                endMs: 22600,
                timestampMs: 22550,
                confidence: null,
              },
              {
                text: " τα",
                startMs: 22600,
                endMs: 22720,
                timestampMs: 22660,
                confidence: null,
              },
              {
                text: " ακούω",
                startMs: 22720,
                endMs: 22920,
                timestampMs: 22820,
                confidence: null,
              },
              {
                text: " καθόλου",
                startMs: 22920,
                endMs: 23160,
                timestampMs: 23040,
                confidence: null,
                pageBreakAfter: true,
              },
            ]}
          />
        </Sequence>
        <Sequence
          name="Freeze – open space ahead"
          from={855}
          durationInFrames={125}
        >
          <OpenSpacePause />
        </Sequence>
        <Sequence name="Logo ending" from={980}>
          <LogoEnding />
        </Sequence>
      </Sequence>
    </AbsoluteFill>
  );
};
