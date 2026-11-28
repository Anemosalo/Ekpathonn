"""Floor plans for the live map, laid out from the footage. Metres. Times are SOURCE times of the clip.
pose: [(t, x, y, heading_deg)]  heading 0 = facing world +y, positive = turned right.
objects: id, label, poly (world), closed (default True); moving objects add track [(t, x, y, rot)] and a local poly.
focus: [(t0, t1, object_id, sound_type)]  what he is hearing (colours that object, pulses, distance readout).
"""

def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

def circle(cx, cy, r, n=14):
    import math
    return [(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]

# --- IMG_1199 0:06-0:16: facing the façade (green doors, barred window), turned a little left of square,
#     so the wall crosses the cone and is closest at centre-right. The cat passes his feet at the end.
WALL = dict(
    objects=[
        dict(id="facade", label="wall", poly=[(-4.5, 2.0), (-0.3, 2.0), (-0.3, 2.16), (1.1, 2.16), (1.1, 2.0),
                                              (4.5, 2.0), (4.5, 2.3), (-4.5, 2.3)]),
        dict(id="pot", label="plant", poly=circle(-1.7, 1.78, 0.17)),
        dict(id="cat", label="cat", poly=[(-0.22, -0.08), (0.22, -0.08), (0.26, 0.0), (0.22, 0.08), (-0.22, 0.08)],
             track=[(14.4, -1.5, 1.0, 10), (15.97, -0.45, 0.62, 18)]),
    ],
    pose=[(6.3, 0.0, 0.0, -31), (8.5, 0.0, 0.03, -29), (10.5, 0.02, 0.05, -32), (12.5, 0.02, 0.06, -30), (15.97, 0.03, 0.1, -28)],
    focus=[(6.45, 15.97, "facade", "wall")],
)

# --- IMG_1199 0:22-0:27: heading into an arcade column (wall behind it). He swerves left, and the wall ends up
#     running parallel on his right, the column behind him.
SWERVE = dict(
    objects=[
        dict(id="wall", label="wall", poly=rect(1.55, -6.0, 1.8, 9.0)),
        dict(id="column", label="pillar", poly=rect(0.78, -0.78, 1.24, -0.32)),
        dict(id="column2", label="pillar", poly=rect(0.78, 3.72, 1.24, 4.18)),
        dict(id="bench1", label="bench", poly=rect(1.05, 1.0, 1.5, 3.0)),
        dict(id="bench2", label="bench", poly=rect(1.05, 5.2, 1.5, 7.2)),
    ],
    # he has already swerved when the clip starts ("Έστρεψα" = I turned): the pillar is just behind him on the right
    pose=[(22.4, 0.06, 0.05, -6), (24.0, 0.0, 0.55, -3), (25.6, -0.04, 1.05, -1), (27.3, -0.06, 1.6, -2)],
    path=[(0.62, -2.6), (0.6, -2.0), (0.52, -1.5), (0.36, -1.05), (0.2, -0.6), (0.1, -0.25), (0.06, 0.05)],
    focus=[(22.4, 24.6, "column", "wall")],
)

# --- IMG_1198 0:29-0:48: walking towards the building; a small parked car sits ahead-left. He stops when it comes
#     into range ("Τώρα") and names it: "centre, a bit to my left". Building with canopy columns beyond 5 m.
CAR = rect(-3.9, 1.8, -0.3, 3.45)
OBST = dict(
    objects=[
        dict(id="car", label="car", poly=CAR),
        dict(id="facade", label="wall", poly=[(-9, 7.2), (0.4, 7.2), (0.4, 7.36), (1.8, 7.36), (1.8, 7.2), (9, 7.2), (9, 7.5), (-9, 7.5)]),
        dict(id="col1", label="column", poly=rect(-2.7, 6.2, -2.3, 6.6)),
        dict(id="col2", label="column", poly=rect(1.3, 6.2, 1.7, 6.6)),
        dict(id="col3", label="column", poly=rect(5.3, 6.2, 5.7, 6.6)),
    ],
    pose=[(29.4, 0.0, -3.4, 0), (31.5, 0.0, -2.4, 1), (34.0, 0.0, -1.1, -1), (36.0, 0.0, -0.2, -2), (36.85, 0.0, -0.12, -2),
          (38.8, 0.0, -0.12, -3), (41.4, 0.0, -0.1, -5), (44.0, 0.02, -0.08, -7), (47.93, 0.05, -0.05, -9)],
    focus=[(35.9, 47.93, "car", "object")],
)

# --- IMG_1198 0:59-1:02 (the cat) and 1:20-1:23 (proof of concept): further on, the car now on his left;
#     the cat walks across about 1.7 m ahead, a little left. In the proof clip he has turned to the team on his right.
CAT = dict(
    objects=[
        dict(id="car", label="car", poly=CAR),
        dict(id="facade", label="wall", poly=[(-9, 7.2), (9, 7.2), (9, 7.5), (-9, 7.5)]),
        dict(id="col1", label="column", poly=rect(-2.7, 6.2, -2.3, 6.6)),
        dict(id="col2", label="column", poly=rect(1.3, 6.2, 1.7, 6.6)),
        dict(id="cat", label="cat", poly=[(-0.23, -0.08), (0.2, -0.08), (0.26, 0.0), (0.2, 0.08), (-0.23, 0.08)],
             track=[(59.3, 0.08, 2.56, 195), (60.6, -0.08, 2.48, 200), (62.02, -0.28, 2.4, 205)]),
    ],
    pose=[(59.3, 0.6, 0.9, -12), (62.02, 0.6, 0.92, -14), (79.9, 0.62, 0.95, 32), (82.9, 0.62, 0.95, 36)],
    path=[(0.05, -0.05), (0.3, 0.35), (0.5, 0.7)],
    focus=[(59.35, 62.02, "cat", "object")],
)

# --- IMG_1199 0:37-0:53: courtyard path. A raised planter on his left; its kerb runs in diagonally towards the path
#     ahead ("faint hum, centre and to my left"), then straight; later its corner passes on his left.
#     Building on the right; two team members stand ~5 m ahead in the first part.
LEDGE = dict(
    objects=[
        dict(id="bed", label="planter", poly=[(-6, -4), (-1.75, -4), (-0.85, 3.0), (-6, 3.0)],
             solid=False, fill=(15, 21, 16), edge=(15, 21, 16)),
        dict(id="planter", label="ledge", poly=[(-1.75, -4), (-0.85, 3.0), (-3.0, 3.0)], closed=False),
        # second bed (the one with the bush): its near edge runs across his path, corner ahead-left
        dict(id="bed2", label="planter", poly=rect(-3.6, 3.9, -0.55, 7.5), solid=False, fill=(15, 21, 16), edge=(15, 21, 16)),
        dict(id="planter2", label="ledge", poly=[(-3.6, 3.9), (-0.55, 3.9), (-0.55, 7.5)], closed=False),
        dict(id="building", label="wall", poly=[(2.4, -6), (2.4, 0.6), (2.24, 0.6), (2.24, 2.0), (2.4, 2.0), (2.4, 4.2), (2.7, 4.2), (2.7, -6)]),
        dict(id="bench", label="bench", poly=rect(1.75, 2.4, 2.2, 3.9)),
        dict(id="p1", label="person", poly=circle(0, 0, 0.23), track=[(37.7, -0.35, 5.0, 0), (43.3, -0.3, 5.05, 0)]),
        dict(id="p2", label="person", poly=circle(0, 0, 0.23), track=[(37.7, 0.6, 5.3, 0), (43.3, 0.62, 5.3, 0)]),
    ],
    pose=[(37.7, 0.0, -0.55, 0), (40.0, 0.0, -0.2, -2), (43.3, 0.02, 0.3, -3),
          (47.0, 0.15, 1.9, -4), (49.5, 0.13, 2.4, -5), (52.6, 0.1, 3.0, -6)],
    focus=[(37.75, 43.3, "planter", "wall"), (47.0, 52.6, "planter2", "wall")],
)

# segment index (edl.SEGMENTS) -> scene
SCENES = {0: OBST, 1: OBST, 2: OBST, 3: CAT, 4: WALL, 5: SWERVE, 6: LEDGE, 7: LEDGE, 8: CAT}
