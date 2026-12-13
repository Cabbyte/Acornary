import adsk.core,adsk.fusion,json
from pathlib import Path
OUT=Path(__file__).resolve().parent.parent
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct);root=d.rootComponent
r={'material':'PETG','printer_model':'not specified','components':[]}
for o in root.occurrences:
 c=o.component
 r['components'].append({'name':c.name,'visible':o.isLightBulbOn,'bodies':c.bRepBodies.count,'solids':all(b.isSolid for b in c.bRepBodies),'all_sketches_constrained':all(s.isFullyConstrained for s in c.sketches),'features':[{'name':f.name,'health':int(f.healthState)} for f in c.features]})
assert all(c['solids'] and c['all_sketches_constrained'] and all(f['health']==0 for f in c['features']) for c in r['components'])
OUT.joinpath('validation/final-document-audit.json').write_text(json.dumps(r,indent=2))
path=OUT/'validation/final-cad-validation.json';j=json.loads(path.read_text());j['material']='PETG';j['limitations']=[s.replace('Printer, material and shrinkage are not yet confirmed.','PETG material is confirmed; printer and process shrinkage are not yet confirmed.') for s in j['limitations']];path.write_text(json.dumps(j,indent=2))
print(json.dumps(r))
