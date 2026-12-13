"""Build dimension-driven joined solid and all functional openings in Fusion."""
import adsk.core, adsk.fusion, json, math, traceback
from pathlib import Path
OUT=Path(__file__).resolve().parent.parent
app=adsk.core.Application.get()
d=adsk.fusion.Design.cast(app.activeProduct)
c=d.rootComponent.occurrences.item(0).component
V=adsk.core.ValueInput.createByString
P=adsk.core.Point3D.create
DO=adsk.fusion.DimensionOrientations
FO=adsk.fusion.FeatureOperations
created=[]

def val(expr):
    return d.unitsManager.evaluateExpression(expr,'mm')

def polygon(plane,name,coords):
    """Each independent vertex gets expression-driven X/Y dimensions."""
    s=c.sketches.add(plane); s.name=name
    points=[]
    x_groups={}; y_groups={}
    for ix,(xe,ye) in enumerate(coords):
        x,y=val(xe),val(ye)
        q=s.sketchPoints.add(P(x,y,0)); points.append(q)
        if abs(x)<1e-8 and abs(y)<1e-8:
            s.geometricConstraints.addCoincident(q,s.originPoint)
        else:
            if round(x,8) in x_groups:
                s.geometricConstraints.addVerticalPoints(q,x_groups[round(x,8)])
            elif abs(x)<1e-8:
                s.geometricConstraints.addVerticalPoints(q,s.originPoint)
            else:
                dim=s.sketchDimensions.addDistanceDimension(s.originPoint,q,DO.HorizontalDimensionOrientation,P(x/2,y+0.1,0))
                dim.parameter.expression=xe if x>0 else '-('+xe+')'
            if round(y,8) in y_groups:
                s.geometricConstraints.addHorizontalPoints(q,y_groups[round(y,8)])
            elif abs(y)<1e-8:
                s.geometricConstraints.addHorizontalPoints(q,s.originPoint)
            else:
                dim=s.sketchDimensions.addDistanceDimension(s.originPoint,q,DO.VerticalDimensionOrientation,P(x+0.1,y/2,0))
                dim.parameter.expression=ye if y>0 else '-('+ye+')'
        x_groups[round(x,8)]=q; y_groups[round(y,8)]=q
    for i,q in enumerate(points):
        s.sketchCurves.sketchLines.addByTwoPoints(q,points[(i+1)%len(points)])
    if s.profiles.count != 1:
        raise RuntimeError(name+' produced '+str(s.profiles.count)+' profiles')
    return s

def rect(plane,name,x1,y1,x2,y2):
    return polygon(plane,name,[(x1,y1),(x2,y1),(x2,y2),(x1,y2)])

def extrude(s,name,start,length,op):
    inp=c.features.extrudeFeatures.createInput(s.profiles.item(0),op)
    inp.startExtent=adsk.fusion.OffsetStartDefinition.create(V(start))
    inp.setOneSideExtent(adsk.fusion.DistanceExtentDefinition.create(V(length)),adsk.fusion.ExtentDirections.PositiveExtentDirection)
    if op == FO.CutFeatureOperation:
        inp.participantBodies=list(c.bRepBodies)
    f=c.features.extrudeFeatures.add(inp);f.name=name;s.isVisible=False
    created.append({'feature':name,'health':str(f.healthState),'sketch_fully_constrained':s.isFullyConstrained})
    if c.bRepBodies.count!=1:
        raise RuntimeError(name+' expected 1 connected solid, got '+str(c.bRepBodies.count))
    return f

def yzpoly(name,coords):
    # Fusion YZ sketch axes: local X = -world Z; local Y = world Y.
    return polygon(c.yZConstructionPlane,name,[('-('+z+')',y) for y,z in coords])

def run():
    if c.bRepBodies.count:
        raise RuntimeError('Body already exists; inspect before rerunning this stage.')
    for sk in list(c.sketches):
        if sk.name == '01 | Cradle envelope': sk.deleteMe()
    screen=c.constructionPlanes.itemByName('Datum | Phone screen front')
    s=rect(screen,'01 | Cradle envelope','-outerWidth/2','-(seatU-wall)','outerWidth/2','-(seatU+frameTop)')
    extrude(s,'01 | Inclined cradle blank','-frontLip','backN+frontLip',FO.NewBodyFeatureOperation)

    s=yzpoly('02 | Rear support silhouette',[
        ('baseFront','0 mm'),('baseDepth','0 mm'),('baseDepth','ballastRoofZ'),
        ('ballastShelfY','ballastRoofZ'),('braceY','braceZ'),
        ('seatY-wall*sin(rearTilt)-frontLip*cos(rearTilt)','seatZ-wall*cos(rearTilt)+frontLip*sin(rearTilt)')])
    extrude(s,'02 | Integral rearward wedge','-outerWidth/2','outerWidth',FO.JoinFeatureOperation)

    s=rect(screen,'03 | Bare phone sliding slot','-slotWidth/2','-seatU','slotWidth/2','-(seatU+phoneHeight+10 mm)')
    extrude(s,'03 | Open-top phone pocket','0 mm','slotDepth',FO.CutFeatureOperation)

    s=rect(screen,'04 | Display and top opening','-slotWidth/2+bezelOverlap','-(seatU+bezelOverlap)','slotWidth/2-bezelOverlap','-(seatU+phoneHeight+10 mm)')
    extrude(s,'04 | U-shaped bezel retention','-frontLip-1 mm','frontLip+1 mm',FO.CutFeatureOperation)

    s=yzpoly('05 | Hollow base section',[
        ('cavityFrontY-1 mm*tan(rearTilt)','-1 mm'),
        ('baseDepth-wall','-1 mm'),('baseDepth-wall','ballastRoofZ-wall'),
        ('ballastShelfY-wall/2','ballastRoofZ-wall'),
        ('cavityFrontY+(braceZ-2*wall)*tan(rearTilt)','braceZ-2*wall')])
    extrude(s,'05 | Open underside and ballast roof','-outerWidth/2+wall','outerWidth-2*wall',FO.CutFeatureOperation)

    s=rect(screen,'06 | Large rear cooling window','-phoneLength/2+ventMarginX','-(seatU+ventBottom)',
           'phoneLength/2-ventMarginX','-(seatU+phoneHeight-ventTopMargin)')
    extrude(s,'06 | Rear ventilation and camera clearance','slotDepth','wall+2 mm',FO.CutFeatureOperation)

    s=rect(screen,'07 | Right short-edge USB access','phoneLength/2-2 mm','-(seatU+phoneHeight/2-usbOpening/2)',
           'outerWidth/2+5 mm','-(seatU+phoneHeight/2+usbOpening/2)')
    extrude(s,'07 | Exposed straight USB-C connection','-frontLip-1 mm','backN+frontLip+3 mm',FO.CutFeatureOperation)

    body=c.bRepBodies.item(0);body.name='Acornary Deck | One-piece open-base shell'
    c.isConstructionFolderLightBulbOn=False
    box=body.boundingBox
    report={'features':created,'solid':body.isSolid,'volume_cm3':body.volume,
            'bbox_mm':{'min':[10*a for a in box.minPoint.asArray()],'max':[10*a for a in box.maxPoint.asArray()]},
            'sketches':[{'name':s.name,'fully_constrained':s.isFullyConstrained} for s in c.sketches]}
    OUT.joinpath('validation/03-body.json').write_text(json.dumps(report,indent=2))
    app.activeViewport.fit()
    camera=app.activeViewport.camera
    camera.cameraType=adsk.core.CameraTypes.OrthographicCameraType
    camera.eye=P(20,-30,18);camera.target=P(0,2.8,3.3);camera.upVector=adsk.core.Vector3D.create(0,0,1)
    camera.isFitView=True;app.activeViewport.camera=camera
    print(json.dumps(report))

try:
    run()
except Exception:
    OUT.joinpath('validation/03-error.txt').write_text(traceback.format_exc())
    print(traceback.format_exc())
