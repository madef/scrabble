# Fabrique les modèles et textures du jeu.
# Lancement : blender -b -P blender/modeles.py -- <dossier de sortie>
# Sortie : tuile.glb, chevalet.glb (les textures de bois viennent de Poly Haven, CC0, dans public/textures)
import bpy, bmesh, sys, os, math

sortie = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'public/modeles'
os.makedirs(sortie, exist_ok=True)

def vider():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def exporter(nom, objets):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objets:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objets[0]
    bpy.ops.export_scene.gltf(filepath=os.path.join(sortie, nom), use_selection=True,
                              export_format='GLB', export_apply=True, export_materials='PLACEHOLDER',
                              export_yup=True)

def appliquer_modifs(o):
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)

# ---------------------------------------------------------------- tuile
# 1 unité = une case. Tuile : 0,92 × 0,92, épaisseur 0,2, arêtes très arrondies, dessus légèrement bombé.
vider()
bpy.ops.mesh.primitive_cube_add(size=1)
t = bpy.context.object
t.name = 'tuile'
t.scale = (0.92, 0.92, 0.20)
bpy.ops.object.transform_apply(scale=True)
b = t.modifiers.new('biseau', 'BEVEL')
b.width = 0.07
b.segments = 6
b.limit_method = 'NONE'
b.profile = 0.6
appliquer_modifs(t)
# subdivision légère pour adoucir puis bombé du dessus
s = t.modifiers.new('sub', 'SUBSURF'); s.levels = 1; s.render_levels = 1
appliquer_modifs(t)
for v in t.data.vertices:
    if v.co.z > 0.09:
        r2 = v.co.x ** 2 + v.co.y ** 2
        v.co.z += 0.012 * max(0.0, 1 - r2 / 0.21)
# UV du dessus : projection de haut, (0..1) sur la face supérieure, pour la texture de la lettre
while t.data.uv_layers:
    t.data.uv_layers.remove(t.data.uv_layers[0])
bm = bmesh.new(); bm.from_mesh(t.data)
uv = bm.loops.layers.uv.new('UVMap')
for f in bm.faces:
    for l in f.loops:
        x, y, z = l.vert.co
        if f.normal.z > 0.3:
            l[uv].uv = (x / 0.92 + 0.5, y / 0.92 + 0.5)
        else:
            # côtés et dessous : bande du haut de la texture (bois sans encre), le fil du bois suit le tour
            tour = (x + y) / 0.92 * 0.5 + 0.5 if abs(f.normal.x) < 0.7 else (y - x) / 0.92 * 0.5 + 0.5
            l[uv].uv = (min(0.98, max(0.02, tour)), 0.985 - 0.05 * max(0.0, min(1.0, (z + 0.1) / 0.2)))
bm.to_mesh(t.data); bm.free()
for p in t.data.polygons:
    p.use_smooth = True
# origine : base de la tuile à z = 0
for v in t.data.vertices:
    v.co.z += 0.10
mat = bpy.data.materials.new('tuile'); t.data.materials.append(mat)
exporter('tuile.glb', [t])

# ---------------------------------------------------------------- chevalet
# Réglette en bois pour 7 tuiles (longueur 8,4), à la section en marche : un appui incliné et une lèvre.
vider()
L = 8.6
profil = [(0.0, 0.0), (1.25, 0.0), (1.25, 0.12), (1.12, 0.22), (0.42, 0.22), (0.34, 0.30), (0.34, 0.62), (0.18, 0.74), (0.0, 0.70)]
me = bpy.data.meshes.new('chevalet')
bm = bmesh.new()
avant = [bm.verts.new((-L / 2, y, z)) for (y, z) in profil]
arriere = [bm.verts.new((L / 2, y, z)) for (y, z) in profil]
n = len(profil)
for i in range(n):
    j = (i + 1) % n
    bm.faces.new((avant[i], avant[j], arriere[j], arriere[i]))
bm.faces.new(list(reversed(avant)))
bm.faces.new(arriere)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
c = bpy.data.objects.new('chevalet', me)
bpy.context.collection.objects.link(c)
bv = c.modifiers.new('biseau', 'BEVEL'); bv.width = 0.035; bv.segments = 4; bv.limit_method = 'ANGLE'
appliquer_modifs(c)
# UV : projection en boîte simple, le bois se répète
bpy.context.view_layer.objects.active = c
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.cube_project(cube_size=4.0)
bpy.ops.object.mode_set(mode='OBJECT')
for p in c.data.polygons:
    p.use_smooth = False
c.data.materials.append(bpy.data.materials.new('bois'))
exporter('chevalet.glb', [c])

print('MODELES OK', sortie)
