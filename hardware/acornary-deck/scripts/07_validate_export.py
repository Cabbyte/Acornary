"""Verify native BReps and export only the printable shell, in millimetres."""
import adsk.core,adsk.fusion,json,math,traceback
from pathlib import Path
OUT=Path(__file__).resolve().parent.parent
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct)
root=d.rootComponent;occ=root.occurrences.item(0);deck=occ.component;b=deck.bRepBodies.item(0)
P=adsk.core.Point3D.create;Vec=adsk.core.Vector3D.create
tm=adsk.fusion.TemporaryBRepManager.get()
def pv(name):return d.userParameters.itemByName(name).value

def phone_box(x,u,n,l,w,h):
 a=pv('rearTilt')
 center=P(x,pv('seatY')+u*math.sin(a)+n*math.cos(a),pv('seatZ')+u*math.cos(a)-n*math.sin(a))
 return tm.createBox(adsk.core.OrientedBoundingBox3D.create(center,Vec(1,0,0),Vec(0,math.sin(a),math.cos(a)),l,w,h))

def overlap(tool):
 copy=tm.copy(b)
 ok=tm.booleanOperation(copy,tool,adsk.fusion.BooleanTypes.IntersectionBooleanType)
 if not ok:raise RuntimeError('Temporary BRep intersection calculation failed')
 return copy.volume if copy.isValid and copy.faces.count else 0.0

def health():
 return [{'name':root.timeline.item(i).name} for i in []]  # replaced below by component feature audit

def audit():
 rows=[]
 for o in root.occurrences:
  for f in o.component.features:
   rows.append({'component':o.component.name,'feature':f.name,'state':int(f.healthState),'message':f.errorOrWarningMessage})
 return rows

def run():
 report={}
 report['units']='mm'
 report['print_body_count']=deck.bRepBodies.count
 report['is_solid']=b.isSolid
 report['volume_cm3']=b.volume
 box=b.boundingBox
 report['bbox_mm']={'min':[10*v for v in box.minPoint.asArray()],'max':[10*v for v in box.maxPoint.asArray()]}
 report['dimensions_mm']=[10*(j-i) for i,j in zip(box.minPoint.asArray(),box.maxPoint.asArray())]
 report['shell_geometric_centroid_mm']=[10*v for v in b.physicalProperties.centerOfMass.asArray()]
 report['sketches']=[{'component':o.component.name,'name':s.name,'fully_constrained':s.isFullyConstrained} for o in root.occurrences for s in o.component.sketches]
 report['phone_envelope_overlap_cm3']={}
 for offset in [0,1,5,10,25,50,75]:
  tool=phone_box(0,pv('phoneHeight')/2+offset/10,pv('faceClearance')+pv('phoneThickness')/2,pv('phoneLength'),pv('phoneHeight'),pv('phoneThickness'))
  report['phone_envelope_overlap_cm3'][str(offset)]=overlap(tool)
 # The continuous sweep is the union of all phone positions along the straight insertion path.
 sweep=phone_box(0,pv('phoneHeight')/2+3.75,pv('faceClearance')+pv('phoneThickness')/2,pv('phoneLength'),pv('phoneHeight')+7.5,pv('phoneThickness'))
 report['continuous_insertion_sweep_overlap_cm3']=overlap(sweep)
 plug=phone_box(pv('phoneLength')/2+0.95,pv('phoneHeight')/2,pv('faceClearance')+pv('phoneThickness')/2,2.0,1.2,0.7)
 report['assumed_20x12x7_mm_usb_plug_overlap_cm3']=overlap(plug)
 camera=phone_box(-6.4,5.92,pv('faceClearance')+pv('phoneThickness')+0.06,1.2,1.2,0.12)
 report['assumed_camera_relief_overlap_cm3']=overlap(camera)
 ballast=tm.createBox(adsk.core.OrientedBoundingBox3D.create(P(0,5.1,0.97),Vec(1,0,0),Vec(0,1,0),12,2,0.3))
 report['example_120x20x3_mm_ballast_overlap_cm3']=overlap(ballast)
 report['parametric_regeneration']=[]
 for name,newval in [('sideClearance','0.5 mm'),('rearTilt','15 deg')]:
  param=d.userParameters.itemByName(name);old=param.expression
  try:
   param.expression=newval;d.computeAll()
   issues=[f for f in audit() if f['state']!=0]
   report['parametric_regeneration'].append({'parameter':name,'tested':newval,'issues':issues,'bodies':deck.bRepBodies.count})
  finally:
   param.expression=old;d.computeAll()
 report['feature_health']=audit()
 report['parameters']={p.name:{'expression':p.expression,'comment':p.comment} for p in d.userParameters}
 report['limitations']=['Actual device, camera protrusion and USB plug are not measured.','Reference phone corner rounding is visual only; fit check uses the larger rectangular nominal box.','Printer, material and shrinkage are not yet confirmed.','CAD interference checks do not replace physical fit, thermal or tipping tests.']
 OUT.joinpath('validation/final-cad-validation.json').write_text(json.dumps(report,indent=2))
 assert report['is_solid'] and report['print_body_count']==1
 assert all(s['fully_constrained'] for s in report['sketches'])
 assert all(f['state']==0 for f in report['feature_health'])
 assert report['continuous_insertion_sweep_overlap_cm3']<1e-7
 assert report['assumed_20x12x7_mm_usb_plug_overlap_cm3']<1e-7
 assert report['assumed_camera_relief_overlap_cm3']<1e-7
 assert report['example_120x20x3_mm_ballast_overlap_cm3']<1e-7
 assert all(not r['issues'] and r['bodies']==1 for r in report['parametric_regeneration'])
 ex=d.exportManager;paths=[]
 def export(opt):
  assert ex.execute(opt), 'Export failed: '+opt.filename
  paths.append(Path(opt.filename).relative_to(OUT).as_posix())
 export(ex.createFusionArchiveExportOptions(str(OUT/'exports/Acornary Deck v1.f3d')))
 export(ex.createSTEPExportOptions(str(OUT/'exports/Acornary Deck v1.step'),deck))
 stl=ex.createSTLExportOptions(b,str(OUT/'exports/Acornary Deck v1.stl'))
 stl.isBinaryFormat=True;stl.unitType=adsk.fusion.DistanceUnits.MillimeterDistanceUnits
 stl.meshRefinement=adsk.fusion.MeshRefinementSettings.MeshRefinementHigh
 export(stl)
 mf=ex.createC3MFExportOptions(b,str(OUT/'exports/Acornary Deck v1.3mf'))
 mf.unitType=adsk.fusion.DistanceUnits.MillimeterDistanceUnits
 mf.meshRefinement=adsk.fusion.MeshRefinementSettings.MeshRefinementHigh
 export(mf)
 OUT.joinpath('validation/exports.json').write_text(json.dumps(paths,indent=2))
 print(json.dumps({'validated':True,'dimensions_mm':report['dimensions_mm'],'files':paths}))

try:run()
except Exception:
 OUT.joinpath('validation/07-error.txt').write_text(traceback.format_exc());print(traceback.format_exc())
