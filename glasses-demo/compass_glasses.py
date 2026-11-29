"""Compass Glasses, stage prototype: a webcam on the glasses, a laptop doing the work.

The camera looks ahead. A small depth AI (Depth Anything V2 Small) estimates from that one camera what is near and what
is far. The view is cut into 9 slices, left to right, like the Compass app. The most urgent near thing plays as a
"parking sensor" beep from its direction: faster and higher as it gets closer, a steady tone when it is very close.
Silent when nothing is near.

One camera can't measure metres, so closeness is relative (near / far), not distance.

    python compass_glasses.py                 # camera 0
    python compass_glasses.py --camera 1      # the USB webcam if the laptop has its own camera too
    python compass_glasses.py --video walk.mp4

Keys: F fullscreen · C next camera · D depth view · M mute · [ ] sensitivity · Q or Esc quit
"""
import argparse
import math
import os
import sys
import threading
import time
import urllib.request

import cv2
import numpy as np

try:
    import sounddevice as sd
except Exception:  # no audio device or library: the picture still works
    sd = None
try:
    import onnxruntime as ort
except ImportError:
    sys.exit("onnxruntime is missing. Run setup first (see README.md).")
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = {
    "full": ("depth_anything_v2_small.onnx",
             "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx"),
    "fast": ("depth_anything_v2_small_int8.onnx",
             "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx"),
}

# Compass colours (RGB), shared with the app, the film and the deck.
INK = (5, 6, 7)
WHITE = (244, 245, 246)
DIM = (150, 156, 164)
MINT = (62, 230, 168)
AMBER = (255, 160, 40)
RED = (255, 60, 50)

N_SLICES = 9
HFOV_DEG = 70.0          # typical webcam; only used to word the direction


# ---------------------------------------------------------------- model

def ensure_model(kind):
    name, url = MODELS[kind]
    path = os.path.join(HERE, "models", name)
    if os.path.exists(path) and os.path.getsize(path) > 1_000_000:
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    print(f"Downloading the depth model ({name}) once, from Hugging Face…", flush=True)
    tmp = path + ".part"

    def hook(blocks, bsize, total):
        if total > 0:
            done = min(1.0, blocks * bsize / total)
            print(f"\r  {done * 100:5.1f}% of {total / 1e6:.0f} MB", end="", flush=True)
    urllib.request.urlretrieve(url, tmp, hook)
    os.replace(tmp, path)
    print("\n  done.", flush=True)
    return path


def make_session(choice):
    available = ort.get_available_providers()
    gpu = [p for p in ("CUDAExecutionProvider", "DmlExecutionProvider") if p in available]
    kind = choice if choice != "auto" else ("full" if gpu else "fast")
    path = ensure_model(kind)
    so = ort.SessionOptions()
    so.intra_op_num_threads = max(2, (os.cpu_count() or 4) // 2)   # leave half for the picture and sound
    so.log_severity_level = 3
    providers = gpu + ["CPUExecutionProvider"]
    try:
        sess = ort.InferenceSession(path, so, providers=providers)
        # one test frame: some GPU drivers only fail when they actually run
        sess.run(None, {sess.get_inputs()[0].name: np.zeros((1, 3, 196, 336), np.float32)})
    except Exception as exc:                      # a GPU that fails: fall back to the CPU
        print(f"GPU failed ({str(exc)[:120]}); using the CPU.", flush=True)
        kind = "fast"
        sess = ort.InferenceSession(ensure_model("fast"), so, providers=["CPUExecutionProvider"])
    used = sess.get_providers()[0].replace("ExecutionProvider", "")
    return sess, f"{used} · {kind}"


# ---------------------------------------------------------------- depth worker

class DepthWorker(threading.Thread):
    """Runs the depth AI on the newest camera frame, as fast as the laptop allows, without slowing the picture."""

    MEAN = np.array([0.485, 0.456, 0.406], np.float32)
    STD = np.array([0.229, 0.224, 0.225], np.float32)

    def __init__(self, session, height=196):
        super().__init__(daemon=True)
        self.sess = session
        self.in_name = session.get_inputs()[0].name
        self.height = height
        self.lock = threading.Lock()
        self.frame = None
        self.depth = None          # disparity: larger = closer
        self.fps = 0.0
        self.running = True

    def submit(self, frame_bgr):
        with self.lock:
            self.frame = frame_bgr

    def result(self):
        with self.lock:
            return self.depth

    def run(self):
        last = time.time()
        while self.running:
            with self.lock:
                frame, self.frame = self.frame, None
            if frame is None:
                time.sleep(0.003)
                continue
            h, w = frame.shape[:2]
            ih = self.height
            iw = max(14, int(round(ih * w / h / 14)) * 14)
            rgb = cv2.cvtColor(cv2.resize(frame, (iw, ih), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
            x = (rgb.astype(np.float32) / 255.0 - self.MEAN) / self.STD
            x = x.transpose(2, 0, 1)[None]
            try:
                out = self.sess.run(None, {self.in_name: x})[0][0]
            except Exception as exc:              # keep the show going: skip this frame
                print(f"depth error: {str(exc)[:120]}", flush=True)
                time.sleep(0.2)
                continue
            with self.lock:
                self.depth = out.astype(np.float32)
            now = time.time()
            self.fps = 0.8 * self.fps + 0.2 * (1.0 / max(1e-3, now - last))
            last = now


# ---------------------------------------------------------------- slices

class Slicer:
    """9 slices across the view. Closeness 0 (far) .. 1 (very near), relative to how near things usually look.

    The depth AI gives relative depth only, so we track a slowly moving 'near' and 'far' reference: walking up to
    something makes it nearer than the reference and it sounds. Rows: skip the floor in the bottom of the view."""

    def __init__(self):
        self.lo = None
        self.hi = None
        self.close = np.zeros(N_SLICES, np.float32)
        self.sensitivity = 1.0

    def update(self, disp, dt):
        h, w = disp.shape
        band = disp[int(h * 0.12):int(h * 0.68)]                    # head to waist height, no floor
        lo, hi = np.percentile(band, 5), np.percentile(band, 99)
        if self.lo is None:
            self.lo, self.hi = lo, hi
        k = 1 - math.exp(-dt / 4.0)                                  # references follow the scene in ~4 s
        self.lo += (lo - self.lo) * k
        self.hi += (hi - self.hi) * k
        span = max(1e-6, (self.hi - self.lo))
        cols = np.array_split(band, N_SLICES, axis=1)
        raw = np.array([np.percentile(c, 90) for c in cols], np.float32)
        c = np.clip((raw - self.lo) / span * self.sensitivity - 0.15, 0, 1.2) / 0.85
        c = np.clip(c, 0, 1)
        a = 1 - math.exp(-dt / 0.15)
        self.close += (c - self.close) * a
        return self.close


def pick_target(close, sounding):
    """Most urgent slice: nearness, weighted towards the middle (in the walking path). With hysteresis."""
    centre = (N_SLICES - 1) / 2
    weight = 1.0 - 0.35 * (np.abs(np.arange(N_SLICES) - centre) / centre) ** 1.5
    urgency = close * weight
    i = int(np.argmax(urgency))
    on_at, off_at = 0.55, 0.42
    if sounding is not None and urgency[sounding] >= off_at and urgency[sounding] >= urgency[i] - 0.08:
        return sounding
    return i if urgency[i] >= on_at else None


# ---------------------------------------------------------------- sound

class Beeper:
    """Parking-sensor beeps from the obstacle's direction. Pitched for laptop speakers (they can't play the app's
    110 Hz hum). Far: slow, low, soft. Near: fast, higher, louder. Very near: a steady tone."""

    SR = 48000

    def __init__(self):
        self.pan = 0.0
        self.close = 0.0
        self.active = False
        self.muted = False
        self._pan = 0.0
        self._close = 0.0
        self._gain = 0.0
        self._phase = 0.0
        self._pulse = 0.0
        self.stream = None
        if sd is None:
            return
        try:
            self.stream = sd.OutputStream(samplerate=self.SR, channels=2, blocksize=512, dtype="float32",
                                          callback=self._callback, latency="low")
            self.stream.start()
        except Exception as exc:
            print(f"No sound ({exc}). The picture still works.", flush=True)
            self.stream = None

    def set(self, active, close, pan):
        self.active, self.close, self.pan = active, float(close), float(pan)

    def _callback(self, out, frames, time_info, status):
        sr = self.SR
        target_gain = 0.0 if (self.muted or not self.active) else 1.0
        g0, g1 = self._gain, self._gain + (target_gain - self._gain) * min(1, frames / (sr * 0.08))
        c0, c1 = self._close, self._close + (self.close - self._close) * min(1, frames / (sr * 0.12))
        p0, p1 = self._pan, self._pan + (self.pan - self._pan) * min(1, frames / (sr * 0.06))
        self._gain, self._close, self._pan = g1, c1, p1
        u = np.linspace(0, 1, frames, endpoint=False, dtype=np.float32)
        gain = g0 + (g1 - g0) * u
        c = c0 + (c1 - c0) * u
        pan = p0 + (p1 - p0) * u

        freq = 330.0 * 2 ** (c * 1.0)                                # 330 Hz far -> 660 Hz near
        ph = self._phase + np.cumsum(2 * np.pi * freq / sr)
        self._phase = float(ph[-1] % (2 * np.pi))
        tone = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph) + 0.12 * np.sin(4 * ph)) / 1.87

        rate = 2.0 + 10.0 * c ** 1.4                                 # beeps per second
        pp = self._pulse + np.cumsum(rate / sr)
        self._pulse = float(pp[-1] % 1.0)
        frac = pp % 1.0
        beep_len = np.clip(0.07 * rate, 0.25, 0.6)                   # part of each cycle the beep is on
        env = np.clip(np.minimum(frac / 0.04, (beep_len - frac) / 0.06), 0, 1)
        env = np.where(c > 0.9, 1.0, env)                            # touching: steady tone

        loud = 0.18 + 0.62 * c ** 1.3
        s = tone * env * loud * gain * 0.8
        a = (np.clip(pan, -1, 1) + 1) * np.pi / 4                    # equal-power pan
        out[:, 0] = s * np.cos(a)
        out[:, 1] = s * np.sin(a)

    def close_stream(self):
        if self.stream is not None:
            self.stream.stop()
            self.stream.close()


# ---------------------------------------------------------------- drawing

def find_font():
    for p in (r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\segoeui.ttf",
              "/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if os.path.exists(p):
            return p
    return None


class TextCache:
    """Renders text once with a real font (PIL) and reuses it, so the picture stays fast."""

    def __init__(self):
        self.path = find_font()
        self.fonts, self.cache = {}, {}

    def get(self, text, size, color):
        key = (text, size, color)
        if key not in self.cache:
            if size not in self.fonts:
                self.fonts[size] = ImageFont.truetype(self.path, size) if self.path else ImageFont.load_default()
            f = self.fonts[size]
            l, t, r, b = f.getbbox(text)
            im = Image.new("RGBA", (r - l + 4, b - t + 6), (0, 0, 0, 0))
            ImageDraw.Draw(im).text((2 - l, 2 - t), text, font=f, fill=color[::-1] + (255,))
            self.cache[key] = np.array(im)
            if len(self.cache) > 400:
                self.cache.pop(next(iter(self.cache)))
        return self.cache[key]

    def put(self, img, text, x, y, size, color=WHITE, alpha=1.0, anchor="lt"):
        t = self.get(text, size, color)
        h, w = t.shape[:2]
        if "r" in anchor: x -= w
        if "m" in anchor: x -= w // 2
        if "b" in anchor: y -= h
        x, y = int(x), int(y)
        x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, img.shape[1]), min(y + h, img.shape[0])
        if x1 <= x0 or y1 <= y0:
            return w
        src = t[y0 - y:y1 - y, x0 - x:x1 - x].astype(np.float32)
        a = src[..., 3:4] / 255.0 * alpha
        img[y0:y1, x0:x1] = (img[y0:y1, x0:x1] * (1 - a) + src[..., :3] * a).astype(np.uint8)
        return w


def bgr(rgb):
    return (rgb[2], rgb[1], rgb[0])


def panel(img, x0, y0, x1, y1, alpha=0.6, radius=18):
    """Dark rounded glass panel (only its own area is blended, so it's cheap)."""
    x0, y0, x1, y1 = map(int, (x0, y0, x1, y1))
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(img.shape[1], x1), min(img.shape[0], y1)
    roi = img[y0:y1, x0:x1]
    mask = np.zeros(roi.shape[:2], np.uint8)
    w, h, r = x1 - x0, y1 - y0, radius
    cv2.rectangle(mask, (r, 0), (w - r, h), 255, -1)
    cv2.rectangle(mask, (0, r), (w, h - r), 255, -1)
    for cx, cy in ((r, r), (w - r - 1, r), (r, h - r - 1), (w - r - 1, h - r - 1)):
        cv2.circle(mask, (cx, cy), r, 255, -1, cv2.LINE_AA)
    a = (mask.astype(np.float32) / 255.0 * alpha)[..., None]
    ink = np.array(bgr(INK), np.float32)
    roi[:] = (roi * (1 - a) + ink * a).astype(np.uint8)


def direction_words(i):
    centre = (N_SLICES - 1) / 2
    deg = (i - centre) / centre * HFOV_DEG / 2
    if abs(deg) < 7:
        return "straight ahead"
    side = "right" if deg > 0 else "left"
    return f"slightly {side}" if abs(deg) < 22 else f"on the {side}"


def closeness_words(c):
    return "very close" if c > 0.85 else ("close" if c > 0.6 else "ahead")


def draw(frame, disp, close, target, text, info, show_depth):
    H, W = frame.shape[:2]
    img = frame.copy()
    s = H / 720.0                                                     # scale everything with the window

    # depth tint: near things glow amber over the camera, far things stay as they are
    if disp is not None and show_depth:
        lo, hi = np.percentile(disp, 5), np.percentile(disp, 99.5)      # on the small depth map: fast
        n = (np.clip((disp - lo) / max(1e-6, hi - lo), 0, 1) ** 1.6 * 0.55).astype(np.float32)
        a = cv2.resize(n, (W, H), interpolation=cv2.INTER_LINEAR)
        amber = np.empty_like(img)
        amber[:] = bgr(AMBER)
        img = cv2.blendLinear(amber, img, a, 1.0 - a)

    # slice columns across the sensing band
    y_top, y_bot = int(H * 0.12), int(H * 0.68)
    col_w = W / N_SLICES
    for i in range(1, N_SLICES):
        x = int(i * col_w)
        cv2.line(img, (x, y_top), (x, y_bot), (255, 255, 255), 1, cv2.LINE_AA)
    cv2.line(img, (0, y_top), (W, y_top), (255, 255, 255), 1, cv2.LINE_AA)
    cv2.line(img, (0, y_bot), (W, y_bot), (255, 255, 255), 1, cv2.LINE_AA)

    # the sounding slice
    if target is not None:
        x0, x1 = int(target * col_w), int((target + 1) * col_w)
        col = RED if close[target] > 0.85 else AMBER
        roi = img[y_top:y_bot, x0:x1]
        roi[:] = (roi * 0.78 + np.array(bgr(col), np.float32) * 0.22).astype(np.uint8)
        cv2.rectangle(img, (x0 + 2, y_top), (x1 - 2, y_bot), bgr(col), max(2, int(3 * s)), cv2.LINE_AA)
        # sound waves from the slice
        cx, cy = (x0 + x1) // 2, y_top + int(40 * s)
        t = time.time()
        for k in range(3):
            ph = (t * 1.6 + k / 3) % 1.0
            r = int((10 + 40 * ph) * s)
            cv2.circle(img, (cx, cy), r, bgr(col), max(1, int(2 * s)), cv2.LINE_AA)
        cv2.circle(img, (cx, cy), int(7 * s), bgr(col), -1, cv2.LINE_AA)

    # top bar
    pad = int(24 * s)
    iw = text.get(info, int(18 * s), DIM).shape[1]
    info_x0 = W - pad - iw - int(36 * s)
    wide = pad + int(520 * s) + int(12 * s) <= info_x0            # room for the subtitle? (not on a 4:3 camera)
    title_w = text.get("Compass Glasses", int(26 * s), WHITE).shape[1]
    panel(img, pad, pad, pad + (int(520 * s) if wide else int(52 * s) + title_w + int(22 * s)), pad + int(64 * s),
          radius=int(20 * s))
    cv2.circle(img, (pad + int(30 * s), pad + int(32 * s)), int(9 * s),
               bgr(AMBER if target is not None else MINT), -1, cv2.LINE_AA)
    text.put(img, "Compass Glasses", pad + int(52 * s), pad + int(13 * s), int(26 * s), WHITE)
    if wide:
        text.put(img, "prototype · webcam + laptop", pad + int(270 * s), pad + int(19 * s), int(20 * s), DIM)
    panel(img, info_x0, pad, W - pad, pad + int(64 * s), radius=int(20 * s))
    text.put(img, info, W - pad - int(18 * s), pad + int(21 * s), int(18 * s), DIM, anchor="rt")

    # status line
    if target is not None:
        line = f"Sounding: {closeness_words(close[target])}, {direction_words(target)}"
        col = RED if close[target] > 0.85 else AMBER
    else:
        line, col = "Quiet: nothing near", MINT
    by = H - pad - int(150 * s)
    panel(img, pad, by, W - pad, H - pad, radius=int(22 * s))
    text.put(img, line, pad + int(24 * s), by + int(16 * s), int(30 * s), col)

    # 9 closeness bars, like the app
    bx0, bx1 = pad + int(24 * s), W - pad - int(24 * s)
    bw = (bx1 - bx0) / N_SLICES
    bar_top, bar_bot = by + int(66 * s), H - pad - int(40 * s)
    for i in range(N_SLICES):
        x0 = int(bx0 + i * bw + 4 * s)
        x1 = int(bx0 + (i + 1) * bw - 4 * s)
        cv2.rectangle(img, (x0, bar_top), (x1, bar_bot), (40, 40, 40), -1)
        hgt = int((bar_bot - bar_top) * close[i])
        c = close[i]
        colr = RED if c > 0.85 else (AMBER if c > 0.55 else (200, 200, 200))
        if hgt > 0:
            cv2.rectangle(img, (x0, bar_bot - hgt), (x1, bar_bot), bgr(colr), -1)
        if target == i:
            cv2.rectangle(img, (x0 - 2, bar_top - 2), (x1 + 2, bar_bot + 2), bgr(colr), 2, cv2.LINE_AA)
    text.put(img, "left", bx0, H - pad - int(32 * s), int(16 * s), DIM)
    text.put(img, "ahead", (bx0 + bx1) // 2, H - pad - int(32 * s), int(16 * s), DIM, anchor="mt")
    text.put(img, "right", bx1, H - pad - int(32 * s), int(16 * s), DIM, anchor="rt")
    return img


def camera_lost_screen(text, cam):
    """Shown while the camera is gone: the sound is off and the keys still work."""
    img = np.full((720, 1280, 3), bgr(INK), np.uint8)
    text.put(img, f"Camera {cam} lost: reconnecting…", 640, 300, 40, AMBER, anchor="mt")
    text.put(img, "Check the USB cable  ·  C: other camera  ·  Q: quit", 640, 370, 24, DIM, anchor="mt")
    return img


# ---------------------------------------------------------------- main

def open_capture(args, index):
    if args.video:
        cap = cv2.VideoCapture(args.video)
    else:
        backend = cv2.CAP_DSHOW if os.name == "nt" else cv2.CAP_ANY
        cap = cv2.VideoCapture(index, backend)
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    return cap


def main():
    ap = argparse.ArgumentParser(description="Compass Glasses stage prototype")
    ap.add_argument("--camera", type=int, default=0, help="camera number (0, 1, 2…)")
    ap.add_argument("--video", help="play a video file instead of a camera (for testing)")
    ap.add_argument("--model", choices=["auto", "full", "fast"], default="auto",
                    help="auto: full model on a GPU, fast (smaller) model on the CPU")
    ap.add_argument("--fullscreen", action="store_true")
    ap.add_argument("--mute", action="store_true")
    ap.add_argument("--seconds", type=float, default=0, help="stop after this long (testing)")
    ap.add_argument("--save", help="write what is shown to this MP4 (testing)")
    args = ap.parse_args()

    sess, engine = make_session(args.model)
    print(f"Depth AI running on {engine}", flush=True)
    worker = DepthWorker(sess)
    worker.start()
    slicer = Slicer()
    beeper = Beeper()
    beeper.muted = args.mute
    text = TextCache()

    cam = args.camera
    cap = open_capture(args, cam)
    if not cap.isOpened():
        sys.exit(f"Could not open camera {cam}. Try --camera 1 (or 2).")

    win = "Compass Glasses"
    cv2.namedWindow(win, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(win, 1280, 720)
    full = args.fullscreen
    if full:
        cv2.setWindowProperty(win, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)
    show_depth = True
    target = None
    writer = None
    t_start = last = time.time()
    fps_video = 30.0

    retry_at = 0.0

    while True:
        ok, frame = cap.read()
        if not ok and args.video:                                    # loop the test video
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            continue
        now = time.time()
        dt, last = now - last, now

        if ok:
            if frame.shape[0] != 720:
                frame = cv2.resize(frame, (int(frame.shape[1] * 720 / frame.shape[0]), 720))
            worker.submit(frame)

            disp = worker.result()
            close = slicer.close
            if disp is not None:
                close = slicer.update(disp, dt)
                target = pick_target(close, target)
            if target is not None:
                centre = (N_SLICES - 1) / 2
                beeper.set(True, close[target], (target - centre) / centre)
            else:
                beeper.set(False, 0, 0)

            fps_video = 0.9 * fps_video + 0.1 / max(1e-3, dt)
            info = f"view {fps_video:4.1f} fps · depth {worker.fps:4.1f} fps · {engine}"
            if beeper.muted:
                info += " · muted"
            img = draw(frame, disp, close, target, text, info, show_depth)
        else:
            # camera lost (cable out?): go quiet, keep the window and keys working, and keep trying to reconnect
            beeper.set(False, 0, 0)
            target = None
            if now - retry_at > 2.0:
                retry_at = now
                cap.release()
                cap = open_capture(args, cam)
            img = camera_lost_screen(text, cam)
            time.sleep(0.03)
        cv2.imshow(win, img)
        if args.save:
            if writer is None:
                writer = cv2.VideoWriter(args.save, cv2.VideoWriter_fourcc(*"mp4v"), 30, (img.shape[1], img.shape[0]))
            writer.write(img)

        key = cv2.waitKey(1 if not args.video else 30) & 0xFF
        if key in (27, ord("q")):
            break
        if key == ord("f"):
            full = not full
            cv2.setWindowProperty(win, cv2.WND_PROP_FULLSCREEN,
                                  cv2.WINDOW_FULLSCREEN if full else cv2.WINDOW_NORMAL)
        elif key == ord("d"):
            show_depth = not show_depth
        elif key == ord("m"):
            beeper.muted = not beeper.muted
        elif key == ord("]"):
            slicer.sensitivity = min(2.0, slicer.sensitivity + 0.1)
        elif key == ord("["):
            slicer.sensitivity = max(0.5, slicer.sensitivity - 0.1)
        elif key == ord("c") and not args.video:
            cap.release()
            start = cam
            for step in range(1, 5):
                cam = (cam + 1) % 5
                cap = open_capture(args, cam)
                if cap.isOpened() and cap.read()[0]:
                    print(f"Camera {cam}", flush=True)
                    break
                cap.release()
            else:                                                    # no other camera: back to the one we had
                cam = start
                cap = open_capture(args, cam)
        if cv2.getWindowProperty(win, cv2.WND_PROP_VISIBLE) < 1:
            break
        if args.seconds and now - t_start > args.seconds:
            break

    worker.running = False
    beeper.close_stream()
    cap.release()
    if writer is not None:
        writer.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
