"""Create the native Fusion parametric document. Run inside Fusion Python."""
import adsk.core, adsk.fusion, json, traceback
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent

def run(_context=''):
    app = adsk.core.Application.get()
    doc = app.activeDocument if app.activeDocument and app.activeDocument.name == 'Acornary Deck' else app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
    doc.name = 'Acornary Deck'
    design = adsk.fusion.Design.cast(app.activeProduct)
    design.designType = adsk.fusion.DesignTypes.ParametricDesignType
    design.unitsManager.distanceDisplayUnits = adsk.fusion.DistanceUnits.MillimeterDistanceUnits
    root = design.rootComponent
    params = [
        ('phoneLength','145.6 mm','mm','Pixel 3 nominal length; Google specifications. Landscape X.'),
        ('phoneHeight','68.2 mm','mm','Pixel 3 nominal width, vertical in landscape.'),
        ('phoneThickness','7.9 mm','mm','Nominal body thickness. Camera relief is separate.'),
        ('sideClearance','0.4 mm','mm','Per-side sliding clearance; trial fit required.'),
        ('faceClearance','0.5 mm','mm','Each face clearance; adjust after fit coupon.'),
        ('wall','2.8 mm','mm','Nominal structural wall.'),
        ('frontLip','1.8 mm','mm','Front retaining lip thickness.'),
        ('bezelOverlap','1.6 mm','mm','Retaining overlap onto black bezel only.'),
        ('topExposure','3 mm','mm','Phone projects above side rails; no top closure.'),
        ('rearTilt','12 deg','deg','Screen recline from vertical.'),
        ('seatY','6 mm','mm','Phone-front bottom datum, from front of footprint.'),
        ('seatZ','9 mm','mm','Phone bottom seat height above desk.'),
        ('baseDepth','65 mm','mm','Rearward tabletop support depth.'),
        ('baseFront','1 mm','mm','Front edge of support footprint.'),
        ('ballastRoofZ','14 mm','mm','Outside top of low rear ballast shelf.'),
        ('ballastShelfY','41 mm','mm','Front edge of flat ballast bonding shelf.'),
        ('braceHeightU','30 mm','mm','Rear wedge attachment along phone height.'),
        ('usbOpening','18 mm','mm','Generous opening along phone short edge; plug trial required.'),
        ('ventMarginX','6 mm','mm','Rear opening setback from phone side.'),
        ('ventBottom','7 mm','mm','Rear opening lower edge; clears camera reference envelope.'),
        ('ventTopMargin','8 mm','mm','Rear upper crossbar.'),
        ('edgeRadius','0.65 mm','mm','Small non-contact edge rounding.'),
        ('slotWidth','phoneLength+2*sideClearance','mm','Derived clear slot width.'),
        ('slotDepth','phoneThickness+2*faceClearance','mm','Derived clear thickness.'),
        ('outerWidth','slotWidth+2*wall','mm','Overall outside width.'),
        ('frameTop','phoneHeight-topExposure','mm','Top of guide rails above seat.'),
        ('backN','slotDepth+wall','mm','Back of cradle in phone-normal coordinates.'),
        ('seatU','seatY*sin(rearTilt)+seatZ*cos(rearTilt)','mm','Seat coordinate in inclined sketch.'),
        ('screenOffset','seatY*cos(rearTilt)-seatZ*sin(rearTilt)','mm','Signed inclined plane offset.'),
        ('braceY','seatY+braceHeightU*sin(rearTilt)+backN*cos(rearTilt)','mm','Derived rear wedge apex Y.'),
        ('braceZ','seatZ+braceHeightU*cos(rearTilt)-backN*sin(rearTilt)','mm','Derived rear wedge apex Z.'),
        ('cavityFrontY','seatY-seatZ*tan(rearTilt)+backN/cos(rearTilt)+1 mm','mm','Open underside starts behind cradle back.'),
    ]
    for name, expr, units, desc in params:
        design.userParameters.add(name, adsk.core.ValueInput.createByString(expr), units, desc)
    occ = root.occurrences.addNewComponent(adsk.core.Matrix3D.create())
    c = occ.component
    c.name = 'Acornary Deck | Print body'
    planes = c.constructionPlanes
    inp = planes.createInput()
    inp.setByAngle(c.xConstructionAxis, adsk.core.ValueInput.createByString('-rearTilt'), c.xZConstructionPlane)
    tilted = planes.add(inp); tilted.name = 'Datum | 12 degree screen recline'
    inp = planes.createInput()
    inp.setByOffset(tilted, adsk.core.ValueInput.createByString('screenOffset'))
    screen = planes.add(inp); screen.name = 'Datum | Phone screen front'
    sk = c.sketches.add(screen); sk.name = 'Probe | Coordinate axes'
    p = lambda x,y,z: adsk.core.Point3D.create(x,y,z)
    info = {
        'document':doc.name, 'component':c.name,
        'sketchOrigin':sk.sketchToModelSpace(p(0,0,0)).asArray(),
        'sketchX':sk.sketchToModelSpace(p(1,0,0)).asArray(),
        'sketchY':sk.sketchToModelSpace(p(0,1,0)).asArray(),
        'seatSketch':sk.modelToSketchSpace(p(0,0.6,0.9)).asArray(),
        'normal':screen.geometry.normal.asArray(),
        'parameters':{a.name:a.expression for a in design.userParameters},
    }
    sk.deleteMe()
    OUT.joinpath('validation/01-initialize.json').write_text(json.dumps(info,indent=2))
    print(json.dumps(info))

try:
    run()
except Exception:
    OUT.joinpath('validation/01-error.txt').write_text(traceback.format_exc())
    print(traceback.format_exc())
