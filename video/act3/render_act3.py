"""Act 3: Nikos tests Compass Lite. Split screen WHAT YOU SEE | WHAT HE HEARS, with a direction dial.

Usage:  ../.venv/bin/python render_act3.py            -> out/act3.mp4 (1920x1080, 60 fps)
        PREVIEW=2.5,14,30 ../.venv/bin/python render_act3.py  -> stills only (out/act3_still_*.png)
Inputs: proxy/p_1198.mov, proxy/p_1199.mov (1080x1920 60 fps), edl.py (cuts, subtitles, dial, sounds).
"""
import os, subprocess, wave, math
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
import hazard_sound, radar as radar_mod
from scenes import SCENES
from edl import SEGMENTS, SUBS, MARKERS, SOUNDS, CALLOUTS, NAME_CARD, SILENCE

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
W, H, FPS, SR = 1920, 1080, 60, 48000
VOICE_DB = -20.0   # gated speech RMS target per segment, dBFS
PANE = 960
GROUND = (5, 6, 7)
COL = {"wall": (90, 150, 255), "object": (255, 160, 40), "drop": (255, 60, 50)}
INK, INK2, INK3, LINE = (240, 242, 244), (169, 175, 182), (110, 116, 124), (42, 47, 53)
PREVIEW = [float(x) for x in os.environ.get("PREVIEW", "").split(",") if x]

SF = "/System/Library/Fonts/SFNS.ttf"
def font(size, weight="Regular"):
    f = ImageFont.truetype(SF, size)
    f.set_variation_by_name(weight)
    return f

# ---------- timeline ----------
starts, t = [], 0.0
for s in SEGMENTS:
    starts.append(t); t += s["out"] - s["in"]
DUR = t
NF = int(round(DUR * FPS))

def seg_at(ft):
    for i, s in enumerate(SEGMENTS):
        if ft < starts[i] + (s["out"] - s["in"]) or i == len(SEGMENTS) - 1:
            return i
    return len(SEGMENTS) - 1

def expo_out(a):
    a = min(max(a, 0), 1); return 1 if a == 1 else 1 - 2 ** (-10 * a)

def smooth(a):
    a = min(max(a, 0), 1); return a * a * (3 - 2 * a)

# ---------- text cache ----------
_cache = {}
def text_img(s, size, weight, color, maxw=None, lh=1.18):
    key = (s, size, weight, color, maxw)
    if key in _cache: return _cache[key]
    f = font(size, weight)
    words, lines, cur = s.split(" "), [], ""
    for w_ in words:
        trial = (cur + " " + w_).strip()
        if maxw and f.getlength(trial) > maxw and cur:
            lines.append(cur); cur = w_
        else:
            cur = trial
    lines.append(cur)
    lh_px = int(size * lh)
    wd = int(max(f.getlength(l) for l in lines)) + 8
    im = Image.new("RGBA", (wd, lh_px * len(lines) + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i, l in enumerate(lines):
        d.text((2, i * lh_px), l, font=f, fill=color + (255,))
    arr = np.array(im).astype(np.float32) / 255
    _cache[key] = arr
    return arr

def blit(frame, rgba, x, y, alpha=1.0, shadow=False):
    h, w = rgba.shape[:2]
    x, y = int(x), int(y)
    if shadow:
        sh = rgba.copy(); sh[..., :3] = 0
        blit(frame, sh, x + 2, y + 2, alpha * 0.6)
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, frame.shape[1]), min(y + h, frame.shape[0])
    if x1 <= x0 or y1 <= y0: return
    src = rgba[y0 - y:y1 - y, x0 - x:x1 - x]
    a = src[..., 3:4] * alpha
    dst = frame[y0:y1, x0:x1].astype(np.float32)
    frame[y0:y1, x0:x1] = (dst * (1 - a) + src[..., :3] * 255 * a).astype(np.uint8)

# ---------- dial ----------
CX, CY, R = PANE + 480, 455, 290

def pol(ang_deg, rad):
    a = math.radians(ang_deg)
    return CX + rad * math.sin(a), CY - rad * math.cos(a)

def draw_dial(fr, ft, ss=2):
    """Draw the dial into the right pane at ss x supersampling."""
    pane = np.zeros((H * ss, PANE * ss, 3), np.uint8); pane[:] = GROUND
    def P(x, y): return (int((x - PANE) * ss), int(y * ss))
    # sensing wedge (±35°)
    over = pane.copy()
    pts = [P(CX, CY)] + [P(*pol(a, R)) for a in np.linspace(-35, 35, 40)]
    cv2.fillPoly(over, [np.array(pts, np.int32)], (14, 22, 34))
    pane[:] = over
    for a in (-35, 35):
        cv2.line(pane, P(CX, CY), P(*pol(a, R)), (34, 52, 78), 1 * ss, cv2.LINE_AA)
    # ring + ticks
    cv2.circle(pane, P(CX, CY), R * ss, LINE, 2 * ss, cv2.LINE_AA)
    for a in range(0, 360, 30):
        l = 22 if a % 90 == 0 else 12
        cv2.line(pane, P(*pol(a, R)), P(*pol(a, R - l)), (70, 76, 84) if a % 90 == 0 else LINE, 2 * ss, cv2.LINE_AA)
    # markers + sound ripples travelling toward the head
    for m in MARKERS:
        fin, fout = m.get("fin", 0.6), m.get("fout", 0.6)
        if not (m["t0"] - 0.01 <= ft <= m["t1"] + fout): continue
        k = (expo_out((ft - m["t0"]) / fin) if fin > 0 else 1.0) * ((1 - smooth((ft - m["t1"]) / fout)) if fout > 0 else float(ft <= m["t1"]))
        if k <= 0.01: continue
        u = min(max((ft - m["t0"]) / max(1e-6, m.get("move_dur", 1e9)), 0), 1)
        ang = m["ang0"] + (m.get("ang1", m["ang0"]) - m["ang0"]) * smooth(u)
        rad = m.get("rad", 0.62) * R
        col = tuple(int(c * k + g * (1 - k)) for c, g in zip(COL[m["type"]], GROUND))
        bgr = col  # buffer is RGB
        rate = {"wall": 1.0, "object": 3.2, "drop": 2.6}[m["type"]]
        for j in range(3):
            ph = ((ft - m["t0"]) * rate * 0.5 + j / 3) % 1
            rr = rad * (1 - ph * 0.8)
            fade = (1 - ph) * k * 0.55
            c2 = tuple(int(c * fade + g * (1 - fade)) for c, g in zip(COL[m["type"]], GROUND))
            if m["type"] == "object":
                cx, cy = pol(ang, rad)
                cv2.circle(pane, P(cx, cy), int((14 + ph * 70) * ss), c2, 2 * ss, cv2.LINE_AA)
            else:
                span = 22 if m["type"] == "wall" else 14
                cv2.ellipse(pane, P(CX, CY), (int(rr * ss), int(rr * ss)), -90, ang - span, ang + span, c2, 2 * ss, cv2.LINE_AA)
        if m["type"] == "wall":
            cv2.ellipse(pane, P(CX, CY), (int(rad * ss), int(rad * ss)), -90, ang - 22, ang + 22, bgr, 12 * ss, cv2.LINE_AA)
        elif m["type"] == "drop":
            cv2.ellipse(pane, P(CX, CY), (int(rad * ss), int(rad * ss)), -90, ang - 14, ang + 14, bgr, 12 * ss, cv2.LINE_AA)
            bx, by = pol(ang, rad + 34)
            if m.get("chevron", True): cv2.polylines(pane, [np.array([P(bx - 12, by - 6), P(bx, by + 8), P(bx + 12, by - 6)], np.int32)], False, bgr, 4 * ss, cv2.LINE_AA)
        else:
            cx, cy = pol(ang, rad)
            cv2.circle(pane, P(cx, cy), 15 * ss, bgr, -1, cv2.LINE_AA)
        m["_ang"], m["_k"] = ang, k
    # head (top-down) with nose pointing forward
    cv2.circle(pane, P(CX, CY), 30 * ss, (38, 34, 30), -1, cv2.LINE_AA)
    cv2.circle(pane, P(CX, CY), 30 * ss, (150, 144, 138), 2 * ss, cv2.LINE_AA)
    cv2.fillPoly(pane, [np.array([P(CX - 9, CY - 27), P(CX, CY - 44), P(CX + 9, CY - 27)], np.int32)], (150, 144, 138), cv2.LINE_AA)
    small = cv2.resize(pane, (PANE, H), interpolation=cv2.INTER_AREA)
    fr[:, PANE:] = small
    # labels after downsampling (crisp text)
    blit(fr, text_img("L", 30, "Semibold", INK3), CX - R - 46, CY - 20)
    blit(fr, text_img("R", 30, "Semibold", INK3), CX + R + 22, CY - 20)
    for m in MARKERS:
        if "_k" in m and m["t0"] - 0.01 <= ft <= m["t1"] + m.get("fout", 0.6) and m["_k"] > 0.01:
            lx, ly = pol(m["_ang"], m.get("rad", 0.62) * R + 70)
            lab = text_img(m["label"], 34, "Semibold", COL[m["type"]])
            blit(fr, lab, lx - lab.shape[1] / 2, ly - lab.shape[0] / 2, m["_k"])
    for s0, s1, txt in SILENCE:
        if s0 <= ft <= s1:
            k = smooth((ft - s0) / 0.4) * (1 - smooth((ft - (s1 - 0.4)) / 0.4))
            lab = text_img(txt, 32, "Medium", INK2)
            blit(fr, lab, CX - lab.shape[1] / 2, CY + 70, k)

# ---------- live map ----------
_radar = radar_mod.Radar()

def draw_map(fr, ft):
    """Top-down live map for segments that have a floor plan. Returns False to fall back to the dial."""
    i = seg_at(ft)
    if i not in SCENES:
        return False
    st = SEGMENTS[i]["in"] + ft - starts[i]
    pane, label, rings = _radar.draw(SCENES[i], st, ft, seed=i)
    fr[:, PANE:] = pane
    for txt, x, y in rings:
        blit(fr, text_img(txt, 24, "Medium", (96, 102, 110)), PANE + x, y - 14)
    ox, oy, ppm = radar_mod.OX, radar_mod.OY, radar_mod.PPM
    blit(fr, text_img("phone", 24, "Medium", (150, 156, 164)), PANE + ox + 16, oy - 0.33 * ppm - 14)
    blit(fr, text_img("Nikos", 24, "Medium", (150, 156, 164)), PANE + ox - 30, oy + 0.2 * ppm)
    if label:
        name, dist, typ, sx, sy = label
        # put the readout on the far side of the object from Nikos
        vx, vy = sx - radar_mod.OX, sy - radar_mod.OY
        n = max(1e-6, (vx * vx + vy * vy) ** 0.5)
        lx, ly = sx + vx / n * 70, sy + vy / n * 70
        t1 = text_img(name, 34, "Semibold", COL[typ])
        t2 = text_img(f"{dist:.1f} m", 30, "Medium", INK)
        w = max(t1.shape[1], t2.shape[1])
        lx = min(max(lx - w / 2, 24), PANE - w - 24)
        ly = min(max(ly - 34, 130), 760)
        blit(fr, t1, PANE + lx, ly)
        blit(fr, t2, PANE + lx, ly + 38)
    return True

# ---------- frames ----------
def footage_reader(i):
    s = SEGMENTS[i]
    src = os.path.join(HERE, "proxy", f"p_{s['clip']}.mov")
    y = s.get("crop_y", 330)
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{s['in']:.3f}", "-i", src, "-t", f"{s['out'] - s['in']:.3f}",
           "-vf", f"scale=960:1707,crop=960:1080:0:{y},fps={FPS}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    return subprocess.Popen(cmd, stdout=subprocess.PIPE)

def grab_still(i, ft):
    s = SEGMENTS[i]
    src = os.path.join(HERE, "proxy", f"p_{s['clip']}.mov")
    y = s.get("crop_y", 330)
    st = s["in"] + (ft - starts[i])
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{st:.3f}", "-i", src, "-frames:v", "1",
                          "-vf", f"scale=960:1707,crop=960:1080:0:{y}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(1080, 960, 3)

LEFT_GRAD = np.linspace(0, 1, 360)[:, None, None] ** 1.6   # bottom darkening for the name card
TOP_GRAD = np.linspace(1, 0, 200)[:, None, None] ** 1.6    # top darkening for the pane title

def compose(ft, foot):
    fr = np.zeros((H, W, 3), np.uint8); fr[:] = GROUND
    i = seg_at(ft)
    seg_t = ft - starts[i]; seg_d = SEGMENTS[i]["out"] - SEGMENTS[i]["in"]
    dip = min(1, seg_t / 0.15, (seg_d - seg_t) / 0.15) if len(SEGMENTS) > 1 else 1
    if i == 0: dip = min(1, seg_t / 0.5) if seg_t < 0.5 else dip
    if i == len(SEGMENTS) - 1: dip = min(dip, max(0, (DUR - ft) / 0.8))
    left = foot.astype(np.float32)
    left[-360:] *= 1 - 0.55 * LEFT_GRAD
    left[:200] *= 1 - 0.45 * TOP_GRAD
    fr[:, :PANE] = (left * max(dip, 0) + np.array(GROUND) * (1 - max(dip, 0))).astype(np.uint8)
    if not draw_map(fr, ft):
        draw_dial(fr, ft)
    fr[:, PANE - 1:PANE + 1] = (28, 31, 35)
    # pane titles
    a = smooth(ft / 0.6)
    t1 = text_img("WHAT YOU SEE", 30, "Semibold", INK); blit(fr, t1, PANE / 2 - t1.shape[1] / 2, 40, a, shadow=True)
    t2 = text_img("WHAT HE HEARS", 30, "Semibold", INK); blit(fr, t2, PANE + PANE / 2 - t2.shape[1] / 2, 40, a)
    sub3 = "map reconstructed from the video" if seg_at(ft) in SCENES else "as he describes it"
    t3 = text_img(sub3, 28, "Regular", INK3); blit(fr, t3, PANE + PANE / 2 - t3.shape[1] / 2, 80, a)
    # name card: clip-reveal wipe from the left
    n0, n1 = NAME_CARD["t0"], NAME_CARD["t1"]
    if n0 <= ft <= n1:
        k = expo_out((ft - n0) / 0.7) * (1 - smooth((ft - (n1 - 0.4)) / 0.4))
        for txt, size, wt, col, yy in ((NAME_CARD["name"], 48, "Bold", INK, 900), (NAME_CARD["role"], 32, "Regular", (201, 205, 210), 962)):
            im = text_img(txt, size, wt, col).copy()
            cut = int(im.shape[1] * expo_out((ft - n0) / 0.7))
            im[:, cut:, 3] = 0
            blit(fr, im, 56, yy, k, shadow=True)
    # subtitles (bottom of the right pane)
    for s in SUBS:
        if s["t0"] <= ft <= s["t1"]:
            k = smooth((ft - s["t0"]) / 0.18) * (1 - smooth((ft - (s["t1"] - 0.18)) / 0.18))
            who = text_img(s["who"].upper() or " ", 26, "Semibold", INK3)
            gr = text_img(s["el"], 40, "Semibold", INK if s["who"] != "team" else INK2, maxw=840)
            en = text_img(s["en"], 32, "Regular", INK2, maxw=840)
            y0 = 1040 - en.shape[0] - gr.shape[0] - 6
            blit(fr, who, PANE + 60, y0 - 36, k)
            blit(fr, gr, PANE + 60, y0, k)
            blit(fr, en, PANE + 60, y0 + gr.shape[0] + 4, k)
    # closing fine print
    if ft > DUR - 4.0:
        k = smooth((ft - (DUR - 4.0)) / 0.4) * min(1, max(0, (DUR - ft) / 0.8))
        fp = text_img("Hazard sounds added in the edit", 28, "Regular", INK2)
        blit(fr, fp, 56, H - 60, k, shadow=True)
    return fr

# ---------- audio ----------
def read_wav_segment(clip, t_in, t_out):
    src = os.path.join(HERE, "proxy", f"p_{clip}.mov")
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t_in:.3f}", "-i", src, "-t", f"{t_out - t_in:.3f}",
                          "-vn", "-ac", "2", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, "<i2").reshape(-1, 2).astype(np.float32) / 32768

def build_audio():
    n = int(DUR * SR)
    voice = np.zeros((n, 2), np.float32)
    for i, s in enumerate(SEGMENTS):
        a = read_wav_segment(s["clip"], s["in"], s["out"])
        for d in s.get("duck", []):                # mute or lower the camera audio in a window
            d0, d1 = d[0], d[1]
            lvl = d[2] if len(d) > 2 else 0.12
            env = np.ones(len(a), np.float32)
            i0, i1 = max(int((d0 - s["in"]) * SR), 0), min(int((d1 - s["in"]) * SR), len(a))
            env[i0:i1] = lvl
            rr = int(0.06 * SR)
            if i0 > 0:
                env[max(i0 - rr, 0):i0] = np.linspace(1, lvl, i0 - max(i0 - rr, 0))
            if i1 < len(a):
                env[i1:i1 + rr] = np.linspace(lvl, 1, len(env[i1:i1 + rr]))
            a *= env[:, None]
        blk = int(0.05 * SR)                       # gated RMS: only 50 ms blocks that hold speech
        e = np.sqrt((a[:len(a) // blk * blk].reshape(-1, blk, 2) ** 2).mean(axis=(1, 2)))
        g_db = 20 * np.log10(e + 1e-9)
        speech = e[g_db > g_db.max() - 25]
        cur = 20 * np.log10(np.sqrt((speech ** 2).mean()) + 1e-9)
        a *= 10 ** (np.clip(VOICE_DB - cur, -6, 9) / 20)
        p = int(starts[i] * SR); voice[p:p + len(a)] += a[:n - p]
    # hazards: each event rendered on its own and set to its level (dB RMS over its active span)
    haz = np.zeros((n, 2), np.float32)
    for ev in SOUNDS:
        one = hazard_sound.render([ev], DUR, SR)
        i0, i1 = int(ev["t0"] * SR), min(n, int(ev["t1"] * SR))
        rms = np.sqrt((one[i0:i1] ** 2).mean()) + 1e-9
        haz += one * (10 ** (ev.get("level_db", VOICE_DB - 8) / 20) / rms)
    for c in CALLOUTS:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", c["file"], "-ac", "2", "-ar", str(SR), "-f", "s16le", "-"],
                             capture_output=True).stdout
        a = np.frombuffer(raw, "<i2").reshape(-1, 2).astype(np.float32) / 32768
        a *= 10 ** ((VOICE_DB + c.get("rel_db", 0)) / 20) / (np.sqrt((a ** 2).mean()) + 1e-9)
        p = int(c["t"] * SR); haz[p:p + len(a)] += a[:n - p]
    mix = voice + haz
    fi, fo = int(0.3 * SR), int(0.8 * SR)       # fade in at the head, out with the picture at the tail
    mix[:fi] *= np.linspace(0, 1, fi)[:, None]
    mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
    mix *= min(1.0, 0.97 / (np.abs(mix).max() + 1e-9))
    path = os.path.join(OUT, "act3_mix_raw.wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(mix, -1, 1) * 32767).astype("<i2").tobytes())
    return path

# ---------- main ----------
if PREVIEW:
    for ft in PREVIEW:
        i = seg_at(ft)
        im = compose(ft, grab_still(i, ft))
        Image.fromarray(im).save(os.path.join(OUT, f"act3_still_{ft:05.1f}.png"))
    print("stills", PREVIEW, "dur", round(DUR, 2))
    raise SystemExit

wav = build_audio()
vid = os.path.join(OUT, "act3_video.mp4")
enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                        "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", vid],
                       stdin=subprocess.PIPE)
f_global = 0
for i, s in enumerate(SEGMENTS):
    rd = footage_reader(i)
    nseg = int(round((s["out"] - s["in"]) * FPS))
    last = None
    for k in range(nseg):
        if f_global >= NF: break
        raw = rd.stdout.read(960 * 1080 * 3)
        foot = np.frombuffer(raw, np.uint8).reshape(1080, 960, 3) if len(raw) == 960 * 1080 * 3 else last
        last = foot
        enc.stdin.write(compose(f_global / FPS, foot).tobytes())
        f_global += 1
    rd.stdout.close(); rd.wait()
    print(f"segment {i + 1}/{len(SEGMENTS)} done, {f_global}/{NF} frames", flush=True)
enc.stdin.close(); enc.wait()
final = os.path.join(OUT, "act3.mp4")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", vid, "-i", wav, "-af", "loudnorm=I=-15:TP=-1.5:LRA=11",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-shortest", final], check=True)
print("DONE", final, round(DUR, 2), "s")
