import type { Caption } from "@remotion/captions";
import { createTikTokStyleCaptions } from "@remotion/captions";
import { loadFont } from "@remotion/google-fonts/Geologica";
import React, { useMemo } from "react";
import {
  Interactive,
  useCurrentFrame,
  useVideoConfig,
  type InteractiveTransformProps,
  type InteractivitySchema,
  type SequenceProps,
} from "remotion";

// Geologica, the team's slide font
export const { fontFamily: geologica } = loadFont("normal", {
  weights: ["400", "600", "700"],
  subsets: ["greek", "latin"],
});

type OutlinedCaptionsProps = InteractiveTransformProps &
  Pick<SequenceProps, "width"> & {
    readonly captions: Caption[];
    readonly combineTokensWithinMilliseconds?: number;
    readonly outlineColor?: string;
    readonly outlineWidth?: number;
  };

const outlinedCaptionsSchema = {
  ...Interactive.captionsSchema,
  ...Interactive.textSchema,
  width: {
    type: "number",
    min: 1,
    step: 1,
    default: undefined,
    description: "Caption area width",
    hiddenFromList: false,
  },
  combineTokensWithinMilliseconds: {
    type: "number",
    min: 0,
    step: 50,
    default: 3000,
    description: "Time between caption pages",
    hiddenFromList: false,
  },
  outlineColor: {
    type: "color",
    default: "#000000",
    description: "Outline color",
  },
  outlineWidth: {
    type: "number",
    min: 0,
    max: 40,
    step: 1,
    default: 12,
    description: "Outline width",
    hiddenFromList: false,
  },
} as const satisfies InteractivitySchema;

const OutlinedCaptionsContent: React.FC<OutlinedCaptionsProps> = ({
  captions,
  combineTokensWithinMilliseconds = 3000,
  outlineColor = "#000000",
  outlineWidth = 12,
  style,
  width = 900,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pages = useMemo(
    () =>
      createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds })
        .pages,
    [captions, combineTokensWithinMilliseconds],
  );
  const currentTimeMs = (frame / fps) * 1000;
  const page = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs < p.startMs + p.durationMs,
  );

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        textAlign: "center",
        width,
        color: "#ffffff",
        fontFamily: geologica,
        fontSize: 68,
        fontWeight: 700,
        lineHeight: 1.2,
        textWrap: "balance",
        whiteSpace: "pre-wrap",
        // Outline drawn behind the fill, so letters keep their full shape
        WebkitTextStroke: `${outlineWidth}px ${outlineColor}`,
        paintOrder: "stroke fill",
        strokeLinejoin: "round",
        ...style,
      }}
    >
      {page ? page.text.trim() : null}
    </div>
  );
};

export const OutlinedCaptions = Interactive.create({
  Component: OutlinedCaptionsContent,
  componentName: "<OutlinedCaptions>",
  schema: outlinedCaptionsSchema,
});
