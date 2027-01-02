"""Bake the gallery's static joinery into a second UV channel with Cycles."""
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

folder = Path(sys.argv[-1])
source = json.loads((folder / 'scene.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.max_bounces = 3
scene.world = bpy.data.worlds.new('Ambient')
scene.world.color = (.19, .135, .1)

for surface in source['surfaces']:
    vertices = np.array(surface['vertices']).reshape(-1, 3)
    vertices = vertices[:, [0, 2, 1]]
    vertices[:, 1] *= -1
    points, indices = np.unique(vertices, axis=0, return_inverse=True)
    mesh = bpy.data.meshes.new('Gallery')
    mesh.from_pydata(points.tolist(), [], indices.reshape(-1, 3).tolist())
    mesh.update()
    obj = bpy.data.objects.new('Gallery', mesh)
    scene.collection.objects.link(obj)
    mat = bpy.data.materials.new('Finish')
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*surface['color'], 1)
    if surface['bulb']:
        shader.inputs['Emission Color'].default_value = (1, .52, .18, 1)
        shader.inputs['Emission Strength'].default_value = 6
    mesh.materials.append(mat)
    if surface['wood']:
        wood = obj

def lamp(kind, position, energy, size, color):
    data = bpy.data.lights.new('Studio', kind)
    data.energy = energy
    data.color = color
    obj = bpy.data.objects.new('Studio', data)
    obj.location = position
    scene.collection.objects.link(obj)
    if kind == 'AREA':
        data.size = size
        obj.rotation_euler = (Vector((0,-1,3))-obj.location).to_track_quat('-Z','Y').to_euler()
    else:
        data.shadow_soft_size = size

for x, y, z, power in source['lights']:
    lamp('POINT', (x,-z,y), power*15, .46 if y > 6 else .19, (1,.56,.22))
lamp('AREA', (5,-8,5), 950, 6, (1,.85,.7))
lamp('AREA', (-6,-6,3), 560, 5, (1,.7,.45))
wood.select_set(True)
bpy.context.view_layer.objects.active = wood
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(island_margin=.002, margin_method='FRACTION')
bpy.ops.object.mode_set(mode='OBJECT')
uv = wood.data.uv_layers.active.data
coords = np.empty(len(uv)*2, dtype=np.float32)
uv.foreach_get('uv',coords)
coords.tofile(folder/'coords.bin')
tree = wood.active_material.node_tree
node = tree.nodes.new('ShaderNodeTexImage')
node.image = bpy.data.images.new('Indirect', 1536, 1536, alpha=False)
tree.nodes.active = node
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT','INDIRECT'}, margin=3)
node.image.filepath_raw = str(folder/'light.png')
node.image.save()

# Periodic veneer with long fibres and gently wandering growth rings.
y,x = np.mgrid[:1024,:1024] * (2*np.pi/1024)
phase = x*35 + 3*np.sin(x*3+y) + .8*np.sin(7*x-2*y)
rng = np.random.default_rng(72)
tone = .68 + .06*np.sin(phase) + .04*np.sin(phase*3) + .09*np.sin(7*x+np.sin(y))
tone += rng.normal(0,.035,tone.shape) + rng.normal(0,.055,1024)
pixels = np.stack([tone,tone*.81,tone*.65,np.ones_like(tone)],axis=-1)
image = bpy.data.images.new('Veneer',1024,1024,alpha=False)
image.pixels.foreach_set(pixels.astype('f').ravel())
image.filepath_raw = str(folder/'grain.png')
image.save()
