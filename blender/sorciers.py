# Salle de château pleine de sorciers et sorcières, façon film d'animation (personnages stylisés, pas réalistes),
# rendue en bande cylindrique avec profondeur de champ : c'est le décor courbe, flou, autour de la table de jeu.
# Lancement : blender -b -P blender/sorciers.py -- <dossier polyhaven> <sortie.png> [largeur] [échantillons]
import bpy, sys, os, math, random

args = sys.argv[sys.argv.index('--') + 1:]
PH, SORTIE = args[0], args[1]
LARGEUR = int(args[2]) if len(args) > 2 else 3600
ECH = int(args[3]) if len(args) > 3 else 64
random.seed(11)

# bande vue depuis la place du joueur : 210° autour, de 0,55 sous l'horizon à 1,0 au-dessus (tangentes)
U_MIN, U_MAX = math.radians(-105), math.radians(105)
V_MIN, V_MAX = -0.5, 0.75

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = ECH
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 5
sc.render.resolution_x = LARGEUR
sc.render.resolution_y = int(LARGEUR * (V_MAX - V_MIN) / (U_MAX - U_MIN))
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.3
monde = bpy.data.worlds.new('monde'); sc.world = monde
monde.use_nodes = True
monde.node_tree.nodes['Background'].inputs[0].default_value = (0.012, 0.01, 0.012, 1)

# ---------------------------------------------------------------- matériaux
def mat(nom, couleur, rugosite=0.6, emission=None, force=0.0, sss=0.0, metal=0.0):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*couleur, 1)
    b.inputs['Roughness'].default_value = rugosite
    b.inputs['Metallic'].default_value = metal
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.6, 0.3, 0.2)
        b.inputs['Subsurface Scale'].default_value = 0.05
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1)
        b.inputs['Emission Strength'].default_value = force
    return m

def texture(nom, echelle, teinte):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    N = m.node_tree.nodes; L = m.node_tree.links; b = N['Principled BSDF']
    co = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (echelle,) * 3
    L.new(co.outputs['Object'], mp.inputs[0])
    def img(f, couleur):
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(PH, f)); t.projection = 'BOX'; t.projection_blend = 0.2
        if not couleur: t.image.colorspace_settings.name = 'Non-Color'
        L.new(mp.outputs[0], t.inputs[0]); return t
    d = img(f'{nom}_Diffuse_1k.jpg', True)
    mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
    L.new(d.outputs[0], mx.inputs['A']); mx.inputs['B'].default_value = (*teinte, 1); L.new(mx.outputs['Result'], b.inputs['Base Color'])
    n = img(f'{nom}_nor_gl_1k.jpg', False); nm = N.new('ShaderNodeNormalMap'); L.new(n.outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = 0.85
    return m

pierre = texture('castle_wall_slates', 0.5, (0.5, 0.46, 0.43))
dalles = texture('stone_tiles_02', 0.3, (0.35, 0.32, 0.3))
bois = mat('bois', (0.09, 0.045, 0.02), 0.5)
boisClair = mat('bois_clair', (0.25, 0.13, 0.06), 0.55)
or_ = mat('or', (0.8, 0.55, 0.2), 0.3, metal=1)
cire = mat('cire', (0.85, 0.78, 0.65), 0.5, sss=0.3)
flamme = mat('flamme', (1, 0.8, 0.4), 1, (1.0, 0.6, 0.22), 30)

PEAUX = [mat(f'peau{i}', c, 0.5, sss=0.25) for i, c in enumerate([(0.75, 0.52, 0.4), (0.62, 0.42, 0.3), (0.42, 0.27, 0.18), (0.82, 0.62, 0.5), (0.55, 0.36, 0.25)])]
ROBES = [mat(f'robe{i}', c, 0.75) for i, c in enumerate([
    (0.18, 0.05, 0.25), (0.04, 0.06, 0.2), (0.25, 0.03, 0.05), (0.03, 0.14, 0.07), (0.03, 0.03, 0.035), (0.12, 0.08, 0.05), (0.06, 0.12, 0.18)])]
DOUBLURES = [mat(f'doublure{i}', c, 0.45) for i, c in enumerate([(0.55, 0.35, 0.05), (0.5, 0.05, 0.08), (0.1, 0.3, 0.55), (0.4, 0.4, 0.42)])]
POILS = [mat(f'poil{i}', c, 0.7) for i, c in enumerate([(0.85, 0.84, 0.8), (0.6, 0.6, 0.58), (0.35, 0.18, 0.07), (0.6, 0.2, 0.05), (0.08, 0.05, 0.03)])]
noir = mat('noir', (0.01, 0.01, 0.01), 0.2)
orbes = [mat(f'orbe{i}', c, 0.1, c, 8) for i, c in enumerate([(0.3, 0.6, 1.0), (1.0, 0.6, 0.2), (0.5, 1.0, 0.6), (0.8, 0.4, 1.0)])]

def lisse(o, niveaux=2):
    s = o.modifiers.new('lisse', 'SUBSURF'); s.levels = niveaux; s.render_levels = niveaux
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def prim(type_, mat_, **kw):
    getattr(bpy.ops.mesh, f'primitive_{type_}_add')(**kw)
    o = bpy.context.object
    o.data.materials.append(mat_)
    return o

def boite(taille, pos, m):
    o = prim('cube', m, size=1, location=pos); o.scale = taille; return o

# ---------------------------------------------------------------- un sorcier ou une sorcière
def sorcier(x, y, angle, assis=False, z=0.0):
    """angle : direction du regard (radians, 0 = +x). Personnage stylisé, proportions de film d'animation."""
    grp = bpy.data.objects.new('sorcier', None); bpy.context.collection.objects.link(grp)
    def ajoute(o):
        o.parent = grp; return o
    robe = random.choice(ROBES); peau = random.choice(PEAUX); poil = random.choice(POILS)
    homme = random.random() < 0.62
    taille = random.uniform(0.92, 1.08)
    if assis:
        corps_h, base = 0.62, 0.48
    else:
        corps_h, base = 1.25, 0.0
    # robe : évasée, plis légers
    r_bas = 0.34 if not assis else 0.3
    o = ajoute(prim('cone', robe, vertices=24, radius1=r_bas, radius2=0.16, depth=corps_h, location=(0, 0, base + corps_h / 2)))
    lisse(o, 1)
    # épaules et poitrine
    o = ajoute(prim('uv_sphere', robe, radius=0.2, location=(0, 0, base + corps_h - 0.02))); o.scale = (1.1, 0.85, 0.7); lisse(o, 1)
    # cape : une seconde robe un peu plus ample, ouverte devant, doublure de couleur
    cape_h = corps_h + 0.06
    o = ajoute(prim('cone', robe, vertices=32, radius1=r_bas + 0.07, radius2=0.2, depth=cape_h, location=(-0.02, 0, base + cape_h / 2)))
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    for v in o.data.vertices:
        v.select = v.co.x > 0.05 and abs(v.co.y) < 0.25  # ouverte devant
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.delete(type='VERT'); bpy.ops.object.mode_set(mode='OBJECT')
    so = o.modifiers.new('epais', 'SOLIDIFY'); so.thickness = 0.012
    o.data.materials.append(random.choice(DOUBLURES)); so.material_offset = 1
    lisse(o, 1)
    # bras (manches évasées) et mains
    epaule_z = base + corps_h - 0.08
    for cote in (-1, 1):
        devant = 0.35 if assis else random.uniform(0.0, 0.5)
        o = ajoute(prim('cone', robe, vertices=16, radius1=0.12, radius2=0.06, depth=0.5,
                        location=(0.12 + devant * 0.25, cote * 0.21, epaule_z - 0.2), rotation=(cote * 0.25, math.pi - 0.6 - devant, 0)))
        lisse(o, 1)
        ajoute(prim('uv_sphere', peau, radius=0.05, location=(0.2 + devant * 0.45, cote * 0.24, epaule_z - 0.42 + devant * 0.15)))
    # tête : grosse, ronde, nez marqué (style animation)
    tz = base + corps_h + 0.17
    tete = ajoute(prim('uv_sphere', peau, radius=0.14, location=(0, 0, tz))); tete.scale = (1.0, 0.95, 1.1); lisse(tete, 1)
    nez = ajoute(prim('uv_sphere', peau, radius=0.035, location=(0.14, 0, tz - 0.01))); nez.scale = (1.3, 0.9, 1.2)
    for c in (-1, 1):
        ajoute(prim('uv_sphere', noir, radius=0.017, location=(0.12, c * 0.05, tz + 0.03)))
        ajoute(prim('uv_sphere', poil, radius=0.03, location=(0.12, c * 0.055, tz + 0.07))).scale = (0.6, 1.4, 0.35)  # sourcils
        ajoute(prim('uv_sphere', peau, radius=0.03, location=(0, c * 0.14, tz))).scale = (0.6, 0.5, 1)  # oreilles
    # barbe et moustache (surtout les vieux sorciers)
    if homme and random.random() < 0.7:
        long_ = random.uniform(0.2, 0.6)
        # barbe : part du bas du visage, longue et effilée vers la poitrine
        b = ajoute(prim('cone', poil, vertices=16, radius1=0.085, radius2=0.012, depth=long_, location=(0.11, 0, tz - 0.07 - long_ / 2), rotation=(0, 0.22, 0)))
        b.scale = (0.55, 1, 1); lisse(b, 1)
        joues = ajoute(prim('uv_sphere', poil, radius=0.09, location=(0.04, 0, tz - 0.1))); joues.scale = (0.75, 1.1, 0.45); lisse(joues, 1)  # collier de barbe, sous le nez
        m = ajoute(prim('uv_sphere', poil, radius=0.04, location=(0.135, 0, tz - 0.045))); m.scale = (0.45, 1.6, 0.35)
    # cheveux, longs pour certaines sorcières
    ch = ajoute(prim('uv_sphere', poil, radius=0.15, location=(-0.03, 0, tz + 0.03))); ch.scale = (1.0, 1.02, 1.0); lisse(ch, 1)
    if not homme and random.random() < 0.7:
        cl = ajoute(prim('cone', poil, vertices=16, radius1=0.14, radius2=0.18, depth=0.35, location=(-0.06, 0, tz - 0.17))); lisse(cl, 1)
    # chapeau pointu (pointe pliée) ou capuche
    t = random.random()
    if t < 0.55:
        haut = random.uniform(0.45, 0.75)
        ch = ajoute(prim('cone', robe if random.random() < 0.6 else random.choice(ROBES), vertices=24, radius1=0.18, radius2=0.0, depth=haut, location=(-0.01, 0, tz + 0.1 + haut / 2)))
        pli = ch.modifiers.new('pli', 'SIMPLE_DEFORM'); pli.deform_method = 'BEND'; pli.angle = random.uniform(-1.2, 1.2); pli.deform_axis = 'X'
        lisse(ch, 1)
        bord = ajoute(prim('cylinder', ch.data.materials[0], vertices=32, radius=0.29, depth=0.02, location=(-0.01, 0, tz + 0.1)))
        bord.rotation_euler = (random.uniform(-0.08, 0.08), random.uniform(-0.1, 0.1), 0); lisse(bord, 1)
        if random.random() < 0.5:
            ajoute(prim('torus', random.choice(DOUBLURES), major_radius=0.16, minor_radius=0.018, location=(-0.01, 0, tz + 0.13)))
    elif t < 0.75:
        cap = ajoute(prim('uv_sphere', robe, radius=0.2, location=(-0.04, 0, tz + 0.03))); cap.scale = (1.0, 1.0, 1.15); lisse(cap, 1)
    # accessoires
    if not assis and random.random() < 0.35:
        h = 1.7 * taille
        ajoute(prim('cylinder', boisClair, vertices=10, radius=0.022, depth=h, location=(0.25, -0.28, h / 2), rotation=(0.05, 0.05, 0)))
        orb = random.choice(orbes)
        ajoute(prim('uv_sphere', orb, radius=0.06, location=(0.25, -0.28, h + 0.05)))
        bpy.ops.object.light_add(type='POINT', location=(0.25, -0.28, h + 0.05))
        l = bpy.context.object; l.data.energy = 6; l.data.color = orb.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value[:3]; l.parent = grp
    elif random.random() < 0.3:
        ajoute(prim('cylinder', or_, vertices=12, radius=0.04, depth=0.12, location=(0.32, 0.24, epaule_z - 0.32)))
    grp.scale = (taille,) * 3
    grp.rotation_euler = (0, 0, angle)
    grp.location = (x, y, z)

# ---------------------------------------------------------------- la salle
LX, LY, H = 18, 30, 7.5
boite((LX, LY, 0.2), (0, -LY / 2 + 6, -0.1), dalles)
for xm in (-LX / 2, LX / 2):
    boite((0.6, LY, H), (xm, -LY / 2 + 6, H / 2), pierre)
boite((LX, 0.6, H), (0, -LY + 6, H / 2), pierre)
boite((LX, 0.6, H), (0, 6.5, H / 2), pierre)
boite((LX, LY, 0.3), (0, -LY / 2 + 6, H), bois)
for y in range(-23, 6, 3):
    boite((LX, 0.4, 0.55), (0, y, H - 0.45), bois)
# fenêtres hautes, bleu nuit
ciel = mat('ciel', (0.02, 0.03, 0.06), 1, (0.12, 0.17, 0.32), 0.5)
plomb = mat('plomb', (0.02, 0.02, 0.02), 0.4)
for xm in (-LX / 2 + 0.31, LX / 2 - 0.31):
    for y in (-20, -13, -6, 1):
        boite((0.05, 1.5, 3.0), (xm, y, 4.8), ciel)
        for dz in (4.0, 4.8, 5.6):
            boite((0.1, 1.55, 0.06), (xm, y, dz), plomb)
        boite((0.1, 0.06, 3.0), (xm, y, 4.8), plomb)
# tentures : sarcelle et ocre, avec un losange clair (motif à nous)
for i, x in enumerate((-6.5, -2.2, 2.2, 6.5)):
    c = (0.03, 0.22, 0.24) if i % 2 == 0 else (0.45, 0.27, 0.06)
    boite((2.0, 0.05, 3.6), (x, -LY + 6.4, 4.6), mat(f'tenture{i}', c, 0.9))
    o = prim('cube', mat(f'motif{i}', (0.75, 0.68, 0.5), 0.8), size=1, location=(x, -LY + 6.45, 5.0), rotation=(0, math.pi / 4, 0)); o.scale = (0.7, 0.03, 0.7)

def bougie(x, y, z, h=0.25):
    prim('cylinder', cire, radius=0.04, depth=h, location=(x, y, z))
    f = prim('uv_sphere', flamme, radius=0.035, location=(x, y, z + h / 2 + 0.05)); f.scale = (0.7, 0.7, 1.7)

# tables rondes de taverne : on y joue aux cartes, aux dés, on discute
def lanterne(x, y, z):
    prim('cylinder', plomb, vertices=8, radius=0.012, depth=H - z, location=(x, y, (H + z) / 2))
    prim('cylinder', or_, vertices=6, radius=0.16, depth=0.32, location=(x, y, z))
    prim('uv_sphere', flamme, radius=0.09, location=(x, y, z))
    bpy.ops.object.light_add(type='POINT', location=(x, y, z - 0.3))
    l = bpy.context.object.data; l.energy = 260; l.color = (1.0, 0.68, 0.38); l.shadow_soft_size = 0.5

tables = [(-5.5, -6.5), (0.5, -8.0), (5.8, -6.0), (-3.0, -12.5), (3.5, -13.0), (-6.5, -17.5), (0.0, -18.0), (6.0, -18.5), (-7.0, -1.5), (7.2, -1.0)]
for (tx, ty) in tables:
    prim('cylinder', bois, vertices=32, radius=0.95, depth=0.08, location=(tx, ty, 0.78))
    prim('cylinder', bois, vertices=12, radius=0.12, depth=0.76, location=(tx, ty, 0.38))
    n = random.randint(3, 5)
    a0 = random.uniform(0, 6.28)
    for k in range(n):
        a = a0 + k * 2 * math.pi / n + random.uniform(-0.25, 0.25)
        sx, sy = tx + 1.35 * math.cos(a), ty + 1.35 * math.sin(a)
        prim('cylinder', boisClair, vertices=12, radius=0.22, depth=0.46, location=(sx, sy, 0.23))  # tabouret
        sorcier(sx, sy, a + math.pi, assis=True)
    bougie(tx + 0.1, ty, 0.95, 0.3)
    for k in range(3):
        prim('cylinder', or_, vertices=12, radius=0.045, depth=0.13, location=(tx + random.uniform(-0.6, 0.6), ty + random.uniform(-0.6, 0.6), 0.89))
    lanterne(tx, ty, random.uniform(3.2, 4.2))

# groupes debout autour de la table du joueur, qui regardent la partie ou discutent
CX, CY = 0.0, 0.0
for i in range(14):
    a = random.uniform(-math.pi * 0.62, math.pi * 0.62) - math.pi / 2  # surtout devant et sur les côtés
    rayon = random.uniform(2.2, 4.2)
    x, y = CX + rayon * math.cos(a), CY + rayon * math.sin(a)
    regard = math.atan2(CY - y, CX - x) + random.uniform(-0.6, 0.6)
    sorcier(x, y, regard)

# torches aux murs et lumière chaude d'ensemble
for xm, sens in ((-LX / 2 + 0.45, 1), (LX / 2 - 0.45, -1)):
    for y in (-22, -16.5, -9.5, -2.5):
        prim('cone', plomb, vertices=8, radius1=0.03, radius2=0.09, depth=0.5, location=(xm, y, 2.6), rotation=(0, sens * 0.35, 0))
        f = prim('uv_sphere', flamme, radius=0.11, location=(xm + sens * 0.1, y, 2.95)); f.scale = (0.8, 0.8, 1.6)
        bpy.ops.object.light_add(type='POINT', location=(xm + sens * 0.4, y, 3.0))
        l = bpy.context.object.data; l.energy = 350; l.color = (1.0, 0.6, 0.3); l.shadow_soft_size = 0.4
for (x, y, z, e) in [(0, -12, 7, 1500), (0, -3, 3.5, 500), (-3, 0, 2.5, 200), (3, 0, 2.5, 200)]:
    bpy.ops.object.light_add(type='POINT', location=(x, y, z)); l = bpy.context.object.data; l.energy = e; l.color = (1.0, 0.7, 0.42); l.shadow_soft_size = 1.2
# lumière de contre-jour pour détacher les silhouettes
bpy.ops.object.light_add(type='AREA', location=(0, -26, 6), rotation=(math.radians(-75), 0, 0))
l = bpy.context.object.data; l.energy = 1500; l.size = 10; l.color = (0.7, 0.8, 1.0)

# ---------------------------------------------------------------- caméra cylindrique, place du joueur, profondeur de champ
bpy.ops.object.camera_add(location=(0, 1.0, 1.3), rotation=(math.pi / 2, 0, math.pi))  # regarde vers -y
cam = bpy.context.object
cam.data.type = 'PANO'
cam.data.panorama_type = 'CENTRAL_CYLINDRICAL'
cam.data.central_cylindrical_range_u_min = U_MIN
cam.data.central_cylindrical_range_u_max = U_MAX
cam.data.central_cylindrical_range_v_min = V_MIN
cam.data.central_cylindrical_range_v_max = V_MAX
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = 3.2
cam.data.dof.aperture_fstop = 2.0
sc.camera = cam
sc.render.image_settings.file_format = 'PNG'
sc.render.filepath = SORTIE
bpy.ops.render.render(write_still=True)
print('SORCIERS OK', SORTIE, sc.render.resolution_x, sc.render.resolution_y)
