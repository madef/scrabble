# Fabrique les modèles et textures du jeu.
# Lancement : blender -b -P blender/modeles.py -- <dossier de sortie>
# Sortie : tuile.glb, chevalet.glb, bois-couleur.jpg, bois-rugosite.jpg, bois-relief.jpg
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
            l[uv].uv = (0.02, 0.02)  # côtés : coin de la texture, laissé couleur unie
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

# ---------------------------------------------------------------- textures de bois (noyer), cuites en Cycles
vider()
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 16
bpy.ops.mesh.primitive_plane_add(size=2)
pl = bpy.context.object
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.unwrap(); bpy.ops.object.mode_set(mode='OBJECT')
m = bpy.data.materials.new('noyer'); m.use_nodes = True; pl.data.materials.append(m)
nt = m.node_tree; N = nt.nodes; Lk = nt.links
N.clear()
out = N.new('ShaderNodeOutputMaterial')
bsdf = N.new('ShaderNodeBsdfPrincipled')
Lk.new(bsdf.outputs[0], out.inputs[0])
coord = N.new('ShaderNodeTexCoord')
mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 0.12, 1.0)
Lk.new(coord.outputs['UV'], mp.inputs[0])
# veines : bruit étiré + vagues
bruit = N.new('ShaderNodeTexNoise'); bruit.inputs['Scale'].default_value = 3.0; bruit.inputs['Detail'].default_value = 10; bruit.inputs['Roughness'].default_value = 0.68
mp3 = N.new('ShaderNodeMapping'); mp3.inputs['Scale'].default_value = (9.0, 0.35, 1.0)
Lk.new(coord.outputs['UV'], mp3.inputs[0])
Lk.new(mp3.outputs[0], bruit.inputs['Vector'])
vague = N.new('ShaderNodeTexWave'); vague.wave_type = 'BANDS'; vague.bands_direction = 'X'
vague.inputs['Scale'].default_value = 7.0; vague.inputs['Distortion'].default_value = 9.0; vague.inputs['Detail Scale'].default_value = 0.6; vague.inputs['Detail'].default_value = 6
Lk.new(mp.outputs[0], vague.inputs['Vector'])
mp2 = N.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (1.0, 0.015, 1.0)
Lk.new(coord.outputs['UV'], mp2.inputs[0])
fin = N.new('ShaderNodeTexNoise'); fin.inputs['Scale'].default_value = 220.0; fin.inputs['Detail'].default_value = 2
Lk.new(mp2.outputs[0], fin.inputs['Vector'])
mel = N.new('ShaderNodeMix'); mel.data_type = 'FLOAT'; mel.inputs['Factor'].default_value = 0.8
Lk.new(vague.outputs['Fac'], mel.inputs['A']); Lk.new(bruit.outputs['Fac'], mel.inputs['B'])
mel2 = N.new('ShaderNodeMix'); mel2.data_type = 'FLOAT'; mel2.inputs['Factor'].default_value = 0.3
Lk.new(mel.outputs['Result'], mel2.inputs['A']); Lk.new(fin.outputs['Fac'], mel2.inputs['B'])
rampe = N.new('ShaderNodeValToRGB')
e = rampe.color_ramp.elements
e[0].position = 0.25; e[0].color = (0.055, 0.025, 0.012, 1)
e[1].position = 0.8; e[1].color = (0.30, 0.16, 0.075, 1)
mid = e.new(0.55); mid.color = (0.16, 0.075, 0.034, 1)
Lk.new(mel2.outputs['Result'], rampe.inputs[0])
Lk.new(rampe.outputs[0], bsdf.inputs['Base Color'])
rug = N.new('ShaderNodeMapRange'); rug.inputs['To Min'].default_value = 0.42; rug.inputs['To Max'].default_value = 0.62
Lk.new(mel2.outputs['Result'], rug.inputs[0]); Lk.new(rug.outputs[0], bsdf.inputs['Roughness'])
relief = N.new('ShaderNodeBump'); relief.inputs['Strength'].default_value = 0.25
Lk.new(mel2.outputs['Result'], relief.inputs['Height']); Lk.new(relief.outputs[0], bsdf.inputs['Normal'])

def cuire(nom, type_cuisson, sortie_noeud=None, couleur=False):
    img = bpy.data.images.new(nom, 2048, 2048, float_buffer=False)
    if not couleur:
        img.colorspace_settings.name = 'Non-Color'
    tex = N.new('ShaderNodeTexImage'); tex.image = img
    N.active = tex
    liens_bsdf = None
    if sortie_noeud is not None:
        # cuisson en « émission » d'une sortie quelconque
        em = N.new('ShaderNodeEmission')
        Lk.new(sortie_noeud, em.inputs[0])
        Lk.new(em.outputs[0], out.inputs[0])
        bpy.ops.object.bake(type='EMIT')
        Lk.new(bsdf.outputs[0], out.inputs[0])
        N.remove(em)
    else:
        sc.render.bake.use_pass_direct = False
        sc.render.bake.use_pass_indirect = False
        sc.render.bake.use_pass_color = True
        bpy.ops.object.bake(type=type_cuisson)
    img.filepath_raw = os.path.join(sortie, nom + '.jpg')
    img.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    img.save()
    N.remove(tex)

bpy.context.view_layer.objects.active = pl
pl.select_set(True)
cuire('bois-couleur', None, rampe.outputs[0], couleur=True)
cuire('bois-rugosite', None, rug.outputs[0])
cuire('bois-relief', 'NORMAL')
print('MODELES OK', sortie)
