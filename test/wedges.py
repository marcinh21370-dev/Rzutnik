import adsk.core, adsk.fusion, traceback


def run(context):
    ui = None
    try:
        app = adsk.core.Application.get()
        ui = app.userInterface
        app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
        design = adsk.fusion.Design.cast(app.activeProduct)
        design.designType = adsk.fusion.DesignTypes.ParametricDesignType
        root = design.rootComponent
        sketches = root.sketches
        planes = root.constructionPlanes
        extrudes = root.features.extrudeFeatures
        combines = root.features.combineFeatures
        moves = root.features.moveFeatures
        removes = root.features.removeFeatures
        fillets = root.features.filletFeatures
        mirrors = root.features.mirrorFeatures
        NEW = adsk.fusion.FeatureOperations.NewBodyFeatureOperation
        CUT = adsk.fusion.FeatureOperations.CutFeatureOperation
        JOIN = adsk.fusion.FeatureOperations.JoinFeatureOperation
        INTERSECT = adsk.fusion.FeatureOperations.IntersectFeatureOperation
        MM = 0.1
        AX = {'X': 0, 'Y': 1, 'Z': 2}
        OTHER = {'X': (1, 2), 'Y': (0, 2), 'Z': (0, 1)}
        BASE ={'X': root.yZConstructionPlane, 'Y': root.xZConstructionPlane, 'Z': root.xYConstructionPlane}
        plane_cache = {}
        state = {'flip': False}

        def pt(x, y, z):
            return adsk.core.Point3D.create(x * MM, y * MM, z * MM)

        def comp(v, axis):
            return (v.x, v.y, v.z)[AX[axis]]

        def plane(axis, c):
            # plaszczyzna konstrukcyjna prostopadla do osi, na wspolrzednej c [mm]
            key = '{}{:.6f}'.format(axis, c)
            if key not in plane_cache:
                if abs(c) < 1e-9:
                    plane_cache[key] = BASE[axis]
                else:
                    s = 1.0 if comp(BASE[axis].geometry.normal, axis) > 0 else -1.0
                    pin = planes.createInput()
                    pin.setByOffset(BASE[axis], adsk.core.ValueInput.createByReal(c * MM * s))
                    cp = planes.add(pin)
                    cp.name = '{} = {:g} mm'.format(axis, c)
                    cp.isLightBulbOn = False
                    plane_cache[key] = cp
            return plane_cache[key]

        def sketch(name, axis, c):
            sk = sketches.add(plane(axis, c))
            sk.name = name
            return sk

        def to_sketch(sk, p):
            q = sk.modelToSketchSpace(pt(p[0], p[1], p[2]))
            return adsk.core.Point3D.create(q.x, q.y, 0)

        def poly(sk, pts, mids=None):
            # zamkniety kontur z punktow 3D (mm) rzutowanych do ukladu szkicu; mids[i] = punkt na luku pts[i] -> pts[i+1]
            lines = sk.sketchCurves.sketchLines
            arcs = sk.sketchCurves.sketchArcs
            q = [to_sketch(sk, p) for p in pts]
            m = [to_sketch(sk, p) if p else None for p in (mids or [None] * len(pts))]
            first = None
            cur = None
            for a in range(len(q)):
                b = (a + 1) % len(q)
                start = cur if cur is not None else q[a]
                end = first if (b == 0 and first is not None) else q[b]
                if m[a] is not None:
                    c = arcs.addByThreePoints(start, m[a], end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                    if s0.geometry.distanceTo(q[b]) < s1.geometry.distanceTo(q[b]):
                        s0, s1 = s1, s0
                else:
                    c = lines.addByTwoPoints(start, end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                if first is None:
                    first = s0
                cur = s1

        def circle(sk, c, r):
            sk.sketchCurves.sketchCircles.addByCenterRadius(to_sketch(sk, c), r * MM)

        def profile(sk):
            if sk.profiles.count == 1:
                return sk.profiles.item(0)
            coll = adsk.core.ObjectCollection.create()
            for i in range(sk.profiles.count):
                coll.add(sk.profiles.item(i))
            return coll

        def normal_sign(sk, axis):
            o = sk.sketchToModelSpace(adsk.core.Point3D.create(0, 0, 0))
            t = sk.sketchToModelSpace(adsk.core.Point3D.create(0, 0, 1))
            return 1.0 if comp(t, axis) - comp(o, axis) > 0 else -1.0

        def extrude(sk, axis, c, sign, length, op, target, name):
            # wyciagniecie od plaszczyzny c wzdluz osi (sign = +1/-1) o length [mm]
            positive = normal_sign(sk, axis) * sign > 0
            if state['flip']:
                positive = not positive

            def make(pos):
                ei = extrudes.createInput(profile(sk), op)
                dist = adsk.fusion.DistanceExtentDefinition.create(adsk.core.ValueInput.createByReal(length * MM))
                if pos:
                    ei.setOneSideExtent(dist, adsk.fusion.ExtentDirections.PositiveExtentDirection)
                else:
                    ei.setOneSideExtent(dist, adsk.fusion.ExtentDirections.NegativeExtentDirection)
                if target is not None:
                    ei.participantBodies = [target]
                f = extrudes.add(ei)
                f.name = name
                return f

            f = make(positive)
            sk.isVisible = False
            if op != NEW:
                return f
            body = f.bodies.item(0)
            lo = comp(body.boundingBox.minPoint, axis) / MM
            want = c if sign > 0 else c - length
            wrong = c - length if sign > 0 else c
            if abs(lo - want) > abs(lo - wrong):
                # kontrola kierunku: bryla poszla w przeciwna strone - popraw i zapamietaj
                f.deleteMe()
                state['flip'] = not state['flip']
                f = make(not positive)
                body = f.bodies.item(0)
            body.name = name.split(' ')[0]
            return body

        def combine(target, tools, op, name):
            coll = adsk.core.ObjectCollection.create()
            for t in tools:
                coll.add(t)
            ci = combines.createInput(target, coll)
            ci.operation = op
            ci.isKeepToolBodies = False
            ci.isNewComponent = False
            f = combines.add(ci)
            f.name = name
            return f

        def move_body(body, m, name):
            coll = adsk.core.ObjectCollection.create()
            coll.add(body)
            if hasattr(moves, 'createInput2'):
                mi = moves.createInput2(coll)
                mi.defineAsFreeMove(m)
            else:
                mi = moves.createInput(coll, m)
            f = moves.add(mi)
            f.name = name
            return f

        def rotate(body, axis, p, deg, name):
            # obrot jak ROTATE3D: os przez punkt p [mm], kat w stopniach (regula prawej dloni)
            m = adsk.core.Matrix3D.create()
            v = adsk.core.Vector3D.create(axis[0], axis[1], axis[2])
            m.setToRotation(deg * 3.141592653589793 / 180.0, v, pt(p[0], p[1], p[2]))
            return move_body(body, m, name)

        def translate(body, d, name):
            m = adsk.core.Matrix3D.create()
            m.translation = adsk.core.Vector3D.create(d[0] * MM, d[1] * MM, d[2] * MM)
            return move_body(body, m, name)

        def mirror_copy(body, axis, c, name):
            # kopia lustrzana bryly wzgledem plaszczyzny prostopadlej do osi axis w punkcie c [mm]
            coll = adsk.core.ObjectCollection.create()
            coll.add(body)
            mi = mirrors.createInput(coll, plane(axis, c))
            mi.isCombine = False
            f = mirrors.add(mi)
            f.name = name
            if f.bodies.count < 1:
                raise Exception('MIRROR3D: brak nowej bryly (' + name + ')')
            b = f.bodies.item(0)
            b.name = name
            return b

        def arc_poly(sk, pts, arc_at, mid):
            # zamkniety kontur z punktow 3D [mm]; odcinek pts[arc_at] -> pts[arc_at + 1] jest lukiem przez mid
            lines = sk.sketchCurves.sketchLines
            arcs = sk.sketchCurves.sketchArcs
            q = [to_sketch(sk, p) for p in pts]
            m = to_sketch(sk, mid)
            first = None
            cur = None
            for a in range(len(q)):
                b = (a + 1) % len(q)
                start = cur if cur is not None else q[a]
                end = first if (b == 0 and first is not None) else q[b]
                if a == arc_at:
                    c = arcs.addByThreePoints(start, m, end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                    if s0.geometry.distanceTo(q[b]) < s1.geometry.distanceTo(q[b]):
                        s0, s1 = s1, s0
                else:
                    c = lines.addByTwoPoints(start, end)
                    s0, s1 = c.startSketchPoint, c.endSketchPoint
                if first is None:
                    first = s0
                cur = s1

        def corner_pt(axis, e, t, s1, s2, c):
            i, j = OTHER[axis]
            v = [0.0, 0.0, 0.0]
            v[i] = e[0] + t[0] * s1
            v[j] = e[1] + t[1] * s2
            v[AX[axis]] = c
            return v

        def plane_face(f, i, j):
            g = f.geometry
            if g.surfaceType != adsk.core.SurfaceTypes.PlaneSurfaceType:
                return False
            n = (g.normal.x, g.normal.y, g.normal.z)
            return abs(abs(n[i]) - 1.0) < 1e-6 or abs(abs(n[j]) - 1.0) < 1e-6

        def fillet(body, axis, e, t, r, a0, a1, convex, name):
            # zaokraglenie krawedzi rownoleglej do osi axis: e = polozenie krawedzi w dwoch pozostalych osiach [mm],
            # t = kierunki (+1/-1), w ktorych od krawedzi biegna jej sciany, a0..a1 = zakres krawedzi wzdluz osi [mm]
            i, j = OTHER[axis]
            k = AX[axis]
            tol = 0.002
            edges = adsk.core.ObjectCollection.create()
            total = 0.0
            for ed in body.edges:
                if ed.geometry.curveType != adsk.core.Curve3DTypes.Line3DCurveType:
                    continue
                p = ed.startVertex.geometry
                q = ed.endVertex.geometry
                p = (p.x / MM, p.y / MM, p.z / MM)
                q = (q.x / MM, q.y / MM, q.z / MM)
                if max(abs(p[i] - e[0]), abs(q[i] - e[0]), abs(p[j] - e[1]), abs(q[j] - e[1])) > tol:
                    continue
                lo, hi = min(p[k], q[k]), max(p[k], q[k])
                if hi - lo < tol or lo < a0 - tol or hi > a1 + tol:
                    continue
                if not all(plane_face(f, i, j) for f in ed.faces):
                    continue
                edges.add(ed)
                total += hi - lo
            d = min(0.05, r / 4.0)
            probe = corner_pt(axis, e, t, d, d, (a0 + a1) / 2.0)
            inside = body.pointContainment(pt(probe[0], probe[1], probe[2])) == adsk.fusion.PointContainment.PointInsidePointContainment
            if edges.count > 0 and abs(total - (a1 - a0)) < 0.01 and inside == convex:
                fi = fillets.createInput()
                rv = adsk.core.ValueInput.createByReal(r * MM)
                if hasattr(fi, 'edgeSetInputs'):
                    fi.edgeSetInputs.addConstantRadiusEdgeSet(edges, rv, False)
                else:
                    fi.addConstantRadiusEdgeSet(edges, rv, False)
                fi.isRollingBallCorner = True
                f = fillets.add(fi)
                f.name = name
                return f
            # krawedz niejednoznaczna: to samo narzedzie co w AutoLISP (kwadrat R minus luk R)
            s = r - r / 1.4142135623730951
            lo, hi = a0, a1
            if convex:
                ring, arc_at = [(-1.0, -1.0), (r, -1.0), (r, 0.0), (0.0, r), (-1.0, r)], 2
            else:
                ring, arc_at = [(0.0, 0.0), (r, 0.0), (0.0, r)], 1
            sk = sketch(name, axis, lo)
            arc_poly(sk, [corner_pt(axis, e, t, a, b, lo) for a, b in ring], arc_at, corner_pt(axis, e, t, s, s, lo))
            if convex:
                return extrude(sk, axis, lo, 1, hi - lo, CUT, body, name)
            piece = extrude(sk, axis, lo, 1, hi - lo, NEW, None, name)
            return combine(body, [piece], JOIN, name)

        # ================= MODEL (mm, uklad WCS, Z w gore) =================

        # b1: BOX "-10,-10,-10" _L 380 20 10
        sk = sketch('b1 BOX', 'Z', -10)
        poly(sk, [(-10, -10, -10), (370, -10, -10), (370, 10, -10), (-10, 10, -10)])
        b1 = extrude(sk, 'Z', -10, 1, 10, NEW, None, 'b1 BOX')

        # b2: WEDGE "0,-5,-5" _L 20 12 16
        sk = sketch('b2 WEDGE', 'Y', -5)
        poly(sk, [(0, -5, -5), (20, -5, -5), (0, -5, 11)])
        b2 = extrude(sk, 'Y', -5, 1, 12, NEW, None, 'b2 WEDGE')

        # UNION b1 b2
        combine(b1, [b2], JOIN, 'UNION b1 b2')

        # b3: WEDGE "30,-5,-5" _L 20 12 16 + ROTATE3D _Z "40,1,3" 180
        sk = sketch('b3 WEDGE', 'Y', 7)
        poly(sk, [(50, 7, -5), (30, 7, -5), (50, 7, 11)])
        b3 = extrude(sk, 'Y', 7, -1, 12, NEW, None, 'b3 WEDGE')

        # UNION b1 b3
        combine(b1, [b3], JOIN, 'UNION b1 b3')

        # b4: WEDGE "60,-5,-5" _L 20 12 16 + ROTATE3D _X "70,1,3" 180
        sk = sketch('b4 WEDGE', 'Y', 7)
        poly(sk, [(60, 7, 11), (80, 7, 11), (60, 7, -5)])
        b4 = extrude(sk, 'Y', 7, -1, 12, NEW, None, 'b4 WEDGE')

        # UNION b1 b4
        combine(b1, [b4], JOIN, 'UNION b1 b4')

        # b5: WEDGE "90,-5,-5" _L 20 12 16 + ROTATE3D _Y "100,1,3" 180
        sk = sketch('b5 WEDGE', 'Y', -5)
        poly(sk, [(110, -5, 11), (90, -5, 11), (110, -5, -5)])
        b5 = extrude(sk, 'Y', -5, 1, 12, NEW, None, 'b5 WEDGE')

        # UNION b1 b5
        combine(b1, [b5], JOIN, 'UNION b1 b5')

        # b6: WEDGE "124,-9,-5" _L 12 20 16 + ROTATE3D _Z "130,1,3" 90
        sk = sketch('b6 WEDGE', 'X', 140)
        poly(sk, [(140, -5, -5), (140, 7, -5), (140, -5, 11)])
        b6 = extrude(sk, 'X', 140, -1, 20, NEW, None, 'b6 WEDGE')

        # UNION b1 b6
        combine(b1, [b6], JOIN, 'UNION b1 b6')

        # b7: WEDGE "154,-9,-5" _L 12 20 16 + ROTATE3D _Z "160,1,3" -90
        sk = sketch('b7 WEDGE', 'X', 150)
        poly(sk, [(150, 7, -5), (150, -5, -5), (150, 7, 11)])
        b7 = extrude(sk, 'X', 150, 1, 20, NEW, None, 'b7 WEDGE')

        # UNION b1 b7
        combine(b1, [b7], JOIN, 'UNION b1 b7')

        # b8: WEDGE "184,-9,-5" _L 12 20 16 + ROTATE3D _X "190,1,3" 180 + ROTATE3D _Z "190,1,3" 90
        sk = sketch('b8 WEDGE', 'X', 180)
        poly(sk, [(180, -5, 11), (180, 7, 11), (180, -5, -5)])
        b8 = extrude(sk, 'X', 180, 1, 20, NEW, None, 'b8 WEDGE')

        # UNION b1 b8
        combine(b1, [b8], JOIN, 'UNION b1 b8')

        # b9: WEDGE "214,-9,-5" _L 12 20 16 + ROTATE3D _X "220,1,3" 180 + ROTATE3D _Z "220,1,3" -90
        sk = sketch('b9 WEDGE', 'X', 230)
        poly(sk, [(230, 7, 11), (230, -5, 11), (230, 7, -5)])
        b9 = extrude(sk, 'X', 230, -1, 20, NEW, None, 'b9 WEDGE')

        # UNION b1 b9
        combine(b1, [b9], JOIN, 'UNION b1 b9')

        # b10: WEDGE "240,-7,-3" _L 20 16 12 + ROTATE3D _X "250,1,3" -90
        sk = sketch('b10 WEDGE', 'Z', 11)
        poly(sk, [(240, -5, 11), (260, -5, 11), (240, 7, 11)])
        b10 = extrude(sk, 'Z', 11, -1, 16, NEW, None, 'b10 WEDGE')

        # UNION b1 b10
        combine(b1, [b10], JOIN, 'UNION b1 b10')

        # b11: WEDGE "270,-7,-3" _L 20 16 12 + ROTATE3D _X "280,1,3" 90 + ROTATE3D _Z "280,1,3" 180
        sk = sketch('b11 WEDGE', 'Z', -5)
        poly(sk, [(290, -5, -5), (270, -5, -5), (290, 7, -5)])
        b11 = extrude(sk, 'Z', -5, 1, 16, NEW, None, 'b11 WEDGE')

        # UNION b1 b11
        combine(b1, [b11], JOIN, 'UNION b1 b11')

        # b12: WEDGE "300,-7,-3" _L 20 16 12 + ROTATE3D _X "310,1,3" 90
        sk = sketch('b12 WEDGE', 'Z', -5)
        poly(sk, [(300, 7, -5), (320, 7, -5), (300, -5, -5)])
        b12 = extrude(sk, 'Z', -5, 1, 16, NEW, None, 'b12 WEDGE')

        # UNION b1 b12
        combine(b1, [b12], JOIN, 'UNION b1 b12')

        # b13: WEDGE "330,-7,-3" _L 20 16 12 + ROTATE3D _X "340,1,3" 90 + ROTATE3D _Y "340,1,3" 180
        sk = sketch('b13 WEDGE', 'Z', 11)
        poly(sk, [(350, 7, 11), (330, 7, 11), (350, -5, 11)])
        b13 = extrude(sk, 'Z', 11, -1, 16, NEW, None, 'b13 WEDGE')

        # UNION b1 b13
        combine(b1, [b13], JOIN, 'UNION b1 b13')

        # b14: PLINE (5 pkt) na Z-10 + EXTRUDE 20 + ROTATE3D _X "0,0,0" -90
        sk = sketch('b14 EXTRUDE', 'Y', -10)
        poly(sk, [(0, -10, 30), (10, -10, 30), (40, -10, 10), (40, -10, 0), (0, -10, 0)])
        b14 = extrude(sk, 'Y', -10, 1, 20, NEW, None, 'b14 EXTRUDE')

        # b15: PLINE (3 pkt) na Z300 + EXTRUDE 15 + ROTATE3D _Y "0,0,0" 90
        sk = sketch('b15 EXTRUDE', 'X', 300)
        poly(sk, [(300, -10, 0), (300, 10, 0), (300, 0, 25)])
        b15 = extrude(sk, 'X', 300, 1, 15, NEW, None, 'b15 EXTRUDE')

        # UNION b1 b14 b15
        combine(b1, [b14, b15], JOIN, 'UNION b1 b14 b15')

        # SUBTRACT b1 - b16: CYLINDER "100,-11,-5" R3 H22 + ROTATE3D _X "100,-11,-5" -90
        sk = sketch('b16 CYLINDER', 'Y', -11)
        circle(sk, (100, -11, -5), 3)
        extrude(sk, 'Y', -11, 1, 22, CUT, b1, 'SUBTRACT b1 - b16')

        # SUBTRACT b1 - b17: CYLINDER "-11,0,-5" R2 H400 + ROTATE3D _Y "-11,0,-5" 90
        sk = sketch('b17 CYLINDER', 'X', -11)
        circle(sk, (-11, 0, -5), 2)
        extrude(sk, 'X', -11, 1, 400, CUT, b1, 'SUBTRACT b1 - b17')

        # FILLET b1: R3, krawedz rownolegla do X w (10, 0), -10..370 mm, zewnetrzne
        fillet(b1, 'X', (10, 0), (-1, -1), 3, -10, 370, True, 'b1 FILLET R3')

        # ================= wynik =================
        b1.name = 'kliny'
        try:
            vp = app.activeViewport
            cam = vp.camera
            cam.isSmoothTransition = False
            cam.target = pt(180, 0, 10)
            cam.eye = pt(-580, -760, 770)
            cam.upVector = adsk.core.Vector3D.create(0, 0, 1)
            vp.camera = cam
            vp.fit()
        except Exception:
            pass
        vol = 0.0
        for i in range(root.bRepBodies.count):
            vol += root.bRepBodies.item(i).physicalProperties.volume * 1000.0
        ui.messageBox('Model gotowy.\nBryly: {}\nObjetosc: {:.1f} mm3 (podglad: 105250.5 mm3)'.format(root.bRepBodies.count, vol))
    except Exception:
        if ui:
            ui.messageBox('Blad skryptu:\n{}'.format(traceback.format_exc()))
