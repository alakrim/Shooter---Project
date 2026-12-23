"""poses.py <out.jpg> <gun> pose,pose: clay hands on the light gun: player's hip view, and three sides of each hand."""
import os, sys, time; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); t0=time.time()
from grips import *
from mathutils import Matrix
from PIL import Image
S=os.environ['ASHLINE_WORK']+'/'
out,gun,names=sys.argv[1],sys.argv[2],sys.argv[3].split(',')
kit.clear(); G=Grips(S+'hands2/arm.npz')
W=lambda v: np.stack([v[:,0],-v[:,2],v[:,1]],1)
got={n:G.pose(n) for n in names}; print('posed',round(time.time()-t0,1),flush=True)
sc=bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def mat(n,c,r,m=0):
    k=bpy.data.materials.new(n); k.use_nodes=True; b=k.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=m; return k
skin,steel_,wood_,cloth=mat('s',(.46,.27,.19),.5),mat('t',(.05,.055,.06),.35,.4),mat('w',(.10,.045,.02),.45),mat('c',(.09,.12,.16),.9)
things=longarms.rough(gun) if gun!='revolver' else dict(frame=pistol.frame(0),stock=pistol.grip(0))
extra=dict(shell=(0,.0125,-.165),clip=(0,.118,-.133))
if gun!='revolver': things.update({'pump':things['pump']} if 'pump' in things else {})
for k,m in things.items():
    if k in extra:
        if not any(k in n for n in names): continue
        m.v=m.v+np.array(extra[k])
    ob=kit.make(k,W(m.v),[tuple(q) if q[2]!=q[3] else tuple(q[:3]) for q in m.f.tolist()]); ob.data.materials.append(wood_ if k in('stock','pump') else steel_)
hands=[]
for n,(m,ends,bones,R,at) in got.items():
    ob=kit.make(n,W(m.v),[tuple(q) for q in m.f.tolist()]); ob.data.materials.append(skin); hands.append(ob)
hip=dict(revolver=(0.112,-0.142,-0.36,0.045,0.13,0.07),trenchgun=(.125,-.165,-.27,.03,.075,.03),berthier=(.12,-.165,-.27,.03,.07,.03),mp18=(.12,-.17,-.29,.03,.08,.03),chauchat=(.12,-.20,-.31,.03,.08,.03),lewis=(.125,-.21,-.31,.03,.08,.03))[gun]
R=Matrix.Rotation(hip[4],3,'Y')@Matrix.Rotation(hip[3],3,'X')@Matrix.Rotation(hip[5],3,'Z')
for e,s,q in ((9,.4,(-.8,.2,.7)),(4,.6,(.7,-.3,.5)),(3,.6,(0,.9,.4))):
    l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=s; o=bpy.data.objects.new('l',l); o.location=q; o.rotation_euler=(Vector((0,.2,0))-Vector(q)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(.30,.33,.32,1); wd.node_tree.nodes['Background'].inputs[1].default_value=.6
sc.render.engine='CYCLES'; sc.cycles.samples=8; sc.cycles.use_denoising=False; sc.view_settings.view_transform='Standard'
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); cam.data.clip_start=.01; sc.collection.objects.link(cam); sc.camera=cam; cam.data.sensor_fit='VERTICAL'
t=[]
def shot(M,fov,size):
    cam.matrix_world=M; cam.data.angle=fov; sc.render.resolution_x,sc.render.resolution_y=size; sc.render.filepath=f'{out}.{len(t)}.png'; bpy.ops.render.render(write_still=True); t.append(Image.open(sc.render.filepath).convert('RGB'))
def look(loc,at,fov,size): shot(Matrix.LocRotScale(Vector(loc),(Vector(at)-Vector(loc)).to_track_quat('-Z','Y'),None),fov,size)
# Eye from the gun: undo the hip placement (game space), then into Blender's.
B=Matrix(((1,0,0),(0,0,-1),(0,1,0)))
Ri=R.transposed(); eye=Ri@(-Vector(hip[:3]))
shot(Matrix.LocRotScale(B@eye,(B@Ri).to_quaternion(),None),1.08,(1000,470))
for n,(m,ends,bones,R_,at) in got.items():
    c=Vector(W(np.asarray(at)[None])[0])
    s=-1 if n.startswith('left') else 1
    for d in ((s*.30,-.10,.06),(-s*.24,-.06,.14),(s*.06,-.05,-.30) if s<0 else (0,.10,.32)): look(c+Vector(d),c,.62,(500,380))
rows=len(got)
im=Image.new('RGB',(1500,705+380*rows)); im.paste(t[0].resize((1500,705)),(0,0))
for i,q in enumerate(t[1:]): im.paste(q,(500*(i%3),705+380*(i//3)))
im.save(out,quality=88); print('looked',round(time.time()-t0,1))
