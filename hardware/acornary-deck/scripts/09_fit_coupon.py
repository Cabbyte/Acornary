"""Optional small PETG fit gauge; separate from the finished Deck print body."""
import adsk.core,adsk.fusion,json,traceback
from pathlib import Path
OUT=Path(__file__).resolve().parent.parent
exec(OUT.joinpath('scripts/03_body.py').read_text().split('def run():')[0])

def run():
 global c
 root=d.rootComponent
 original_volumes=[[b.volume for b in o.component.bRepBodies] for o in root.occurrences]
 d.attributes.add('Acornary Deck','printMaterial','PETG')
 d.userParameters.itemByName('sideClearance').comment='PETG trial-fit starting clearance, 0.4 mm per side. Confirm with supplied fit coupon.'
 d.userParameters.itemByName('faceClearance').comment='PETG trial-fit starting clearance, 0.5 mm per face. Confirm with supplied fit coupon.'
 occ=root.occurrences.addNewComponent(adsk.core.Matrix3D.create());c=occ.component
 c.name='OPTIONAL PRINT | PETG fit coupon'
 # Tray tests the same 146.4 x 8.9 mm slot, with an open middle to reduce material.
 s=rect(c.xYConstructionPlane,'Coupon | Outer envelope','-outerWidth/2','0 mm','outerWidth/2','slotDepth+2*wall')
 extrude(s,'Coupon | Outer tray','0 mm','8 mm',FO.NewBodyFeatureOperation)
 s=rect(c.xYConstructionPlane,'Coupon | Fit opening','-slotWidth/2','wall','slotWidth/2','wall+slotDepth')
 extrude(s,'Coupon | Same phone clearance','2 mm','8 mm',FO.CutFeatureOperation)
 s=rect(c.xYConstructionPlane,'Coupon | Save material','-slotWidth/2+12 mm','wall','slotWidth/2-12 mm','wall+slotDepth')
 extrude(s,'Coupon | Open center','-1 mm','10 mm',FO.CutFeatureOperation)
 b=c.bRepBodies.item(0);b.name='PETG fit coupon | NOT the complete Deck'
 ex=d.exportManager
 for ext in ['stl','3mf']:
  path=str(OUT/('exports/Acornary Deck - PETG fit coupon.'+ext))
  opt=ex.createSTLExportOptions(b,path) if ext=='stl' else ex.createC3MFExportOptions(b,path)
  opt.unitType=adsk.fusion.DistanceUnits.MillimeterDistanceUnits
  opt.meshRefinement=adsk.fusion.MeshRefinementSettings.MeshRefinementHigh
  assert ex.execute(opt)
 occ.isLightBulbOn=False
 for i,volumes in enumerate(original_volumes):
  assert all(abs(old-new.volume)<1e-7 for old,new in zip(volumes,root.occurrences.item(i).component.bRepBodies)), "Coupon modified an unrelated body"
 assert ex.execute(ex.createFusionArchiveExportOptions(str(OUT/'exports/Acornary Deck v1.f3d')))
 print(json.dumps({'coupon_volume_cm3':b.volume,'coupon_dimensions_mm':[152,14.5,8],'material':'PETG','hidden_in_assembly':True}))
try:run()
except Exception:
 OUT.joinpath('validation/09-error.txt').write_text(traceback.format_exc());print(traceback.format_exc())
