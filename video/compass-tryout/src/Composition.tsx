import { BasicCaptions } from "./basic-captions.element";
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
      durationInFrames={915}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{}}
    />
  );
};

// 2-second freeze at 21.00s highlighting the car at centre-left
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
        name="Centre-left label"
        style={{
          position: "absolute",
          top: 500,
          left: 140,
          width: 800,
          textAlign: "center",
          backgroundColor: "#FFD400",
          color: "#111111",
          fontFamily: "Arial, Helvetica, sans-serif",
          fontSize: 64,
          fontWeight: 700,
          borderRadius: 24,
          padding: "16px 24px",
          scale: interpolate(frame, [16, 28], [0, 1], {
            easing: Easing.out(Easing.back(1.6)),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        Κέντρο και λίγο αριστερά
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
        volume={0.6}
      />
    </AbsoluteFill>
  );
};

export const MyComponent: React.FC<Props> = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "black",
        translate: "-4px 0px",
      }}
    >
      <Sequence name="Part 1 (0–21.00s)" durationInFrames={21 * fps}>
        <Video
          name="Compass try-out footage (part 1)"
          src={staticFile("compass-tryout.mp4")}
          objectFit="cover"
          style={{
            width: "100%",
            height: "100%",
            opacity: interpolate(frame, [0, 15], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
          volume={interpolate(frame, [0, 15], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
        <BasicCaptions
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
              text: " ποτέ",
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
              text: " βββ",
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
        durationInFrames={2 * fps}
      >
        <CarSpotlight />
      </Sequence>
      <Sequence
        name="Part 2 (from 21.00s)"
        from={23 * fps}
        trimBefore={21 * fps}
      >
        <Video
          name="Compass try-out footage (part 2)"
          src={staticFile("compass-tryout.mp4")}
          objectFit="cover"
          style={{
            width: "100%",
            height: "100%",
            opacity: interpolate(
              frame,
              [durationInFrames - 15, durationInFrames],
              [1, 0],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
            ),
          }}
          volume={interpolate(
            frame,
            [durationInFrames - 15, durationInFrames],
            [1, 0],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          )}
        />
        <BasicCaptions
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
              text: " τέλειο",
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
            {
              text: " Τώρα",
              startMs: 23420,
              endMs: 23657,
              timestampMs: 23539,
              confidence: null,
            },
            {
              text: " έχω",
              startMs: 23657,
              endMs: 23893,
              timestampMs: 23775,
              confidence: null,
            },
            {
              text: " ελευθερία,",
              startMs: 23893,
              endMs: 24130,
              timestampMs: 24012,
              confidence: null,
            },
            {
              text: " δεν",
              startMs: 24130,
              endMs: 24367,
              timestampMs: 24249,
              confidence: null,
            },
            {
              text: " ακούω",
              startMs: 24367,
              endMs: 24603,
              timestampMs: 24485,
              confidence: null,
            },
            {
              text: " κάτι",
              startMs: 24603,
              endMs: 24840,
              timestampMs: 24722,
              confidence: null,
              pageBreakAfter: true,
            },
            {
              text: " Τώρα",
              startMs: 25160,
              endMs: 25444,
              timestampMs: 25302,
              confidence: null,
            },
            {
              text: " αρχίζω",
              startMs: 25444,
              endMs: 25728,
              timestampMs: 25586,
              confidence: null,
            },
            {
              text: " και",
              startMs: 25728,
              endMs: 26012,
              timestampMs: 25870,
              confidence: null,
            },
            {
              text: " ακούω",
              startMs: 26012,
              endMs: 26296,
              timestampMs: 26154,
              confidence: null,
            },
            {
              text: " ήχους",
              startMs: 26296,
              endMs: 26580,
              timestampMs: 26438,
              confidence: null,
              pageBreakAfter: true,
            },
            {
              text: " Βρήκα",
              startMs: 27300,
              endMs: 27595,
              timestampMs: 27448,
              confidence: null,
            },
            {
              text: " και",
              startMs: 27595,
              endMs: 27890,
              timestampMs: 27743,
              confidence: null,
            },
            {
              text: " το",
              startMs: 27890,
              endMs: 28185,
              timestampMs: 28038,
              confidence: null,
            },
            {
              text: " σκαλοπάκι",
              startMs: 28185,
              endMs: 28480,
              timestampMs: 28333,
              confidence: null,
            },
          ]}
        />
      </Sequence>
    </AbsoluteFill>
  );
};
