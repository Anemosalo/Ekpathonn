"""Compass hazard sounds, ported from ios/Compass/VoiceSynth.swift + SoundConfig.swift.

render(events, duration, sr) -> float32 stereo array (n, 2)
event = dict(type="wall"|"object"|"drop", t0, t1, near0, near1, pan0, pan1)
  near: closeness 0 (far, 2.6 m) .. 1 (touching, 0.4 m), linearly interpolated over the event
  pan:  -1 left .. +1 right (equal-power; the app uses HRTF, a film needs plain stereo)
Same maths as the app: loudness curve, brightness curve, breath swell, touch-zone taps, falling drop notes.
"""
import numpy as np
from scipy.signal import lfilter

# SoundConfig.swift
FIELD = dict(f=110.0, h=(1, .7, .45, .25), chord=2.0, chord_mix=.45, noise=.05, cfar=550., cnear=2200., gain=.85)
DROP = dict(f=880.0, h=(1, .45, .25, .1), noise=.04, cfar=3500., cnear=5000., gain=.75, note=.150, glide=.4)
LOUD_FAR, LOUD_CURVE, BRIGHT_CURVE = .08, 1.8, 1.3
BREATH_SLOW, BREATH_FAST, BREATH_DEPTH = .4, 1.1, .35
TOUCH_SLOW, TOUCH_FAST, TOUCH_DEPTH = 2.5, 5.0, .75
DROP_SLOW, DROP_FAST = 1.8, 4.5
FADE_IN, FADE_OUT, MASTER = .22, .35, .7
BLOCK = 256


def _lowpass(cut, sr):
    w0 = 2 * np.pi * min(max(cut, 20), sr * .45) / sr
    alpha = np.sin(w0) / (2 * .7071)
    c = np.cos(w0)
    a0 = 1 + alpha
    b = np.array([(1 - c) / 2, 1 - c, (1 - c) / 2]) / a0
    a = np.array([1, -2 * c / a0, (1 - alpha) / a0])
    return b, a


def _tone(phase, h):
    return h[0] * np.sin(phase) + h[1] * np.sin(2 * phase) + h[2] * np.sin(3 * phase) + h[3] * np.sin(4 * phase)


def _voice(ev, n, sr, rng):
    t = np.arange(n) / sr
    i0, i1 = int(ev["t0"] * sr), min(n, int(ev["t1"] * sr))
    out = np.zeros(n, np.float32)
    if i1 <= i0:
        return out, np.zeros(n)
    tt = t[i0:i1]
    u = (tt - ev["t0"]) / max(1e-6, ev["t1"] - ev["t0"])
    c = ev["near0"] + (ev["near1"] - ev["near0"]) * u                  # closeness per sample
    pan = ev["pan0"] + (ev["pan1"] - ev["pan0"]) * u
    loud = LOUD_FAR + (1 - LOUD_FAR) * c ** LOUD_CURVE
    # presence envelope: bloom in fast, die away slowly (quiet-filter time constants)
    pres = np.minimum(1 - np.exp(-(tt - ev["t0"]) / FADE_IN), 1) if ev.get("attack", True) else np.ones(len(tt))
    if ev.get("tail", True):                                         # False = runs on across a cut
        tail = np.exp(-np.maximum(0, tt - (ev["t1"] - 3 * FADE_OUT)) / FADE_OUT)
        pres = pres * np.where(tt > ev["t1"] - 3 * FADE_OUT, tail, 1)
    dist = 0.4 + (1 - c) * 2.2
    if ev["type"] == "drop":
        s = DROP
        rate = DROP_SLOW + (DROP_FAST - DROP_SLOW) * c
        pp = np.cumsum(rate / sr)                                        # pulse phase
        note_t = (pp - np.floor(pp)) / rate                              # time since this note began
        f = s["f"] * s["glide"] ** np.clip(note_t / s["note"], 0, 1)
        env = np.where(note_t < .005, note_t / .005, 1 - (note_t - .005) / (s["note"] - .005))
        env = np.where(note_t < s["note"], np.clip(env, 0, 1) ** 2, 0)
        sig = _tone(np.cumsum(2 * np.pi * f / sr), s["h"]) * (1 - s["noise"]) + rng.uniform(-1, 1, len(tt)) * s["noise"]
        sig *= env
    else:
        s = FIELD
        breath_hz = BREATH_SLOW + (BREATH_FAST - BREATH_SLOW) * c
        breath = 1 - BREATH_DEPTH * c * (.5 - .5 * np.cos(2 * np.pi * np.cumsum(breath_hz / sr)))
        touch = np.clip((0.7 - dist) / (0.7 - 0.4), 0, 1)
        if ev["type"] == "object":                                       # objects read as pulses in the film
            touch = np.maximum(touch, 0.55 + 0.45 * c)
        pulse_hz = TOUCH_SLOW + (TOUCH_FAST - TOUCH_SLOW) * touch
        tap = .5 + .5 * np.cos(2 * np.pi * np.cumsum(pulse_hz / sr))
        depth = TOUCH_DEPTH * touch
        pulse = 1 - depth + depth * tap ** 3
        ph = np.cumsum(2 * np.pi * s["f"] / sr * np.ones(len(tt)))
        sig = (_tone(ph, s["h"]) + s["chord_mix"] * _tone(ph * s["chord"], s["h"])) / (1 + s["chord_mix"])
        sig = sig * (1 - s["noise"]) + rng.uniform(-1, 1, len(tt)) * s["noise"]
        sig *= breath * pulse
    # low-pass, brighter when near (block-wise, filter state carried)
    cut = s["cfar"] * (s["cnear"] / s["cfar"]) ** (c ** BRIGHT_CURVE)
    y = np.zeros(len(tt))
    zi = np.zeros(2)
    for k in range(0, len(tt), BLOCK):
        b, a = _lowpass(cut[k], sr)
        y[k:k + BLOCK], zi = lfilter(b, a, sig[k:k + BLOCK], zi=zi)
    out[i0:i1] = (y * s["gain"] * loud * pres * MASTER).astype(np.float32)
    p = np.zeros(n)
    p[i0:i1] = pan
    return out, p


def render(events, duration, sr=48000, seed=7):
    n = int(duration * sr)
    rng = np.random.default_rng(seed)
    mix = np.zeros((n, 2), np.float32)
    for ev in events:
        mono, pan = _voice(ev, n, sr, rng)
        ang = (pan + 1) * np.pi / 4
        mix[:, 0] += mono * np.cos(ang)
        mix[:, 1] += mono * np.sin(ang)
    return mix
