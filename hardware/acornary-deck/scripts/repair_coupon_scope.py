import adsk.core,adsk.fusion,json
app=adsk.core.Application.get();d=adsk.fusion.Design.cast(app.activeProduct);root=d.rootComponent
occ=root.occurrences.item(2)
assert occ.component.name=='OPTIONAL PRINT | PETG fit coupon'
idx=occ.timelineObject.index
print('Remove only coupon stage from timeline index',idx)
d.timeline.markerPosition=idx
assert d.timeline.deleteAllAfterMarker()
d.timeline.moveToEnd()
b=root.occurrences.item(0).component.bRepBodies.item(0)
assert abs(b.volume-58.204651958451294)<1e-7
print(json.dumps({'restored_body_volume_cm3':b.volume,'components':root.occurrences.count}))
