# Build, rig, animate, and export the game character.
#   blender -b -P tools/character.py
# Save the editable Blender project and the GLB loaded by the game.
# Aqui tudo está nos eixos do jogo: x para a direita dele, y para cima, z para a frente, em metros. `B` converte para o Blender.
import bpy, math, os, random
from mathutils import Vector, Quaternion, Euler
from mathutils.bvhtree import BVHTree
from math import sin, cos, pi, radians, hypot, acos, atan2, sqrt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B = lambda p: Vector((p[0], -p[2], p[1]))
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.render.fps = 30

# ---------- Esqueleto: nome, pai, posição ----------
HIP, SHOULDER, LEG = .86, (.178, 1.345, -.008), .086
HEAD_SCALE = 1.1; scale_head_point = lambda p, k=1: Vector((0, 1.49, -.012)) + (Vector(p) - Vector((0, 1.49, -.012))) * (1 + (HEAD_SCALE - 1) * k)
BONES = [('quadril', None, (0, HIP, 0)), ('tronco', 'quadril', (0, .92, 0)), ('cabeca', 'tronco', (0, 1.49, -.012)), ('frente', 'cabeca', scale_head_point((0, 1.70, .05)))]
for n, s in (('E', -1), ('D', 1)):
    BONES += [('braco' + n, 'tronco', (s * SHOULDER[0], SHOULDER[1], SHOULDER[2])), ('cotovelo' + n, 'braco' + n, (s * SHOULDER[0], SHOULDER[1] - .235, SHOULDER[2])), ('mao' + n, 'cotovelo' + n, (s * SHOULDER[0], SHOULDER[1] - .47, SHOULDER[2])),
              ('perna' + n, 'quadril', (s * LEG, .82, 0)), ('joelho' + n, 'perna' + n, (s * LEG, .435, 0)), ('pe' + n, 'joelho' + n, (s * LEG, .05, 0)),
              ('olho' + n, 'cabeca', scale_head_point((s * .0335, 1.614, .085))), ('iris' + n, 'olho' + n, scale_head_point((s * .0335, 1.614, .085)))]
arm = bpy.data.objects.new('esqueleto', bpy.data.armatures.new('esqueleto')); scene.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for n, parent, p in BONES:      # todos apontam para cima: assim a rotação zero de cada osso é a identidade no jogo
    b = arm.data.edit_bones.new(n); b.head = B(p); b.tail = B((p[0], p[1] + .06, p[2])); b.align_roll(Vector((0, -1, 0))); b.parent = arm.data.edit_bones[parent] if parent else None
bpy.ops.object.mode_set(mode='OBJECT')

# ---------- Materials ----------
def lin(h): return [(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))]
MATS = {}
for n, c, r in [('pele', '#d99a70', .6), ('cabelo', '#6a3f26', .55), ('camisa', '#e8b23c', .9), ('calca', '#3f5f86', .88), ('sapato', '#f3f1ec', .65), ('detalhe', '#ffffff', .6)]:
    m = MATS[n] = bpy.data.materials.new(n); m.use_nodes = True; s = m.node_tree.nodes['Principled BSDF']; s.inputs['Base Color'].default_value = (*lin(c), 1); s.inputs['Roughness'].default_value = r
MATERIAL_NAMES = list(MATS)

# ---------- Peça: junta polígonos, cada vértice com seus pesos ----------
class MeshPart:
    def __init__(s, nome): s.nome = nome; s.v = []; s.w = []; s.f = []
    def add_vertex(s, p, w): s.v.append(Vector(p)); s.w.append(w if isinstance(w, dict) else {w: 1}); return len(s.v) - 1
    def face(s, l, mat, cor=(1, 1, 1), fora=None):
        n = (s.v[l[1]] - s.v[l[0]]).cross(s.v[l[2]] - s.v[l[0]])
        if fora is not None and n.dot(sum((s.v[i] for i in l), Vector()) / len(l) - Vector(fora)) < 0: l = l[::-1]
        s.f.append((l, mat, cor))
    # Une anéis de mesma quantidade de pontos. aneis = [(pontos, peso ou lista de pesos)]
    def loft(s, rings, mat, cor=(1, 1, 1), caps=(True, True), colors=None):
        ids = [[s.add_vertex(p, w[i] if isinstance(w, list) else w) for i, p in enumerate(pts)] for pts, w in rings]; n = len(ids[0]); c = [sum((Vector(p) for p in a[0]), Vector()) / n for a in rings]
        g = sum(c, Vector()) / len(c); vol = 0      # o lado de fora é o que dá volume positivo
        for a, b in zip(ids, ids[1:]):
            for i in range(n): p0, p1, p2, p3 = (s.v[q] - g for q in (a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])); vol += p0.dot(p1.cross(p2)) + p0.dot(p2.cross(p3))
        for a, k in ((ids[0], -1), (ids[-1], 1)):
            for i in range(1, n - 1): vol += k * (s.v[a[0]] - g).dot((s.v[a[i]] - g).cross(s.v[a[i + 1]] - g))
        sinal = 1 if vol > 0 else -1
        for k in range(len(ids) - 1):
            for i in range(n):
                j = (i + 1) % n; q = [ids[k][i], ids[k][j], ids[k + 1][j], ids[k + 1][i]]; s.f.append((q if sinal > 0 else q[::-1], mat, colors(k, i) if colors else cor))
        if caps[0]: s.f.append((ids[0][::-1] if sinal > 0 else ids[0], mat, cor))
        if caps[1]: s.f.append((ids[-1] if sinal > 0 else ids[-1][::-1], mat, cor))
        return ids
    # Beveled box with a smaller top. Uses the center, half extents, and rotation.
    def box(s, c, m, mat, w, cor=(1, 1, 1), rotation=(0, 0, 0), top_scale=.8, axis=2):
        q = Euler(rotation).to_matrix(); o = [i for i in range(3) if i != axis]; an = []
        for lado, k in ((-1, 1), (.35, 1), (1, top_scale)):
            a = []
            for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)): p = [0, 0, 0]; p[axis] = lado * m[axis]; p[o[0]] = u * m[o[0]] * (k if m[o[0]] > .004 else 1); p[o[1]] = v * m[o[1]] * k; a.append(Vector(c) + q @ Vector(p))
            an.append((a, w))
        s.loft(an, mat, cor)
    # Placa fina colada na superfície: pontos (x, y) vistos de frente (d=1) ou de trás (d=-1)
    def surface_plate(s, alvo, pts, d, mat, w, cor=(1, 1, 1), height=.004):
        t = alvo.bvh_tree(); base, top_scale = [], []; meio = Vector((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)))
        for x, y in pts:
            o = Vector((x, y, d * .5)); h = t.ray_cast(o, Vector((0, 0, -d)))[0]; z = h.z if h else 0; base.append((x, y, z - d * .003)); u = meio + (Vector((x, y)) - meio) * .93; top_scale.append((u.x, u.y, z + d * height))
        s.loft([(base, w), (top_scale, w)], mat, cor, (False, True))
    def bvh_tree(s): return BVHTree.FromPolygons(s.v, [f[0] for f in s.f])

def oval(cx, y, cz, a, f, b=None, n=12, e=2.3, twist=0):      # anel deitado: meia largura a, frente f, trás b
    b = b or f; l = []
    for i in range(n):
        t = 2 * pi * (i + twist) / n; x, z = sin(t), cos(t); l.append((cx + a * math.copysign(abs(x) ** (2 / e), x), y, cz + (f if z > 0 else b) * math.copysign(abs(z) ** (2 / e), z)))
    return l
def blend_weights(a, b, t): return {k: v for k, v in ((a, 1 - t), (b, t)) if v > .001}

# ---------- Cabeça ----------
CAB = [  # Height, half width, front depth, back depth.
    (1.470, .035, .059, .032), (1.485, .050, .0785, .048), (1.514, .067, .0815, .068), (1.546, .0745, .084, .082), (1.580, .082, .087, .094), (1.610, .0825, .0825, .101), (1.640, .0825, .087, .104), (1.680, .080, .0785, .105), (1.714, .066, .057, .091), (1.736, .036, .026, .054)]
def head_profile(y):
    for a, b in zip(CAB, CAB[1:]):
        if y <= b[0]: t = max(0, (y - a[0]) / (b[0] - a[0])); return [a[i] + (b[i] - a[i]) * t for i in (1, 2, 3)]
    return CAB[-1][1:]
def head_ring(y, clearance=0):
    w, f, b = (v + clearance for v in head_profile(y)); m = [(.0, f), (.44, f * .955), (.80, f * .60), (1.0, f * .02), (.93, -b * .52), (.52, -b * .93), (0, -b)]
    return [(x * w, z - .004) for x, z in m] + [(-x * w, z - .004) for x, z in m[-2:0:-1]]
corpo = MeshPart('corpo'); PELE = 'pele'
corpo.loft([([(x, y, z) for x, z in head_ring(y)], 'cabeca') for y, *_ in CAB], PELE,
           colors=lambda k, i: (1, .94, .91) if k in (3, 4) and i in (1, 10) else (1, 1, 1))
corpo.loft([(oval(0, y, z, a, a * .96, n=8, e=2.1, twist=.5), w) for y, a, z, w in [(1.385, .062, -.014, 'tronco'), (1.43, .053, -.014, 'tronco'), (1.465, .05, -.013, blend_weights('tronco', 'cabeca', .4)), (1.52, .051, -.012, 'cabeca')]], PELE, caps=(False, False))
def add_nose():
    v = [corpo.add_vertex(p, 'cabeca') for p in [(0, 1.640, .0835), (-.0085, 1.632, .078), (.0085, 1.632, .078), (-.0085, 1.5945, .1035), (.0085, 1.5945, .1035), (0, 1.5915, .1075), (-.0170, 1.5855, .079), (.0170, 1.5855, .079), (0, 1.5815, .096)]]; c = (0, 1.6, .07); A = (1, .93, .9)
    for l in [(0, 1, 3, 5), (0, 2, 4, 5), (1, 6, 3), (2, 7, 4), (3, 6, 8, 5), (4, 7, 8, 5)]: corpo.face([v[i] for i in l], PELE, A if len(l) == 4 and 8 in l else (1, .98, .97), c)
add_nose()
for s in (-1, 1):      # Ears.
    outline = [(1.641, -.013), (1.634, .008), (1.609, .012), (1.582, .004), (1.582, -.009), (1.609, -.025), (1.632, -.026)]
    ear_rings = []
    for x, scale, shift in ((.076, .93, 0), (.094, 1, 0), (.095, .66, .003), (.088, .45, .004)):
        points = [(s * (x - .18 * (z + .008)), 1.61 + (y - 1.61) * scale, -.008 + (z + .008) * scale + shift) for y, z in outline]
        ear_rings.append((points, 'cabeca'))
    ear_tints = ((.97, .87, .83), (1, .95, .91), (.89, .69, .63))
    corpo.loft(ear_rings, PELE, (.91, .71, .65), caps=(False, True), colors=lambda k, i: ear_tints[k])
face_bvh = corpo.bvh_tree()
def face_depth(x, y): h = face_bvh.ray_cast(Vector((x, y, .5)), Vector((0, 0, -1)))[0]; return h.z
def cor(h, k=1): return tuple(v * k for v in lin(h))
def flat_polygon(pts, z, mat, w, c, bend=0):      # polígono plano virado para a frente
    ids = [corpo.add_vertex((x, y, z - abs(x) * bend), w) for x, y in pts]; corpo.face(ids, mat, c, (0, 1.6, -1))
for n, s in (('E', -1), ('D', 1)):
    X, Y = s * .0335, 1.614; D = .30; Z = face_depth(X, Y) + abs(X) * D + .0045
    amendoa = [(-.0175, -.001), (-.010, .0076), (.003, .0094), (.0135, .0065), (.0175, .0004), (.010, -.0076), (-.004, -.0089)]
    flat_polygon([(X + s * x, Y + y) for x, y in amendoa], Z, 'detalhe', 'olho' + n, cor('#fbf7f0'), D)
    bola = lambda r, cx=0, cy=0, k=8: [(X + cx + r * sin(2 * pi * (i + .5) / k), Y + cy + r * 1.08 * cos(2 * pi * (i + .5) / k)) for i in range(k)]
    flat_polygon(bola(.0083), Z + .0012, 'detalhe', 'iris' + n, cor('#5b3520'), D); flat_polygon(bola(.0049, k=6), Z + .0020, 'detalhe', 'iris' + n, cor('#130b08'), D); flat_polygon(bola(.0024, .0028, .0033, 4), Z + .0028, 'detalhe', 'iris' + n, (1, 1, 1), D)
    lid = [(-.0185, -.001), (-.0105, .0071), (.003, .0089), (.014, .0059), (.0195, .0012)]
    for a, b in zip(lid, lid[1:]): flat_polygon([(X + s * a[0], Y + a[1]), (X + s * b[0], Y + b[1]), (X + s * b[0] * 1.04, Y + b[1] + .0028), (X + s * a[0] * 1.04, Y + a[1] + .0028)], Z + .0030, 'detalhe', 'olho' + n, cor('#332017'), D)
    an = []      # Eyebrows.
    for x, y, h, g in [(.0125, 1.6375, .0050, .005), (.030, 1.6435, .0056, .006), (.046, 1.6425, .0046, .005), (.0575, 1.6350, .0018, .002)]: z = face_depth(s * x, y); an.append(([(s * x, y - h, z - .003), (s * x, y - h * .7, z + g), (s * x, y + h * .8, z + g * .8), (s * x, y + h, z - .003)], 'cabeca'))
    corpo.loft(an, 'cabelo', (.8, .8, .8))
# boca: linha escura e lábio de baixo, com um sorriso leve
def strip(l, mat, c, off):
    for (x0, y0, h0), (x1, y1, h1) in zip(l, l[1:]): ids = [corpo.add_vertex((x, y, face_depth(x, y) + off), 'cabeca') for x, y in ((x0, y0), (x1, y1), (x1, y1 + h1), (x0, y0 + h0))]; corpo.face(ids, mat, c, (0, 1.55, -1))
sorri = [-.026, -.017, -.006, .006, .017, .026]
strip([(x, 1.5420 + x * x * 7, .0008 if abs(x) > .02 else .0032) for x in sorri], 'detalhe', cor('#713c30'), .0024)
strip([(x, 1.5450 + x * x * 7, .0004 if abs(x) > .02 else .0032 - (.001 if abs(x) < .01 else 0)) for x in sorri], 'detalhe', cor('#b5775c'), .0020)
strip([(x, 1.5360 + x * x * 14, .0060 - abs(x) * .20) for x in sorri[1:-1]], 'detalhe', cor('#c58a70'), .0020)

# ---------- Hair cap and angular locks ----------
cabelo = MeshPart('cabelo'); H = 'cabelo'
LINHA = [1.684, 1.686, 1.669, 1.625, 1.599, 1.540, 1.532] + [1.540, 1.599, 1.628, 1.680, 1.692]; casq = []
for k, t in enumerate((0, .02, .28, .56, .8, 1)):
    clearance = (.001, .009, .012, .014, .013, .011)[k]; l = []
    for i in range(12): y = LINHA[i] + (1.744 - LINHA[i]) * t; x, z = head_ring(min(y, 1.7355), clearance)[i]; m = .9 if t == 1 else 1; l.append((x * m, y + clearance * (.75 * t), z * m))
    casq.append((l, 'cabeca'))
cabelo.loft(casq, H, caps=(False, True), colors=lambda k, i: (.84,) * 3 if k == 0 else (.91 + random.random() * .12,) * 3)
def hair_lock(root, dirs, width, height, w='cabeca'):      # Taper a four-sided block along a path.
    p = Vector(root); an = []; c = .94 + random.random() * .12; tam = [.79, 1.03, .94, .24]
    cam = [p]; [cam.append(cam[-1] + Vector(d)) for d in dirs]
    for i, q in enumerate(cam):
        t = (cam[min(i + 1, len(cam) - 1)] - cam[max(i - 1, 0)]).normalized(); c0 = Vector((0, 1.62, -.01)); n = (q - c0).normalized(); n = (n - t * n.dot(t)).normalized(); l = t.cross(n); a, h = width * tam[i], height * tam[i]
        an.append(([q - l * a - n * h * .7, q - l * a * .62 + n * h * .75, q + l * a * .35 + n * h, q + l * a - n * h * .7], w if i < 2 or w == 'cabeca' else blend_weights('cabeca', w, .5 * (i - 1))))
    cabelo.loft(an, H, (c,) * 3, colors=lambda k, i: (c * (.89, 1, .96, .82)[i],) * 3)
# Keep the raised forelock, with neighboring tips swept along the same part.
for x, z, dx, k in [(-.056, .046, .011, .84), (-.032, .060, .016, 1.0), (-.004, .066, .019, 1.12), (.025, .062, .018, 1.05), (.050, .048, .014, .86)]: hair_lock((x, 1.712 - abs(x) * .22, z), [(dx * .45, .020 * k, .018), (dx, .017 * k, .012), (dx * 1.25, .002, .012)], .0205, .014, 'frente')
for x, z, dx, k in [(-.060, .010, .006, .8), (-.034, .026, .012, 1), (-.002, .032, .016, 1.08), (.031, .026, .017, 1), (.058, .008, .010, .82)]: hair_lock((x, 1.732 - abs(x) * .32, z), [(dx * .5, .014 * k, .018), (dx, .007 * k, .022), (dx * 1.2, -.004, .018)], .0205, .014)
for x, z, dx in [(-.050, -.036, -.004), (-.018, -.030, .008), (.018, -.030, .012), (.050, -.036, .010)]: hair_lock((x, 1.738 - abs(x) * .4, z), [(dx * .6, .010, .016), (dx, .004, .024), (dx, -.005, .020)], .0215, .013)
for i in range(6): a = pi + (i - 2.5) * .46; hair_lock((sin(a) * .066, 1.722, -.014 + cos(a) * .078), [(sin(a) * .014, -.010, cos(a) * .014), (sin(a) * .006, -.028, cos(a) * .008), (sin(a) * -.002, -.022, cos(a) * -.002)], .022, .012)
for i in range(6): a = pi + (i - 2.5) * .50; hair_lock((sin(a) * .080, 1.668, -.010 + cos(a) * .100), [(sin(a) * .010, -.012, cos(a) * .008), (sin(a) * .002, -.028, cos(a) * .002), (sin(a) * -.005, -.024, cos(a) * -.007)], .0215, .010)
for s in (-1, 1): cabelo.loft([([(s * .0745, y0, .030), (s * .0855, y0, .024), (s * .0865, y0, .008), (s * .078, y0, .006)], 'cabeca') for y0 in (1.655, 1.622)] + [([(s * .0755, 1.592, .022), (s * .0815, 1.592, .018), (s * .082, 1.594, .010), (s * .078, 1.594, .009)], 'cabeca')], H, (.8,) * 3)

# ---------- Braços e mãos ----------
def joint_weights(y, center, half_span, upper, lower):
    t = max(0, min(1, (center + half_span - y) / (2 * half_span)))
    return blend_weights(upper, lower, t * t * (3 - 2 * t))

def arm_weights(y, n):
    # MPFB2 game_engine upper arm and forearm measure .2421 and .2386.
    # Offset the skin transition by the scaled midpoint difference, keeping the bone pivot.
    elbow_center = SHOULDER[1] - .47 * .504
    return joint_weights(y, elbow_center, .043, 'braco' + n, 'cotovelo' + n)

def wrist_weights(y, n):
    return joint_weights(y, .899, .027, 'cotovelo' + n, 'mao' + n)

for n, s in (('E', -1), ('D', 1)):
    X, Z = s * .197, SHOULDER[2]
    corpo.loft([(oval(X + s * d, y, Z + z, a, b, n=8, e=2.1, twist=.5), arm_weights(y, n) if y >= .926 else wrist_weights(y, n)) for y, a, b, d, z in [(1.25, .043, .046, 0, 0), (1.18, .041, .043, 0, .001), (1.138, .0375, .040, 0, 0), (1.11, .037, .039, 0, -.003), (1.082, .0385, .040, 0, .001), (1.035, .040, .042, .001, .003), (.965, .033, .034, .001, .003), (.905, .0235, .028, 0, .003), (.885, .0205, .027, 0, .004)]], PELE, caps=(False, True))
    m = 'mao' + n
    palm = [(.892, .020, .027, .004), (.868, .019, .032, .005), (.835, .0175, .038, .003), (.808, .014, .0365, .001)]
    corpo.loft([(oval(X, y, Z + z, a, b, n=8, e=2.65, twist=.5), wrist_weights(y, n)) for y, a, b, z in palm], PELE)
    # Relative lengths of the MPFB2 phalanx chains, scaled to this palm.
    fingers = [(.030, .813, .858, .0083), (.011, .810, 1, .0087), (-.008, .811, .918, .0083), (-.026, .816, .642, .0072)]
    for z, root, ratio, r in fingers:
        l = .071 * ratio
        q = lambda x, y, dz, k: ([(x + s * u * r * k, y, Z + z + dz + v * r * k) for u, v in ((-.84, -1), (.84, -.8), (.84, .8), (-.84, 1))], m)
        corpo.loft([q(X, root, 0, 1), q(X - s * .004, root - l * .44, z * .03, 1), q(X - s * .011, root - l * .77, z * .04, .86), q(X - s * .018, root - l, z * .03, .62)], PELE, (1, .97, .95))
    corpo.loft([([(X + s * a + u * r, y + v * r * .5, Z + z + v * r) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], m) for a, y, z, r in [(-.001, .872, .021, .012), (-.007, .850, .040, .0115), (-.015, .830, .052, .009), (-.021, .811, .055, .006)]], PELE, (1, .96, .94))
# ---------- Shirts ----------
def torso_weights(y):
    if y > 1.12: return {'tronco': 1}
    t = max(0, min(1, (y - .84) / .24)); return blend_weights('quadril', 'tronco', t * t * (3 - 2 * t))
def build_shirt(nome, sleeve, extra=0, hem=.80, e=.0):
    p = MeshPart(nome); C = 'camisa'; T = [(hem, .170, .130, .132), (hem + .045, .166, .121, .125), (.93, .149, .102, .096), (1.03, .146, .100, .092), (1.14, .160, .114, .098), (1.235, .173, .122, .106), (1.315, .176, .110, .105), (1.368, .164, .086, .088), (1.404, .116, .066, .072), (1.426, .073, .062, .060)]
    if nome == 'social': T[:2] = [(.885, .143, .096, .094)]      # por dentro da calça
    an = []
    for y, a, f, b in T:
        if True:
            pts = oval(0, y, -.006, a + extra, f + extra, b + extra); w = torso_weights(y)
            if y > 1.40: pts = [(x, v - (.024 if y > 1.42 else .010) * max(0, z) / f, z) for x, v, z in pts]      # Lower the neckline at the front.
            if y < .87:      # a barra acompanha as coxas, para a calça não atravessar
                q = .8 if y < hem + .02 else .45; w = [{'quadril': 1 - (h := q if z > -.02 else q * .4), 'pernaE': h * max(0, min(1, .5 - x / .09)), 'pernaD': h * max(0, min(1, .5 + x / .09))} for x, _, z in pts]
            an.append((pts, w))
    a = an[0][0]; dentro = [(x * .93, y + .022, z * .93) for x, y, z in a]; an.insert(0, (dentro, an[0][1])); p.loft(an, C, caps=(False, False), colors=lambda k, i: (.55,) * 3 if k == 0 else (.988 + random.random() * .024,) * 3)
    # dobras na cintura: triângulos em relevo
    for n, s in (('E', -1), ('D', 1)):
        X, Z = s * .197, SHOULDER[2]; g = extra * .8; R = [(1.392, .018, -.062), (1.386, .038, -.044), (1.367, .0545, -.021), (1.33, .0625, -.006), (1.27, .0615, .001), (1.215, .060, .001)]
        if sleeve == 'longa': R += [(1.16, .054, 0), (1.138, .050, 0), (1.11, .051, -.003), (1.082, .0505, .001), (1.03, .0495, .003), (.96, .0425, .003), (.925, .0375, .003), (.918, .0415, .003), (.893, .039, .003)]
        else: R += [(1.175, .0605, .001), (1.170, .064, .001), (1.150, .063, .001)]
        an = [(oval(X + s * (d if k < 4 else 0), y, Z + (d if k > 3 else 0), r + g * min(1, k / 2), (r + g * min(1, k / 2)) * 1.06, n=8, e=2.15, twist=.5), blend_weights('tronco', 'braco' + n, .2 + .27 * k) if k < 3 else arm_weights(y, n)) for k, (y, r, d) in enumerate(R)]
        y, r, d = R[-1]; an.append((oval(X, y + .012, Z + d, (r + g) * .8, (r + g) * .84, n=8, e=2.15, twist=.5), an[-1][1])); K = len(an)
        p.loft(an, C, caps=(True, False), colors=lambda k, i: (.52,) * 3 if k == K - 2 else (.83,) * 3 if k == K - 3 else (.94,) * 3 if k == K - 4 else (.988 + random.random() * .024,) * 3)
    return p
def neckband(p, r0, height, c=(.86,) * 3, y=1.424, cai=.022, mat='camisa'):      # anel em volta do pescoço, mais baixo na frente
    an = []
    for dr, dy in ((-.004, -.012), (.011, -.004), (.008, height), (-.003, height * .8), (-.006, -.010)): an.append(([(x * 1.06, y + dy - cai * max(0, z + .012) / r0, z) for x, _, z in oval(0, 0, -.012, r0 + dr, r0 + dr, n=10, e=2, twist=.5)], 'tronco'))
    p.loft(an, mat, c, (False, False), colors=lambda k, i: tuple(v * (.91, 1, 1.07, .76)[k] for v in c))
def add_buttons(p, ys, c='#f4efe2'):
    t = p.bvh_tree()
    for y in ys: z = t.ray_cast(Vector((0, y, .5)), Vector((0, 0, -1)))[0].z; p.loft([([(.0062 * k * sin(i * pi / 3), y + .0062 * k * cos(i * pi / 3), z + d) for i in range(6)], torso_weights(y)) for k, d in ((1, -.002), (1, .0025), (.6, .0035))], 'detalhe', cor(c))
def add_placket(p, y0, y1, c=(.92,) * 3):
    n = 6; ys = [y0 + (y1 - y0) * i / n for i in range(n + 1)]; t = p.bvh_tree(); z = lambda y: t.ray_cast(Vector((.001, y, .5)), Vector((0, 0, -1)))[0].z
    p.loft([([(-.0145, y, z(y) - .004), (-.0125, y, z(y) + .0032), (.0125, y, z(y) + .0032), (.0145, y, z(y) - .004)], torso_weights(y)) for y in ys], 'camisa', c)
def add_collar(p, c=(1.04,) * 3):      # Folded collar points.
    neckband(p, .056, .020, c, 1.424, .014)
    for s in (-1, 1): p.loft([([Vector(q) + Vector((0, 0, 0)) for q in l], 'tronco') for l in [[(s * .006, 1.436, .046), (s * .050, 1.446, .020), (s * .064, 1.440, -.024), (s * .058, 1.452, -.024), (s * .044, 1.458, .018), (s * .006, 1.446, .040)], [(s * .036, 1.382, .080), (s * .062, 1.404, .048), (s * .078, 1.412, -.020), (s * .074, 1.418, -.024), (s * .056, 1.414, .046), (s * .034, 1.390, .078)]]], 'camisa', c)
    p.loft([(oval(0, y, -.012, a, a, n=8, e=2, twist=.5)[2:6] + oval(0, y, -.012, a - .007, a - .007, n=8, e=2, twist=.5)[5:1:-1], 'tronco') for y, a in ((1.452, .060), (1.414, .080))], 'camisa', c)

tee = build_shirt('camiseta', 'curta'); neckband(tee, .061, .006, cai=.024)
tee.surface_plate(tee, [(.048, 1.292), (.100, 1.290), (.099, 1.244), (.073, 1.232), (.048, 1.246)], 1, 'camisa', 'tronco', (.9,) * 3); tee.surface_plate(tee, [(.047, 1.296), (.101, 1.294), (.101, 1.282), (.047, 1.284)], 1, 'camisa', 'tronco', (.80,) * 3, .006)
X = -.197      # relógio no pulso esquerdo
tee.loft([(oval(X, y, SHOULDER[2] + .003, a, a + .004, n=8, e=2.1, twist=.5), 'cotoveloE') for y, a in [(.931, .024), (.930, .0305), (.912, .0295), (.911, .022)]], 'detalhe', cor('#2b2d33'), (False, False))
tee.box((X - .031, .921, SHOULDER[2] + .003), (.005, .0145, .0145), 'detalhe', 'cotoveloE', cor('#c9ccd2'), axis=0, top_scale=-.8); tee.box((X - .0355, .921, SHOULDER[2] + .003), (.0022, .0105, .0105), 'detalhe', 'cotoveloE', cor('#17202b'), axis=0, top_scale=.9)
longa = build_shirt('longa', 'longa', .001); neckband(longa, .061, .009, cai=.024); add_placket(longa, 1.402, 1.255); add_buttons(longa, (1.385, 1.34, 1.295))
longa.surface_plate(longa, [(-.100, 1.290), (-.048, 1.292), (-.048, 1.246), (-.073, 1.232), (-.099, 1.244)], 1, 'camisa', 'tronco', (.9,) * 3)
social = build_shirt('social', 'longa', -.002, .885); add_placket(social, 1.41, .90); add_buttons(social, (1.37, 1.30, 1.23, 1.16, 1.09, 1.02, .95)); add_collar(social); cinto = social
cinto.loft([(oval(0, y, -.004, a, a - .046, n=12), 'quadril') for y, a in [(.878, .150), (.880, .163), (.908, .160), (.910, .147)]], 'detalhe', cor('#3b2417'), (False, False))
cinto.loft([([(x * k, y0, .1165 + d) for x, y0 in ((-.018, .880), (.018, .880), (.018, .909), (-.018, .909))], 'quadril') for k, d in ((1, -.012), (1, .003), (.75, .005))], 'detalhe', cor('#c9a24d'))
mol = build_shirt('moletom', 'longa', .012, .815)
mol.loft([(oval(0, y, -.006, a, a * .72, n=12), 'quadril') for y, a in [(.800, .150), (.798, .163), (.842, .170), (.846, .155)]], 'camisa', (.84,) * 3, (False, False))
mol.surface_plate(mol, [(-.060, .985), (.060, .985), (.102, .915), (.098, .862), (-.098, .862), (-.102, .915)], 1, 'camisa', blend_weights('quadril', 'tronco', .4), (.93,) * 3, .010)
def add_hood():
    an = []
    for i in range(9):
        a = -2.35 + 4.7 * i / 8; t = pi + a; g = .5 + .5 * cos(a); r, h = .018 + .022 * g, .020 + .026 * g; R = .066 + .024 * g; c = Vector((sin(t) * R * 1.05, 1.428 + .020 * g - .018 * (1 - g), -.012 + cos(t) * R)); u = Vector((sin(t), 0, cos(t)))
        an.append(([c + u * r * x + Vector((0, h * y, 0)) for x, y in ((-1, -.3), (-.6, .8), (.35, 1), (1, .2), (.75, -.9), (-.4, -1))], 'tronco'))
    mol.loft(an, 'camisa', colors=lambda k, i: (.95 + .1 * (i % 2),) * 3 if i else (.6,) * 3)
add_hood(); neckband(mol, .057, .004, (.7,) * 3)
for s in (-1, 1): mol.loft([([(s * .030 + u, y, z + v) for u, v in ((-r, -r), (r, -r), (r, r), (-r, r))], 'tronco') for y, z, r in [(1.408, .072, .003), (1.350, .114, .003), (1.292, .1335, .003), (1.290, .1335, .0048), (1.272, .1335, .0045)]], 'detalhe', cor('#ece8df'))

# ---------- Calça ----------
calca = MeshPart('calca'); J = 'calca'; claro = lambda k=1: ((.985 + random.random() * .03) * k,) * 3
calca.loft([(oval(0, y, z, a, f, b, n=12), w) for y, a, f, b, z, w in [(.935, .140, .094, .092, -.004, 'quadril'), (.905, .144, .097, .096, -.004, 'quadril'), (.86, .150, .098, .101, -.005, 'quadril'), (.81, .152, .096, .106, -.006, 'quadril'), (.772, .146, .096, .108, -.006, 'quadril'), (.742, .090, .066, .074, -.006, 'quadril')]], J, colors=lambda k, i: claro(.86 if k == 0 else 1))
for n, s in (('E', -1), ('D', 1)):
    P, Jo, C = 'perna' + n, 'joelho' + n, s * LEG; an = []
    for y, a, f, b, z, w in [(.845, .040, .044, .046, -.004, blend_weights('quadril', P, .15)), (.805, .066, .072, .080, -.004, blend_weights('quadril', P, .45)), (.755, .082, .095, .102, -.004, blend_weights('quadril', P, .85)), (.68, .0815, .090, .092, -.002, P), (.57, .074, .080, .078, 0, P), (.485, .067, .072, .066, .002, None), (.458, .0665, .0735, .065, .003, None), (.435, .0655, .073, .064, .004, None), (.406, .0645, .069, .064, .002, None), (.375, .064, .066, .067, 0, Jo), (.29, .0625, .063, .070, -.002, Jo), (.185, .058, .060, .063, -.002, Jo), (.150, .0615, .064, .066, -.002, Jo), (.122, .0575, .060, .062, -.002, Jo), (.100, .0585, .061, .063, -.002, Jo), (.099, .0645, .067, .069, -.002, Jo), (.058, .0635, .066, .068, -.002, Jo), (.056, .052, .054, .056, -.002, Jo), (.085, .050, .052, .054, -.002, Jo)]:
        an.append((oval(C, y, z, a, f, b, n=10, e=2.2, twist=.5), w if w is not None else joint_weights(y, .435, .061, P, Jo)))
    outer_panel = 2 if s > 0 else 6
    calca.loft(an, J, caps=(True, False), colors=lambda k, i: (1.34, 1.30, 1.24) if k in (14, 15) else (.50,) * 3 if k > 15 else claro(.93 if 2 <= k <= 13 and i == outer_panel else 1.12 if k in (3, 4) and i in (0, 9, 8, 1) else 1))
    calca.surface_plate(calca, [(s * x, y) for x, y in ((.040, .806), (.112, .802), (.110, .742), (.076, .722), (.042, .744))], -1, J, blend_weights('quadril', P, .7), (.88,) * 3); calca.surface_plate(calca, [(s * x, y) for x, y in ((.039, .810), (.113, .806), (.112, .792), (.040, .796))], -1, J, blend_weights('quadril', P, .6), (.74,) * 3, .006)

# ---------- Tênis ----------
tenis = MeshPart('tenis')
for n, s in (('E', -1), ('D', 1)):
    F, C = 'pe' + n, s * LEG; PL = [(0, -.074), (.026, -.066), (.037, -.036), (.036, .010), (.043, .062), (.045, .100), (.037, .138), (.018, .163), (-.008, .165), (-.030, .146), (-.040, .104), (-.038, .060), (-.031, .012), (-.035, -.036), (-.025, -.066)]
    pe = lambda m, y: [(C + s * x * m, y(z) if callable(y) else y, .042 + (z - .042) * (1 + (m - 1) * .5)) for x, z in PL]; ponta = lambda b: lambda z: b + (.016 * max(0, (z - .115) / .05) if b < .01 else .006 * max(0, (z - .115) / .05) + .008 * max(0, (-.03 - z) / .04))
    sole_tints = (cor('#68635d'), cor('#eee9de'), cor('#c9c0af'))
    tenis.loft([(pe(.94, ponta(.0)), F), (pe(1.06, ponta(.0075)), F), (pe(1.09, ponta(.0245)), F), (pe(1.0, ponta(.0265)), F)], 'detalhe', cor('#999186'), colors=lambda k, i: sole_tints[k])
    an = []
    # The MPFB2 ankle-to-ball and ball-to-toe lengths put the ball at two thirds of the forefoot span.
    for z, w, h, k in [(-.068, .022, .070, .9), (-.052, .0325, .092, .9), (-.018, .036, .100, .85), (.018, .0375, .096, .7), (.050, .0395, .078, .55), (.085, .0415, .060, .5), (.110, .0405, .050, .57), (.146, .027, .040, .63), (.158, .012, .034, .63)]: an.append(([(C + s * (x * w + .002 * (z > .06)), y, z) for x, y in ((-1, .024), (-1.04, .024 + (h - .024) * .45), (-k * .86, .024 + (h - .024) * .88), (-k * .35, h), (k * .35, h), (k * .86, .024 + (h - .024) * .88), (1.04, .024 + (h - .024) * .45), (1, .024))], F))
    tenis.loft(an, 'sapato', colors=lambda k, i: (.88,) * 3 if i in (0, 6) or k == 0 else (1.04,) * 3 if k >= 6 else (1,) * 3)
    tenis.loft([([(C + x * a, .078 + y, .022 + z) for x in ()] or [(C - a, y, z), (C + a, y, z), (C + a * .9, y + .006, z - .008), (C - a * .9, y + .006, z - .008)], F) for y, z, a in [(.070, .070, .016), (.096, .034, .018), (.118, .020, .017)]], 'sapato', (.78,) * 3)
    for i in range(4): z, y = .034 + i * .0145, .0935 - i * .0086; tenis.loft([([(C + x, y + d + u, z + v + x * (.18 if i % 2 else -.18)) for u, v in ((-.002, -.0042), (.0036, -.003), (.0036, .003), (-.002, .0042))], F) for x, d in ((-.026, -.009), (-.013, 0), (.013, 0), (.026, -.009))], 'detalhe', cor('#ffffff'))
    for i in range(2):      # Stripes on the outside.
        z = .012 + i * .022; tenis.loft([([(C + s * (x + o), y, z + d + e) for o, e in ((-.004, -.0045), (.0022, -.0045), (.0022, .0045), (-.004, .0045))], F) for x, y, d in ((.0385, .030, -.004), (.0400, .052, .006), (.0335, .076, .016))], 'detalhe', cor('#d8503c'))

# ---------- Cor por vértice com oclusão, malha final e pesos ----------
for p in (corpo, cabelo):
    for i, w in enumerate(p.w): p.v[i] = scale_head_point(p.v[i], sum(v for n, v in w.items() if n[:4] in ('cabe', 'fren', 'olho', 'iris')) / sum(w.values()))
BASE = [corpo, cabelo, calca, tenis]; CAMISAS = [tee, longa, social, mol]
DIRS = []
for i in range(40): y = 1 - (i + .5) / 40; a = i * 2.39996; r = sqrt(1 - y * y); DIRS.append(Vector((r * cos(a), y, r * sin(a))))
def parts_bvh_tree(ps):
    v, f = [], []
    for p in ps: o = len(v); v += p.v; f += [[i + o for i in q[0]] for q in p.f]
    return BVHTree.FromPolygons(v, f)
def occlusion(t, p, n):
    q = Vector((0, 1, 0)).rotation_difference(n); s = 0
    for d in DIRS:
        h = t.ray_cast(p + n * .0025, q @ d, .11)
        if h[0]: s += (1 - h[3] / .11) * d.y
    return max(.38, 1 - 1.55 * s / (sum(d.y for d in DIRS)))
total = 0
for p in BASE + CAMISAS:
    t = parts_bvh_tree(BASE + ([p] if p in CAMISAS else [tee] if p is not calca else [tee])); me = bpy.data.meshes.new(p.nome); me.from_pydata([B(v) for v in p.v], [], [q[0] for q in p.f]); ms = [n for n in MATERIAL_NAMES if any(q[1] == n for q in p.f)]
    for n in ms: me.materials.append(MATS[n])
    c = me.color_attributes.new('Cor', 'FLOAT_COLOR', 'CORNER'); ao = {}
    for k, pol in enumerate(me.polygons):
        ids, mat, co = p.f[k]; pol.material_index = ms.index(mat); pol.use_smooth = False; N = pol.normal; g = Vector((N.x, N.z, -N.y)); m = sum((p.v[i] for i in ids), Vector()) / len(ids)
        for li, vi in zip(pol.loop_indices, pol.vertices): a = 1 if p is corpo and mat == 'detalhe' else max(occlusion(t, p.v[vi].lerp(m, .18), g), .66 if mat == 'camisa' else 0); c.data[li].color = (co[0] * a, co[1] * (a ** 1.06), co[2] * (a ** 1.1), 1)
    o = bpy.data.objects.new(p.nome, me); scene.collection.objects.link(o); me.color_attributes.active_color = c
    for n, *_ in BONES: o.vertex_groups.new(name=n)
    for i, w in enumerate(p.w):
        s = sum(w.values())
        for n, v in w.items(): o.vertex_groups[n].add([i], v / s, 'REPLACE')
    o.parent = arm; o.modifiers.new('esqueleto', 'ARMATURE').object = arm; tri = sum(len(q[0]) - 2 for q in p.f); total += 0 if p in CAMISAS[1:] else tri; print('PART', p.nome, tri, 'triangles')
print('TOTAL with T-shirt', total)

# ---------- Animações ----------
# Ângulos em graus. b: braço, o: abertura, c: cotovelo, p: perna, j: joelho (E e D); t: tronco, k: cabeça; q: quadril; d: desvio do quadril em metros.
X, Y_, Zz = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)); twist = lambda e, g: Quaternion(e, radians(g))
PADRAO = dict(bE=0, bD=0, cE=-10, cD=-10, oE=6, oD=6, gE=0, gD=0, pE=None, pD=None, jE=0, jD=0, t=0, ty=0, tz=0, k=0, ky=0, kz=0, qx=0, qy=0, qz=0, dx=0, dy=0, dz=0, peE=None, peD=None)
def build_pose(a):      # devolve {osso: rotação} e o desvio do quadril
    a = {**PADRAO, **a}; r = {'quadril': twist(Y_, a['qy']) @ twist(Zz, a['qz']) @ twist(X, a['qx'])}; r['tronco'] = twist(Y_, a['ty']) @ twist(X, a['t']) @ twist(Zz, a['tz']); r['cabeca'] = twist(Y_, a['ky']) @ twist(X, a['k']) @ twist(Zz, a['kz']); d = Vector((a['dx'], a['dy'], a['dz'])); Q = r['quadril']
    for n, s in (('E', -1), ('D', 1)):
        r['braco' + n] = twist(X, a['b' + n]) @ twist(Zz, s * a['o' + n]) @ twist(Y_, s * a['g' + n]); r['cotovelo' + n] = twist(X, a['c' + n]); r['mao' + n] = Quaternion()
        if a['p' + n] is not None: r['perna' + n] = twist(X, a['p' + n]) @ twist(Zz, s * 3); r['joelho' + n] = twist(X, a['j' + n]); r['pe' + n] = twist(X, 6); continue
        # pé com lugar marcado: (x, y, z do tornozelo, inclinação, ponta para fora)
        x, y, z, inc, fora = a['pe' + n] or (s * .094, .05, -.01 * s, 0, 7)
        v = Vector((x, y, z)) - (Vector((0, HIP, 0)) + d + Q @ Vector((s * LEG, -.04, 0))); D = acos(max(0, min(1, v.length / .77)))
        w = twist(Zz, math.degrees(atan2(v.x, -v.y))) @ twist(X, math.degrees(-atan2(v.z, hypot(v.x, v.y)) - D)); r['perna' + n] = Q.inverted() @ w; r['joelho' + n] = twist(X, math.degrees(2 * D)); r['pe' + n] = (w @ r['joelho' + n]).inverted() @ twist(Y_, s * fora) @ twist(X, inc)
    return r, d

from runpy import run_path

motion = run_path(os.path.join(ROOT, 'tools', 'character_motion.py'))

arm.animation_data_create(); CLIPS = []
for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
def bake_clip(nome, dur, f, step=2, motion_layer=None):
    ac = bpy.data.actions.new(nome); ac.use_fake_user = True; arm.animation_data.action = ac; N = round(dur * 30); N += N % step; ant = {}
    for q in range(0, N + 1, step):
        phase = (q / N) % 1
        pose = f(phase)
        if motion_layer is not None:
            for key, delta in motion_layer(phase).items():
                pose[key] = pose.get(key, PADRAO[key]) + delta
        r, d = build_pose(pose)
        for n, g in r.items():
            if n in ant and ant[n].dot(g) < 0: g = -g
            ant[n] = g; pb = arm.pose.bones[n]; pb.rotation_quaternion = g; pb.keyframe_insert('rotation_quaternion', frame=q, group=n)
        pb = arm.pose.bones['quadril']; pb.location = d; pb.keyframe_insert('location', frame=q, group='quadril')
    CLIPS.append(nome)
on = lambda u, k=1, f=0: sin(2 * pi * (u * k + f))
def smoothstep(a, b, x): x = max(0, min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x)
def pulse(u, a, b, c, d): return smoothstep(a, b, u) * (1 - smoothstep(c, d, u))

# Passada: o apoio anda para trás em velocidade constante, sem escorregar; calcanhar, planta e ponta, nessa ordem
def stride(meio, apoio, height, bico, lift_off, running):
    def pe(u, s):
        u %= 1
        if u < apoio:
            k = u / apoio; z = meio * (1 - 2 * k); inc = -bico * (1 - smoothstep(0, .22, k)) + lift_off * smoothstep(.62, 1, k); return z, .05, inc
        k = (u - apoio) / (1 - apoio); z = meio * (2 * smoothstep(0, 1, k) - 1); inc = lift_off * (1 - smoothstep(.05, .62, k)) * (1.25 if running else 1) - bico * smoothstep(.6, 1, k); return z, .05 + height * sin(pi * min(1, k ** .8)) , inc
    def alvo(u, s):
        z, y, inc = pe(u, s); g = radians(inc)
        if inc > 0: y += .098 * sin(g); z += .098 * (1 - cos(g))      # Pivot around the toe.
        else: y += .055 * sin(-g)                                     # Pivot around the heel.
        return (s * (.062 if running else .074), y, z, inc, 4)
    fases = 48; falta = []
    for i in range(fases):
        m = 0
        for s, f in ((-1, 0), (1, .5)):
            x, y, z, *_ = alvo(i / fases + f, s); m = min(m, y + sqrt(max(0, .762 ** 2 - (abs(x) - LEG) ** 2 - z * z)) - .82)
        falta.append(m)
    liso = [min(sum(falta[(i + j) % fases] * w for j, w in zip(range(-5, 6), (1, 2, 4, 6, 8, 9, 8, 6, 4, 2, 1))) / 51, falta[i] + .004) for i in range(fases)]
    return alvo, lambda u: liso[int(u * fases) % fases]
an, anY = stride(.375, .52, .06, 17, 34, False); co, coY = stride(.33, .27, .25, 6, 48, True)
def walk_pose(u):
    c, s2 = cos(2 * pi * u), sin(2 * pi * u); return dict(peE=an(u, -1), peD=an(u + .5, 1), dy=anY(u) - .006, dx=-.014 * s2, qy=-6.5 * c, qz=2.6 * s2, qx=1, t=3 + 1.2 * cos(4 * pi * u + .6), ty=8.75 * c, tz=-3.2 * s2, k=-2.4, ky=-4 * c, bE=20 * c - 3, bD=-20 * c - 3, cE=-20 - 13 * max(0, -c), cD=-20 - 13 * max(0, c), oE=4, oD=4)
def run_pose(u):
    c, s2 = cos(2 * pi * u), sin(2 * pi * u); v = cos(4 * pi * (u - .42)); return dict(peE=co(u, -1), peD=co(u + .5, 1), dy=min(coY(u), -.012) - .012 + .028 * v, dx=-.010 * s2, qy=-10 * c, qz=3.2 * s2, qx=5, t=10 + 1.8 * v, ty=20 * c, tz=-3 * s2, k=-11, ky=-9 * c, bE=52 * c - 2, bD=-52 * c - 2, cE=-84 - 14 * c, cD=-84 + 14 * c, oE=11, oD=11, gE=-10, gD=-10)
bake_clip('andar', 32 / 30, walk_pose, 1, motion_layer=motion['walking_layer']())
bake_clip('correr', 24 / 30, run_pose, 1)

def base(u, k=1): r = on(u, k); return dict(t=.9 * r, k=-.6 * r, oE=4 + 1.1 * r, oD=4 + 1.1 * r, bE=1 + .8 * on(u, k, .1), bD=1 + .8 * on(u, k, .15), cE=-13, cD=-13, dy=-.007 + .002 * r)
def merge_pose(a, **b): return {**a, **b}
bake_clip('parado', 4, lambda u: merge_pose(base(u), dx=.006 * on(u), qz=.7 * on(u), tz=-.8 * on(u)),
          4, motion_layer=motion['idle_layer']())
def look_pose(u): e = pulse(u, .04, .16, .36, .48) * 46 - pulse(u, .48, .62, .82, .96) * 42; return merge_pose(base(u), ky=e * .8, ty=e * .28, qy=e * .06, k=-4 * pulse(u, .5, .65, .8, .95), dx=e * -.0003)
def scratch_pose(u): g = pulse(u, .05, .24, .74, .94); return merge_pose(base(u), bD=1 - 128 * g, cD=-13 - (112 + 8 * on(u, 9)) * g, oD=7 + 20 * g, gD=22 * g, k=10 * g, kz=7 * g, ky=-7 * g, t=2 * g)
def shift_pose(u): g = pulse(u, .06, .24, .72, .92); return merge_pose(base(u), dx=.052 * g, dy=-.012 * g - .007, qz=6.5 * g, tz=-7.5 * g, kz=3 * g, bE=1 - 14 * g, cE=-13 - 26 * g, ky=10 * g)
def stretch_pose(u): g = pulse(u, .05, .32, .66, .92); return merge_pose(base(u), bE=1 - 168 * g, bD=1 - 168 * g, cE=-13 - 14 * g, cD=-13 - 14 * g, oE=7 + 14 * g, oD=7 + 14 * g, t=-9 * g, k=-16 * g, dy=-.007 + .004 * g, tz=5 * g * on(u, 1.5))
bake_clip('olhar', 5.6, look_pose); bake_clip('cocar', 4, scratch_pose); bake_clip('troca', 5, shift_pose); bake_clip('alongar', 4.6, stretch_pose)

SEATED_LEGS = dict(pE=-88, pD=-88, jE=86, jD=86)
P = lambda n, d, f, p=2: bake_clip(n, d, f, p)
P('sentado', 3.4, lambda u: dict(SEATED_LEGS, bE=-30, bD=-30, cE=-44, cD=-44, oE=4, oD=4, t=-4 + .8 * on(u), k=2 - .6 * on(u), ky=5 * on(u, 1, .2)), 4)
P('deitado', 4, lambda u: dict(pE=0, pD=0, bE=-6, bD=-6, oE=14, oD=14, cE=-8, cD=-8, t=.8 * on(u), k=10), 4)
P('alcanca', 2, lambda u: merge_pose(base(u), bE=-66, bD=-76, cE=-30, cD=-26 + 5 * on(u), t=7, k=6))
P('digita', 2, lambda u: merge_pose(base(u), bE=-44, bD=-44, cE=-62 + 4 * on(u, 5), cD=-62 + 4 * on(u, 6, .2), t=5, k=9 + on(u)), 1)
P('digitaSentado', 2, lambda u: dict(SEATED_LEGS, bE=-50, bD=-50, cE=-48 + 4 * on(u, 5), cD=-48 + 4 * on(u, 6, .2), t=2, k=7 + on(u)), 1)
P('segura', 4, lambda u: merge_pose(base(u), bD=-32, cD=-88, dx=.006 * on(u)), 4)
P('bebe', 2.4, lambda u: merge_pose(base(u), bD=-58 - 9 * (g := pulse(u, .1, .35, .65, .9)), cD=-108 - 12 * g, oD=2, gD=18, k=-3 - 9 * g, t=-2 * g))
P('le', 4, lambda u: merge_pose(base(u), bE=-38, bD=-38, cE=-84, cD=-84, oE=-3, oD=-3, gE=14, gD=14, k=20, ky=6 * on(u, 2)), 3)
P('leSentado', 4, lambda u: dict(SEATED_LEGS, bE=-36, bD=-36, cE=-84, cD=-84, oE=-3, oD=-3, gE=14, gD=14, k=20, ky=6 * on(u, 2), t=.8 * on(u)), 3)
P('lava', 2, lambda u: merge_pose(base(u), bE=-52, bD=-52, cE=-36 + 9 * on(u, 3), cD=-36 - 9 * on(u, 3), oE=-5, oD=-5, t=16, tz=2 * on(u, 3), k=11))
P('banho', 2, lambda u: merge_pose(base(u), bE=-150 + 8 * on(u, 2), bD=-150 - 8 * on(u, 2), cE=-72, cD=-72, oE=16, oD=16, k=-12, ky=5 * on(u)))
P('violao', 2.2, lambda u: merge_pose(base(u), bE=-46, bD=-26, cE=-78 + 4 * on(u, 2), cD=-92 + 11 * on(u, 4), oE=24, oD=-6, k=12 + 4 * on(u, 2), ky=-12, dx=.012 * on(u), qz=1.6 * on(u), tz=-2 * on(u)), 1)
P('taco', 2, lambda u: merge_pose(base(u), t=38, bE=-96, bD=-30 + 10 * on(u), cE=-6, cD=-80 - 6 * on(u), k=-26, dz=-.05, dy=-.03, peE=(-.10, .05, .16, 0, 6), peD=(.10, .05, -.18, 0, 20)))
P('peso', 2.4, lambda u: merge_pose(base(u), bE=-14, bD=-14, cE=-18 - 112 * (g := (1 - cos(2 * pi * u)) / 2), cD=-18 - 112 * g, oE=12, oD=12, t=-3 * g, dy=-.012 - .008 * g))
P('abraca', 3, lambda u: merge_pose(base(u), bE=-64, bD=-64, cE=-72, cD=-72, oE=-12, oD=-12, k=12, tz=3 * on(u), kz=6))
P('aceno', 2, lambda u: merge_pose(base(u), bD=-158, cD=-28 + 6 * on(u, 3), oD=20 + 14 * on(u, 3), k=-3, kz=-4, tz=3 * on(u, 1), dx=-.012), 1)
P('nada', 1.6, lambda u: dict(bE=-80 + 26 * on(u), bD=-80 + 26 * on(u), oE=40 + 20 * on(u, 1, .22), oD=40 + 20 * on(u, 1, .22), pE=-12 + 20 * on(u, 2), pD=-12 - 20 * on(u, 2), jE=26 - 12 * on(u, 2), jD=26 + 12 * on(u, 2), k=-6, t=4))
P('pedala', .9, lambda u: dict(t=30 + on(u, 2), bE=-76, bD=-76, cE=-10, cD=-10, k=-22, pE=-66 + 24 * on(u), pD=-66 - 24 * on(u), jE=72 + 24 * on(u, 1, .25), jD=72 - 24 * on(u, 1, .25), tz=2 * on(u)), 1)
P('monta', 2, lambda u: dict(pE=-62, pD=-62, jE=66, jD=66, bE=-56, bD=-56, cE=-30, cD=-30, t=4 + 2 * on(u, 2), dy=.012 * on(u, 2)))

# ---------- Export ----------
arm.animation_data.action = bpy.data.actions['parado']; scene.frame_end = 120
os.makedirs(os.path.join(ROOT, 'exports/character'), exist_ok=True); bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'exports/character/character.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'site/data/character.glb'), export_format='GLB', export_yup=True, export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=False, export_optimize_animation_size=True, export_skins=True, export_all_influences=False, export_texcoords=False, export_vertex_color='ACTIVE', export_normals=True, export_materials='EXPORT', export_def_bones=False)
print('Clips', len(CLIPS), 'GLB', round(os.path.getsize(os.path.join(ROOT, 'site/data/character.glb')) / 1024), 'KB')
