"""
Offline Blender 4.4 Cycles lightmap baker for Snowed In Together.

Reads biome layouts dumped from src/levels.js and path-traces 5 atmospheric
960x540 orthographic terrain + shadow + indirect GI lightmaps into
assets/lightmaps/biome_<id>.png (converted to .webp by cwebp).

Trees, boulders, and the cabin shelter act as elevated 3D raytraced shadow,
ambient occlusion, and indirect bounce casters (visible_camera=False) so
foreground swaying sprites sit natively inside soft Nordic blue Cycles shadows
and warm hearth GI with zero black footprint cutouts.
"""
import json
import math
import os
import shutil
import subprocess
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
BIOMES_JSON = os.path.join(SCRIPT_DIR, "biomes.json")
OUT_DIR = os.path.join(REPO_ROOT, "assets", "lightmaps")
os.makedirs(OUT_DIR, exist_ok=True)

SCALE = 0.1  # 960x540 px -> 96m x 54m


def w2b(wx: float, wy: float, wz: float = 0.0) -> Vector:
    return Vector((wx * SCALE, (540.0 - wy) * SCALE, wz))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles(samples: int = 64):
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    scn.cycles.device = "CPU"
    scn.cycles.samples = samples
    scn.cycles.use_adaptive_sampling = True
    scn.cycles.adaptive_threshold = 0.02
    scn.cycles.use_denoising = True
    scn.cycles.denoiser = "OPENIMAGEDENOISE"
    scn.cycles.max_bounces = 5
    scn.cycles.diffuse_bounces = 4
    scn.cycles.glossy_bounces = 2
    scn.cycles.transmission_bounces = 0
    scn.cycles.sample_clamp_indirect = 6.0
    scn.render.resolution_x = 960
    scn.render.resolution_y = 540
    scn.render.resolution_percentage = 100
    scn.render.image_settings.file_format = "PNG"
    scn.render.image_settings.color_mode = "RGB"
    scn.view_settings.view_transform = "AgX"
    try:
        scn.view_settings.look = "AgX - Medium Contrast"
    except Exception:
        scn.view_settings.look = "None"
    scn.view_settings.exposure = 0.35
    return scn


def srgb_to_lin(v: float) -> float:
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def lin_rgb(c):
    return tuple(srgb_to_lin(x / 255.0) for x in c)


def precompute_trail_points(world, steps: int = 120):
    p0 = (world["START"]["x"], world["START"]["y"])
    p1 = (310.0, 405.0)
    p2 = (590.0, 210.0)
    p3 = (world["SHELTER"]["x"], world["SHELTER"]["y"] + 26.0)
    pts = []
    for i in range(steps + 1):
        t = i / float(steps)
        u = 1.0 - t
        bx = u**3 * p0[0] + 3 * u**2 * t * p1[0] + 3 * u * t**2 * p2[0] + t**3 * p3[0]
        by = u**3 * p0[1] + 3 * u**2 * t * p1[1] + 3 * u * t**2 * p2[1] + t**3 * p3[1]
        pts.append((bx, by))
    return pts


def trail_distance(wx: float, wy: float, trail_pts):
    best2 = 1e18
    for bx, by in trail_pts:
        dx = wx - bx
        dy = wy - by
        d2 = dx * dx + dy * dy
        if d2 < best2:
            best2 = d2
    return math.sqrt(best2)


def terrain_height(wx: float, wy: float, biome, world, trail_pts):
    z = (
        0.24 * math.sin(wx * 0.013 + biome["id"] * 1.4) * math.cos(wy * 0.017)
        + 0.14 * math.sin((wx + wy) * 0.022 + biome["id"])
    )
    td = trail_distance(wx, wy, trail_pts)
    trail_w = max(0.0, 1.0 - td / 44.0)
    trail_w = trail_w * trail_w * (3.0 - 2.0 * trail_w)
    z -= trail_w * 0.24

    drift_w = 0.0
    for d in biome["drifts"]:
        nx = (wx - d["x"]) / max(1.0, d["rx"])
        ny = (wy - d["y"]) / max(1.0, d["ry"])
        r2 = nx * nx + ny * ny
        if r2 < 1.25:
            h = max(0.0, 1.0 - r2 / 1.25)
            h = h * h
            z += h * 1.15
            drift_w = max(drift_w, h)

    shore_w = 0.0
    for iz in biome["iceZones"]:
        nx = (wx - iz["x"]) / max(1.0, iz["rx"] * 1.16)
        ny = (wy - iz["y"]) / max(1.0, iz["ry"] * 1.16)
        r2 = nx * nx + ny * ny
        if r2 < 1.0:
            dip = (1.0 - r2) ** 1.35
            z = min(z, 0.04) - dip * 0.72
            # Subtle frost rim around ice perimeter
            rim = max(0.0, 1.0 - abs(math.sqrt(r2) - 0.86) / 0.16)
            shore_w = max(shore_w, rim)

    cd = math.hypot(wx - world["SHELTER"]["x"], wy - (world["SHELTER"]["y"] + 16))
    if cd < 86:
        z *= cd / 86.0

    return z, trail_w, drift_w, shore_w


def make_snow_material(biome):
    mat = bpy.data.materials.new("SnowGround")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.68
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.42

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    noise1 = nt.nodes.new("ShaderNodeTexNoise")
    noise1.inputs["Scale"].default_value = 0.28
    noise1.inputs["Detail"].default_value = 6.0
    noise1.inputs["Roughness"].default_value = 0.56
    nt.links.new(texcoord.outputs["Object"], noise1.inputs["Vector"])

    noise2 = nt.nodes.new("ShaderNodeTexNoise")
    noise2.inputs["Scale"].default_value = 2.4
    noise2.inputs["Detail"].default_value = 4.0
    nt.links.new(texcoord.outputs["Object"], noise2.inputs["Vector"])

    amb = lin_rgb(biome["ambientTint"])
    moon = lin_rgb(biome["moonTint"])
    is_dawn = biome["id"] == 4

    if is_dawn:
        # Crisp cold indigo-blue alpine snow in shadow, catching rose-gold grazing dawn light
        dark_snow = (0.045, 0.072, 0.145, 1.0)
        lit_snow = (0.145, 0.185, 0.285, 1.0)
    else:
        dark_snow = (
            max(0.024, amb[0] * 0.95 + 0.016),
            max(0.044, amb[1] * 1.12 + 0.028),
            max(0.074, amb[2] * 1.25 + 0.052),
            1.0,
        )
        lit_snow = (
            min(0.36, moon[0] * 0.34 + 0.065),
            min(0.44, moon[1] * 0.38 + 0.095),
            min(0.56, moon[2] * 0.44 + 0.145),
            1.0,
        )

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    # Blender 4.x Mix sockets: 6/7 = RGBA A/B (name lookup returns the float sockets)
    mix_col.inputs[6].default_value = dark_snow
    mix_col.inputs[7].default_value = lit_snow
    nt.links.new(noise1.outputs["Fac"], mix_col.inputs["Factor"])

    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Mask"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(vcol.outputs["Color"], sep.inputs["Color"])

    # Packed snow footpath (slightly smoother, warm-silver packed sheen)
    trail_mix = nt.nodes.new("ShaderNodeMix")
    trail_mix.data_type = "RGBA"
    trail_mix.inputs[7].default_value = (
        dark_snow[0] * 1.35 + 0.022,
        dark_snow[1] * 1.32 + 0.024,
        dark_snow[2] * 1.24 + 0.028,
        1.0,
    )
    nt.links.new(sep.outputs["Red"], trail_mix.inputs["Factor"])
    nt.links.new(mix_col.outputs[2], trail_mix.inputs[6])

    # Pillowy snowdrift crests
    drift_mix = nt.nodes.new("ShaderNodeMix")
    drift_mix.data_type = "RGBA"
    drift_mix.inputs[7].default_value = (
        min(0.56, lit_snow[0] * 1.48),
        min(0.64, lit_snow[1] * 1.46),
        min(0.76, lit_snow[2] * 1.42),
        1.0,
    )
    nt.links.new(sep.outputs["Green"], drift_mix.inputs["Factor"])
    nt.links.new(trail_mix.outputs[2], drift_mix.inputs[6])

    # Crisp frost rim along frozen lake shorelines
    shore_mix = nt.nodes.new("ShaderNodeMix")
    shore_mix.data_type = "RGBA"
    shore_mix.inputs[7].default_value = (
        min(0.58, lit_snow[0] * 1.38 + 0.06),
        min(0.68, lit_snow[1] * 1.44 + 0.08),
        min(0.82, lit_snow[2] * 1.52 + 0.10),
        1.0,
    )
    nt.links.new(sep.outputs["Blue"], shore_mix.inputs["Factor"])
    nt.links.new(drift_mix.outputs[2], shore_mix.inputs[6])
    nt.links.new(shore_mix.outputs[2], bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.32
    nt.links.new(noise2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_ice_material(biome, thin: bool):
    mat = bpy.data.materials.new("IceThin" if thin else "IceBlack")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.55
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Roughness"].default_value = 0.62
    nt.links.new(texcoord.outputs["Object"], noise.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 0.72 if thin else 0.42
    nt.links.new(texcoord.outputs["Object"], vor.inputs["Vector"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    if thin:
        mix_col.inputs[6].default_value = (0.045, 0.165, 0.265, 1.0)
        mix_col.inputs[7].default_value = (0.14, 0.34, 0.48, 1.0)
    else:
        mix_col.inputs[6].default_value = (0.025, 0.088, 0.175, 1.0)
        mix_col.inputs[7].default_value = (0.075, 0.21, 0.34, 1.0)
    nt.links.new(noise.outputs["Fac"], mix_col.inputs["Factor"])
    nt.links.new(mix_col.outputs[2], bsdf.inputs["Base Color"])

    # Frosted wind-blown streaks in roughness so ice catches moonlight naturally
    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["From Min"].default_value = 0.2
    map_r.inputs["From Max"].default_value = 0.85
    map_r.inputs["To Min"].default_value = 0.08 if not thin else 0.12
    map_r.inputs["To Max"].default_value = 0.30 if not thin else 0.36
    nt.links.new(noise.outputs["Fac"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.92
        bsdf.inputs["Coat Roughness"].default_value = 0.05

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14 if thin else 0.08
    bump.inputs["Distance"].default_value = 0.12
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_pine_caster_material():
    mat = bpy.data.materials.new("PineCaster")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    # Snowy pine boughs bounce soft blue-spruce GI onto surrounding drifts
    bsdf.inputs["Base Color"].default_value = (0.11, 0.24, 0.26, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.82
    return mat


def make_stone_caster_material():
    mat = bpy.data.materials.new("StoneCaster")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.18, 0.24, 0.34, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.78
    return mat


def make_cabin_caster_material():
    mat = bpy.data.materials.new("CabinCaster")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.36, 0.22, 0.12, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.72
    return mat


def build_terrain(biome, world, snow_mat, trail_pts):
    cols = 160
    rows = 90
    verts = []
    faces = []
    masks = []

    for j in range(rows + 1):
        wy = 540.0 * (1.0 - j / rows)
        for i in range(cols + 1):
            wx = 960.0 * (i / cols)
            z, trail_w, drift_w, shore_w = terrain_height(wx, wy, biome, world, trail_pts)
            verts.append((wx * SCALE, (540.0 - wy) * SCALE, z))
            masks.append((trail_w, drift_w, shore_w, 1.0))

    stride = cols + 1
    for j in range(rows):
        for i in range(cols):
            a = j * stride + i
            b = a + 1
            c = a + stride + 1
            d = a + stride
            faces.append((a, b, c, d))

    mesh = bpy.data.meshes.new("SnowTerrain")
    mesh.from_pydata(verts, [], faces)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))

    col_attr = mesh.color_attributes.new(name="Mask", type="FLOAT_COLOR", domain="CORNER")
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            vi = mesh.loops[loop_idx].vertex_index
            col_attr.data[loop_idx].color = masks[vi]

    obj = bpy.data.objects.new("SnowTerrain", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(snow_mat)
    return obj


def add_ice_sheets(biome):
    if not biome["iceZones"]:
        return
    mat_black = make_ice_material(biome, False)
    mat_thin = make_ice_material(biome, True)
    for idx, iz in enumerate(biome["iceZones"]):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=48,
            radius=1.0,
            depth=0.05,
            location=w2b(iz["x"], iz["y"], -0.18),
        )
        obj = bpy.context.active_object
        obj.name = f"Ice_{idx}"
        obj.scale = (iz["rx"] * SCALE * 1.03, iz["ry"] * SCALE * 1.03, 1.0)
        obj.data.materials.append(mat_thin if iz.get("thin") else mat_black)


def add_pine_casters(biome, world, trail_pts, pine_mat):
    for idx, t in enumerate(biome["trees"]):
        s = t["s"]
        tz, _, _, _ = terrain_height(t["x"], t["y"], biome, world, trail_pts)
        base = w2b(t["x"], t["y"], tz)
        # Keep cones cleanly elevated above ground so zero black polygon footprints occur;
        # slim trunk gives grounded base AO while boughs cast soft directional shadows!
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=8,
            radius=0.28 * s,
            depth=2.0 * s,
            location=(base.x, base.y, base.z + 1.15 * s),
        )
        trunk = bpy.context.active_object
        trunk.name = f"PineTrunk_{idx}"
        trunk.data.materials.append(pine_mat)
        trunk.visible_camera = False

        for tier, (r, h, z_off) in enumerate([
            (1.95 * s, 3.2 * s, 3.25 * s),
            (1.38 * s, 2.8 * s, 5.2 * s),
        ]):
            bpy.ops.mesh.primitive_cone_add(
                vertices=14,
                radius1=r,
                radius2=0.14,
                depth=h,
                location=(base.x, base.y, base.z + z_off),
            )
            c = bpy.context.active_object
            c.name = f"Pine_{idx}_{tier}"
            c.data.materials.append(pine_mat)
            c.visible_camera = False


def add_windbreak_casters(biome, world, trail_pts, stone_mat):
    for idx, wb in enumerate(biome["windbreaks"]):
        tz, _, _, _ = terrain_height(wb["x"], wb["y"], biome, world, trail_pts)
        # Elevated slightly above snow surface so rays never trap inside terrain intersection
        loc = w2b(wb["x"], wb["y"], tz + 1.65)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = f"Windbreak_{idx}"
        obj.scale = (wb["rx"] * SCALE * 0.78, wb["ry"] * SCALE * 0.78, 1.35)
        obj.data.materials.append(stone_mat)
        obj.visible_camera = False


def add_cabin_and_lights(biome, world, cabin_mat):
    sh = world["SHELTER"]
    loc = w2b(sh["x"], sh["y"], 2.8)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    cab = bpy.context.active_object
    cab.name = "CabinCaster"
    cab.scale = (6.0, 4.2, 3.2)
    cab.data.materials.append(cabin_mat)
    cab.visible_camera = False

    # Warm hearth doorway & window bounce lights spilling soft golden GI onto the snow yard
    hc = lin_rgb(biome["hearthColor"])
    for idx, (dx, dy, dz, energy, size) in enumerate([
        (0.0, -4.4, 2.2, 2200.0, 3.8),
        (-2.6, -3.6, 2.4, 850.0, 2.0),
        (2.6, -3.6, 2.4, 850.0, 2.0),
        (0.0, -6.2, 5.8, 720.0, 7.5),
    ]):
        ldata = bpy.data.lights.new(f"Hearth_{idx}", type="AREA")
        ldata.energy = energy
        ldata.color = hc
        ldata.size = size
        lobj = bpy.data.objects.new(f"Hearth_{idx}", ldata)
        lobj.location = (loc.x + dx, loc.y + dy, dz)
        lobj.rotation_euler = (math.radians(34), 0.0, 0.0)
        bpy.context.collection.objects.link(lobj)

    # Soft cool moonbeam clearing around START
    st = world["START"]
    st_data = bpy.data.lights.new("StartGlade", type="POINT")
    st_data.energy = 380.0
    st_data.color = (0.45, 0.72, 1.0) if biome["id"] != 4 else (0.65, 0.78, 1.0)
    st_data.shadow_soft_size = 5.0
    st_obj = bpy.data.objects.new("StartGlade", st_data)
    st_obj.location = w2b(st["x"] + 24, st["y"] - 14, 9.0)
    bpy.context.collection.objects.link(st_obj)

    # Directional moonlight / grazing rose-gold dawn sun with soft 18-degree winter penumbra
    md = biome["moonDir"]
    sun_data = bpy.data.lights.new("MoonKey", type="SUN")
    sun_data.energy = 1.65 if biome["id"] == 4 else 1.85
    sun_data.color = lin_rgb(biome["moonTint"])
    sun_data.angle = math.radians(18.0)
    sun_obj = bpy.data.objects.new("MoonKey", sun_data)
    yaw = math.atan2(-md[1], md[0])
    sun_obj.rotation_euler = (math.radians(60), 0.0, yaw)
    bpy.context.collection.objects.link(sun_obj)

    # Atmospheric aurora / alpine horizon sky wash along upper ridge
    aur_data = bpy.data.lights.new("AuroraWash", type="AREA")
    aur_data.shape = "RECTANGLE"
    aur_data.size = 80.0
    aur_data.size_y = 22.0
    aur_data.energy = 1450.0 if biome["id"] == 4 else 1280.0
    aur_data.color = lin_rgb(biome["aurora"])
    aur_obj = bpy.data.objects.new("AuroraWash", aur_data)
    aur_obj.location = (48.0, 44.0, 24.0)
    aur_obj.rotation_euler = (math.radians(-24), 0.0, 0.0)
    bpy.context.collection.objects.link(aur_obj)


def setup_world_sky(biome):
    world = bpy.data.worlds.new("WinterSky")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    amb = lin_rgb(biome["ambientTint"])
    if biome["id"] == 4:
        # Cool Nordic indigo-blue sky fill keeps dawn shadows snowy blue rather than sandy brown
        bg.inputs["Color"].default_value = (0.08, 0.14, 0.34, 1.0)
        bg.inputs["Strength"].default_value = 1.05
    else:
        bg.inputs["Color"].default_value = (
            max(0.03, amb[0] * 1.65),
            max(0.07, amb[1] * 1.95),
            max(0.14, amb[2] * 2.35),
            1.0,
        )
        bg.inputs["Strength"].default_value = 0.98


def setup_ortho_camera():
    cam_data = bpy.data.cameras.new("OrthoTop")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 96.0
    cam_data.clip_start = 0.1
    cam_data.clip_end = 120.0
    cam_obj = bpy.data.objects.new("OrthoTop", cam_data)
    cam_obj.location = (48.0, 27.0, 40.0)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj


def bake_biome(biome, world_cfg):
    clear_scene()
    scn = setup_cycles(samples=64)
    setup_world_sky(biome)
    setup_ortho_camera()

    trail_pts = precompute_trail_points(world_cfg, steps=120)
    snow_mat = make_snow_material(biome)
    pine_mat = make_pine_caster_material()
    stone_mat = make_stone_caster_material()
    cabin_mat = make_cabin_caster_material()

    build_terrain(biome, world_cfg, snow_mat, trail_pts)
    add_ice_sheets(biome)
    add_pine_casters(biome, world_cfg, trail_pts, pine_mat)
    add_windbreak_casters(biome, world_cfg, trail_pts, stone_mat)
    add_cabin_and_lights(biome, world_cfg, cabin_mat)

    out_png = os.path.join(OUT_DIR, f"biome_{biome['id']}.png")
    scn.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print(f"[Cycles] Baked {out_png} ({biome['name']})")


def load_biome_data():
    if os.path.exists(BIOMES_JSON):
        with open(BIOMES_JSON, "r", encoding="utf-8") as f:
            return json.load(f)
    node_bin = shutil.which("node") or "/usr/local/bin/node"
    script = (
        'global.window={}; require("./src/levels.js"); '
        'console.log(JSON.stringify({WORLD:window.SnowedIn.WORLD,BIOMES:window.SnowedIn.BIOMES}));'
    )
    raw = subprocess.check_output([node_bin, "-e", script], cwd=REPO_ROOT, text=True)
    return json.loads(raw)


def convert_to_webp(png_path: str):
    cwebp = shutil.which("cwebp") or ("/opt/homebrew/bin/cwebp" if os.path.exists("/opt/homebrew/bin/cwebp") else None)
    if not cwebp:
        raise RuntimeError("cwebp not found on PATH; cannot convert lightmaps to .webp")
    webp_path = os.path.splitext(png_path)[0] + ".webp"
    subprocess.check_call([cwebp, "-quiet", "-q", "88", png_path, "-o", webp_path])
    os.remove(png_path)
    print(f"[Cycles] Converted {webp_path}")


def main():
    data = load_biome_data()
    world_cfg = data["WORLD"]
    for biome in data["BIOMES"]:
        bake_biome(biome, world_cfg)
        convert_to_webp(os.path.join(OUT_DIR, f"biome_{biome['id']}.png"))


if __name__ == "__main__":
    main()
