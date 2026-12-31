"""The landing's three prints, one per border, dealt out of one stack and gathered back: a seamless loop.

Rendered on GitHub Actions, not locally:
  gh workflow run render.yml -f script=3d/prints.py -f fps=24
The workflow runs this script, then renders the scene's own frame range with Cycles on the CPU.
The print images are the app's own output in public/showcase (road-120, road-35mm, road-instant),
so the clip shows the borders and look the app really draws. The scene is built from code; no .blend.
"""

import math
import os

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FPS, FRAMES = 24, 120  # 5 s; frame 121 equals frame 1, so the clip loops without a jump.
W, H = 720, 600  # 6:5, the shape of the prints area on the landing.

scene = bpy.context.scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.render.use_persistent_data = True  # Load the scene once for all frames.
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.resolution_percentage = 100
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, FRAMES
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"

world = bpy.data.worlds.new("room")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.012, 0.010, 0.009, 1)
bg.inputs[1].default_value = 1.0


def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes["Principled BSDF"], m.node_tree


def grain_bump(tree, bsdf, scale, strength):
    """Fine noise in the normal: the tooth of paper or the weave of a cloth."""
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 8
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    tree.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


# The table: a dark linen cloth in the landing's warm near-black.
table_m, b, t = principled("table")
b.inputs["Base Color"].default_value = (0.010, 0.008, 0.007, 1)
b.inputs["Roughness"].default_value = 0.85
grain_bump(t, b, 180, 0.25)
bpy.ops.mesh.primitive_plane_add(size=40)
bpy.context.object.data.materials.append(table_m)

# Paper: the white back and cut edge of a photo print.
back_m, b, t = principled("paper back")
b.inputs["Base Color"].default_value = (0.82, 0.80, 0.76, 1)
b.inputs["Roughness"].default_value = 0.75
grain_bump(t, b, 600, 0.08)
edge_m, b, _ = principled("paper edge")
b.inputs["Base Color"].default_value = (0.86, 0.85, 0.82, 1)
b.inputs["Roughness"].default_value = 0.8


def face(name):
    """Lustre photo paper: the print under a soft satin coat, with a little tooth."""
    m, b, t = principled(name)
    tex = t.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(ROOT, "public", "showcase", name + ".webp"))
    tex.interpolation = "Cubic"
    t.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.5
    b.inputs["Coat Weight"].default_value = 0.15
    b.inputs["Coat Roughness"].default_value = 0.4
    grain_bump(t, b, 700, 0.05)
    return m


HEIGHT, THICK = 3.0, 0.009
# name, width/height of the image, fanned (x, y, z-turn in degrees), stacked z-turn.
PRINTS = [
    ("road-120", 1013 / 1586, (-1.55, 0.1, -6), 2.0),
    ("road-35mm", 975 / 1544, (1.55, -0.05, 5), -1.5),
    ("road-instant", 1013 / 1586, (0.0, 0.0, -1), 0.5),
]
GAP = 0.03  # Lowest print first; the instant print lies on top.


def card(name, aspect):
    w = HEIGHT * aspect
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=36, size=1, calc_uvs=True)
    ob = bpy.context.object
    ob.name = name
    for v in ob.data.vertices:
        v.co.x *= w
        v.co.y *= HEIGHT
        # Real prints are never quite flat: the long edges lift a hair.
        v.co.z = 0.035 * (2 * v.co.y / HEIGHT) ** 2 + 0.012 * (2 * v.co.x / w) ** 2
    solid = ob.modifiers.new("paper", "SOLIDIFY")
    solid.thickness = THICK
    solid.offset = -1
    solid.use_rim = True
    solid.material_offset = 1
    solid.material_offset_rim = 2
    for m in (face(name), back_m, edge_m):
        ob.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    return ob


def key(ob, frame, loc, turn, tilt=(0.0, 0.0)):
    ob.location = loc
    ob.rotation_euler = (math.radians(tilt[0]), math.radians(tilt[1]), math.radians(turn))
    ob.keyframe_insert("location", frame=frame)
    ob.keyframe_insert("rotation_euler", frame=frame)


# Timing (frames at 24 fps): stack holds, deal out, fan holds, gather back, stack holds.
DEAL, FAN, GATHER, STACK = (10, 36), 40, (86, 110), 121
for i, (name, aspect, (x, y, turn), stack_turn) in enumerate(PRINTS):
    ob = card(name, aspect)
    z = 0.002 + i * GAP
    lag = i * 3  # The prints leave one after another, like dealt cards.
    stack = (0.0, 0.0, z)
    key(ob, 1, stack, stack_turn)
    key(ob, DEAL[0] + lag, stack, stack_turn)
    # Lifted a little and tipped toward where it is going, as a hand slides it.
    side = math.copysign(1, x) if x else 0
    key(ob, (DEAL[0] + DEAL[1]) // 2 + lag, (x * 0.6, y * 0.6, z + 0.12), (turn + stack_turn) / 2, (0, side * 2.5))
    key(ob, DEAL[1] + lag, (x, y, z), turn)
    key(ob, GATHER[0] - lag, (x, y, z), turn)
    key(ob, (GATHER[0] + GATHER[1]) // 2 - lag, (x * 0.4, y * 0.4, z + 0.1), (turn + stack_turn) / 2, (0, -side * 2))
    key(ob, GATHER[1] - lag, stack, stack_turn)
    key(ob, STACK, stack, stack_turn)

# Soft window light from the left, on the camera's side so the satin coat throws
# no glare into the lens; large enough to give each print a soft shadow.
bpy.ops.object.light_add(type="AREA", location=(-6.5, -2.5, 5.5))
k = bpy.context.object
k.data.shape = "RECTANGLE"
k.data.size, k.data.size_y = 5.0, 3.0
k.data.energy = 1600
k.data.color = (1.0, 0.91, 0.8)
c = k.constraints.new("TRACK_TO")
target = bpy.data.objects.new("target", None)
scene.collection.objects.link(target)
target.location = (0, 0.1, 0)
c.target = target

# A dim cool bounce from the right, so shadows stay deep but not black.
bpy.ops.object.light_add(type="AREA", location=(6, -5, 4))
f = bpy.context.object
f.data.size = 8
f.data.energy = 180
f.data.color = (0.85, 0.9, 1.0)
f.constraints.new("TRACK_TO").target = target

# Camera: a three-quarter view down at the table, shallow focus on the top print,
# and a slow sway that returns to its start so the loop has no seam.
bpy.ops.object.camera_add(location=(0, -4.4, 7.4))
cam = bpy.context.object
cam.data.lens = 46
cam.data.dof.use_dof = True
cam.data.dof.focus_object = target
cam.data.dof.aperture_fstop = 0.45  # The table is in metres; this is about f/9 at print scale.
scene.camera = cam
cam.constraints.new("TRACK_TO").target = target
for frame, x in ((1, -0.35), (61, 0.35), (STACK, -0.35)):
    cam.location.x = x
    cam.keyframe_insert("location", index=0, frame=frame)
