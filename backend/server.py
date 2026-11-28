"""Lightweight vision context server for Compass.

Receives a small upright camera frame plus the current LiDAR hazard summary from the
iPhone, evaluates scene & object context via Gemini, and returns a compact JSON sound
policy. Supports two engines controlled by GEMINI_MODEL in backend/.env:

- gemini-decision-1 (default): Gemini Decisions API (v1beta). Evaluates parallel
  calibrated yes/no (noul) and multiple-choice (choice) questions in one forward pass
  with 0 output tokens, ~150-300 ms latency, and 200 RPM / 50K TPM on the Free Tier.
- Any generative model (e.g. gemini-3.5-flash-lite): structured JSON via generate_content.

The iPhone's 30 Hz LiDAR + AttentionFilter keeps working offline if this server is unreachable.
"""

from __future__ import annotations

import base64
import binascii
from collections import deque
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import re
import time
from typing import Any, Literal, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv()

_BACKEND_DIR = Path(__file__).resolve().parent
VERIFY_LOG_PATH = _BACKEND_DIR / "logs" / "verify.jsonl"
VERIFY_FRAMES_DIR = _BACKEND_DIR / "verify_frames"

MODEL_NAME = os.getenv("GEMINI_MODEL", "gemini-decision-1").strip() or "gemini-decision-1"
DESCRIBE_MODEL = os.getenv("DESCRIBE_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"

app = FastAPI(title="Compass Context Backend", version="0.2.0")
_gen_client: Optional[genai.Client] = None
_decisions_client: Optional[genai.Client] = None
_rate_limit_until: float = 0.0
_recent_logs: deque[dict] = deque(maxlen=25)


def _require_api_key() -> str:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not set in backend/.env",
        )
    return key


def get_gen_client() -> genai.Client:
    global _gen_client
    key = _require_api_key()
    if _gen_client is None:
        _gen_client = genai.Client(api_key=key)
    return _gen_client


def get_decisions_client() -> genai.Client:
    global _decisions_client
    key = _require_api_key()
    if _decisions_client is None:
        _decisions_client = genai.Client(
            api_key=key,
            http_options={"api_version": "v1beta"},
        )
    return _decisions_client


def _is_decision_model(model_name: str) -> bool:
    return "decision" in model_name.lower()


# ---------------------------------------------------------------------------
# Wire models (must match ios/Compass/SceneContext.swift)
# ---------------------------------------------------------------------------

SceneKind = Literal[
    "hallway",
    "room",
    "seated_desk",
    "doorway",
    "stairs",
    "outdoor_street",
    "crowded",
    "open_space",
]
ContextMode = Literal["quiet", "normal", "alert"]
HazardKind = Literal["drop", "wall", "object"]
CueAction = Literal["boost", "normal", "suppress", "blindspot"]


class LidarHazardInput(BaseModel):
    angle_deg: float
    distance_m: float
    type: str = "object"
    remembered: bool = False


class ContextRequest(BaseModel):
    image_jpeg_b64: str
    hfov_deg: float = Field(default=50.0, ge=20.0, le=120.0)
    walking_speed_mps: float = Field(default=0.0, ge=0.0, le=10.0)
    hazards: list[LidarHazardInput] = Field(default_factory=list)


class ContextCue(BaseModel):
    label: str = Field(description="1-2 word noun, e.g. person, chair, wall, open doorway, glass door, stairs down")
    x: float = Field(ge=0.0, le=1.0, description="Horizontal center in image: 0.0=left edge, 0.5=center, 1.0=right edge")
    type: HazardKind = Field(description="wall for flat walls/side walls; drop ONLY for stairs going DOWN/ledges/curbs; object for everything else")
    action: CueAction = Field(
        description=(
            "boost=person/animal/bike/car/blocking hazard/stairs down; "
            "normal=classify texture only, let motion filter decide; "
            "suppress=open doorway, parallel side wall, desk/table while seated; "
            "blindspot=glass door, mirror, stairs down, or person/vehicle missed by LiDAR"
        )
    )
    estimated_distance_m: Optional[float] = Field(
        default=None,
        description="Rough distance in metres (required for blindspot or drop cues, 0.5-5.0)",
    )
    reason: str = Field(description="2-4 word reason, e.g. 'person ahead', 'open doorway', 'glass door'")


class ContextPolicy(BaseModel):
    scene: SceneKind
    mode: ContextMode
    corridor_scale: float = Field(
        ge=0.65,
        le=1.4,
        description="Multiplier on walking corridor width: 0.7-0.85 tight doorway/desk, 1.0 normal, 1.2-1.4 crowded/street/stairs",
    )
    suppress_static: bool = Field(
        description="True when user is seated at a desk/table or surrounded by calm stationary clutter that should stay silent"
    )
    summary: str = Field(description="Short plain-English summary, max 10 words")
    cues: list[ContextCue] = Field(default_factory=list, max_length=4)


class ContextResponse(ContextPolicy):
    latency_ms: int
    model: str


class DescribeRequest(BaseModel):
    image_jpeg_b64: str
    language: Literal["el", "en"] = "el"
    question: Optional[str] = None
    hazards: list[LidarHazardInput] = Field(default_factory=list)


class DescribeResponse(BaseModel):
    text: str
    latency_ms: int
    model: str


# ---------------------------------------------------------------------------
# Engine 1: Gemini Decisions API (gemini-decision-1) — laser-focused on the CENTER walking path
# ---------------------------------------------------------------------------

DECISION_QUESTIONS: dict[str, Any] = {
    "scene": {
        "type": "choice",
        "instructions": "Scene?",
        "criteria": {
            "hallway": "Indoor corridor",
            "room": "Indoor room",
            "seated_desk": "Sitting closely at a laptop/monitor desk",
            "doorway": "Facing doorway",
            "stairs": "Stairs visible",
            "outdoor_street": "Sidewalk/street",
            "open_space": "Clear open space",
        },
    },
    "center_what": {
        "type": "choice",
        "instructions": "What is directly ahead in the CENTER walking path (middle third)?",
        "criteria": {
            "clear": "Clear open floor ahead",
            "open_doorway": "Open doorway or passable gap",
            "wall": "Wall or closed door blocking path",
            "furniture": "Chair, table, desk, or object blocking path",
            "person": "Person or animal ahead",
            "vehicle": "Bike, scooter, or car ahead",
            "stairs_up": "Stairs or multiple steps going UP",
            "stairs_down": "Stairs or multiple steps going DOWN, or open drop-off",
            "step_up": "Single step or curb going UP",
            "step_down": "Single step or curb going DOWN",
            "glass_door": "Glass door, glass wall, or mirror",
        },
    },
    "center_blocked": {
        "type": "noul",
        "instructions": "Should Compass warn the user about a real obstacle directly in their CENTER forward path? (No for clear floor, open doorway, or sitting calmly at a desk.)",
    },
    "stairs_up_ahead": {
        "type": "noul",
        "instructions": "Are multiple stairs (2+ steps) going UP directly ahead in the path? (No for a single step.)",
    },
    "stairs_down_ahead": {
        "type": "noul",
        "instructions": "Are multiple stairs (2+ steps) going DOWN or a deep drop-off directly ahead? (No for a single step or stairs up.)",
    },
    "glass_ahead": {
        "type": "noul",
        "instructions": "Is a transparent glass door, glass partition, or mirror directly blocking the path ahead?",
    },
}


def _choice(answers: dict[str, Any], key: str, default: str) -> tuple[str, float]:
    ans = answers.get(key)
    if ans is None:
        return default, 0.0
    return str(getattr(ans, "choice", default)), float(getattr(ans, "confidence", 0.0))


def _noul_opt(answers: dict[str, Any], key: str) -> Optional[float]:
    ans = answers.get(key)
    if ans is None:
        return None
    val = ans.get("noul") if isinstance(ans, dict) else getattr(ans, "noul", None)
    if val is None:
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _noul(answers: dict[str, Any], key: str) -> float:
    val = _noul_opt(answers, key)
    return 0.0 if val is None else val


def _extract_input_tokens(result: Any) -> Optional[int]:
    usage = getattr(result, "usage", None)
    if usage is None:
        return None
    for attr in ("total_input_tokens", "input_tokens", "prompt_token_count"):
        val = usage.get(attr) if isinstance(usage, dict) else getattr(usage, attr, None)
        if val is not None:
            try:
                return int(val)
            except (TypeError, ValueError):
                return None
    return None


async def _run_decision_engine(req: ContextRequest) -> tuple[ContextPolicy, Optional[int]]:
    client = get_decisions_client()
    motion = f"walking {req.walking_speed_mps:.2f} m/s" if req.walking_speed_mps > 0.25 else "standing still"
    center_lidar = [h for h in req.hazards if abs(h.angle_deg) <= 18.0]
    if center_lidar:
        lidar_text = ", ".join(f"{h.distance_m:.1f}m@{h.angle_deg:+.0f}deg" for h in center_lidar[:3])
    else:
        lidar_text = "clear ahead"

    result = await client.aio.decisions.create(
        model=MODEL_NAME,
        input=[
            {
                "type": "image",
                "data": req.image_jpeg_b64,
                "mime_type": "image/jpeg",
                "resolution": "low",
            },
            {
                "type": "text",
                "text": f"Forward chest view (FOV {req.hfov_deg:.0f}deg). User: {motion}. Center-path LiDAR: {lidar_text}.",
            },
        ],
        questions=DECISION_QUESTIONS,
        timeout=3.5,
    )

    answers = result.answers or {}
    total_tokens = _extract_input_tokens(result)

    scene_val, scene_conf = _choice(answers, "scene", "room")
    if scene_conf < 0.30:
        scene_val = "room"
    center_what, center_conf = _choice(answers, "center_what", "clear")
    p_blocked = _noul(answers, "center_blocked")
    p_stairs_up = _noul(answers, "stairs_up_ahead")
    p_stairs_down = _noul(answers, "stairs_down_ahead")
    p_glass = _noul(answers, "glass_ahead")

    suppress_static = False

    cues: list[ContextCue] = []
    mode_val: ContextMode = "normal"
    corridor_scale: float = 1.0
    summary = f"{scene_val.replace('_', ' ').capitalize()} · clear ahead"

    # Single steps come only from LiDAR + /verify (never emitted as scene cues),
    # and we never emit a "clear path" suppress cue so scene AI cannot mute real obstacles/steps.
    if p_stairs_down >= 0.65 or (center_what == "stairs_down" and p_stairs_down >= 0.48):
        mode_val = "alert"
        suppress_static = False
        corridor_scale = 1.15
        cues.append(ContextCue(
            label="stairs down",
            x=0.50,
            type="drop",
            action="blindspot",
            estimated_distance_m=1.8,
            reason="stairs going down",
        ))
        summary = "Stairs down ahead"
    elif p_glass >= 0.75 or (center_what == "glass_door" and p_glass >= 0.55):
        mode_val = "alert"
        suppress_static = False
        cues.append(ContextCue(
            label="glass door",
            x=0.50,
            type="object",
            action="blindspot",
            estimated_distance_m=1.8,
            reason="glass ahead",
        ))
        summary = "Glass obstacle ahead"
    elif p_stairs_up >= 0.68 or (center_what == "stairs_up" and p_stairs_up >= 0.50):
        mode_val = "alert"
        suppress_static = False
        cues.append(ContextCue(
            label="stairs up",
            x=0.50,
            type="object",
            action="blindspot",
            estimated_distance_m=1.8,
            reason="stairs going up",
        ))
        summary = "Stairs going up ahead"
    elif center_what in ("person", "vehicle") and center_conf >= 0.55 and p_blocked >= 0.45:
        mode_val = "alert"
        suppress_static = False
        lbl = "person" if center_what == "person" else "vehicle"
        cues.append(ContextCue(
            label=lbl,
            x=0.50,
            type="object",
            action="boost",
            reason=f"{lbl} ahead",
        ))
        summary = f"{lbl.capitalize()} in path"
    elif center_what == "open_doorway" and center_conf >= 0.55 and p_blocked < 0.40:
        # Narrow the corridor slightly for doorways instead of emitting a blanket suppress cue
        # (a center suppress cue matches ±16 deg and can mute real jambs, bollards, or half-open doors).
        corridor_scale = 0.85
        summary = "Open doorway · passable"
    elif center_what == "wall" and center_conf >= 0.45:
        cues.append(ContextCue(
            label="wall",
            x=0.50,
            type="wall",
            action="normal",
            reason="wall ahead",
        ))
        summary = "Wall ahead"
    elif center_what == "furniture" and center_conf >= 0.45:
        lbl = "desk" if suppress_static else "obstacle"
        cues.append(ContextCue(
            label=lbl,
            x=0.50,
            type="object",
            action="suppress" if suppress_static else "normal",
            reason="calm desk" if suppress_static else "obstacle ahead",
        ))
        summary = "Seated desk · quiet" if suppress_static else "Obstacle ahead"

    policy = ContextPolicy(
        scene=scene_val,  # type: ignore[arg-type]
        mode=mode_val,
        corridor_scale=max(0.75, min(1.3, corridor_scale)),
        suppress_static=suppress_static,
        summary=summary,
        cues=cues[:2],
    )
    return policy, total_tokens


# ---------------------------------------------------------------------------
# Engine 2: Generative structured JSON (e.g. gemini-3.5-flash-lite)
# ---------------------------------------------------------------------------

SYSTEM_PROMPT = """You are the real-time contextual sound-gating advisor for Compass, a spatial-audio navigation aid for blind people.
Compass follows ONE strict rule: QUIET BY DEFAULT. Silence is the default; sounds play only when something genuinely matters.

You receive:
- An upright forward-facing camera frame from the user's phone (horizontal field of view is provided).
- The user's current walking speed (m/s) and the obstacles LiDAR currently sees (angle_deg: negative=left, 0=ahead, positive=right; distance_m).

Your job is to return a compact JSON Sound Policy that tells Compass's audio engine:
1. What environment/context the user is in (`scene`, `mode`, `corridor_scale`, `suppress_static`).
2. Up to 4 most important visual cues (`cues`) with normalized horizontal position `x` (0.0 left edge, 0.5 center, 1.0 right edge):
   - Set `type`:
     - "wall" for flat walls, hallway side walls, large flat cabinets/partitions (plays soft wind texture).
     - "drop" ONLY for downward drops: stairs going DOWN, descending step/curb, open ledge/stairwell (plays falling alarm). Never use "drop" for stairs going UP.
     - "object" for people, chairs, tables, doors, vehicles, pillars, animals, glass doors.
   - Set `action`:
     - "boost": genuinely important hazard right now (person, dog, bike, car, stairs down, obstacle blocking path).
     - "suppress": things that should stay QUIET in context (an OPEN doorway to walk through, parallel hallway walls, a desk/monitor/laptop/table when the user is seated or standing still at a desk).
     - "blindspot": a real hazard LiDAR likely missed (glass door/window, mirror, stairs going down, or oncoming person/bike beyond LiDAR). Always fill `estimated_distance_m` (0.6-5.0).
     - "normal": classify wall vs object accurately and let the motion quiet filter decide.

Be conservative: do NOT invent hazards that are not clearly visible. Keep `cues` to at most 4 items and keep strings short."""


def _build_thinking_config(model_name: str) -> Optional[types.ThinkingConfig]:
    lower = model_name.lower()
    if "3." in lower or "flash" in lower:
        return types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)
    return None


def _format_user_prompt(req: ContextRequest) -> str:
    motion = f"walking {req.walking_speed_mps:.2f} m/s" if req.walking_speed_mps > 0.25 else "standing still"
    if req.hazards:
        items = ", ".join(
            f"{h.type} {h.distance_m:.1f}m at {h.angle_deg:+.0f}deg"
            + (" (mem)" if h.remembered else "")
            for h in req.hazards[:6]
        )
    else:
        items = "none"
    return (
        f"Horizontal FOV: {req.hfov_deg:.0f} deg. User: {motion}.\n"
        f"LiDAR obstacles right now: {items}.\n"
        f"Return the JSON sound policy."
    )


async def _run_generative_engine(req: ContextRequest, image_bytes: bytes) -> tuple[ContextPolicy, Optional[int]]:
    client = get_gen_client()
    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_PROMPT,
        response_mime_type="application/json",
        response_schema=ContextPolicy,
        temperature=0.1,
        max_output_tokens=600,
        thinking_config=_build_thinking_config(MODEL_NAME),
    )
    response = await client.aio.models.generate_content(
        model=MODEL_NAME,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
            _format_user_prompt(req),
        ],
        config=config,
    )
    total_tokens = getattr(response.usage_metadata, "prompt_token_count", None) if response.usage_metadata else None

    if response.parsed is not None:
        policy = response.parsed
        if not isinstance(policy, ContextPolicy):
            policy = ContextPolicy.model_validate(policy)
    elif response.text:
        policy = ContextPolicy.model_validate_json(response.text)
    else:
        raise ValueError("Empty response from Gemini")

    policy.corridor_scale = max(0.65, min(1.4, float(policy.corridor_scale)))
    policy.cues = policy.cues[:4]
    return policy, total_tokens


# ---------------------------------------------------------------------------
# FastAPI routes
# ---------------------------------------------------------------------------

def _parse_retry_seconds(exc: Exception) -> float:
    text = str(exc)
    m = re.search(r"retry in (\d+(?:\.\d+)?)s", text, re.IGNORECASE)
    if m:
        return max(5.0, min(120.0, float(m.group(1))))
    m = re.search(r"retryDelay['\"]?:\s*['\"]?(\d+)s", text, re.IGNORECASE)
    if m:
        return max(5.0, min(120.0, float(m.group(1))))
    return 30.0


def _is_rate_limit_error(exc: Exception) -> bool:
    if getattr(exc, "code", None) == 429 or getattr(exc, "status_code", None) == 429:
        return True
    msg = str(exc)
    return "429" in msg or "RESOURCE_EXHAUSTED" in msg


@app.get("/health")
async def health() -> dict:
    has_key = bool(os.getenv("GEMINI_API_KEY", "").strip())
    cooldown = max(0, int(math.ceil(_rate_limit_until - time.monotonic())))
    return {
        "ok": True,
        "model": MODEL_NAME,
        "engine": "decisions" if _is_decision_model(MODEL_NAME) else "generate_content",
        "has_key": has_key,
        "rate_limit_cooldown_s": cooldown,
    }


@app.get("/recent")
async def recent() -> dict:
    return {
        "model": MODEL_NAME,
        "count": len(_recent_logs),
        "entries": list(_recent_logs),
    }


@app.post("/context", response_model=ContextResponse)
async def analyze_context(req: ContextRequest) -> ContextResponse:
    global _rate_limit_until
    t0 = time.perf_counter()

    remaining = _rate_limit_until - time.monotonic()
    if remaining > 0:
        wait_s = int(math.ceil(remaining))
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit cooldown ({wait_s}s left)",
            headers={"Retry-After": str(wait_s)},
        )

    try:
        image_bytes = base64.b64decode(req.image_jpeg_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 JPEG: {exc}") from exc

    if len(image_bytes) < 100 or len(image_bytes) > 2_000_000:
        raise HTTPException(status_code=400, detail="Unexpected JPEG size")

    try:
        if _is_decision_model(MODEL_NAME):
            policy, tokens = await _run_decision_engine(req)
        else:
            policy, tokens = await _run_generative_engine(req, image_bytes)
    except HTTPException:
        raise
    except Exception as exc:
        elapsed = int((time.perf_counter() - t0) * 1000)
        msg = str(exc)
        if _is_rate_limit_error(exc):
            retry_s = _parse_retry_seconds(exc)
            _rate_limit_until = max(_rate_limit_until, time.monotonic() + retry_s)
            wait_s = int(math.ceil(retry_s))
            print(f"[context] RATE LIMITED ({elapsed} ms): cooling down for {wait_s}s", flush=True)
            _recent_logs.append({"ts": round(time.time(), 1), "latency_ms": elapsed, "error": f"429 cooldown {wait_s}s"})
            raise HTTPException(
                status_code=429,
                detail=f"Gemini rate limit hit — retrying in {wait_s}s",
                headers={"Retry-After": str(wait_s)},
            ) from exc
        print(f"[context] ERROR ({elapsed} ms): {exc}", flush=True)
        _recent_logs.append({"ts": round(time.time(), 1), "latency_ms": elapsed, "error": msg[:180]})
        raise HTTPException(status_code=502, detail=f"Gemini API error: {exc}") from exc

    elapsed = int((time.perf_counter() - t0) * 1000)
    cue_log = ", ".join(
        f"{c.label}@{c.x:.2f}({c.type}/{c.action})" for c in policy.cues
    ) or "none"
    tok_str = f" tok={tokens}" if tokens is not None else ""
    print(
        f"[context] {elapsed:4d}ms{tok_str} | scene={policy.scene} mode={policy.mode} "
        f"corr={policy.corridor_scale:.2f} staticOff={policy.suppress_static} | "
        f"\"{policy.summary}\" | cues: {cue_log}",
        flush=True,
    )
    _recent_logs.append({
        "ts": round(time.time(), 1),
        "latency_ms": elapsed,
        "tokens": tokens,
        "scene": policy.scene,
        "mode": policy.mode,
        "corridor_scale": policy.corridor_scale,
        "suppress_static": policy.suppress_static,
        "summary": policy.summary,
        "cues": [c.model_dump() for c in policy.cues],
        "lidar_in": len(req.hazards),
        "speed_mps": round(req.walking_speed_mps, 2),
    })

    return ContextResponse(
        **policy.model_dump(),
        latency_ms=elapsed,
        model=MODEL_NAME,
    )


DESCRIBE_SYSTEM_EL = (
    "Είσαι ο φωνητικός βοηθός του Compass για τυφλούς χρήστες. "
    "Περιέγραψε σε 1-2 σύντομες, φυσικές προτάσεις στα Ελληνικά ΤΙ βρίσκεται ακριβώς μπροστά στην κάμερα "
    "(αντικείμενα, έπιπλα, σκάλα πάνω/κάτω, σκαλοπάτι, πόρτα, γυαλί, άτομα, ευανάγνωστη πινακίδα). "
    "ΜΗΝ δίνεις οδηγίες πορείας (ποτέ 'στρίψε αριστερά/δεξιά' ή 'προχώρα'). "
    "Χωρίς markdown, αστεράκια ή λίστες — μόνο καθαρό κείμενο για άμεση εκφώνηση (έως 28 λέξεις)."
)

DESCRIBE_SYSTEM_EN = (
    "You are Compass's voice assistant for a blind user. "
    "Describe in 1-2 short, natural English sentences WHAT is directly in front of the camera "
    "(objects, furniture, stairs up/down, single step, doorway, glass, people, prominent sign text). "
    "NEVER give walking or turn directions (no 'turn left/right' or 'walk forward'). "
    "Plain spoken text only — no markdown, bullets, or asterisks (max 28 words)."
)


# ---------------------------------------------------------------------------
# /verify — "LiDAR proposes, the AI checks"
# ---------------------------------------------------------------------------
# The phone draws a red ring on the frame where LiDAR found a step / curb / drop and asks one
# targeted question about that spot. The app only lets a confident "no" DOWNGRADE a candidate
# (never stairs, never anything within ~1 m in the path), so be strict about "false".

VERIFY_MODEL = os.getenv("VERIFY_MODEL", "gemini-decision-1").strip() or "gemini-decision-1"
VERIFY_REAL_AT = 0.60       # p(real) at or above this = confirmed
VERIFY_FALSE_AT = 0.20      # p(real) at or below this (with the spot clearly visible) = false alarm

_NOT_A_STEP = (
    "Answer No for flat ground, a gentle slope or ramp, a sloped street, paving joints or brick patterns, "
    "tactile guide strips for blind people, manhole or drain covers, cracks, shadows, puddles, wet patches or painted lines."
)

VERIFY_QUESTIONS: dict[str, dict[str, Any]] = {
    "step_down": {
        "real": {
            "type": "noul",
            "instructions": "Look only at the ground inside the RED RING. Is there a real step, curb edge, stair edge or "
                            "drop-off going DOWN there, so that a walking person would have to step down? " + _NOT_A_STEP,
        },
    },
    "step_up": {
        "real": {
            "type": "noul",
            "instructions": "Look only at the ground inside the RED RING. Is there a real step, curb or raised edge going UP "
                            "there, so that a walking person would have to step up or could trip on it? " + _NOT_A_STEP,
        },
    },
}
_VERIFY_COMMON = {
    "visible": {
        "type": "noul",
        "instructions": "Is the ground inside the RED RING clearly visible (not too dark, blurred, cut off or hidden behind something)?",
    },
    "flat": {
        "type": "noul",
        "instructions": "Is the ground inside the RED RING continuous walkable ground with no edge: flat, or only a gentle slope or ramp?",
    },
}


class VerifyRequest(BaseModel):
    image_jpeg_b64: str
    kind: Literal["step_down", "step_up"]
    distance_m: float = Field(default=1.5, ge=0.0, le=10.0)
    depth_m: Optional[float] = None


class VerifyResponse(BaseModel):
    verdict: Literal["real", "false", "unsure"]
    p_real: float
    reason: str
    latency_ms: int
    model: str


def _append_verify_log(entry: dict[str, Any]) -> None:
    try:
        VERIFY_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        with VERIFY_LOG_PATH.open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except Exception as exc:
        print(f"[verify] WARN: failed to append {VERIFY_LOG_PATH}: {exc}", flush=True)


def _save_verify_frame(
    image_bytes: bytes,
    now_utc: datetime,
    kind: str,
    verdict: str,
    p_real: Optional[float],
) -> Optional[str]:
    if os.getenv("SAVE_VERIFY_FRAMES", "").strip() != "1":
        return None
    try:
        VERIFY_FRAMES_DIR.mkdir(parents=True, exist_ok=True)
        ts_tag = now_utc.strftime("%Y%m%dT%H%M%S") + f"-{now_utc.microsecond // 1000:03d}Z"
        if p_real is not None:
            p_pct = max(0, min(100, int(round(p_real * 100))))
            p_tag = f"p{p_pct:02d}"
        else:
            p_tag = "pna"
        filename = f"{ts_tag}_{kind}_{verdict}_{p_tag}.jpg"
        (VERIFY_FRAMES_DIR / filename).write_bytes(image_bytes)
        return filename
    except Exception as exc:
        print(f"[verify] WARN: failed to save frame in {VERIFY_FRAMES_DIR}: {exc}", flush=True)
        return None


def _fmt_prob(val: Optional[float]) -> str:
    return f"{val:.2f}" if val is not None else "n/a"


@app.post("/verify", response_model=VerifyResponse)
async def verify_candidate(req: VerifyRequest) -> VerifyResponse:
    global _rate_limit_until
    t0 = time.perf_counter()

    remaining = _rate_limit_until - time.monotonic()
    if remaining > 0:
        wait_s = int(math.ceil(remaining))
        print(f"[verify] COOLDOWN ({wait_s}s left) | {req.kind} {req.distance_m:.1f}m", flush=True)
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit cooldown ({wait_s}s left)",
            headers={"Retry-After": str(wait_s)},
        )

    try:
        image_bytes = base64.b64decode(req.image_jpeg_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 JPEG: {exc}") from exc
    if len(image_bytes) < 100 or len(image_bytes) > 2_000_000:
        raise HTTPException(status_code=400, detail="Unexpected JPEG size")

    questions = {**VERIFY_QUESTIONS[req.kind], **_VERIFY_COMMON}
    depth = f", about {req.depth_m * 100:.0f} cm" if req.depth_m else ""
    what = "a step down" if req.kind == "step_down" else "a step up"
    try:
        result = await get_decisions_client().aio.decisions.create(
            model=VERIFY_MODEL,
            input=[
                {"type": "image", "data": req.image_jpeg_b64, "mime_type": "image/jpeg", "resolution": "high"},
                {"type": "text", "text": f"Chest-height phone camera, walking forward. A depth sensor thinks there is "
                                         f"{what}{depth} at the RED RING, {req.distance_m:.1f} m ahead. Depth sensors "
                                         f"often mistake slopes and paving for steps, so judge only what you see."},
            ],
            questions=questions,
            timeout=2.8,
        )
    except HTTPException:
        raise
    except Exception as exc:
        elapsed = int((time.perf_counter() - t0) * 1000)
        msg = str(exc)
        if _is_rate_limit_error(exc):
            retry_s = _parse_retry_seconds(exc)
            _rate_limit_until = max(_rate_limit_until, time.monotonic() + retry_s)
            wait_s = int(math.ceil(retry_s))
            print(
                f"[verify] RATE LIMITED ({elapsed} ms) | {req.kind} {req.distance_m:.1f}m: cooling down for {wait_s}s",
                flush=True,
            )
            _recent_logs.append({
                "t": time.time(),
                "verify": req.kind,
                "distance_m": req.distance_m,
                "ms": elapsed,
                "error": f"429 cooldown {wait_s}s",
            })
            raise HTTPException(
                status_code=429,
                detail=f"Gemini rate limit hit — retrying in {wait_s}s",
                headers={"Retry-After": str(wait_s)},
            ) from exc
        print(f"[verify] ERROR ({elapsed} ms) | {req.kind} {req.distance_m:.1f}m: {msg[:160]}", flush=True)
        _recent_logs.append({
            "t": time.time(),
            "verify": req.kind,
            "distance_m": req.distance_m,
            "ms": elapsed,
            "error": msg[:180],
        })
        raise HTTPException(status_code=502, detail=f"Verify model error: {msg[:160]}") from exc

    answers = result.answers or {}
    p_real = _noul_opt(answers, "real")
    p_visible = _noul_opt(answers, "visible")
    p_flat = _noul_opt(answers, "flat")
    if p_real is None or p_visible is None or p_flat is None:
        verdict, reason = "unsure", "AI: incomplete response"
    elif p_real >= VERIFY_REAL_AT and p_flat < 0.6:
        verdict, reason = "real", f"AI: real {what}"
    # Strict: measured on street frames, false spots scored flat >= 0.82, real curbs <= 0.70.
    elif p_real <= VERIFY_FALSE_AT and p_visible >= 0.5 and p_flat >= 0.78:
        verdict, reason = "false", "AI: no step there"
    else:
        verdict, reason = "unsure", "AI: unsure"

    elapsed = int((time.perf_counter() - t0) * 1000)
    input_tokens = _extract_input_tokens(result)
    now_utc = datetime.now(timezone.utc)
    saved_frame = _save_verify_frame(image_bytes, now_utc, req.kind, verdict, p_real)

    tok_str = f" tok={input_tokens}" if input_tokens is not None else ""
    print(
        f"[verify] {elapsed:4d}ms{tok_str} | {req.kind} dist={req.distance_m:.2f}m | "
        f"real={_fmt_prob(p_real)} vis={_fmt_prob(p_visible)} flat={_fmt_prob(p_flat)} -> {verdict}",
        flush=True,
    )

    log_entry: dict[str, Any] = {
        "ts": now_utc.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "kind": req.kind,
        "distance_m": round(req.distance_m, 3),
        "depth_m": round(req.depth_m, 3) if req.depth_m is not None else None,
        "p_real": round(p_real, 4) if p_real is not None else None,
        "p_visible": round(p_visible, 4) if p_visible is not None else None,
        "p_flat": round(p_flat, 4) if p_flat is not None else None,
        "verdict": verdict,
        "reason": reason,
        "latency_ms": elapsed,
        "input_tokens": input_tokens,
        "model": VERIFY_MODEL,
    }
    if saved_frame is not None:
        log_entry["frame"] = saved_frame
    _append_verify_log(log_entry)

    _recent_logs.append({
        "t": time.time(),
        "verify": req.kind,
        "distance_m": req.distance_m,
        "p_real": round(p_real, 2) if p_real is not None else None,
        "p_visible": round(p_visible, 2) if p_visible is not None else None,
        "p_flat": round(p_flat, 2) if p_flat is not None else None,
        "verdict": verdict,
        "ms": elapsed,
        "tokens": input_tokens,
    })

    response_p_real = round(p_real, 3) if p_real is not None else 0.5
    return VerifyResponse(verdict=verdict, p_real=response_p_real, reason=reason, latency_ms=elapsed, model=VERIFY_MODEL)


@app.post("/describe", response_model=DescribeResponse)
async def describe_scene(req: DescribeRequest) -> DescribeResponse:
    """On-demand 'What am I looking at?' endpoint (Step 6)."""
    t0 = time.perf_counter()
    try:
        image_bytes = base64.b64decode(req.image_jpeg_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 JPEG: {exc}") from exc
    if len(image_bytes) < 100 or len(image_bytes) > 4_000_000:
        raise HTTPException(status_code=400, detail="Unexpected JPEG size")

    center_lidar = sorted(req.hazards, key=lambda h: h.distance_m)[:4]
    lidar_hint = (
        ", ".join(f"{h.type} at {h.distance_m:.1f}m ({h.angle_deg:+.0f}deg)" for h in center_lidar)
        if center_lidar
        else "clear within 2.6m"
    )
    user_q = (req.question or "").strip()
    if req.language == "el":
        prompt = f"Ερώτηση χρήστη: {user_q or 'Τι βλέπω μπροστά μου;'}\nΔεδομένα LiDAR: {lidar_hint}."
        sys_inst = DESCRIBE_SYSTEM_EL
    else:
        prompt = f"User question: {user_q or 'What am I looking at?'}\nLiDAR readings: {lidar_hint}."
        sys_inst = DESCRIBE_SYSTEM_EN

    client = get_gen_client()
    try:
        interaction = await client.aio.interactions.create(
            model=DESCRIBE_MODEL,
            system_instruction=sys_inst,
            input=[
                {"type": "image", "data": req.image_jpeg_b64, "mime_type": "image/jpeg"},
                {"type": "text", "text": prompt},
            ],
            store=False,
            generation_config={"temperature": 0.2, "max_output_tokens": 120},
        )
        text = (interaction.output_text or "").strip()
    except Exception as exc:
        elapsed = int((time.perf_counter() - t0) * 1000)
        msg = str(exc)
        print(f"[describe] ERROR ({elapsed} ms): {msg}", flush=True)
        if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
            raise HTTPException(status_code=429, detail="Gemini rate limit — try again in a few seconds") from exc
        raise HTTPException(status_code=502, detail=f"Describe failed: {msg}") from exc

    if not text:
        text = "Δεν μπόρεσα να διακρίνω καθαρά τι υπάρχει μπροστά." if req.language == "el" else "I could not clearly see what is ahead."

    elapsed = int((time.perf_counter() - t0) * 1000)
    print(f"[describe] {elapsed:4d}ms ({req.language}) | {text}", flush=True)
    return DescribeResponse(text=text, latency_ms=elapsed, model=DESCRIBE_MODEL)


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8787"))
    uvicorn.run("server:app", host="0.0.0.0", port=port, reload=False)
