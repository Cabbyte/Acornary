import adsk.core, adsk.fusion, json
from pathlib import Path
OUT = Path(__file__).resolve().parent.parent
classes=[adsk.fusion.SketchDimensions.addDistanceDimension,adsk.fusion.SketchDimensions.addAngularDimension,adsk.fusion.GeometricConstraints.addCoincident,adsk.fusion.ConstructionPlaneInput.setByPlane,adsk.fusion.ConstructionPlaneInput.setByAngle,adsk.fusion.ExtrudeFeatureInput.setOneSideExtent,adsk.fusion.FilletEdgeSetInputs.addConstantRadiusEdgeSet,adsk.fusion.ExportManager.createFusionArchiveExportOptions,adsk.fusion.STLExportOptions]
open(OUT / "validation/api-docs.txt","w").write("\n\n".join(str(x)+"\n"+str(x.__doc__) for x in classes))
print("API docs saved")
