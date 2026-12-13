import adsk.core,adsk.fusion,json,traceback
from pathlib import Path
OUT=Path(__file__).resolve().parent.parent;PRE=OUT/'previews';PRE.mkdir(exist_ok=True)
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct)
root=d.rootComponent;ref=root.occurrences.item(1)
P=adsk.core.Point3D.create;V=adsk.core.Vector3D.create

def view(name,eye,target,up=(0,0,1)):
 cam=app.activeViewport.camera
 cam.cameraType=adsk.core.CameraTypes.OrthographicCameraType
 cam.eye=P(*eye);cam.target=P(*target);cam.upVector=V(*up)
 cam.isFitView=True;cam.isSmoothTransition=False
 app.activeViewport.camera=cam
 app.activeViewport.refresh();adsk.doEvents()
 filename=str(PRE/(name+'.png'))
 if not app.activeViewport.saveAsImageFile(filename,1600,1100):raise RuntimeError('Preview failed: '+name)
 return Path(filename).relative_to(OUT).as_posix()
try:
 paths=[];ref.isLightBulbOn=True
 paths.append(view('Acornary Deck - assembled',(19,-32,18),(0,2.5,3.5)))
 ref.isLightBulbOn=False
 paths.append(view('Acornary Deck - empty',(19,-32,18),(0,2.5,3.5)))
 paths.append(view('Acornary Deck - rear',(18,32,18),(0,3,3)))
 paths.append(view('Acornary Deck - open underside',(12,22,-23),(0,3,2),(0,0,1)))
 ref.isLightBulbOn=True
 view('Acornary Deck - assembled',(19,-32,18),(0,2.5,3.5))
 ex=d.exportManager
 ex.execute(ex.createFusionArchiveExportOptions(str(OUT/'exports/Acornary Deck v1.f3d')))
 print(json.dumps({'previews':paths}))
except Exception:
 OUT.joinpath('validation/08-error.txt').write_text(traceback.format_exc());print(traceback.format_exc())
