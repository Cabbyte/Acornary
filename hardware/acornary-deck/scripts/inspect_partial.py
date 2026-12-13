import adsk.core,adsk.fusion,json
from pathlib import Path
OUT = Path(__file__).resolve().parent.parent
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct);c=d.rootComponent.occurrences.item(0).component
s=c.sketches.item(c.sketches.count-1)
r={'name':s.name,'full':s.isFullyConstrained,'points':[{'geo':p.geometry.asArray(),'fixed':p.isFixed,'ref':p.isReference,'constraints':[p.geometricConstraints.item(i).objectType for i in range(p.geometricConstraints.count)]} for p in s.sketchPoints], 'dimensions':[{ 'expression':m.parameter.expression,'type':m.objectType} for m in s.sketchDimensions]}
open(OUT / 'validation/partial.json','w').write(json.dumps(r,indent=2));print(json.dumps(r))
