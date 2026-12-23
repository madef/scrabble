# Objets posés sur la table autour du plateau (modèles Poly Haven, CC0), mis à l'échelle du jeu
# (1 unité = 1 case ≈ 2,3 cm) et placés dans le repère du jeu, puis exportés en un seul GLB léger.
# Lancement : blender -b -P blender/decor.py -- <dossier polyhaven/modeles> <sortie.glb>
import bpy, sys, os, math, json

args = sys.argv[sys.argv.index('--') + 1:]
MODELES, SORTIE = args[0], args[1]
ECHELLE = 1 / 0.023  # mètres → cases
TABLE = -0.62  # hauteur du dessus de la table dans le jeu

bpy.ops.wm.read_factory_settings(use_empty=True)

def importer(nom):
    chemin = next(os.path.join(MODELES, nom, f) for f in os.listdir(os.path.join(MODELES, nom)) if f.endswith('.gltf'))
    avant = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=chemin)
    nouveaux = [o for o in set(bpy.data.objects) - avant]
    # un seul parent vide pour déplacer le modèle d'un bloc
    racine = bpy.data.objects.new(nom, None)
    bpy.context.collection.objects.link(racine)
    for o in nouveaux:
        if o.parent is None:
            o.parent = racine
    return racine, nouveaux

def placer(nom, x, z, rot=0.0, facteur=1.0):
    """x, z : position dans le repère du jeu (x à droite, z vers le joueur), posé sur la table."""
    racine, objets = importer(nom)
    racine.scale = (ECHELLE * facteur,) * 3
    racine.rotation_euler = (0, 0, rot)
    # glTF exporté en Y-haut : le z du jeu correspond au -y de Blender, la hauteur au z de Blender
    racine.location = (x, -z, TABLE)
    bpy.context.view_layer.update()
    # mesure : pour poser les bougies du jeu sur les bougeoirs
    zs = [(o.matrix_world @ v.co).z for o in objets if o.type == 'MESH' for v in o.data.vertices]
    return {'nom': nom, 'x': x, 'z': z, 'haut': max(zs) if zs else TABLE}

infos = [
    placer('brass_candleholders', -19.0, -12.5, 0.4, 0.3),
    placer('book_encyclopedia_set_01', 20.5, -11.0, -0.35, 0.6),
    placer('brass_goblets', 21.0, 3.5, 0.2, 0.5),
    placer('wooden_candlestick', -20.0, 4.0, 0.0, 0.75),
]

# géométrie allégée : au-delà de 4 000 sommets, on simplifie (invisible à cette distance)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and len(o.data.vertices) > 4000:
        d = o.modifiers.new('allege', 'DECIMATE')
        d.ratio = 4000 / len(o.data.vertices)
# les livres de l'encyclopédie : 1 500 sommets chacun suffisent
for o in list(bpy.data.objects):
    if o.type == 'MESH' and 2500 < len(o.data.vertices) <= 4000:
        d = o.modifiers.new('allege', 'DECIMATE')
        d.ratio = 1500 / len(o.data.vertices)

# textures allégées (512 px) pour le téléphone
for img in bpy.data.images:
    if img.size[0] > 512:
        img.scale(512, max(1, int(512 * img.size[1] / img.size[0])))

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=SORTIE, export_format='GLB', use_selection=True, export_image_format='JPEG',
                          export_jpeg_quality=80, export_apply=True)
print('DECOR', json.dumps(infos))
