#!/usr/bin/env python3
"""Ścisła atrapa API Fusion (adsk.core / adsk.fusion) dla podzbioru: szkice na płaszczyznach,
modelToSketchSpace, linie, okręgi, profile, extrude (NewBody/Cut + participantBodies),
combine, move (createInput2/defineAsFreeMove), remove, kamera. Geometria liczona manifold3d (cm).

Warianty orientacji płaszczyzn i znaku kierunku extrude pozwalają sprawdzić, że skrypt
nie zależy od założeń o orientacji szkiców.

Użycie: python3 fusion_mock.py skrypt.py [--variant A|B] [--flipext] [--png out.png]
"""
import argparse
import importlib.util
import math
import sys
import types

import numpy as np
from manifold3d import CrossSection, Manifold, set_circular_segments

set_circular_segments(96)


class MockError(Exception):
    pass


class Strict:
    _n = 'obiekt'

    def __getattr__(self, k):
        raise MockError(f'{self._n}.{k} - nieobslugiwane przez atrape')


LOG = []
CFG = {'variant': 'A', 'flipext': False}


# ---------------------------------------------------------------- core
class Point3D(Strict):
    _n = 'Point3D'

    def __init__(self, x=0.0, y=0.0, z=0.0):
        self.__dict__.update(x=float(x), y=float(y), z=float(z))

    @staticmethod
    def create(x=0.0, y=0.0, z=0.0):
        return Point3D(x, y, z)

    def a(self):
        return np.array([self.x, self.y, self.z])

    def distanceTo(self, o):
        return float(np.linalg.norm(self.a() - o.a()))


class Curve3DTypes:
    Line3DCurveType = 0
    Arc3DCurveType = 1
    Circle3DCurveType = 2


class SurfaceTypes:
    PlaneSurfaceType = 0
    CylinderSurfaceType = 1


class PointContainment:
    PointInsidePointContainment = 0
    PointOnPointContainment = 1
    PointOutsidePointContainment = 2
    UnknownPointContainment = 3


class Vector3D(Point3D):
    _n = 'Vector3D'

    @staticmethod
    def create(x=0.0, y=0.0, z=0.0):
        return Vector3D(x, y, z)


class Matrix3D(Strict):
    _n = 'Matrix3D'

    def __init__(self):
        self.__dict__['m'] = np.eye(4)

    @staticmethod
    def create():
        return Matrix3D()

    def setToRotation(self, angle, axis, origin):
        a = axis.a() / np.linalg.norm(axis.a())
        c, s = math.cos(angle), math.sin(angle)
        x, y, z = a
        R = np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                      [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                      [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])
        o = origin.a()
        m = np.eye(4)
        m[:3, :3] = R
        m[:3, 3] = o - R @ o
        self.__dict__['m'] = m
        return True

    def __setattr__(self, k, v):
        if k == 'translation':
            self.m[:3, 3] = v.a()
            return
        raise MockError(f'Matrix3D.{k} = ... - nieobslugiwane')


class ValueInput(Strict):
    _n = 'ValueInput'

    def __init__(self, v):
        self.__dict__['v'] = float(v)

    @staticmethod
    def createByReal(v):
        return ValueInput(v)


class ObjectCollection(Strict):
    _n = 'ObjectCollection'

    def __init__(self):
        self.__dict__['items'] = []

    @staticmethod
    def create():
        return ObjectCollection()

    def add(self, o):
        self.items.append(o)
        return True

    @property
    def count(self):
        return len(self.items)

    def item(self, i):
        return self.items[i]


class DocumentTypes:
    FusionDesignDocumentType = 0


class Camera(Strict):
    _n = 'Camera'

    def __init__(self):
        self.__dict__.update(isSmoothTransition=True, target=Point3D(), eye=Point3D(1, 1, 1), upVector=Vector3D(0, 0, 1))

    def __setattr__(self, k, v):
        if k in ('isSmoothTransition', 'target', 'eye', 'upVector', 'isFitView'):
            self.__dict__[k] = v
            return
        raise MockError(f'Camera.{k} - nieobslugiwane')


class Viewport(Strict):
    _n = 'Viewport'

    def __init__(self):
        self.__dict__['_cam'] = Camera()

    @property
    def camera(self):
        return self._cam

    @camera.setter
    def camera(self, c):
        self.__dict__['_cam'] = c

    def __setattr__(self, k, v):
        if k == 'camera':
            self.__dict__['_cam'] = v
            return
        raise MockError(f'Viewport.{k} - nieobslugiwane')

    def fit(self):
        return True


class UserInterface(Strict):
    _n = 'UserInterface'

    def messageBox(self, text, *a, **k):
        LOG.append(text)
        return 0


class Documents(Strict):
    _n = 'Documents'

    def __init__(self, app):
        self.__dict__['app'] = app

    def add(self, t, *a):
        self.app.__dict__['_design'] = Design()
        return object()


class Application(Strict):
    _n = 'Application'
    _inst = None

    def __init__(self):
        self.__dict__.update(userInterface=UserInterface(), activeViewport=Viewport(), _design=None)
        self.__dict__['documents'] = Documents(self)

    @staticmethod
    def get():
        if Application._inst is None:
            Application._inst = Application()
        return Application._inst

    @property
    def activeProduct(self):
        return self._design


# ---------------------------------------------------------------- fusion
class DesignTypes:
    DirectDesignType = 0
    ParametricDesignType = 1


class FeatureOperations:
    JoinFeatureOperation = 0
    CutFeatureOperation = 1
    IntersectFeatureOperation = 2
    NewBodyFeatureOperation = 3
    NewComponentFeatureOperation = 4


class ExtentDirections:
    PositiveExtentDirection = 0
    NegativeExtentDirection = 1
    SymmetricExtentDirection = 2


class DistanceExtentDefinition(Strict):
    _n = 'DistanceExtentDefinition'

    def __init__(self, v):
        self.__dict__['d'] = v.v

    @staticmethod
    def create(v):
        return DistanceExtentDefinition(v)


class BoundingBox3D(Strict):
    _n = 'BoundingBox3D'

    def __init__(self, lo, hi):
        self.__dict__.update(minPoint=Point3D(*lo), maxPoint=Point3D(*hi))


class PhysicalProperties(Strict):
    _n = 'PhysicalProperties'

    def __init__(self, v):
        self.__dict__['volume'] = v


class BRepBody(Strict):
    _n = 'BRepBody'

    def __init__(self, design, mf):
        self.__dict__.update(design=design, mf=mf, name='Body', alive=True)

    def __setattr__(self, k, v):
        if k == 'name':
            self.__dict__['name'] = v
            return
        raise MockError(f'BRepBody.{k} - nieobslugiwane')

    @property
    def boundingBox(self):
        b = self.mf.bounding_box()
        return BoundingBox3D(b[:3], b[3:])

    @property
    def physicalProperties(self):
        return PhysicalProperties(self.mf.volume())

    @property
    def isValid(self):
        return self.alive

    @property
    def edges(self):
        LOG_EDGES.append(1)
        return EdgeList(_mesh_edges(self))

    def pointContainment(self, p):
        if not isinstance(p, Point3D):
            raise MockError('pointContainment wymaga Point3D')
        e = 1e-4
        cube = Manifold.cube([2 * e, 2 * e, 2 * e]).translate([p.x - e, p.y - e, p.z - e])
        v = (self.mf ^ cube).volume()
        full = (2 * e) ** 3
        if v > full * 0.999:
            return PointContainment.PointInsidePointContainment
        if v < full * 0.001:
            return PointContainment.PointOutsidePointContainment
        return PointContainment.PointOnPointContainment


LOG_EDGES = []


class EdgeGeom(Strict):
    _n = 'Curve3D'

    def __init__(self):
        self.__dict__['curveType'] = Curve3DTypes.Line3DCurveType


class Vertex(Strict):
    _n = 'BRepVertex'

    def __init__(self, p):
        self.__dict__['geometry'] = Point3D(*p)


class FaceGeom(Strict):
    _n = 'Plane(face)'

    def __init__(self, n):
        self.__dict__.update(surfaceType=SurfaceTypes.PlaneSurfaceType, normal=Vector3D(*n))


class Face(Strict):
    _n = 'BRepFace'

    def __init__(self, n):
        self.__dict__['geometry'] = FaceGeom(n)


class Edge(Strict):
    _n = 'BRepEdge'

    def __init__(self, body, p, q, n1, n2, d1, d2):
        self.__dict__.update(body=body, p=np.array(p), q=np.array(q), n1=n1, n2=n2, d1=d1, d2=d2,
                             geometry=EdgeGeom(), startVertex=Vertex(p), endVertex=Vertex(q))

    @property
    def faces(self):
        return [Face(self.n1), Face(self.n2)]

    @property
    def length(self):
        return float(np.linalg.norm(self.q - self.p))


class EdgeList(Strict):
    _n = 'BRepEdges'

    def __init__(self, items):
        self.__dict__['items'] = items

    def __iter__(self):
        return iter(self.items)

    @property
    def count(self):
        return len(self.items)

    def item(self, i):
        return self.items[i]


def _mesh_edges(body):
    """Krawedzie charakterystyczne siatki manifold (kat dwuscienny > 10 st.) jako odcinki BRepEdge [cm]."""
    m = body.mf.to_mesh()
    V = np.asarray(m.vert_properties)[:, :3]
    T = np.asarray(m.tri_verts)
    N = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = N / np.maximum(np.linalg.norm(N, axis=1)[:, None], 1e-30)
    adj = {}
    for ti, (a, b, c) in enumerate(T):
        for u, v, w in ((a, b, c), (b, c, a), (c, a, b)):
            adj.setdefault((min(u, v), max(u, v)), []).append((ti, w))
    out = []
    cos10 = math.cos(math.radians(10))
    for (u, v), ts in adj.items():
        if len(ts) != 2:
            continue
        (t1, w1), (t2, w2) = ts
        if float(N[t1] @ N[t2]) > cos10:
            continue
        p, q = V[u], V[v]
        ax = (q - p) / np.linalg.norm(q - p)

        def perp(w):
            d = V[w] - p
            d = d - ax * float(d @ ax)
            return d / np.linalg.norm(d)
        out.append(Edge(body, p.tolist(), q.tolist(), N[t1].tolist(), N[t2].tolist(), perp(w1), perp(w2)))
    return out


class Plane(Strict):
    _n = 'Plane'

    def __init__(self, origin, normal, u, v):
        self.__dict__.update(o=np.array(origin, float), n=np.array(normal, float), u=np.array(u, float), v=np.array(v, float))

    @property
    def normal(self):
        return Vector3D(*self.n)

    @property
    def origin(self):
        return Point3D(*self.o)


class ConstructionPlane(Strict):
    _n = 'ConstructionPlane'

    def __init__(self, plane, name):
        self.__dict__.update(_pl=plane, name=name, isLightBulbOn=True)

    @property
    def geometry(self):
        return self._pl

    def __setattr__(self, k, v):
        if k in ('name', 'isLightBulbOn'):
            self.__dict__[k] = v
            return
        raise MockError(f'ConstructionPlane.{k} - nieobslugiwane')


class ConstructionPlaneInput(Strict):
    _n = 'ConstructionPlaneInput'

    def __init__(self):
        self.__dict__['spec'] = None

    def setByOffset(self, planar, offset):
        self.__dict__['spec'] = (planar, offset.v)
        return True


class ConstructionPlanes(Strict):
    _n = 'ConstructionPlanes'

    def __init__(self):
        self.__dict__['items'] = []

    def createInput(self):
        return ConstructionPlaneInput()

    def add(self, inp):
        base, off = inp.spec
        pl = base.geometry
        np_ = Plane(pl.o + pl.n * off, pl.n, pl.u, pl.v)
        cp = ConstructionPlane(np_, 'Plane')
        self.items.append(cp)
        return cp


class SketchPoint(Strict):
    _n = 'SketchPoint'

    def __init__(self, p):
        self.__dict__['p'] = np.array([p.x, p.y, p.z])

    @property
    def geometry(self):
        return Point3D(*self.p)


class SketchLine(Strict):
    _n = 'SketchLine'

    def __init__(self, a, b):
        self.__dict__.update(startSketchPoint=a, endSketchPoint=b)


class SketchLines(Strict):
    _n = 'SketchLines'

    def __init__(self, sk):
        self.__dict__['sk'] = sk

    def addByTwoPoints(self, a, b):
        pa = a if isinstance(a, SketchPoint) else SketchPoint(a)
        pb = b if isinstance(b, SketchPoint) else SketchPoint(b)
        ln = SketchLine(pa, pb)
        self.sk.lines.append(ln)
        return ln


class SketchCircles(Strict):
    _n = 'SketchCircles'

    def __init__(self, sk):
        self.__dict__['sk'] = sk

    def addByCenterRadius(self, c, r):
        self.sk.circles.append((np.array([c.x, c.y, c.z]), float(r)))
        return object()


class SketchArc(Strict):
    _n = 'SketchArc'

    def __init__(self, a, b, pts):
        self.__dict__.update(startSketchPoint=a, endSketchPoint=b, pts=pts)


class SketchArcs(Strict):
    _n = 'SketchArcs'

    def __init__(self, sk):
        self.__dict__['sk'] = sk

    def addByThreePoints(self, a, m, b):
        if not isinstance(m, Point3D) or isinstance(m, SketchPoint):
            raise MockError('addByThreePoints: srodkowy punkt musi byc Point3D')
        pa = a if isinstance(a, SketchPoint) else SketchPoint(a)
        pb = b if isinstance(b, SketchPoint) else SketchPoint(b)
        A, M, B = pa.p[:2], np.array([m.x, m.y]), pb.p[:2]
        if abs(m.z) > 1e-9 or abs(pa.p[2]) > 1e-9 or abs(pb.p[2]) > 1e-9:
            raise MockError('luk poza plaszczyzna szkicu')
        ax, ay = A
        bx, by = M
        cx, cy = B
        dd = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
        if abs(dd) < 1e-15:
            raise MockError('luk: punkty wspolliniowe')
        ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / dd
        uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / dd
        C = np.array([ux, uy])
        r = np.linalg.norm(A - C)
        t0 = math.atan2(*(A - C)[::-1])
        tm = math.atan2(*(M - C)[::-1])
        t1 = math.atan2(*(B - C)[::-1])
        ccw = ((tm - t0) % (2 * math.pi)) < ((t1 - t0) % (2 * math.pi))
        sweep = (t1 - t0) % (2 * math.pi) if ccw else -((t0 - t1) % (2 * math.pi))
        n = 48
        pts = [np.array([C[0] + r * math.cos(t0 + sweep * k / n), C[1] + r * math.sin(t0 + sweep * k / n), 0.0]) for k in range(n + 1)]
        pts[0], pts[-1] = pa.p.copy(), pb.p.copy()
        # Fusion: luki sa zawsze przeciwnie do ruchu wskazowek zegara - przy kierunku CW zamienia poczatek z koncem
        arc = SketchArc(pa, pb, pts) if ccw else SketchArc(pb, pa, pts[::-1])
        self.sk.arcs.append(arc)
        return arc


class SketchCurves(Strict):
    _n = 'SketchCurves'

    def __init__(self, sk):
        self.__dict__.update(sketchLines=SketchLines(sk), sketchCircles=SketchCircles(sk), sketchArcs=SketchArcs(sk))


class Profile(Strict):
    _n = 'Profile'

    def __init__(self, sk, cs):
        self.__dict__.update(sk=sk, cs=cs)


class Profiles(Strict):
    _n = 'Profiles'

    def __init__(self, items):
        self.__dict__['items'] = items

    @property
    def count(self):
        return len(self.items)

    def item(self, i):
        return self.items[i]


class Sketch(Strict):
    _n = 'Sketch'

    def __init__(self, plane):
        pl = plane.geometry
        self.__dict__.update(o=pl.o, u=pl.u, v=pl.v, n=np.cross(pl.u, pl.v), lines=[], circles=[], arcs=[], name='Sketch', isVisible=True)
        self.__dict__['sketchCurves'] = SketchCurves(self)

    def __setattr__(self, k, v):
        if k in ('name', 'isVisible'):
            self.__dict__[k] = v
            return
        raise MockError(f'Sketch.{k} - nieobslugiwane')

    def modelToSketchSpace(self, p):
        d = p.a() - self.o
        return Point3D(d @ self.u, d @ self.v, d @ self.n)

    def sketchToModelSpace(self, p):
        q = self.o + self.u * p.x + self.v * p.y + self.n * p.z
        return Point3D(*q)

    @property
    def profiles(self):
        items = []
        for c, r in self.circles:
            if abs(c[2]) > 1e-9:
                continue
            items.append(Profile(self, CrossSection.circle(r, 96).translate([c[0], c[1]])))
        # krzywe jako lamane; kontur sledzony w dowolnym kierunku (jak wykrywanie profili w Fusion)
        curves = [[l.startSketchPoint.p, l.endSketchPoint.p] for l in self.lines] + [list(a.pts) for a in self.arcs]
        if curves:
            if any(abs(p[2]) > 1e-9 for c in curves for p in c):
                raise MockError('krzywe szkicu poza plaszczyzna szkicu')
            loop = list(curves[0])
            used = {0}
            while True:
                last = loop[-1]
                nxt = None
                for i, c in enumerate(curves):
                    if i in used:
                        continue
                    if np.linalg.norm(c[0] - last) < 1e-7:
                        nxt = (i, c[1:])
                        break
                    if np.linalg.norm(c[-1] - last) < 1e-7:
                        nxt = (i, c[::-1][1:])
                        break
                if nxt is None:
                    break
                used.add(nxt[0])
                loop.extend(nxt[1])
            if len(used) == len(curves) and np.linalg.norm(loop[-1] - loop[0]) < 1e-7:
                pts = [[p[0], p[1]] for p in loop[:-1]]
                items.append(Profile(self, CrossSection([pts], fillrule=__import__('manifold3d').FillRule.NonZero)))
            else:
                raise MockError(f'szkic {self.name}: krzywe nie tworza jednego zamknietego konturu')
        return Profiles(items)


class Sketches(Strict):
    _n = 'Sketches'

    def __init__(self):
        self.__dict__['items'] = []

    def add(self, plane):
        sk = Sketch(plane)
        self.items.append(sk)
        return sk


class BodiesList(Strict):
    _n = 'BRepBodies(feature)'

    def __init__(self, items):
        self.__dict__['items'] = items

    @property
    def count(self):
        return len(self.items)

    def item(self, i):
        return self.items[i]


class ExtrudeFeatureInput(Strict):
    _n = 'ExtrudeFeatureInput'

    def __init__(self, prof, op):
        self.__dict__.update(prof=prof, op=op, ext=None, parts=None)

    def setOneSideExtent(self, ext, direction, *a):
        if direction not in (0, 1):
            raise MockError('niepoprawny kierunek')
        self.__dict__['ext'] = (ext.d, direction)
        return True

    def __setattr__(self, k, v):
        if k == 'participantBodies':
            if not isinstance(v, list):
                raise MockError('participantBodies wymaga listy')
            self.__dict__['parts'] = v
            return
        raise MockError(f'ExtrudeFeatureInput.{k} - nieobslugiwane')


class Feature(Strict):
    _n = 'Feature'

    def __init__(self, design, undo, bodies):
        self.__dict__.update(design=design, undo=undo, _bodies=bodies, name='')

    @property
    def bodies(self):
        return BodiesList(self._bodies)

    def __setattr__(self, k, v):
        if k == 'name':
            self.__dict__['name'] = v
            return
        raise MockError(f'Feature.{k} - nieobslugiwane')

    def deleteMe(self):
        self.undo()
        return True


def _profile_solid(prof, dist_cm, direction):
    profs = prof.items if isinstance(prof, ObjectCollection) else [prof]
    out = None
    for p in profs:
        sk = p.sk
        d = dist_cm
        mf = Manifold.extrude(p.cs, d)
        sgn = 1.0 if direction == 0 else -1.0
        if CFG['flipext']:
            sgn = -sgn
        if sgn < 0:
            mf = mf.translate([0, 0, -d])
        m = np.eye(4)
        m[:3, 0] = sk.u
        m[:3, 1] = sk.v
        m[:3, 2] = sk.n
        m[:3, 3] = sk.o
        mf = mf.transform(m[:3, :].tolist())
        out = mf if out is None else out + mf
    return out


class ExtrudeFeatures(Strict):
    _n = 'ExtrudeFeatures'

    def __init__(self, design):
        self.__dict__['design'] = design

    def createInput(self, prof, op):
        return ExtrudeFeatureInput(prof, op)

    def add(self, inp):
        d = self.design
        dist, direction = inp.ext
        tool = _profile_solid(inp.prof, dist, direction)
        if inp.op == FeatureOperations.NewBodyFeatureOperation:
            b = BRepBody(d, tool)
            d.bodies.append(b)

            def undo():
                b.__dict__['alive'] = False
                d.bodies.remove(b)
            return Feature(d, undo, [b])
        if inp.op == FeatureOperations.CutFeatureOperation:
            targets = inp.parts if inp.parts is not None else [b for b in d.bodies]
            hit = []
            for b in targets:
                if not b.alive:
                    raise MockError('participant body nieaktualny')
                inter = b.mf ^ tool
                if not inter.is_empty() and inter.volume() > 1e-9:
                    hit.append(b)
            if not hit:
                raise RuntimeError('3 : No target body found to cut or intersect!')
            old = {id(b): b.mf for b in hit}
            for b in hit:
                b.__dict__['mf'] = b.mf - tool

            def undo():
                for b in hit:
                    b.__dict__['mf'] = old[id(b)]
            return Feature(d, undo, hit)
        raise MockError('extrude: operacja nieobslugiwana przez atrape')


class CombineFeatureInput(Strict):
    _n = 'CombineFeatureInput'

    def __init__(self, target, tools):
        self.__dict__.update(target=target, tools=tools.items, operation=0, isKeepToolBodies=False, isNewComponent=False)

    def __setattr__(self, k, v):
        if k in ('operation', 'isKeepToolBodies', 'isNewComponent'):
            self.__dict__[k] = v
            return
        raise MockError(f'CombineFeatureInput.{k} - nieobslugiwane')


class CombineFeatures(Strict):
    _n = 'CombineFeatures'

    def __init__(self, design):
        self.__dict__['design'] = design

    def createInput(self, target, tools):
        if not isinstance(tools, ObjectCollection):
            raise MockError('createInput wymaga ObjectCollection')
        return CombineFeatureInput(target, tools)

    def add(self, inp):
        d = self.design
        t = inp.target
        if not t.alive:
            raise MockError('target nieaktualny')
        res = t.mf
        for b in inp.tools:
            if not b.alive:
                raise MockError('tool nieaktualny')
            if inp.operation == FeatureOperations.JoinFeatureOperation:
                res = res + b.mf
            elif inp.operation == FeatureOperations.CutFeatureOperation:
                res = res - b.mf
            elif inp.operation == FeatureOperations.IntersectFeatureOperation:
                res = res ^ b.mf
            else:
                raise MockError('combine: zla operacja')
        t.__dict__['mf'] = res
        if not inp.isKeepToolBodies:
            for b in inp.tools:
                b.__dict__['alive'] = False
                d.bodies.remove(b)
        return Feature(d, lambda: None, [t])


class MoveFeatureInput(Strict):
    _n = 'MoveFeatureInput'

    def __init__(self, coll, m=None):
        self.__dict__.update(items=coll.items, m=m)

    def defineAsFreeMove(self, m):
        self.__dict__['m'] = m
        return True


class MoveFeatures(Strict):
    _n = 'MoveFeatures'

    def __init__(self, design):
        self.__dict__['design'] = design

    def createInput2(self, coll):
        return MoveFeatureInput(coll)

    def add(self, inp):
        for b in inp.items:
            b.__dict__['mf'] = b.mf.transform(inp.m.m[:3, :].tolist())
        return Feature(self.design, lambda: None, list(inp.items))


class RemoveFeatures(Strict):
    _n = 'RemoveFeatures'

    def __init__(self, design):
        self.__dict__['design'] = design

    def add(self, b):
        b.__dict__['alive'] = False
        self.design.bodies.remove(b)
        return Feature(self.design, lambda: None, [])


class FilletEdgeSetInputs(Strict):
    _n = 'FilletEdgeSetInputs'

    def __init__(self, fi):
        self.__dict__['fi'] = fi

    def addConstantRadiusEdgeSet(self, entities, radius, tangent):
        if not isinstance(entities, ObjectCollection) or not entities.count:
            raise MockError('addConstantRadiusEdgeSet: pusta lub zla kolekcja krawedzi')
        if not isinstance(radius, ValueInput):
            raise MockError('addConstantRadiusEdgeSet: promien musi byc ValueInput')
        if not all(isinstance(e, Edge) for e in entities.items):
            raise MockError('addConstantRadiusEdgeSet: element nie jest BRepEdge')
        self.fi.sets.append((list(entities.items), radius.v, bool(tangent)))
        return object()


class FilletFeatureInput(Strict):
    _n = 'FilletFeatureInput'

    def __init__(self):
        self.__dict__.update(sets=[], isRollingBallCorner=False)
        self.__dict__['edgeSetInputs'] = FilletEdgeSetInputs(self)

    def __setattr__(self, k, v):
        if k == 'isRollingBallCorner':
            self.__dict__[k] = bool(v)
            return
        raise MockError(f'FilletFeatureInput.{k} - nieobslugiwane')


LOG_FILLETS = []


class FilletFeatures(Strict):
    _n = 'FilletFeatures'

    def __init__(self, design):
        self.__dict__['design'] = design

    def createInput(self):
        return FilletFeatureInput()

    def add(self, inp):
        if not inp.sets:
            raise MockError('fillet bez krawedzi')
        touched = []
        for edges, r, _tan in inp.sets:
            for e in edges:
                b = e.body
                if not b.alive:
                    raise MockError('krawedz nieaktualnej bryly')
                ax = (e.q - e.p) / np.linalg.norm(e.q - e.p)
                mid = (e.p + e.q) / 2
                eps = 1e-3
                probe = mid + eps * (e.d1 + e.d2)
                convex = b.pointContainment(Point3D(*probe)) == PointContainment.PointInsidePointContainment
                if abs(float(e.d1 @ e.d2)) > 1e-6:
                    raise MockError('atrapa: fillet tylko dla krawedzi 90 st.')
                ext = 0.1 if convex else 0.0  # 1 mm
                lo = float(e.p @ ax) - (0.1 if convex else 0.0)
                hi = float(e.q @ ax) + (0.1 if convex else 0.0)
                frame = np.eye(4)
                frame[:3, 0], frame[:3, 1], frame[:3, 2] = e.d1, e.d2, ax
                base = e.p - ax * float(e.p @ ax)
                frame[:3, 3] = base
                if np.linalg.det(frame[:3, :3]) < 0:
                    frame[:3, 0], frame[:3, 1] = e.d2, e.d1
                sq = Manifold.cube([r + ext, r + ext, hi - lo]).translate([-ext, -ext, lo])
                cyl = Manifold.cylinder(hi - lo + 0.2, r, r, 96).translate([r, r, lo - 0.1])
                piece = (sq - cyl).transform(frame[:3, :].tolist())
                b.__dict__['mf'] = (b.mf - piece) if convex else (b.mf + piece)
                LOG_FILLETS.append((convex, r * 10, float(np.linalg.norm(e.q - e.p)) * 10))
                touched.append(b)
        return Feature(self.design, lambda: None, touched)


class MirrorFeatureInput(Strict):
    _n = 'MirrorFeatureInput'

    def __init__(self, coll, pl):
        self.__dict__.update(coll=coll, pl=pl, isCombine=False)

    def __setattr__(self, k, v):
        if k == 'isCombine':
            self.__dict__[k] = bool(v)
            return
        raise MockError(f'MirrorFeatureInput.{k} - nieobslugiwane')


class MirrorFeatures(Strict):
    _n = 'MirrorFeatures'

    def __init__(self, design):
        self.__dict__['design'] = design

    def createInput(self, coll, pl):
        if not isinstance(coll, ObjectCollection) or not coll.count:
            raise MockError('MirrorFeatures.createInput: pusta kolekcja')
        if not isinstance(pl, ConstructionPlane):
            raise MockError('MirrorFeatures.createInput: plaszczyzna musi byc ConstructionPlane')
        return MirrorFeatureInput(coll, pl)

    def add(self, inp):
        d = self.design
        if inp.isCombine:
            raise MockError('atrapa: isCombine=True nieobslugiwane (generator laczy przez combine)')
        g = inp.pl.geometry
        n = g.n / np.linalg.norm(g.n)
        off = float(g.o @ n)
        new = []
        for src in inp.coll.items:
            if not isinstance(src, BRepBody) or not src.alive:
                raise MockError('MirrorFeatures: element nie jest aktualna bryla')
            m = src.mf.mirror(n.tolist()).translate((2 * off * n).tolist())
            b = BRepBody(d, m)
            d.bodies.append(b)
            new.append(b)

        def undo():
            for b in new:
                b.__dict__['alive'] = False
                d.bodies.remove(b)
        return Feature(d, undo, new)


class Features(Strict):
    _n = 'Features'

    def __init__(self, d):
        self.__dict__.update(extrudeFeatures=ExtrudeFeatures(d), combineFeatures=CombineFeatures(d),
                             moveFeatures=MoveFeatures(d), removeFeatures=RemoveFeatures(d), filletFeatures=FilletFeatures(d),
                             mirrorFeatures=MirrorFeatures(d))


class RootBodies(Strict):
    _n = 'BRepBodies'

    def __init__(self, d):
        self.__dict__['d'] = d

    @property
    def count(self):
        return len(self.d.bodies)

    def item(self, i):
        return self.d.bodies[i]


class Component(Strict):
    _n = 'Component'

    def __init__(self, d):
        if CFG['variant'] == 'A':
            xz = Plane([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, -1])
            yz = Plane([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1])
        else:
            xz = Plane([0, 0, 0], [0, -1, 0], [1, 0, 0], [0, 0, 1])
            yz = Plane([0, 0, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0])
        xy = Plane([0, 0, 0], [0, 0, 1], [1, 0, 0], [0, 1, 0])
        self.__dict__.update(
            xYConstructionPlane=ConstructionPlane(xy, 'XY'),
            xZConstructionPlane=ConstructionPlane(xz, 'XZ'),
            yZConstructionPlane=ConstructionPlane(yz, 'YZ'),
            sketches=Sketches(), constructionPlanes=ConstructionPlanes(), features=Features(d),
            bRepBodies=RootBodies(d))


class Design(Strict):
    _n = 'Design'

    def __init__(self):
        self.__dict__.update(designType=DesignTypes.DirectDesignType, bodies=[])
        self.__dict__['rootComponent'] = Component(self)

    @staticmethod
    def cast(p):
        return p

    def __setattr__(self, k, v):
        if k == 'designType':
            self.__dict__[k] = v
            return
        raise MockError(f'Design.{k} - nieobslugiwane')


def install():
    adsk = types.ModuleType('adsk')
    core = types.ModuleType('adsk.core')
    fusion = types.ModuleType('adsk.fusion')
    for n in ('Point3D', 'Vector3D', 'Matrix3D', 'ValueInput', 'ObjectCollection', 'DocumentTypes', 'Application',
              'Curve3DTypes', 'SurfaceTypes'):
        setattr(core, n, globals()[n])
    for n in ('Design', 'DesignTypes', 'FeatureOperations', 'ExtentDirections', 'DistanceExtentDefinition', 'PointContainment'):
        setattr(fusion, n, globals()[n])
    adsk.core = core
    adsk.fusion = fusion
    sys.modules.update({'adsk': adsk, 'adsk.core': core, 'adsk.fusion': fusion})


def run(path):
    LOG.clear()
    Application._inst = None
    install()
    spec = importlib.util.spec_from_file_location('fusion_script', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.run(None)
    app = Application.get()
    d = app.activeProduct
    return d, list(LOG)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('script')
    ap.add_argument('--variant', default='A')
    ap.add_argument('--flipext', action='store_true')
    a = ap.parse_args()
    CFG['variant'] = a.variant
    CFG['flipext'] = a.flipext
    d, log = run(a.script)
    ok = d is not None and not any('Blad skryptu' in m for m in log)
    vol = sum(b.mf.volume() for b in d.bodies) * 1000.0 if d else 0
    bbs = [b.mf.bounding_box() for b in d.bodies] if d else []
    if bbs:
        lo = np.min([b[:3] for b in bbs], axis=0) * 10
        hi = np.max([b[3:] for b in bbs], axis=0) * 10
    else:
        lo = hi = np.zeros(3)
    print(f'variant={a.variant} flipext={a.flipext} ok={ok} parametric={d.designType == 1 if d else None} bodies={len(d.bodies) if d else 0} '
          f'V={vol:.1f} mm3 bbox={np.round(lo, 3).tolist()}..{np.round(hi, 3).tolist()} '
          f'genus={[b.mf.genus() for b in d.bodies] if d else None}')
    for m in log:
        print('  messageBox:', m.replace('\n', ' | ')[:400])
    if LOG_FILLETS:
        print('  filletFeatures:', [('zewn' if c else 'wewn', round(r, 3), round(L, 3)) for c, r, L in LOG_FILLETS])
