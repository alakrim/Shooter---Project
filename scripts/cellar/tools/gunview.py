"""long.py <out.jpg> <gun>: one long gun fine in colour from the player's side, and the light one with back faces pink."""
import os, sys, time; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
t0=time.time()
from longarms import *
from PIL import Image
kit.clear(); out,which=sys.argv[1],sys.argv[2]
import oddarms; parts=Rack(); (ALL.get(which) or getattr(oddarms,which))(parts); print({p['name']:(len(p['m'].f),len(p['low'][1])) for p in parts}, sum(len(p['low'][1]) for p in parts), round(time.time()-t0,1), flush=True)
sc=bpy.context.scene
W=lambda v: np.stack([v[:,0],-v[:,2],v[:,1]],1)
mat=bpy.data.materials.new('m'); mat.use_nodes=True; N,L=mat.node_tree.nodes,mat.node_tree.links; b=N['Principled BSDF']; v=N.new('ShaderNodeVertexColor'); v.layer_name='col'; L.new(v.outputs[0],b.inputs['Base Color']); L.new(v.outputs[1],b.inputs['Roughness']); b.inputs['Metallic'].default_value=0.3
clay=bpy.data.materials.new('c'); clay.use_nodes=True; nt=clay.node_tree; cb=nt.nodes['Principled BSDF']; cb.inputs['Base Color'].default_value=(.3,.31,.33,1); g=nt.nodes.new('ShaderNodeNewGeometry'); mx=nt.nodes.new('ShaderNodeMixShader'); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(1,0,.6,1); nt.links.new(g.outputs['Backfacing'],mx.inputs[0]); nt.links.new(cb.outputs[0],mx.inputs[1]); nt.links.new(e.outputs[0],mx.inputs[2]); nt.links.new(mx.outputs[0],nt.nodes['Material Output'].inputs[0])
fine,low=[],[]
for p in parts:
    if p['name'].endswith(('.shell','.clip')):
        p['m'].v=p['m'].v+[-0.10,-0.02,-0.12]; p['low']=(p['low'][0]+[-0.10,-0.02,-0.12],p['low'][1])
    m=p['m']; ob=kit.make('h-'+p['name'],W(m.v),[tuple(q) if q[2]!=q[3] else tuple(q[:3]) for q in m.f.tolist()])
    a=ob.data.color_attributes.new('col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.concatenate([np.clip(p['p'].c,0,1),p['p'].r[:,None]],1).astype(np.float32).ravel()); ob.data.materials.append(mat); fine.append(ob)
    o=kit.make('l-'+p['name'],W(p['low'][0]),[tuple(q) for q in p['low'][1].tolist()]); o.data.materials.append(clay); low.append(o)
for en,s,at in ((10,.3,(-.9,.1,.8)),(3.5,.5,(.8,-.5,.3)),(4,.6,(-.2,-.9,.5))):
    l=bpy.data.lights.new('l','AREA'); l.energy=en; l.size=s; o=bpy.data.objects.new('l',l); o.location=at; o.rotation_euler=(Vector((0,.2,0))-Vector(at)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.32,.34,.36,1); w.node_tree.nodes['Background'].inputs[1].default_value=.55
sc.render.engine='CYCLES'; sc.cycles.samples=12; sc.cycles.use_denoising=False; sc.view_settings.view_transform='Standard'
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); cam.data.clip_start=.01; sc.collection.objects.link(cam); sc.camera=cam
shots=[('f',(-.62,-.26,.30),(0,.13,.045),40),('f',(-.17,-.36,.24),(0,.12,.04),46),('f',(0,-.36,.0),(0,.2,.0),30),('f',(-.30,.02,-.16),(0,.07,.03),40),('f',(.36,-.16,.20),(0,.08,.05),40),('l',(-.62,-.26,.30),(0,.13,.045),40),('l',(-.30,.02,-.16),(0,.07,.03),40),('l',(.36,-.16,.20),(0,.08,.05),40)]
eye={'trenchgun':.0925,'berthier':.0845,'mp18':.0905,'chauchat':.1385,'lewis':.2010}.get(which,.105)
t=[]; sc.render.resolution_x,sc.render.resolution_y=800,450
for k,(kind,a,at,lens) in enumerate(shots):
    if k==2: a=(0,-.30,eye); at=(0,.7,eye-.003)
    for q in fine: q.hide_render=kind!='f'
    for q in low: q.hide_render=kind!='l'
    cam.data.lens=lens; cam.location=a; cam.rotation_euler=(Vector(at)-Vector(a)).to_track_quat('-Z','Y').to_euler(); sc.render.filepath=f'{out}.{k}.png'; bpy.ops.render.render(write_still=True); t.append(Image.open(sc.render.filepath).convert('RGB'))
s=Image.new('RGB',(1600,1800)); [s.paste(q,(800*(i%2),450*(i//2))) for i,q in enumerate(t)]; s.save(out,quality=88); print(round(time.time()-t0,1))
