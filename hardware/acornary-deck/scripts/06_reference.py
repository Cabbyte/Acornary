import adsk.core,adsk.fusion,json,math,traceback
from pathlib import Path
OUT=Path(__file__).resolve().parent.parent
# Reuse only the dimensioned sketch utilities; do not execute the body-building stage.
exec(OUT.joinpath('scripts/03_body.py').read_text().split('def run():')[0])

def run():
 global c
 deck=c;root=d.rootComponent
 # Open the rear through the top. Keep a wider spine beside the USB opening.
 d.userParameters.itemByName('ventTopMargin').expression='-10 mm'
 d.userParameters.itemByName('ventTopMargin').comment='Negative value opens rear window through the top; no upper closing bar.'
 d.userParameters.itemByName('ventBottom').expression='3.5 mm'
 d.userParameters.add('cameraSideMargin',V('2 mm'),'mm','Wider camera-side rear relief; actual camera envelope requires fit check.')
 backsk=deck.sketches.itemByName('06 | Large rear cooling window')
 for dim in backsk.sketchDimensions:
  if 'phoneLength' in dim.parameter.expression and dim.parameter.expression.strip().startswith('-('):
   dim.parameter.expression='phoneLength/2-cameraSideMargin'
 if deck.bRepBodies.count!=1:raise RuntimeError('Rear opening disconnected the shell')

 lib=app.materialLibraries.itemByName('Fusion Appearance Library')
 def appearance(name,source,rgb):
  a=d.appearances.addByCopy(lib.appearances.itemByName(source),name)
  color=adsk.core.Color.create(*rgb,255)
  prop=a.appearanceProperties.itemById('opaque_albedo')
  if prop: adsk.core.ColorProperty.cast(prop).value=color
  return a
 ivory=appearance('Acornary | Warm ivory','Plastic - Matte (White)',(226,220,205))
 charcoal=appearance('Reference | Pixel charcoal','Plastic - Matte (Black)',(26,28,29))
 display=appearance('Reference | Display glass','Plastic - Matte (Blue)',(49,63,64))
 deck.bRepBodies.item(0).appearance=ivory
 occ=root.occurrences.addNewComponent(adsk.core.Matrix3D.create());c=occ.component
 c.name='REFERENCE ONLY | Pixel 3 nominal envelope - do not print'
 inp=c.constructionPlanes.createInput();inp.setByAngle(c.xConstructionAxis,V('-rearTilt'),c.xZConstructionPlane)
 tilt=c.constructionPlanes.add(inp);tilt.name='Reference | Recline'
 inp=c.constructionPlanes.createInput();inp.setByOffset(tilt,V('screenOffset'))
 screen=c.constructionPlanes.add(inp);screen.name='Reference | Screen datum'
 s=rect(screen,'Reference | Published phone outline','-phoneLength/2','-seatU','phoneLength/2','-(seatU+phoneHeight)')
 inp=c.features.extrudeFeatures.createInput(s.profiles.item(0),FO.NewBodyFeatureOperation)
 inp.startExtent=adsk.fusion.OffsetStartDefinition.create(V('faceClearance'))
 inp.setOneSideExtent(adsk.fusion.DistanceExtentDefinition.create(V('phoneThickness')),adsk.fusion.ExtentDirections.PositiveExtentDirection)
 f=c.features.extrudeFeatures.add(inp);f.name='Reference | Pixel 3 nominal solid';s.isVisible=False
 phone=f.bodies.item(0);phone.name='REFERENCE ONLY | 145.6 x 68.2 x 7.9 mm';phone.appearance=charcoal
 # Approximate corner rounding is visual only; collision validation uses the full box.
 edges=adsk.core.ObjectCollection.create()
 for e in phone.edges:
  if abs(e.length-val('phoneThickness'))<1e-6:edges.add(e)
 fi=c.features.filletFeatures.createInput();fi.edgeSetInputs.addConstantRadiusEdgeSet(edges,V('7 mm'),False)
 ff=c.features.filletFeatures.add(fi);ff.name='Reference | Approximate phone corners (not measured)'
 s=rect(screen,'Reference | Approximate 5.5 inch display','-62.47 mm','-(seatU+2.86 mm)','62.47 mm','-(seatU+phoneHeight-2.86 mm)')
 inp=c.features.extrudeFeatures.createInput(s.profiles.item(0),FO.NewBodyFeatureOperation)
 inp.startExtent=adsk.fusion.OffsetStartDefinition.create(V('faceClearance-0.05 mm'))
 inp.setOneSideExtent(adsk.fusion.DistanceExtentDefinition.create(V('0.05 mm')),adsk.fusion.ExtentDirections.PositiveExtentDirection)
 f=c.features.extrudeFeatures.add(inp);f.name='Reference | Display surface';s.isVisible=False
 screenbody=f.bodies.item(0);screenbody.name='REFERENCE ONLY | Display surface';screenbody.appearance=display
 edges=adsk.core.ObjectCollection.create()
 for e in screenbody.edges:
  if abs(e.length-val('0.05 mm'))<1e-6:edges.add(e)
 fi=c.features.filletFeatures.createInput();fi.edgeSetInputs.addConstantRadiusEdgeSet(edges,V('3 mm'),False)
 ff=c.features.filletFeatures.add(fi);ff.name='Reference | Display corners'
 c.isConstructionFolderLightBulbOn=False
 app.activeViewport.fit()
 print(json.dumps({'deck_bodies':deck.bRepBodies.count,'reference_bodies':c.bRepBodies.count,'reference_only':True,'all_sketches_constrained':all(s.isFullyConstrained for s in c.sketches)}))

try:run()
except Exception:
 OUT.joinpath('validation/06-error.txt').write_text(traceback.format_exc());print(traceback.format_exc())
