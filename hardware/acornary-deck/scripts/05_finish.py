import adsk.core,adsk.fusion,json,math,traceback
from pathlib import Path
OUT=Path(__file__).resolve().parent.parent
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct);c=d.rootComponent.occurrences.item(0).component
b=c.bRepBodies.item(0);V=adsk.core.ValueInput.createByString
half=d.userParameters.itemByName('outerWidth').value/2
angle=d.userParameters.itemByName('rearTilt').value
sy=d.userParameters.itemByName('seatY').value;sz=d.userParameters.itemByName('seatZ').value
ft=d.userParameters.itemByName('frameTop').value
report=[]
def u(p): return (p.y-sy)*math.sin(angle)+(p.z-sz)*math.cos(angle)
def apply(name,edges,radius):
 col=adsk.core.ObjectCollection.create()
 for e in edges:col.add(e)
 if not col.count:return
 fi=c.features.filletFeatures.createInput()
 fi.edgeSetInputs.addConstantRadiusEdgeSet(col,V(radius),False)
 f=c.features.filletFeatures.add(fi);f.name=name
 report.append({'name':name,'edges':col.count,'radius':radius,'health':str(f.healthState)})
try:
 edges=[e for e in b.edges if e.startVertex and e.endVertex and abs(abs(e.startVertex.geometry.x)-half)<1e-6 and abs(e.startVertex.geometry.x-e.endVertex.geometry.x)<1e-6 and abs(u(e.startVertex.geometry)-ft)<1e-6 and abs(u(e.endVertex.geometry)-ft)<1e-6]
 apply('08 | Rounded guide rail crowns',edges,'1.8 mm')
 edges=[]
 for e in b.edges:
  if not e.startVertex or not e.endVertex or e.geometry.objectType!='adsk::core::Line3D':continue
  a,z=e.startVertex.geometry,e.endVertex.geometry
  if abs(abs(a.x)-half)<1e-6 and abs(a.x-z.x)<1e-6 and max(a.z,z.z)>0.001 and e.length>.15:edges.append(e)
 apply('09 | Soft exterior side edges',edges,'edgeRadius')
 OUT.joinpath('validation/05-finish.json').write_text(json.dumps(report,indent=2))
 print(json.dumps(report))
except Exception:
 OUT.joinpath('validation/05-error.txt').write_text(traceback.format_exc());print(traceback.format_exc())
