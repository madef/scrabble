# Grande salle de château, le soir : sert d'arrière-plan (très flou) et d'éclairage à la partie.
# Rendu en panorama équirectangulaire depuis la place du joueur, enregistré en HDR.
# Lancement : blender -b -P blender/salle.py -- <dossier polyhaven> <sortie.hdr> [largeur] [échantillons]
import bpy, sys, os, math, random

args = sys.argv[sys.argv.index('--') + 1:]
PH = args[0]
SORTIE = args[1]
LARGEUR = int(args[2]) if len(args) > 2 else 2048
ECH = int(args[3]) if len(args) > 3 else 96
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = ECH
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.render.resolution_x = LARGEUR
sc.render.resolution_y = LARGEUR // 2
sc.view_settings.view_transform = 'Standard'
monde = bpy.data.worlds.new('monde'); sc.world = monde
monde.use_nodes = True
monde.node_tree.nodes['Background'].inputs[0].default_value = (0.01, 0.012, 0.02, 1)
monde.node_tree.nodes['Background'].inputs[1].default_value = 0.2

def texture(nom, echelle=1.0, teinte=None):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    N = m.node_tree.nodes; L = m.node_tree.links
    b = N['Principled BSDF']
    coord = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (echelle, echelle, echelle)
    L.new(coord.outputs['Object'], mp.inputs[0])
    def img(fichier, couleur):
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(PH, fichier))
        t.projection = 'BOX'; t.projection_blend = 0.2
        if not couleur: t.image.colorspace_settings.name = 'Non-Color'
        L.new(mp.outputs[0], t.inputs[0]); return t
    d = img(f'{nom}_Diffuse_1k.jpg', True)
    if teinte:
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
        L.new(d.outputs[0], mx.inputs['A']); mx.inputs['B'].default_value = (*teinte, 1)
        L.new(mx.outputs['Result'], b.inputs['Base Color'])
    else:
        L.new(d.outputs[0], b.inputs['Base Color'])
    r = img(f'{nom}_Rough_1k.jpg', False); L.new(r.outputs[0], b.inputs['Roughness'])
    n = img(f'{nom}_nor_gl_1k.jpg', False); nm = N.new('ShaderNodeNormalMap')
    L.new(n.outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], b.inputs['Normal'])
    return m

def uni(nom, couleur, rugosite=0.7, emission=None, force=0.0):
    m = bpy.data.materials.new(nom); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*couleur, 1)
    b.inputs['Roughness'].default_value = rugosite
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1)
        b.inputs['Emission Strength'].default_value = force
    return m

def boite(nom, taille, pos, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos, rotation=rot)
    o = bpy.context.object; o.name = nom; o.scale = taille
    o.data.materials.append(mat); return o

pierre = texture('castle_wall_slates', 0.6, (0.55, 0.52, 0.5))
dalles = texture('stone_tiles_02', 0.35, (0.45, 0.42, 0.4))
boisSombre = uni('bois_sombre', (0.05, 0.025, 0.012), 0.5)
boisTable = uni('bois_table', (0.09, 0.045, 0.02), 0.45)

# ---------------------------------------------------------------- la salle (x : largeur, y : longueur, z : hauteur)
LX, LY, H = 16, 34, 13
boite('sol', (LX, LY, 0.2), (0, 0, -0.1), dalles)
boite('mur_g', (0.6, LY, H), (-LX / 2, 0, H / 2), pierre)
boite('mur_d', (0.6, LY, H), (LX / 2, 0, H / 2), pierre)
boite('mur_fond', (LX, 0.6, H), (0, -LY / 2, H / 2), pierre)
boite('mur_entree', (LX, 0.6, H), (0, LY / 2, H / 2), pierre)
# plafond voûté sombre et poutres
boite('plafond', (LX, LY, 0.3), (0, 0, H), boisSombre)
for y in range(-16, 17, 3):
    boite(f'poutre{y}', (LX, 0.35, 0.5), (0, y, H - 0.4), boisSombre)

# hautes fenêtres en ogive (ciel du soir, bleu profond) sur les murs longs
ciel = uni('ciel', (0.02, 0.03, 0.06), 1.0, (0.22, 0.3, 0.5), 0.9)
plomb = uni('plomb', (0.02, 0.02, 0.02), 0.4)
for cote in (-1, 1):
    for y in range(-13, 14, 5):
        x = cote * (LX / 2 - 0.28)
        boite('vitre', (0.05, 1.6, 5.0), (x, y, 6.5), ciel)
        bpy.ops.mesh.primitive_cylinder_add(radius=0.8, depth=0.05, location=(x, y, 9.0), rotation=(0, math.pi / 2, 0))
        o = bpy.context.object; o.data.materials.append(ciel)
        for dz in (4.6, 6.0, 7.4):
            boite('meneau', (0.08, 1.7, 0.06), (x - cote * 0.03, y, dz), plomb)
        boite('meneau_v', (0.08, 0.06, 5.0), (x - cote * 0.03, y, 6.5), plomb)

# bannières (couleurs profondes, sans emblème) au mur du fond et sur les côtés
for i, coul in enumerate([(0.35, 0.02, 0.02), (0.02, 0.18, 0.06), (0.03, 0.05, 0.3), (0.45, 0.32, 0.03)]):
    x = -5.4 + i * 3.6
    boite(f'banniere{i}', (1.6, 0.04, 4.2), (x, -LY / 2 + 0.4, 7.5), uni(f'tissu{i}', coul, 0.9))
    boite(f'frange{i}', (1.6, 0.05, 0.12), (x, -LY / 2 + 0.42, 5.35), uni(f'or{i}', (0.5, 0.36, 0.08), 0.35))

# grande cheminée au fond : lueur orangée
boite('manteau', (4.2, 1.2, 0.5), (0, -LY / 2 + 0.8, 3.3), pierre)
boite('foyer', (3.0, 0.6, 2.6), (0, -LY / 2 + 0.5, 1.3), uni('braises', (0.1, 0.03, 0.01), 1, (1.0, 0.35, 0.08), 12))

# ---------------------------------------------------------------- longues tables, bancs et convives
peaux = [(0.62, 0.43, 0.33), (0.47, 0.31, 0.22), (0.3, 0.19, 0.13), (0.72, 0.55, 0.45), (0.55, 0.38, 0.27)]
cheveux = [(0.03, 0.02, 0.01), (0.2, 0.1, 0.04), (0.45, 0.28, 0.1), (0.08, 0.05, 0.03), (0.5, 0.45, 0.4)]
robes = [uni('robe_noire', (0.012, 0.012, 0.015), 0.8), uni('robe_grise', (0.05, 0.05, 0.055), 0.8)]
echarpes = [uni(f'echarpe{i}', c, 0.8) for i, c in enumerate([(0.3, 0.02, 0.02), (0.02, 0.15, 0.05), (0.03, 0.04, 0.25), (0.4, 0.3, 0.02)])]
mats_peau = [uni(f'peau{i}', c, 0.55) for i, c in enumerate(peaux)]
mats_cheveux = [uni(f'cheveux{i}', c, 0.6) for i, c in enumerate(cheveux)]

def convive(x, y, z_assise, regarde, debout=False):
    """Silhouette en robe : corps conique, épaules, tête, cheveux ou capuche, écharpe colorée."""
    hauteur = 1.0 if not debout else 1.45
    base = z_assise
    bpy.ops.mesh.primitive_cone_add(radius1=0.32 if debout else 0.36, radius2=0.2, depth=hauteur, location=(x, y, base + hauteur / 2))
    corps = bpy.context.object; corps.data.materials.append(random.choice(robes))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.22, location=(x, y, base + hauteur - 0.02))
    ep = bpy.context.object; ep.scale = (1.15, 0.8, 0.45); ep.data.materials.append(corps.data.materials[0])
    bpy.ops.mesh.primitive_torus_add(major_radius=0.13, minor_radius=0.05, location=(x, y, base + hauteur + 0.05))
    bpy.context.object.data.materials.append(random.choice(echarpes))
    tz = base + hauteur + 0.25
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.115, location=(x, y, tz))
    t = bpy.context.object; t.scale = (0.9, 1.0, 1.15); t.data.materials.append(random.choice(mats_peau))
    if random.random() < 0.2:  # capuche
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.16, location=(x - 0.03 * math.cos(regarde), y - 0.03 * math.sin(regarde), tz + 0.03))
        bpy.context.object.data.materials.append(corps.data.materials[0])
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.125, location=(x - 0.02 * math.cos(regarde), y - 0.02 * math.sin(regarde), tz + 0.045))
        c = bpy.context.object; c.scale = (1.0, 1.0, 0.9 + random.random() * 0.5); c.data.materials.append(random.choice(mats_cheveux))
    # un bras posé sur la table, vers le centre
    if not debout:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.06, depth=0.5, location=(x + 0.22 * math.cos(regarde), y + 0.22 * math.sin(regarde), base + 0.55),
                                            rotation=(0, math.pi / 2.6, regarde))
        bpy.context.object.data.materials.append(corps.data.materials[0])

flammes = uni('flamme', (1, 0.8, 0.4), 1, (1.0, 0.62, 0.25), 25)
cire = uni('cire', (0.85, 0.8, 0.7), 0.6)

def bougie(x, y, z, h=0.25):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.035, depth=h, location=(x, y, z))
    bpy.context.object.data.materials.append(cire)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.03, location=(x, y, z + h / 2 + 0.04))
    f = bpy.context.object; f.scale = (0.7, 0.7, 1.6); f.data.materials.append(flammes)

for xt in (-4.6, 4.6):
    boite('longue_table', (1.3, 26, 0.08), (xt, -2, 0.78), boisTable)
    for dx in (-0.55, 0.55):
        boite('pied', (0.1, 25, 0.74), (xt + dx, -2, 0.37), boisSombre)
    for cote in (-1, 1):
        boite('banc', (0.4, 26, 0.06), (xt + cote * 1.05, -2, 0.46), boisSombre)
        y = -14.0
        while y < 10:
            y += 0.7 + random.random() * 0.5
            if random.random() < 0.85:
                convive(xt + cote * 1.05, y, 0.5, math.pi if cote > 0 else 0)
    for y in range(-14, 11, 2):
        bougie(xt + random.uniform(-0.3, 0.3), y + random.random(), 0.95)
        # vaisselle : gobelets dorés
        bpy.ops.mesh.primitive_cylinder_add(radius=0.04, depth=0.14, location=(xt + random.uniform(-0.4, 0.4), y + 0.5, 0.89))
        bpy.context.object.data.materials.append(uni('dore', (0.6, 0.42, 0.12), 0.3))

# table d'honneur au fond, en travers
boite('table_honneur', (9, 1.3, 0.08), (0, -14.5, 1.1), boisTable)
for i in range(9):
    convive(-4 + i, -15.3, 0.8, math.pi / 2)

# du monde autour de notre table : un cercle de curieux debout qui regardent la partie (grandes taches floues)
CX, CY = 0, 1.2  # place du joueur
for i in range(16):
    a = -math.pi / 2 + (i + 0.5) * (2 * math.pi / 16)
    if abs(math.cos(a - math.pi / 2)) > 0.92 and math.sin(a) > 0:  # pas juste derrière le joueur
        continue
    rayon = random.uniform(1.9, 3.2)
    convive(CX + rayon * math.cos(a), CY + rayon * math.sin(a), 0, a + math.pi, debout=True)

# bougies qui flottent sous le plafond
for i in range(140):
    bougie(random.uniform(-6.5, 6.5), random.uniform(-15, 14), random.uniform(5.0, 9.5), random.uniform(0.18, 0.32))

# lumière : quelques sources chaudes pour éclairer convives et murs (les bougies seules sont trop faibles)
for (x, y, z, p) in [(0, -6, 7, 2500), (0, 4, 7, 2000), (-4.6, -8, 2.5, 300), (4.6, -8, 2.5, 300), (-4.6, 2, 2.5, 300), (4.6, 2, 2.5, 300), (0, -15.8, 1.5, 600)]:
    bpy.ops.object.light_add(type='POINT', location=(x, y, z))
    l = bpy.context.object.data; l.energy = p; l.color = (1.0, 0.72, 0.42); l.shadow_soft_size = 1.5
# les curieux autour de notre table sont éclairés par les bougies de la table : une lumière chaude, basse et proche
for i in range(6):
    ang = i * math.pi / 3
    bpy.ops.object.light_add(type='POINT', location=(CX + 0.5 * math.cos(ang), CY + 0.5 * math.sin(ang), 0.95))
    l = bpy.context.object.data; l.energy = 28; l.color = (1.0, 0.66, 0.36); l.shadow_soft_size = 0.4
sc.view_settings.exposure = 0.5

# clair de lune par les fenêtres
bpy.ops.object.light_add(type='SUN', rotation=(math.radians(55), 0, math.radians(-70)))
s = bpy.context.object.data; s.energy = 0.25; s.color = (0.55, 0.65, 1.0)

# ---------------------------------------------------------------- objets Poly Haven (bibliothèques, statues, lustres)
def importer(nom, pos, rot_z=0.0, echelle=1.0):
    chemin = None
    for f in os.listdir(os.path.join(PH, 'modeles', nom)):
        if f.endswith('.gltf'):
            chemin = os.path.join(PH, 'modeles', nom, f)
    if not chemin:
        return
    avant = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=chemin)
    for o in set(bpy.data.objects) - avant:
        if o.parent is None:
            o.location = pos; o.rotation_euler = (0, 0, rot_z); o.scale = (echelle,) * 3

for y in (-10, -4, 4, 10):
    importer('wooden_bookshelf_worn', (-LX / 2 + 0.6, y, 0), math.pi / 2, 1.3)
    importer('wooden_bookshelf_worn', (LX / 2 - 0.6, y, 0), -math.pi / 2, 1.3)
for (x, y) in [(-6.5, -15.5), (6.5, -15.5)]:
    importer('gothic_statue', (x, y, 0), 0, 2.2)
for y in (-9, -1, 7):
    importer('lantern_chandelier_01', (0, y, H - 3.2), 0, 2.5)

# ---------------------------------------------------------------- caméra panoramique à la place du joueur
bpy.ops.object.camera_add(location=(0, 1.2, 1.25), rotation=(math.pi / 2, 0, 0))
cam = bpy.context.object
cam.data.type = 'PANO'
cam.data.panorama_type = 'EQUIRECTANGULAR'
sc.camera = cam
sc.render.image_settings.file_format = 'HDR'
sc.render.filepath = SORTIE
bpy.ops.render.render(write_still=True)
print('SALLE OK', SORTIE)
