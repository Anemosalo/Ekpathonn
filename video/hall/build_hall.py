"""Compass: EKPA main-hall walk, rendered twice from the same camera. SHORT CUT for the demo film (Act 1).

Same space as the original (echo-demo/hall/build_hall.py), but the walk starts in the courtyard (y = 10)
instead of inside the covered hall: bollard -> column -> head-height branch (step round it) -> stairs down.
One continuous take, 430 frames at 30 fps = 14.33 s, ending looking down at the stairs.

  PASS=real blender -b --factory-startup --python build_hall.py     # lit night scene
  PASS=echo blender -b --factory-startup --python build_hall.py     # what the app senses
  add FRAMES=30,200,470 to render just those stills

Frames go to work/hall/<pass>/f_0001.png ...; the echo pass also writes work/hall/tracks.json for the audio.

Layout (metres, +y = walking direction), modelled on the phone video of the hall:
  covered hall with glossy floor (start) -> paved courtyard. Left: arcade under the building (columns,
  green doors, metal benches). Right of the walkway: raised planters, then the open courtyard with a
  pine in a big planter, benches and a van, buildings with lit windows all round. End: cream wall with
  a green barred door, glass canopy, and a lit passage through the building on its right.

Echo pass mirrors the app: the phone's LiDAR sees ~5 m in a ~±35° cone; only the 3 most urgent hazards
play (in-path ones weigh more); a hazard is invisible until sensed, then brightens and beeps faster as
you approach (continuous when very close).
"""
import bpy, bmesh, math, os, json
import numpy as np
from mathutils import Matrix, Vector

PASS = os.environ.get("PASS", "real")
STILLS = [int(x) for x in os.environ.get("FRAMES", "").split(",") if x]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "work")
FPS, NF = 30, 430
RANGE, HALF = 5.0, math.radians(35)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "BLENDER_EEVEE"
sc.eevee.taa_render_samples = int(os.environ.get("SAMPLES", 32 if PASS == "real" else 16))
sc.eevee.use_raytracing = PASS == "real"
sc.eevee.shadow_pool_size = "1024"
sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
sc.render.fps, sc.frame_start, sc.frame_end = FPS, 1, NF
sc.view_settings.view_transform = "AgX" if PASS == "real" else "Standard"
rng = np.random.default_rng(4)

# ---------------- node helpers ----------------
def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, n.inputs[k])
        else: n.inputs[k].default_value = v
    return n

def math_(nt, op, a, b=None):
    n = nt.nodes.new("ShaderNodeMath"); n.operation = op
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[0]

def maprange(nt, v, a, b, c, d):
    n = nt.nodes.new("ShaderNodeMapRange"); n.clamp = True; nt.links.new(v, n.inputs["Value"])
    for k, x in zip(("From Min", "From Max", "To Min", "To Max"), (a, b, c, d)): n.inputs[k].default_value = x
    return n.outputs["Result"]

# ---------------- materials ----------------
def principled(name, rgb, rough=0.7, emit=None, emit_str=0.0, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1); p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1); p.inputs["Emission Strength"].default_value = emit_str
    return m

def brick_mat(name, c1, c2, mortar, size, rough=0.8):
    m = principled(name, c1, rough); nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    br = node(nt, "ShaderNodeTexBrick", Vector=tc.outputs["Object"], Color1=(*c1, 1), Color2=(*c2, 1), Mortar=(*mortar, 1),
              Scale=1.0, **{"Mortar Size": size * 0.06, "Brick Width": size, "Row Height": size * 0.5})
    nt.links.new(br.outputs["Color"], p.inputs["Base Color"])
    bump = node(nt, "ShaderNodeBump", Height=br.outputs["Fac"], Strength=0.25)
    nt.links.new(bump.outputs[0], p.inputs["Normal"])
    return m

def two_tone(name, c1, c2, scale, thresh, rough=0.6):
    """noise-patterned print (posters, mural)."""
    m = principled(name, c1, rough); nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nz = node(nt, "ShaderNodeTexNoise", Vector=tc.outputs["Object"], Scale=scale, Detail=3.0)
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
    nt.links.new(math_(nt, "GREATER_THAN", nz.outputs["Fac"], thresh), mix.inputs["Factor"])
    mix.inputs[6].default_value = (*c1, 1); mix.inputs[7].default_value = (*c2, 1)
    nt.links.new(mix.outputs[2], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m

M = {
    "cream": principled("cream", (0.80, 0.68, 0.42), 0.85),
    "white": principled("white", (0.85, 0.85, 0.83), 0.55),
    "ceiling": principled("ceiling", (0.88, 0.88, 0.86), 0.8),
    "glossy": principled("glossy", (0.66, 0.66, 0.64), 0.1),
    "concrete": principled("concrete", (0.72, 0.72, 0.70), 0.85),
    "shrub": principled("shrub", (0.05, 0.15, 0.04), 0.9),
    "pine": principled("pine", (0.03, 0.09, 0.04), 0.9),
    "trunk": principled("trunk", (0.18, 0.12, 0.08), 0.9),
    "green": principled("green", (0.03, 0.11, 0.08), 0.45),
    "frame": principled("frame", (0.06, 0.07, 0.07), 0.4),
    "metal": principled("metal", (0.6, 0.62, 0.65), 0.35, metal=0.8),
    "wood": principled("wood", (0.42, 0.26, 0.14), 0.6),
    "glass_lit": principled("glass_lit", (0.1, 0.1, 0.1), 0.2, (1.0, 0.82, 0.55), 2.2),
    "glass_dark": principled("glass_dark", (0.02, 0.025, 0.03), 0.08),
    "lightpanel": principled("lightpanel", (1, 1, 1), 0.5, (0.95, 0.97, 1.0), 12.0),
    "canopy": principled("canopy", (0.05, 0.06, 0.07), 0.15),
    "cork": principled("cork", (0.45, 0.3, 0.17), 0.9),
    "van": principled("van", (0.85, 0.86, 0.87), 0.3),
    "tyre": principled("tyre", (0.02, 0.02, 0.02), 0.8),
    "bin_blue": principled("bin_blue", (0.03, 0.08, 0.3), 0.5),
    "dark": principled("dark", (0, 0, 0), 1.0),
    "pavers": brick_mat("pavers", (0.42, 0.40, 0.35), (0.35, 0.33, 0.29), (0.13, 0.12, 0.11), 0.24),
    "octa": brick_mat("octa", (0.62, 0.62, 0.6), (0.55, 0.55, 0.53), (0.2, 0.2, 0.2), 0.16),
    "poster": two_tone("poster", (0.92, 0.92, 0.9), (0.12, 0.1, 0.1), 9.0, 0.55),
    "redposter": two_tone("redposter", (0.6, 0.05, 0.04), (0.92, 0.9, 0.88), 7.0, 0.6),
    "mural": two_tone("mural", (0.85, 0.85, 0.83), (0.1, 0.1, 0.12), 2.5, 0.52),
}
bo = principled("bollard", (0, 0, 0), 0.5); nt = bo.node_tree  # black with yellow bands
tc = nt.nodes.new("ShaderNodeTexCoord"); sx = node(nt, "ShaderNodeSeparateXYZ", Vector=tc.outputs["Object"])
mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
nt.links.new(math_(nt, "GREATER_THAN", math_(nt, "FRACT", math_(nt, "MULTIPLY", sx.outputs["Z"], 5.0)), 0.6), mix.inputs["Factor"])
mix.inputs[6].default_value = (0.02, 0.02, 0.02, 1); mix.inputs[7].default_value = (0.9, 0.65, 0.03, 1)
nt.links.new(mix.outputs[2], nt.nodes["Principled BSDF"].inputs["Base Color"]); M["bollard"] = bo

# ---------------- geometry helpers ----------------
def mesh_obj(name, bm, mat, bevel=True, loc=(0, 0, 0), rotz=0.0):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); me.materials.append(M[mat])
    ob.location = loc; ob.rotation_euler.z = rotz
    if bevel:
        bv = ob.modifiers.new("bevel", "BEVEL"); bv.width, bv.segments, bv.limit_method = 0.012, 2, "ANGLE"
    return ob

def boxes(name, parts, mat, **kw):
    bm = bmesh.new()
    for c, s in parts:
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*s, 1.0)))
    return mesh_obj(name, bm, mat, **kw)

def B(x0, x1, y0, y1, z0, z1):
    return (((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0))

def box(name, x0, x1, y0, y1, z0, z1, mat, **kw):
    return boxes(name, [B(x0, x1, y0, y1, z0, z1)], mat, **kw)

STATIC = {}  # material -> boxes, merged into one object each (scenery that is never a hazard)
def add(mat, *b): STATIC.setdefault(mat, []).append(B(*b))
SPHERES = {}
def blob(mat, x, y, z, r, sz=1.0): SPHERES.setdefault(mat, []).append((x, y, z, r, sz))

HAZ = {}  # group -> (category, [objects])
def haz(group, cat, *obs): HAZ.setdefault(group, (cat, []))[1].extend(obs)

def bench(name, x, y, rotz):
    """perforated-metal 3-seat beam bench, local +y = backrest side."""
    p = [B(-0.85, 0.85, -0.22, 0.22, 0.42, 0.47), B(-0.85, 0.85, 0.2, 0.25, 0.5, 0.88), B(-0.85, 0.85, -0.03, 0.03, 0.28, 0.34)]
    p += [B(lx - 0.03, lx + 0.03, -0.2, 0.2, 0, 0.44) for lx in (-0.7, 0.7)]
    return boxes(name, p, "metal", loc=(x, y, 0), rotz=rotz)

def bollard(name, x, y):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.07, radius2=0.07, depth=0.85, matrix=Matrix.Translation((x, y, 0.425)))
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=8, radius=0.07, matrix=Matrix.Translation((x, y, 0.85)))
    return mesh_obj(name, bm, "bollard", bevel=False)

def windows_on(axis, const, a_range, rows, w=1.5, h=1.3, lit_p=0.55, skip=None):
    for z0 in rows:
        for a in a_range:
            if skip and skip(a): continue
            mat = "glass_lit" if rng.random() < lit_p else "glass_dark"
            if axis == "x":
                add(mat, const - 0.03, const + 0.03, a, a + w, z0, z0 + h); add("frame", const - 0.06, const + 0.06, a - 0.05, a + w + 0.05, z0 - 0.08, z0)
            else:
                add(mat, a, a + w, const - 0.03, const + 0.03, z0, z0 + h); add("frame", a - 0.05, a + w + 0.05, const - 0.06, const + 0.06, z0 - 0.08, z0)

# ---------------- the hall (start) ----------------
add("glossy", -8, 14, -6, 7, -0.1, 0)
add("ceiling", -8, 14, -6, 7.3, 3.4, 3.9)
add("cream", -8, 14, -6.3, -6, 0, 3.4); add("cream", -8.3, -8, -6, 7, 0, 3.4); add("cream", 14, 14.3, -6, 7, 0, 3.4)
add("ceiling", -8, 14, 6.9, 7.3, 2.95, 3.4)  # beam over the hall opening
for x in (-4.5, 1.9, 6.0, 10.0):
    haz(f"hcol{x}", "wall", box(f"hcol{x}", x - 0.28, x + 0.28, 4.22, 4.78, 0, 3.4, "white"))
add("poster", 1.68, 2.12, 4.19, 4.22, 1.2, 1.85); add("poster", -4.72, -4.28, 4.19, 4.22, 1.3, 1.9)
for x in (-3.0, 0.3, 4.0, 8.0, 12.0):
    for y in (-3.0, 1.0, 5.0):
        add("lightpanel", x - 0.3, x + 0.3, y - 0.3, y + 0.3, 3.37, 3.4)
for i, y0 in enumerate((1.6, 2.5)):  # poster tables on the left
    haz(f"table{i}", "object", box(f"tabletop{i}", -3.6, -2.4, y0, y0 + 0.75, 0.72, 0.76, "redposter"),
        boxes(f"tablelegs{i}", [B(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.72) for x in (-3.55, -2.45) for y in (y0 + 0.05, y0 + 0.7)], "metal"))
haz("woodbench", "object", boxes("woodbench_slats", [B(-2.0, -1.6, 0.3 + i * 0.0, 2.1, 0.43 + 0.0, 0.47) for i in range(1)] +
                                 [B(-2.0 + i * 0.1, -1.94 + i * 0.1, 0.3, 2.1, 0.47, 0.49) for i in range(4)], "wood"),
    boxes("woodbench_legs", [B(-1.98, -1.62, y, y + 0.05, 0, 0.43) for y in (0.4, 1.95)], "metal"))

# ---------------- left building: arcade under the upper floors ----------------
add("cream", -3.5, -3.2, 7, 29, 0, 3.4)
for y in (9.5, 17.6, 24.2):
    add("green", -3.22, -3.14, y, y + 1.2, 0, 2.4); add("frame", -3.23, -3.13, y + 1.05, y + 1.1, 1.0, 1.1)
add("cork", -3.22, -3.16, 13.0, 14.4, 1.1, 2.0)
for y, z in ((13.15, 1.3), (13.6, 1.25), (14.0, 1.45)):
    add("poster", -3.24, -3.22, y, y + 0.3, z, z + 0.42)
add("ceiling", -3.2, -0.9, 7, 29, 3.4, 3.7)
for y in range(9, 29, 4):
    add("lightpanel", -2.3, -1.9, y - 0.2, y + 0.2, 3.37, 3.4)
add("cream", -12, -0.9, 7, 29, 3.7, 11)
windows_on("x", -0.9, np.arange(8.2, 27.5, 2.6), (4.7, 7.7))
for i, y in enumerate((7.6, 11.6, 15.6, 19.6, 23.6, 27.6)):
    haz(f"acol{i}", "wall", box(f"acol{i}", -1.4, -0.9, y - 0.25, y + 0.25, 0, 3.4, "white"))
add("poster", -1.43, -1.4, 11.45, 11.75, 1.3, 1.75); add("redposter", -1.43, -1.4, 19.45, 19.75, 1.2, 1.7)
haz("bench_a1", "object", bench("bench_a1", -2.35, 17.6, math.pi / 2))
haz("bench_a2", "object", bench("bench_a2", -2.35, 21.6, math.pi / 2))

# ---------------- courtyard ----------------
add("pavers", -3.2, 15.5, 7, 29, -0.1, 0)
haz("bollard_t1", "object", bollard("bollard_t1", -0.5, 7.4))
haz("bollard_t2", "object", bollard("bollard_t2", 2.6, 7.4))
haz("bollard", "object", bollard("bollard", 0.25, 12.5))
for gi, (y0, y1) in enumerate(((8.5, 16.0), (17.5, 24.5))):
    haz(f"planter{gi}", "drop", box(f"planter{gi}", 1.3, 3.0, y0, y1, 0, 0.45, "concrete"))
    for y in np.arange(y0 + 0.45, y1 - 0.3, 0.75):
        for x in (1.75, 2.55):
            s = rng.uniform(0.28, 0.45); blob("shrub", x + rng.uniform(-.12, .12), y, 0.45 + s * 0.6, s, rng.uniform(0.8, 1.3))
for (x, y) in ((2.15, 11.2), (2.15, 21.0)):  # small olive-like trees
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.07, radius2=0.05, depth=2.0, matrix=Matrix.Translation((x, y, 1.45)))
    mesh_obj(f"trunk{y}", bm, "trunk", bevel=False)
    for j in range(5):
        blob("shrub", x + rng.uniform(-.4, .4), y + rng.uniform(-.4, .4), 2.5 + rng.uniform(0, .6), rng.uniform(0.4, 0.6))
# low branch at head height reaching over the walkway from the second tree (a cane never finds it)
bm = bmesh.new()
ba, bb = Vector((2.05, 21.1, 2.05)), Vector((0.1, 21.6, 1.62)); bv = bb - ba
brot = Vector((0, 0, 1)).rotation_difference(bv.normalized()).to_matrix().to_4x4()
bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.06, radius2=0.025, depth=bv.length, matrix=Matrix.Translation((ba + bb) / 2) @ brot)
for t in (0.55, 0.75, 0.95):
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.28, matrix=Matrix.Translation(ba + bv * t + Vector((0, 0, 0.1))) @ Matrix.Diagonal((1.3, 1, 0.6, 1)))
haz("branch", "object", mesh_obj("branch", bm, "shrub", bevel=False))
# central planter with the pine, posters on its front, benches before it
haz("cplanter", "wall", box("cplanter", 6, 11, 13, 18, 0, 0.55, "concrete"))
for x in np.arange(6.25, 10.5, 0.85):
    add("redposter", x, x + 0.7, 12.95, 12.98, 0.08, 0.5)
bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.28, radius2=0.18, depth=7.0, matrix=Matrix.Translation((8.5, 15.5, 4.0)))
mesh_obj("pine_trunk", bm, "trunk", bevel=False)
bm = bmesh.new()
for z, r in ((3.2, 2.6), (4.6, 2.3), (6.0, 1.9), (7.3, 1.4), (8.4, 0.9)):
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=r, radius2=0.2, depth=1.8, matrix=Matrix.Translation((8.5, 15.5, z)))
mesh_obj("pine", bm, "pine", bevel=False)
for j in range(14):
    blob("shrub", rng.uniform(6.4, 10.6), rng.uniform(13.4, 17.6), 0.75, rng.uniform(0.3, 0.5))
haz("bench_c1", "object", bench("bench_c1", 7.2, 12.2, 0.0))
haz("bench_c2", "object", bench("bench_c2", 9.7, 12.2, 0.0))
haz("bench_c3", "object", bench("bench_c3", 5.4, 15.5, -math.pi / 2))
van = [B(10.0, 12.0, 8.9, 13.6, 0.35, 2.3), B(10.05, 11.95, 8.4, 8.9, 0.35, 1.25)]
vb = boxes("van_body", van, "van")
add("glass_dark", 10.15, 11.85, 8.86, 8.9, 1.35, 2.05); add("glass_dark", 9.98, 10.0, 9.2, 10.6, 1.35, 2.0)
bm = bmesh.new()
for (x, y) in ((10.0, 9.4), (12.0, 9.4), (10.0, 12.8), (12.0, 12.8)):
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.33, radius2=0.33, depth=0.25,
                          matrix=Matrix.Translation((x, y, 0.33)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
haz("van", "wall", vb, mesh_obj("van_tyres", bm, "tyre", bevel=False))

# ---------------- right building (arcade + upper floors) ----------------
add("cream", 17.5, 22, 7, 29, 0, 3.7); add("ceiling", 15.5, 17.5, 7, 29, 3.4, 3.7); add("cream", 15.5, 22, 7, 29, 3.7, 11)
for y in (8, 12, 16, 20, 24, 28):
    add("white", 15.5, 16.0, y - 0.25, y + 0.25, 0, 3.4)
for y in np.arange(9, 27, 3.0):
    add("glass_lit" if rng.random() < 0.6 else "glass_dark", 17.46, 17.5, y, y + 1.4, 1.0, 2.4)
windows_on("x", 15.5, np.arange(8.2, 27.5, 2.6), (4.7, 7.7))

# ---------------- end building: wall + green barred door, passage on the right ----------------
END = 29.0
add("cream", -12, -4, END, 36, 0, 11); add("cream", -4, 1.4, END + 0.4, 36, -1.6, 11)
add("cream", 1.4, 4.2, END, 36, 3.2, 11); add("cream", 4.2, 22, END, 36, -1.6, 11)
for x in np.arange(5.0, 15.0, 2.5):
    add("glass_lit" if rng.random() < 0.7 else "glass_dark", x, x + 1.4, END - 0.04, END, 1.0, 2.4)
windows_on("y", END, np.arange(-11, 21, 2.6), (4.7, 7.7), skip=lambda a: -2.5 < a < 4.5)
door = [B(-1.12, 0.52, END - 0.06, END + 0.02, z, z + 0.09) for z in (0.0, 1.95, 2.72)]
door += [B(x - 0.05, x + 0.05, END - 0.06, END + 0.02, 0, 2.8) for x in (-1.08, -0.3, 0.48)]
door += [B(x - 0.012, x + 0.012, END - 0.07, END - 0.03, 0.1, 2.7) for x in np.linspace(-0.95, 0.35, 11)]
haz("endwall", "wall", box("ew_near", -4, -1.1, END, END + 0.4, 0, 11, "cream"), box("ew_pier", 0.5, 1.4, END, END + 0.4, 0, 11, "cream"),
    box("ew_top", -1.1, 0.5, END, END + 0.4, 2.8, 11, "cream"), boxes("door_frame", door, "green"))
add("glass_lit", -1.1, 0.5, END + 0.15, END + 0.18, 0, 2.8)
add("canopy", -2.0, 1.4, END - 1.4, END, 3.3, 3.38)
add("frame", -2.0, 1.4, END - 1.42, END - 1.36, 3.2, 3.38)
add("octa", 1.4, 4.2, END, END + 0.4, -0.1, 0); add("octa", 1.4, 4.2, END + 2.8, 42, -1.46, -1.36)
haz("stairs", "drop", boxes("stairs", [B(1.4, 4.2, END + 0.4 + 0.3 * i, END + 0.7 + 0.3 * i, -1.6, -0.17 * (i + 1)) for i in range(8)], "octa"))  # stairs down into the passage
add("white", 1.4, 1.43, END + 0.4, 36, -1.4, 3.2)   # the passage's left wall: plain, like its right wall
add("cream", 1.4, 4.2, 36, 36.3, -1.6, 3.2)          # the passage's far end (it used to open onto the night sky)
add("concrete", 3.3, 4.2, END + 3.0, 36, -1.36, -0.86)
for y in np.arange(END + 3.3, 36, 0.7):
    blob("shrub", 3.75, y, -0.6, rng.uniform(0.3, 0.42))
haz("bin", "object", box("bin", -1.68, -1.25, END - 0.75, END - 0.3, 0, 0.82, "bin_blue"))

for mat, parts in STATIC.items():
    boxes(f"static_{mat}", parts, mat, bevel=mat in ("white", "concrete", "frame"))
for mat, items in SPHERES.items():
    bm = bmesh.new()
    for (x, y, z, r, s) in items:
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation((x, y, z)) @ Matrix.Diagonal((1, 1, s, 1)))
    mesh_obj(f"blobs_{mat}", bm, mat, bevel=False)

# ---------------- lights + world (real pass) ----------------
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.012, 0.016, 0.03, 1); bg.inputs["Strength"].default_value = 1.0 if PASS == "real" else 0.0

def light(kind, loc, energy, size=0.5, color=(1.0, 0.86, 0.68)):
    ld = bpy.data.lights.new("L", kind); ld.energy = energy; ld.color = color
    if kind == "AREA": ld.size = size
    else: ld.shadow_soft_size = size
    lo = bpy.data.objects.new("L", ld); lo.location = loc; sc.collection.objects.link(lo)

if PASS == "real":
    for (x, y) in ((0.3, 1), (0.3, 5), (4, 1), (4, 5), (-3, 1), (-3, 5), (8, 3), (12, 3)):
        light("AREA", (x, y, 3.33), 70, 0.6, (0.95, 0.97, 1.0))
    for y in range(9, 29, 4):
        light("AREA", (-2.1, y, 3.33), 60, 0.4)
    light("POINT", (2.8, END + 0.6, 3.0), 600, 0.12, (0.9, 0.94, 1.0))   # bright passage lamp
    light("POINT", (-0.3, END - 0.6, 3.1), 120, 0.2)                     # under the canopy
    light("POINT", (15.2, 18, 4.3), 700, 0.15, (0.9, 0.94, 1.0))         # floodlight on the right building
    light("POINT", (-0.7, 8.5, 4.2), 350, 0.15, (0.95, 0.95, 1.0))       # floodlight by the hall exit
    for y in (12, 20, 26):
        light("AREA", (16.5, y, 3.33), 50, 0.4)

# ---------------- camera walk ----------------
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.lens = 18
sc.collection.objects.link(cam); sc.camera = cam
# keep right along the planter for a few seconds, then cross to the column side for the rest of the walk
# then centre (past one column), stop before a head-height branch, step round it, stop at stairs down
KEYS = [(0, -0.1, 10.0), (50, -0.3, 11.8), (110, -0.3, 14.6), (165, 0.2, 17.0), (225, 0.25, 19.6),
        (265, -0.35, 20.9), (305, -0.3, 22.6), (355, 1.0, 25.6), (400, 2.7, 27.9), (430, 2.7, 27.9)]
kf = np.array([k[0] for k in KEYS], float)
def smooth_path(col):
    t, v = kf, np.array([k[col] for k in KEYS], float)
    h = np.diff(t); d = np.diff(v) / h; m = np.zeros_like(v)
    for i in range(1, len(v) - 1):
        m[i] = 0 if d[i - 1] * d[i] <= 0 else (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])
    out = np.zeros(NF)
    for f in range(NF):
        i = min(np.searchsorted(t, f, side="right") - 1, len(t) - 2); s = (f - t[i]) / h[i]
        out[f] = ((2 * s**3 - 3 * s**2 + 1) * v[i] + (s**3 - 2 * s**2 + s) * h[i] * m[i]
                  + (-2 * s**3 + 3 * s**2) * v[i + 1] + (s**3 - s**2) * h[i] * m[i + 1])
    return out
px, py = smooth_path(1), smooth_path(2)
speed = np.hypot(np.gradient(px), np.gradient(py)) * FPS
look = np.zeros(NF)
for f in range(NF):
    g = min(f + 25, NF - 1); dx, dy = px[g] - px[f], py[g] - py[f]
    look[f] = math.atan2(-dx, dy) if dx * dx + dy * dy > 1e-4 else look[f - 1]
yaw = 0.4 * np.convolve(np.pad(look, 15, mode="edge"), np.ones(31) / 31, mode="valid")
fr = np.arange(NF)
pz = 1.55 + 0.012 * np.sin(2 * np.pi * np.cumsum(speed / FPS) * 1.6) * np.clip(speed, 0, 1)
pitch = np.radians(81 - 22 * np.sin(0.5 * np.pi * np.clip((fr - 345) / 60, 0, 1)) ** 2)  # look down at the stairs
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
for f in range(NF):
    cam.location = (px[f], py[f], pz[f]); cam.keyframe_insert("location", frame=f + 1)
    cam.rotation_euler = (pitch[f], 0, yaw[f]); cam.keyframe_insert("rotation_euler", frame=f + 1)

# ---------------- what the phone senses: 5 m cone, 3 most urgent hazards ----------------
def aabb(obs):
    pts = np.array([list(o.matrix_world @ Vector(c)) for o in obs for c in o.bound_box])
    return pts.min(0), pts.max(0)
names = list(HAZ); K = len(names)
fwd = np.stack([-np.sin(yaw), np.cos(yaw)], 1); rgt = np.stack([np.cos(yaw), np.sin(yaw)], 1)
dist = np.full((K, NF), np.inf); azim = np.zeros((K, NF)); lat = np.zeros((K, NF))
for k, g in enumerate(names):
    lo, hi = aabb(HAZ[g][1])
    xs = np.linspace(lo[0], hi[0], max(2, int((hi[0] - lo[0]) / 0.15) + 2))
    ys = np.linspace(lo[1], hi[1], max(2, int((hi[1] - lo[1]) / 0.15) + 2))
    X, Y = np.meshgrid(xs, ys); X, Y = X.ravel(), Y.ravel()
    dx, dy = X[None] - px[:, None], Y[None] - py[:, None]
    fo = dx * fwd[:, :1] + dy * fwd[:, 1:]; la = dx * rgt[:, :1] + dy * rgt[:, 1:]
    d = np.hypot(dx, dy); ang = np.arctan2(la, fo)
    dm = np.where((fo > 0.05) & (np.abs(ang) < HALF) & (d < RANGE), d, np.inf)
    j = dm.argmin(1); dist[k] = dm[fr, j]; azim[k] = ang[fr, j]; lat[k] = la[fr, j]
for k in range(K):  # hold the last sensed direction while a hazard fades out
    for f in range(1, NF):
        if not np.isfinite(dist[k, f]): azim[k, f] = azim[k, f - 1]
close = np.clip((RANGE - dist) / (RANGE - 0.5), 0, 1)
urg = close * np.where(np.abs(lat) < 0.5, 1.0, np.where(np.abs(lat) < 0.9, 0.6, 0.0))  # only what you could walk into
target = np.zeros_like(urg)
top = np.argsort(-urg, axis=0)[:3]
for r in range(3):
    target[top[r], fr] = urg[top[r], fr]
target[target < 0.25] = 0.0  # ignore hazards that are far off to the side: no constant nagging
lvl = np.zeros_like(target)
for f in range(1, NF):
    t, p = target[:, f], lvl[:, f - 1]
    lvl[:, f] = p + (t - p) * np.where(t > p, 0.3, 0.12)
rate = 1.5 + 6.5 * close
pulse = (0.5 + 0.5 * np.cos(np.cumsum(2 * np.pi * rate / FPS, axis=1))) ** 4
pulse[dist < 0.8] = 1.0
os.makedirs(OUT, exist_ok=True)
if PASS == "echo":
    json.dump(dict(fps=FPS, names=names, cats=[HAZ[g][0] for g in names], level=lvl.round(4).tolist(),
                   pulse=pulse.round(4).tolist(), azim=azim.round(4).tolist()), open(os.path.join(OUT, "tracks.json"), "w"))
    print("max active per frame:", int((lvl > 0.05).sum(0).max()))
    for k, g in enumerate(names):
        on = np.nonzero(lvl[k] > 0.15)[0]
        if len(on): print(f"ACTIVE {g}: {len(on)} frames, {on.min()}-{on.max()}")

# ---------------- echo pass: black world, sensed hazards become rippling glow contours ----------------
COLOR = {"wall": (0.22, 0.5, 1.0, 1), "object": (1.0, 0.45, 0.06, 1), "drop": (1.0, 0.1, 0.07, 1)}
def sensor_mask(nt):
    """per pixel: fade out at the 5 m range and at the edge of the ±35° cone."""
    cd = nt.nodes.new("ShaderNodeCameraData")
    sv = node(nt, "ShaderNodeSeparateXYZ", Vector=cd.outputs["View Vector"])
    ratio = math_(nt, "DIVIDE", math_(nt, "ABSOLUTE", sv.outputs["X"]), math_(nt, "MAXIMUM", math_(nt, "ABSOLUTE", sv.outputs["Z"]), 0.01))
    return math_(nt, "MULTIPLY", maprange(nt, cd.outputs["View Distance"], RANGE - 1.4, RANGE, 1, 0), maprange(nt, ratio, 0.6, 0.72, 1, 0))

def glow_out(m, nt, strength, color):
    em = node(nt, "ShaderNodeEmission", Color=color, Strength=strength)
    tr = nt.nodes.new("ShaderNodeBsdfTransparent"); add_ = nt.nodes.new("ShaderNodeAddShader")
    nt.links.new(tr.outputs[0], add_.inputs[0]); nt.links.new(em.outputs[0], add_.inputs[1])
    nt.links.new(add_.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    m.surface_render_method = "BLENDED"; m.use_backface_culling = False

def glow_mat(name, color):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.remove(nt.nodes["Principled BSDF"])
    val = nt.nodes.new("ShaderNodeValue")
    lw = node(nt, "ShaderNodeLayerWeight", Blend=0.3)
    contour = math_(nt, "POWER", lw.outputs["Facing"], 2.2)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    wave = node(nt, "ShaderNodeTexWave", Vector=tc.outputs["Object"], Scale=2.2, Distortion=3.0, Detail=1.0)
    wave.wave_type, wave.bands_direction = "BANDS", "Z"
    wave.inputs["Phase Offset"].driver_add("default_value").driver.expression = "frame*0.18"
    bands = math_(nt, "POWER", wave.outputs["Fac"], 9.0)
    shape = math_(nt, "ADD", math_(nt, "MULTIPLY", contour, math_(nt, "ADD", math_(nt, "MULTIPLY", bands, 2.0), 0.3)),
                  math_(nt, "ADD", math_(nt, "MULTIPLY", bands, 0.12), math_(nt, "MULTIPLY", math_(nt, "POWER", lw.outputs["Facing"], 6.0), 0.7)))
    glow_out(m, nt, math_(nt, "MULTIPLY", math_(nt, "MULTIPLY", shape, val.outputs[0]), sensor_mask(nt)), color)
    return m, val

if PASS == "echo":
    hazard_obs = {o.name for g in names for o in HAZ[g][1]}
    for o in sc.objects:
        if o.type == "MESH" and o.name not in hazard_obs:
            o.data.materials.clear(); o.data.materials.append(M["dark"])
    for k, g in enumerate(names):
        m, val = glow_mat(f"glow_{g}", COLOR[HAZ[g][0]])
        for o in HAZ[g][1]:
            o.data.materials.clear(); o.data.materials.append(m)
        for f in range(NF):  # invisible until sensed; brighter and faster beeps when near
            val.outputs[0].default_value = float(lvl[k, f] * (2.5 + 5.0 * lvl[k, f]) * (0.35 + 0.65 * pulse[k, f]))
            val.outputs[0].keyframe_insert("default_value", frame=f + 1)
    # faint LiDAR scan line on the floor inside the sensor cone, plus the 5 m range edge
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=7)
    scan = mesh_obj("scan", bm, "dark", bevel=False)
    rm = bpy.data.materials.new("scan"); rm.use_nodes = True; nt = rm.node_tree; nt.nodes.remove(nt.nodes["Principled BSDF"])
    rad = nt.nodes.new("ShaderNodeValue")
    tc = nt.nodes.new("ShaderNodeTexCoord"); sv = node(nt, "ShaderNodeSeparateXYZ", Vector=tc.outputs["Object"])
    vl = nt.nodes.new("ShaderNodeVectorMath"); vl.operation = "LENGTH"; nt.links.new(tc.outputs["Object"], vl.inputs[0])
    d = vl.outputs["Value"]
    def gauss(center, width):
        return math_(nt, "EXPONENT", math_(nt, "MULTIPLY", math_(nt, "POWER", math_(nt, "DIVIDE", math_(nt, "SUBTRACT", d, center), width), 2.0), -1.0))
    ratio = math_(nt, "DIVIDE", math_(nt, "ABSOLUTE", sv.outputs["X"]), math_(nt, "MAXIMUM", sv.outputs["Y"], 0.01))
    cone = math_(nt, "MULTIPLY", maprange(nt, ratio, 0.6, 0.72, 1, 0), math_(nt, "GREATER_THAN", sv.outputs["Y"], 0.05))
    ring = math_(nt, "MULTIPLY", gauss(rad.outputs[0], 0.06), maprange(nt, rad.outputs[0], 0.5, RANGE, 0.7, 0.1))
    edge = math_(nt, "MULTIPLY", gauss(RANGE, 0.035), 0.3)
    glow_out(rm, nt, math_(nt, "MULTIPLY", math_(nt, "ADD", ring, edge), cone), (0.55, 0.75, 1.0, 1))
    scan.data.materials.clear(); scan.data.materials.append(rm)
    for f in range(NF):
        scan.location = (px[f], py[f], 0.012); scan.rotation_euler.z = yaw[f]
        scan.keyframe_insert("location", frame=f + 1); scan.keyframe_insert("rotation_euler", frame=f + 1)
        rad.outputs[0].default_value = 0.4 + (RANGE - 0.4) * ((f / 45.0) % 1.0)
        rad.outputs[0].keyframe_insert("default_value", frame=f + 1)
    cg = bpy.data.node_groups.new("comp", "CompositorNodeTree")
    cg.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    sc.compositing_node_group = cg
    rl = cg.nodes.new("CompositorNodeRLayers"); gl = cg.nodes.new("CompositorNodeGlare"); go = cg.nodes.new("NodeGroupOutput")
    gl.inputs["Type"].default_value = "Bloom"; gl.inputs["Quality"].default_value = "High"
    gl.inputs["Threshold"].default_value = 1.0; gl.inputs["Strength"].default_value = 0.7; gl.inputs["Size"].default_value = 0.45
    cg.links.new(rl.outputs["Image"], gl.inputs["Image"]); cg.links.new(gl.outputs["Image"], go.inputs[0])
    sc.render.use_compositing = True

# ---------------- render ----------------
d = os.path.join(OUT, PASS); os.makedirs(d, exist_ok=True)
sc.render.image_settings.media_type = "IMAGE"; sc.render.image_settings.file_format = "PNG"
if STILLS:
    for f in STILLS:
        sc.frame_set(f); sc.render.filepath = os.path.join(d, f"still_{f:04d}.png")
        bpy.ops.render.render(write_still=True)
else:
    sc.render.filepath = os.path.join(d, "f_####")
    sc.render.use_overwrite = False  # resumable
    bpy.ops.render.render(animation=True)
print("DONE", PASS)
