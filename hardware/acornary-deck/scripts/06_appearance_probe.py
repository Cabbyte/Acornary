import adsk.core,adsk.fusion,json
from pathlib import Path
OUT = Path(__file__).resolve().parent.parent
app=adsk.core.Application.get()
r=[]
for lib in app.materialLibraries:
 names=[a.name for a in lib.appearances if ('Plastic' in a.name and ('Matte' in a.name or 'White' in a.name)) or 'Glass - Solid' in a.name]
 r.append({'library':lib.name,'appearances':names[:35]})
open(OUT / 'validation/appearances.json','w').write(json.dumps(r,indent=2));print(json.dumps(r))
