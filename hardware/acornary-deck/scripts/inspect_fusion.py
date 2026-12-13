import adsk.core, adsk.fusion, json, traceback
from pathlib import Path
OUT = Path(__file__).resolve().parent.parent
app=adsk.core.Application.get()
info={"documents":[{"name":d.name,"modified":d.isModified} for d in app.documents],"activeCommand":app.userInterface.activeCommand,"version":app.version}
d=adsk.fusion.Design.cast(app.activeProduct)
info["design"]=None if not d else {"mode":str(d.designType),"root":d.rootComponent.name,"bodies":d.rootComponent.bRepBodies.count,"components":d.rootComponent.occurrences.count}
open(OUT / "validation/fusion-context.json","w").write(json.dumps(info,indent=2))
print(json.dumps(info))
