import adsk.core,adsk.fusion
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct)
d.rootComponent.occurrences.item(0).isLightBulbOn=True
d.rootComponent.occurrences.item(1).isLightBulbOn=True
d.rootComponent.occurrences.item(2).isLightBulbOn=False
cam=app.activeViewport.camera
cam.cameraType=adsk.core.CameraTypes.OrthographicCameraType
cam.eye=adsk.core.Point3D.create(19,-32,18);cam.target=adsk.core.Point3D.create(0,2.5,3.5);cam.upVector=adsk.core.Vector3D.create(0,0,1)
cam.isFitView=True;cam.isSmoothTransition=False;app.activeViewport.camera=cam
palette=app.userInterface.palettes.itemById('TextCommands')
if palette:palette.isVisible=False
