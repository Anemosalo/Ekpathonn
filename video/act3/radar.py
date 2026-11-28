"""Top-down "live map" for the right pane: Nikos + phone at a fixed point facing up, the world moving around him.

World units are metres. World +y = the direction the scene is laid out in; heading 0 faces +y, positive = turned right.
A scene = static objects (polygons) + optional moving objects + a pose track for Nikos + which object is sounding.
Each frame: the phone's 60° sensor cone (the app's 9 slices, 5 m) is ray-cast against the objects, so the sensor dots,
slice wedges and the distance readout are geometric, not drawn by hand.
"""
import math
import numpy as np, cv2

PANE_W, PANE_H = 960, 1080
OX, OY = 480, 720            # Nikos on screen (pane coords)
PPM = 118                    # pixels per metre
RANGE = 5.0
SPAN = math.radians(60)      # DepthSlicer: 9 slices over 60°
NSLICE = 9
NRAY = 121
GROUND = (5, 6, 7)
COL = {"wall": (90, 150, 255), "object": (255, 160, 40), "drop": (255, 60, 50)}
GRID, RING, RING_TXT = (16, 19, 23), (40, 45, 52), (96, 102, 110)
OBJ_FILL, OBJ_EDGE = (22, 25, 30), (66, 72, 81)


def lerp_keys(keys, t):
    """keys: [(t, v...)] sorted; linear interpolation with smoothstep easing between keys."""
    if t <= keys[0][0]:
        return keys[0][1:]
    for a, b in zip(keys, keys[1:]):
        if t <= b[0]:
            u = (t - a[0]) / max(1e-6, b[0] - a[0])
            u = u * u * (3 - 2 * u)
            return tuple(x + (y - x) * u for x, y in zip(a[1:], b[1:]))
    return keys[-1][1:]


def _seg_hit(ox, oy, dx, dy, ax, ay, bx, by):
    ex, ey = bx - ax, by - ay
    den = dx * ey - dy * ex
    if abs(den) < 1e-9:
        return None
    t = ((ax - ox) * ey - (ay - oy) * ex) / den
    u = ((ax - ox) * dy - (ay - oy) * dx) / den
    if t > 0 and 0 <= u <= 1:
        return t
    return None


def _closest_on_poly(poly):
    """closest point of a (view-space) polygon to the origin, and its distance"""
    best, bp = 1e9, None
    n = len(poly)
    for i in range(n):
        ax, ay = poly[i]; bx, by = poly[(i + 1) % n]
        ex, ey = bx - ax, by - ay
        l2 = ex * ex + ey * ey
        u = 0 if l2 == 0 else max(0, min(1, -(ax * ex + ay * ey) / l2))
        px, py = ax + u * ex, ay + u * ey
        d = math.hypot(px, py)
        if d < best:
            best, bp = d, (px, py)
    return best, bp


class Radar:
    def __init__(self, ss=2):
        self.ss = ss

    def _P(self, x, y):
        """view metres (x right, y forward) -> supersampled pane pixels"""
        return (int((OX + x * PPM) * self.ss), int((OY - y * PPM) * self.ss))

    def draw(self, scene, st, ft, seed=0):
        """scene: dict (see edl.SCENES); st: source time in the clip; ft: film time (for pulses). Returns RGB pane + labels."""
        ss = self.ss
        img = np.zeros((PANE_H * ss, PANE_W * ss, 3), np.uint8); img[:] = GROUND
        px, py, hd = lerp_keys(scene["pose"], st)
        h = math.radians(hd)
        ch, sh = math.cos(h), math.sin(h)

        def to_view(wx, wy):
            dx, dy = wx - px, wy - py
            return (dx * ch - dy * sh, dx * sh + dy * ch)

        # 1 m ground grid, fixed to the world so it slides/turns as he moves
        g0x, g0y = math.floor(px) - 8, math.floor(py) - 8
        for k in range(17):
            for a, b in (((g0x + k, g0y), (g0x + k, g0y + 16)), ((g0x, g0y + k), (g0x + 16, g0y + k))):
                cv2.line(img, self._P(*to_view(*a)), self._P(*to_view(*b)), GRID, 1 * ss, cv2.LINE_AA)

        # objects in view space
        objs = []
        for o in scene["objects"]:
            pts = o["poly"]
            if "track" in o:                                   # moving object: poly is relative to its track position
                if not (o["track"][0][0] <= st <= o["track"][-1][0]):
                    continue
                cx, cy, rot = lerp_keys(o["track"], st)
                cr, sr = math.cos(math.radians(rot)), math.sin(math.radians(rot))
                pts = [(cx + x * cr - y * sr, cy + x * sr + y * cr) for x, y in pts]
            objs.append(dict(o, view=[to_view(x, y) for x, y in pts]))

        # his path so far (world points + pose keys up to now), as fading dots behind him
        trail = list(scene.get("path", [])) + [(k[1], k[2]) for k in scene["pose"] if k[0] <= st] + [(px, py)]
        pts = []
        for (ax, ay), (bx, by) in zip(trail, trail[1:]):
            n = max(1, int(math.hypot(bx - ax, by - ay) / 0.12))
            pts += [(ax + (bx - ax) * k / n, ay + (by - ay) * k / n) for k in range(n)]
        for k, (wx, wy) in enumerate(pts[:-3]):
            fade = 0.25 + 0.6 * (k + 1) / max(1, len(pts))
            cv2.circle(img, self._P(*to_view(wx, wy)), int(2.5 * ss), tuple(int(v * fade) for v in (120, 128, 138)), -1, cv2.LINE_AA)

        sounding = None
        for f in scene.get("focus", []):
            if f[0] <= st <= f[1]:
                sounding = f
        # sensor cone + slice lines
        over = img.copy()
        cone = [self._P(0, 0)] + [self._P(RANGE * math.sin(a), RANGE * math.cos(a)) for a in np.linspace(-SPAN / 2, SPAN / 2, 50)]
        cv2.fillPoly(over, [np.array(cone, np.int32)], (10, 16, 25))
        img = cv2.addWeighted(over, 0.85, img, 0.15, 0)
        for i in range(NSLICE + 1):
            a = -SPAN / 2 + SPAN * i / NSLICE
            cv2.line(img, self._P(0, 0), self._P(RANGE * math.sin(a), RANGE * math.cos(a)), (22, 32, 46), 1 * ss, cv2.LINE_AA)
        # distance rings (front arcs), labelled
        for m in range(1, 6):
            cv2.ellipse(img, self._P(0, 0), (int(m * PPM * ss),) * 2, -90, -105, 105, RING, 1 * ss, cv2.LINE_AA)

        # object bodies
        for o in objs:
            poly = np.array([self._P(x, y) for x, y in o["view"]], np.int32)
            is_s = sounding is not None and sounding[2] == o["id"]
            fill = o.get("fill", OBJ_FILL)
            if is_s:
                c = COL[sounding[3]]
                fill = tuple(int(0.22 * c[i] + 0.78 * OBJ_FILL[i]) for i in range(3))
            if o.get("closed", True):
                cv2.fillPoly(img, [poly], fill, cv2.LINE_AA)
                cv2.polylines(img, [poly], True, COL[sounding[3]] if is_s else o.get("edge", OBJ_EDGE), (3 if is_s else 2) * ss, cv2.LINE_AA)
            else:
                cv2.polylines(img, [poly], False, COL[sounding[3]] if is_s else OBJ_EDGE, (4 if is_s else 3) * ss, cv2.LINE_AA)

        # ray-cast the cone: per-ray nearest hit
        rng = np.random.default_rng(int(ft * 60) + seed)
        hits = []
        for a in np.linspace(-SPAN / 2, SPAN / 2, NRAY):
            dx, dy = math.sin(a), math.cos(a)
            best, bid = RANGE, None
            for o in objs:
                if not o.get("solid", True):
                    continue
                v = o["view"]; n = len(v)
                edges = n if o.get("closed", True) else n - 1
                for i in range(edges):
                    t = _seg_hit(0, 0, dx, dy, *v[i], *v[(i + 1) % n])
                    if t is not None and t < best:
                        best, bid = t, o["id"]
            hits.append((a, best, bid))
        # slice wedges (the app's radar look), filled to the nearest hit in each slice
        over = img.copy()
        per = NRAY // NSLICE
        for s_ in range(NSLICE):
            chunk = hits[s_ * per:(s_ + 1) * per + 1]
            d = min(c[1] for c in chunk)
            if d >= RANGE:
                continue
            a0 = -SPAN / 2 + SPAN * s_ / NSLICE; a1 = a0 + SPAN / NSLICE
            ids = [c[2] for c in chunk if c[1] == d]
            col = COL[sounding[3]] if (sounding and ids and ids[0] == sounding[2]) else (70, 78, 88)
            wedge = [self._P(0, 0), self._P(d * math.sin(a0), d * math.cos(a0)), self._P(d * math.sin(a1), d * math.cos(a1))]
            cv2.fillPoly(over, [np.array(wedge, np.int32)], col, cv2.LINE_AA)
        img = cv2.addWeighted(over, 0.09, img, 0.91, 0)
        # sensor dots on the surfaces actually hit
        for a, d, bid in hits:
            if bid is None:
                continue
            d2 = d + rng.normal(0, 0.012)
            col = COL[sounding[3]] if (sounding and bid == sounding[2]) else (150, 158, 168)
            cv2.circle(img, self._P(d2 * math.sin(a), d2 * math.cos(a)), 3 * ss, col, -1, cv2.LINE_AA)

        # pulses from the sounding object's nearest point
        label = None
        if sounding:
            o = next((o for o in objs if o["id"] == sounding[2]), None)
            if o is not None:
                seen = [(d, a) for a, d, bid in hits if bid == o["id"]]
                if seen:                                         # nearest point the sensor actually sees
                    dist, a_ = min(seen)
                    qx, qy = dist * math.sin(a_), dist * math.cos(a_)
                else:                                            # out of the cone: remembered, closest point
                    dist, (qx, qy) = _closest_on_poly(o["view"])
                rate = {"wall": 1.0, "object": 3.2, "drop": 2.6}[sounding[3]]
                c = COL[sounding[3]]
                for j in range(3):
                    ph = ((ft - sounding[0]) * rate * 0.5 + j / 3) % 1
                    r = (0.12 + ph * 0.9) * PPM
                    k = (1 - ph) * 0.7
                    col = tuple(int(c[i] * k + GROUND[i] * (1 - k)) for i in range(3))
                    cv2.circle(img, self._P(qx, qy), int(r * ss), col, 2 * ss, cv2.LINE_AA)
                # leader line from Nikos to the nearest point (what he's hearing)
                cv2.line(img, self._P(0, 0.35), self._P(qx, qy), tuple(int(v * 0.55) for v in c), 1 * ss, cv2.LINE_AA)
                sx, sy = OX + qx * PPM, OY - qy * PPM
                label = (o.get("label", ""), dist, sounding[3], sx, sy)

        # Nikos: shoulders + head, phone held in front, the cane sweeping low on his left
        sway = math.sin(ft * 2 * math.pi * 0.9) * 0.18
        cane = (-0.18 + 1.15 * math.sin(-0.32 + sway), 0.05 + 1.15 * math.cos(-0.32 + sway))
        cv2.line(img, self._P(-0.18, 0.05), self._P(*cane), (190, 194, 200), 2 * ss, cv2.LINE_AA)
        cv2.circle(img, self._P(*cane), 4 * ss, (230, 232, 236), -1, cv2.LINE_AA)
        cv2.ellipse(img, self._P(0, -0.02), (int(0.25 * PPM * ss), int(0.12 * PPM * ss)), 0, 0, 360, (44, 48, 56), -1, cv2.LINE_AA)
        cv2.circle(img, self._P(0, 0), int(0.11 * PPM * ss), (150, 144, 138), -1, cv2.LINE_AA)
        cv2.rectangle(img, self._P(-0.05, 0.36), self._P(0.05, 0.27), (230, 232, 236), -1, cv2.LINE_AA)   # phone
        cv2.circle(img, self._P(0, 0.36), int(2.5 * ss), (90, 150, 255), -1, cv2.LINE_AA)                  # its LiDAR

        pane = cv2.resize(img, (PANE_W, PANE_H), interpolation=cv2.INTER_AREA)
        ring_labels = [(f"{m} m", OX + m * PPM * math.sin(math.radians(97)) - 18, OY - m * PPM * math.cos(math.radians(97)) + 2)
                       for m in range(1, 4)]
        # fade the map out under the subtitle area
        fade = np.clip((np.arange(PANE_H) - 800) / 140, 0, 1)[:, None, None] * 0.88
        pane = (pane * (1 - fade) + np.array(GROUND) * fade).astype(np.uint8)
        return pane, label, ring_labels
