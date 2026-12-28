"""Şehirlerarası otobüs modelini kodla kurar ve GLB olarak yazar (kendi üretimimiz, marka/logo yok).

Çalıştırma (Blender'ın Python modülü bpy ile, Blender arayüzü gerekmez):
    python otobus.py <cikti.glb> [onizleme.png] [sol]   (sol: önizleme sol yandan)
Eksen: Blender'da burun +X, üst +Z, kapılar sağ yanda (-Y). glTF'e Y-yukarı yazılır:
burun +X, üst +Y, kapılar +Z. Yer y=0. Ölçü 48 x 14 x 12 birim (boy x yükseklik x en), 1 birim = 1.
Malzemeler: govde (firma rengi), cam, teker, jant, far, stop, metal, koyu (siyah süs ve çerçeveler).
"""
import math
import sys

import bpy  # bmesh ve mathutils bpy'den sonra yüklenir
import bmesh
from mathutils import Vector

BOY, EN, YUK = 48.0, 12.0, 14.0
A, E = BOY / 2, EN / 2  # yarım boy, yarım en
TABAN = 1.0  # gövde altının yerden yüksekliği
TEKER_R, TEKER_G = 2.05, 1.5
DINGILLER = (14.0, -7.4, -12.9)  # ön dingil, arka tahrik ve arka yardımcı dingil
YARIM_KAPI = -1  # kapılar sağ yanda: Blender -Y (glTF +Z)

# ---------------------------------------------------------------- sahne
bpy.ops.wm.read_factory_settings(use_empty=True)
sahne = bpy.context.scene


def malzeme(ad, renk, metal=0.0, puruz=0.5, isik=None, alfa=1.0):
    m = bpy.data.materials.new(ad)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*renk, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = puruz
    if isik:
        b.inputs["Emission Color"].default_value = (*isik, 1)
        b.inputs["Emission Strength"].default_value = 1.0
    if alfa < 1:
        b.inputs["Alpha"].default_value = alfa
    return m


M = {
    "govde": malzeme("govde", (0.85, 0.86, 0.88), 0.3, 0.35),
    "cam": malzeme("cam", (0.03, 0.06, 0.09), 0.6, 0.08),
    "teker": malzeme("teker", (0.03, 0.03, 0.035), 0.0, 0.85),
    "jant": malzeme("jant", (0.75, 0.76, 0.78), 1.0, 0.25),
    "far": malzeme("far", (0.95, 0.95, 0.9), 0.2, 0.15, isik=(0.0, 0.0, 0.0)),
    "stop": malzeme("stop", (0.55, 0.03, 0.03), 0.1, 0.2, isik=(0.0, 0.0, 0.0)),
    "metal": malzeme("metal", (0.55, 0.57, 0.6), 0.9, 0.35),
    "koyu": malzeme("koyu", (0.02, 0.02, 0.025), 0.1, 0.5),
}


def nesne(ad, bm, mat):
    me = bpy.data.meshes.new(ad)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(ad, me)
    sahne.collection.objects.link(o)
    me.materials.append(M[mat])
    return o


def uygula(o):
    bpy.context.view_layer.objects.active = o
    for mod in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def pahla(o, gen, seg=3, aci=0.6):
    m = o.modifiers.new("pah", "BEVEL")
    m.width, m.segments, m.limit_method, m.angle_limit = gen, seg, "ANGLE", aci
    m.harden_normals = False
    uygula(o)


def yumusat(o, aci=0.7):
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=aci)


def kutu(ad, mat, merkez, olcu, pah=0.0, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * olcu[0] + merkez[0], v.co.y * olcu[1] + merkez[1], v.co.z * olcu[2] + merkez[2]))
    o = nesne(ad, bm, mat)
    if pah:
        pahla(o, pah, seg)
    return o


def levha(ad, mat, koseler, kalinlik=0.06):
    """Dört köşeli ince levha (cam, çerçeve). Köşeler saat yönünün tersine, dış yüz dışa bakar."""
    bm = bmesh.new()
    vs = [bm.verts.new(c) for c in koseler]
    f = bm.faces.new(vs)
    bm.normal_update()
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    n = f.normal.copy()
    for v in [g for g in ex["geom"] if isinstance(g, bmesh.types.BMVert)]:
        v.co -= n * kalinlik
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return nesne(ad, bm, mat)


def yan_levha(ad, mat, x0, x1, z0, z1, y, kal=0.06):
    """Gövde yanına yapışık dikdörtgen; y>0 sol yan, y<0 sağ yan."""
    if y > 0:
        k = [(x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0)]
    else:
        k = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    return levha(ad, mat, k, kal)


def x_levha(ad, mat, x, y0, y1, z0, z1, kal=0.06):
    """Ön (x>0) ya da arka (x<0) yüze yapışık dikdörtgen."""
    if x > 0:
        k = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
    else:
        k = [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)]
    return levha(ad, mat, k, kal)


def silindir(ad, mat, merkez, r, derinlik, seg=24, pah=0.0):
    """Ekseni Y olan silindir (teker, jant, kemer kesici)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=derinlik)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(math.pi / 2, 3, "X"))
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(merkez))
    o = nesne(ad, bm, mat)
    if pah:
        pahla(o, pah, 2, 0.5)
    return o


# ---------------------------------------------------------------- gövde
# Yan kesit (X ileri, Z yukarı): düz taban, dik burun alt kısmı, eğik büyük ön cam, kavisli tavan, dik arka.
ON_CAM_ALT = (A - 0.05, 5.6)
ON_CAM_UST = (A - 2.3, YUK - 0.6)
kesit = [
    (-A, TABAN), (A - 0.3, TABAN), (A, TABAN + 0.6), ON_CAM_ALT,
    ON_CAM_UST, (A - 3.6, YUK), (-A + 1.2, YUK), (-A, YUK - 1.0),
]
bm = bmesh.new()
alt = [bm.verts.new((x, -E, z)) for x, z in kesit]
ust = [bm.verts.new((x, E, z)) for x, z in kesit]
bm.faces.new(list(reversed(alt)))
bm.faces.new(ust)
n = len(kesit)
for i in range(n):
    j = (i + 1) % n
    bm.faces.new([alt[i], alt[j], ust[j], ust[i]])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
govde = nesne("govde", bm, "govde")
pahla(govde, 0.95, 4, 0.35)

# Teker kemerleri: iki yandan içeri 2.3 birim oyulur; oyuk yüzleri koyu boyanır.
kesiciler = []
for x in DINGILLER:
    for s in (-1, 1):
        k = silindir("kesici", "koyu", (x, s * (E - 1.0), TEKER_R), TEKER_R + 0.5, 2.6, 28)
        kesiciler.append(k)
for k in kesiciler:
    b = govde.modifiers.new("kemer", "BOOLEAN")
    b.operation, b.object, b.solver = "DIFFERENCE", k, "EXACT"
    b.material_mode = "TRANSFER"
    uygula(govde)
for k in kesiciler:
    bpy.data.objects.remove(k)
yumusat(govde, 0.6)

# Tampon ve etek (koyu, gövdeden az taşar)
kutu("on_tampon", "koyu", (A - 0.1, 0, TABAN + 0.8), (0.7, EN - 0.6, 1.6), 0.25)
kutu("arka_tampon", "koyu", (-A + 0.1, 0, TABAN + 0.8), (0.7, EN - 0.6, 1.6), 0.25)
for s in (-1, 1):
    kutu("etek", "koyu", (0, s * (E - 0.05), TABAN + 0.35), (BOY - 2.4, 0.2, 0.7))

# ---------------------------------------------------------------- camlar
CAM_ALT, CAM_UST = 8.7, 12.9
for s in (-1, 1):
    y = s * (E + 0.02)
    x_bas = 15.6 if s < 0 else A - 5.0  # sağda ön kapının arkasından başlar
    yan_levha("cam_cerceve", "koyu", -A + 1.3, x_bas + 0.3, CAM_ALT - 0.25, CAM_UST + 0.25, s * (E + 0.01))
    yan_levha("yan_cam", "cam", -A + 1.5, x_bas, CAM_ALT, CAM_UST, s * (E + 0.04))
    # İnce dikmeler (koyu)
    x = x_bas - 6.2
    while x > -A + 3:
        if not (s < 0 and -3.4 < x < 0.6):
            yan_levha("dikme", "koyu", x - 0.18, x + 0.18, CAM_ALT, CAM_UST, s * (E + 0.07))
        x -= 6.2
    # Sürücü/ön yolcu yan camı (ön kapının üstünden ön cama kadar)
    if s > 0:
        pass

# Ön cam: eğik yüze yapışık, çevresi koyu çerçeve, üstte güzergâh tabelası bandı
ax, az = ON_CAM_ALT
ux, uz = ON_CAM_UST
d = Vector((ux - ax, 0, uz - az)).normalized()
nrm = Vector((d.z, 0, -d.x))  # dışa bakan normal
def on_levha(ad, mat, t0, t1, yarim, cik):
    p0 = Vector((ax, 0, az)) + d * t0 + nrm * cik
    p1 = Vector((ax, 0, az)) + d * t1 + nrm * cik
    k = [(p0.x, -yarim, p0.z), (p0.x, yarim, p0.z), (p1.x, yarim, p1.z), (p1.x, -yarim, p1.z)]
    return levha(ad, mat, k, 0.05)
uzun = (Vector(ON_CAM_UST) - Vector(ON_CAM_ALT)).length
on_levha("on_cerceve", "koyu", 0.15, uzun - 0.15, E - 0.75, 0.02)
on_levha("on_cam", "cam", 0.35, uzun - 1.25, E - 0.95, 0.05)
on_levha("tabela", "koyu", uzun - 1.15, uzun - 0.35, E - 2.2, 0.06)

# Arka cam ve motor kapağı ızgarası
x_levha("arka_cam", "cam", -A - 0.02, -E + 1.6, E - 1.6, YUK - 3.3, YUK - 1.4)
x_levha("motor_kapagi", "koyu", -A - 0.02, -E + 2.6, E - 2.6, 4.2, 8.4)
for i in range(6):
    z = 4.6 + i * 0.62
    x_levha("izgara", "metal", -A - 0.05, -E + 2.9, E - 2.9, z, z + 0.25)

# ---------------------------------------------------------------- kapılar (sağ yan, -Y)
y = -(E + 0.09)
for x0, x1, z0 in ((16.4, 21.6, TABAN + 0.9), (-3.2, 0.4, TABAN + 0.9)):
    yan_levha("kapi_cerceve", "koyu", x0 - 0.25, x1 + 0.25, z0 - 0.1, CAM_UST + 0.25, y + 0.02)
    yan_levha("kapi_cam", "cam", x0, x1, z0, CAM_UST, y)
    xm = (x0 + x1) / 2
    yan_levha("kapi_ara", "koyu", xm - 0.12, xm + 0.12, z0, CAM_UST, y - 0.03)
    yan_levha("kapi_kol", "metal", xm - 0.7, xm - 0.25, 6.0, 6.3, y - 0.05)
# Sol yanda sürücü yan camı
yan_levha("surucu_cam", "cam", A - 4.6, A - 2.6, 7.2, CAM_UST, E + 0.04)
yan_levha("surucu_cerceve", "koyu", A - 4.8, A - 2.4, 7.0, CAM_UST + 0.25, E + 0.01)

# Bagaj kapakları (her iki yanda ince koyu derzler)
for s in (-1, 1):
    for x in (-5.6 if s > 0 else -4.0, 1.2, 7.6, 12.0 - 0.6):
        if s < 0 and x == -4.0:
            continue
        yan_levha("bagaj_derz", "koyu", x - 0.06, x + 0.06, TABAN + 1.2, 6.6, s * (E + 0.03), 0.03)
    yan_levha("bagaj_ust", "koyu", -5.6 if s > 0 else 0.4, 11.4, 6.6, 6.72, s * (E + 0.03), 0.03)

# ---------------------------------------------------------------- ışıklar
for s in (-1, 1):
    # Ön far grubu: koyu yuva içinde üç far ve sinyal
    x_levha("far_yuva", "koyu", A + 0.02, s * 2.8 if s > 0 else -5.2, 5.2 if s > 0 else -2.8, 3.0, 4.7)
    for i in range(3):
        yc = s * (3.25 + i * 0.7)
        kutu("far", "far", (A + 0.1, yc, 3.95), (0.14, 0.6, 1.1), 0.12, 1)
    kutu("sinyal", "stop", (A + 0.08, s * 4.6, 3.25), (0.1, 1.4, 0.25))
    # Arka stop grubu: dikey şerit
    kutu("stop", "stop", (-A - 0.1, s * (E - 1.05), 6.8), (0.14, 0.9, 5.2), 0.12, 1)
    kutu("stop_ust", "stop", (-A - 0.1, s * (E - 1.05), YUK - 1.2), (0.14, 0.9, 0.5), 0.1, 1)
# Ön ızgara
x_levha("on_izgara", "koyu", A + 0.02, -2.4, 2.4, 2.6, 4.9)

# ---------------------------------------------------------------- tavan
kutu("klima", "metal", (-4.0, 0, YUK + 0.45), (14.0, EN - 4.2, 1.1), 0.4, 3)
kutu("tavan_kapak", "metal", (12.0, 0, YUK + 0.12), (2.6, 2.6, 0.3), 0.1, 1)
kutu("tavan_kapak", "metal", (-17.0, 0, YUK + 0.12), (2.6, 2.6, 0.3), 0.1, 1)

# ---------------------------------------------------------------- aynalar (kulak tipi, öne sarkık)
for s in (-1, 1):
    cu = bpy.data.curves.new("kol", "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = "3D", 0.16, 1, 6
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(1)
    p0, p1 = sp.bezier_points
    p0.co = (A - 2.4, s * (E - 0.6), YUK - 0.9)
    p0.handle_left = p0.co + Vector((-0.5, 0, 0))
    p0.handle_right = p0.co + Vector((1.8, s * 0.6, 0.3))
    p1.co = (A + 1.6, s * (E + 0.5), YUK - 2.3)
    p1.handle_left = p1.co + Vector((-0.2, 0, 1.4))
    p1.handle_right = p1.co + Vector((0.2, 0, -1.0))
    o = bpy.data.objects.new("ayna_kolu", cu)
    sahne.collection.objects.link(o)
    o.data.materials.append(M["koyu"])
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o.select_set(False)
    yumusat(o, 1.2)
    ay = kutu("ayna", "govde", (A + 1.75, s * (E + 0.55), YUK - 3.7), (0.55, 1.0, 2.6), 0.22, 2)
    yumusat(ay, 0.9)
    x_levha("ayna_cam", "cam", A + 1.47, min(s * (E + 0.15), s * (E + 0.95)), max(s * (E + 0.15), s * (E + 0.95)), YUK - 4.8, YUK - 2.6, 0.04)

# ---------------------------------------------------------------- tekerler
for x in DINGILLER:
    for s in (-1, 1):
        yc = s * (E - 0.95)
        t = silindir("teker", "teker", (x, yc, TEKER_R), TEKER_R, TEKER_G, 28, 0.35)
        yumusat(t, 0.9)
        silindir("jant", "jant", (x, yc + s * (TEKER_G / 2 - 0.02), TEKER_R), 1.25, 0.12, 20)
        silindir("gobek", "metal", (x, yc + s * (TEKER_G / 2 + 0.06), TEKER_R), 0.45, 0.2, 12)
        # Jant delikleri: koyu küçük daireler
        for i in range(8):
            a = i * math.pi / 4
            silindir("jant_delik", "koyu", (x + math.cos(a) * 0.85, yc + s * (TEKER_G / 2 + 0.03), TEKER_R + math.sin(a) * 0.85), 0.2, 0.08, 8)

# ---------------------------------------------------------------- birleştir ve yaz
# Aynı malzemeli parçaları tek nesnede topla (az çizim çağrısı)
gruplar = {}
for o in list(sahne.objects):
    if o.type == "MESH":
        gruplar.setdefault(o.data.materials[0].name, []).append(o)
for ad, liste in gruplar.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in liste:
        o.select_set(True)
    bpy.context.view_layer.objects.active = liste[0]
    if len(liste) > 1:
        bpy.ops.object.join()
    liste[0].name = "parca_" + ad
    liste[0].data.name = "parca_" + ad

kutu_min = Vector((1e9,) * 3); kutu_max = Vector((-1e9,) * 3)
for o in sahne.objects:
    for v in o.data.vertices:
        w = o.matrix_world @ v.co
        kutu_min = Vector(map(min, kutu_min, w)); kutu_max = Vector(map(max, kutu_max, w))
print("SINIR", tuple(round(c, 2) for c in kutu_min), tuple(round(c, 2) for c in kutu_max))
print("UCGEN", sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in sahne.objects))

cikti = sys.argv[1] if len(sys.argv) > 1 else "otobus.glb"
bpy.ops.export_scene.gltf(filepath=cikti, export_format="GLB", export_yup=True, export_apply=True,
                          export_texcoords=False, export_cameras=False, export_lights=False)

# ---------------------------------------------------------------- önizleme (isteğe bağlı)
if len(sys.argv) > 2:
    M["far"].node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1, 0.95, 0.8, 1)
    M["stop"].node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.9, 0.05, 0.05, 1)
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0))
    zemin = bpy.context.active_object
    zemin.data.materials.append(malzeme("zemin", (0.35, 0.36, 0.37), 0, 0.9))
    M["govde"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.75, 0.08, 0.08, 1)
    kam = bpy.data.objects.new("kamera", bpy.data.cameras.new("kamera"))
    sahne.collection.objects.link(kam)
    kam.location = (62, 58, 18) if "sol" in sys.argv[3:] else (62, -58, 26)
    kam.data.lens = 50
    yon = Vector((0, 0, 6)) - kam.location
    kam.rotation_euler = yon.to_track_quat("-Z", "Y").to_euler()
    sahne.camera = kam
    gunes = bpy.data.objects.new("gunes", bpy.data.lights.new("gunes", "SUN"))
    gunes.data.energy = 4
    gunes.rotation_euler = (math.radians(40), math.radians(15), math.radians(30))
    sahne.collection.objects.link(gunes)
    dunya = bpy.data.worlds.new("dunya"); sahne.world = dunya
    dunya.use_nodes = True
    dunya.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.7, 0.85, 1)
    dunya.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
    sahne.render.engine = "CYCLES"
    sahne.cycles.samples = 48
    sahne.cycles.device = "CPU"
    sahne.render.threads_mode = "FIXED"; sahne.render.threads = 2
    sahne.render.resolution_x, sahne.render.resolution_y = 1200, 600
    sahne.render.filepath = sys.argv[2]
    bpy.ops.render.render(write_still=True)
