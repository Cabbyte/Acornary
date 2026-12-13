import adsk.core,adsk.fusion,json
from pathlib import Path
OUT = Path(__file__).resolve().parent.parent
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct);c=d.rootComponent.occurrences.item(0).component;b=c.bRepBodies.item(0)
r=[]
for i,e in enumerate(b.edges):
 r.append({'index':i,'type':e.geometry.objectType,'length_mm':10*e.length,'start':[10*v for v in e.startVertex.geometry.asArray()] if e.startVertex else None,'end':[10*v for v in e.endVertex.geometry.asArray()] if e.endVertex else None,'faces':[f.geometry.objectType for f in e.faces]})
open(OUT / 'validation/edges.json','w').write(json.dumps(r,indent=2))
ex=d.exportManager;ex.execute(ex.createFusionArchiveExportOptions(str(OUT / 'exports/Acornary Deck - checkpoint.f3d')))
print('Saved checkpoint; edge count',len(r))
