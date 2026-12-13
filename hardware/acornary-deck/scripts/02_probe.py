import adsk.core, adsk.fusion,json
app=adsk.core.Application.get(); d=adsk.fusion.Design.cast(app.activeProduct)
d.userParameters.itemByName('screenOffset').expression='seatY*cos(rearTilt)-seatZ*sin(rearTilt)'
c=d.rootComponent.occurrences.item(0).component
s=c.sketches.add(c.yZConstructionPlane)
p=adsk.core.Point3D.create
print('YZ axes:',s.sketchToModelSpace(p(0,0,0)).asArray(),s.sketchToModelSpace(p(1,0,0)).asArray(),s.sketchToModelSpace(p(0,1,0)).asArray())
s.deleteMe()
