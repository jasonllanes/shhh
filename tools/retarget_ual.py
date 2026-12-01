"""
Retargets clips of the Universal Animation Library [Standard] (Quaternius, CC0; UE-style skeleton) onto the game's shared 49-bone rig,
and writes them as a small JSON file (public/models/anim_extra.json) that actors.js turns into AnimationClips.

Both skeletons rest in a T-pose facing +Z, so a bone's *world-space rotation change* from its rest pose can be applied directly:
    target_world(t) = (source_world(t) * source_world(rest)^-1) * target_world(rest)
(the same idea as tools/build_animations.py, but in plain Python, no Blender needed: numpy + scipy).

    python tools/retarget_ual.py "<UAL1_Standard.glb>" public/models Hit_Head [more clip names ...]
"""
import json, struct, sys
import numpy as np
from scipy.spatial.transform import Rotation as R

src_path, out_dir = sys.argv[1], sys.argv[2]
clip_names = sys.argv[3:] or ['Hit_Head']

# source bone -> target bone (the target names are written the way GLTFLoader sanitizes them: no dots)
MAP = {
    'pelvis': 'pelvis', 'spine_01': 'spine1', 'spine_02': 'spine2', 'spine_03': 'spine3', 'neck_01': 'spine5', 'Head': 'head',
    'clavicle_l': 'shoulder.L', 'upperarm_l': 'upper_arm.L', 'lowerarm_l': 'forearm.L', 'hand_l': 'hand.L',
    'clavicle_r': 'shoulder.R', 'upperarm_r': 'upper_arm.R', 'lowerarm_r': 'forearm.R', 'hand_r': 'hand.R',
    'thigh_l': 'thigh.L', 'calf_l': 'shin.L', 'foot_l': 'foot.L', 'ball_l': 'toe.L',
    'thigh_r': 'thigh.R', 'calf_r': 'shin.R', 'foot_r': 'foot.R', 'ball_r': 'toe.R',
}
SAN = lambda n: n.replace('.', '')


def load_glb(p):
    f = open(p, 'rb').read()
    l = struct.unpack('<I', f[12:16])[0]
    j = json.loads(f[20:20 + l])
    off = 20 + l
    bl = struct.unpack('<I', f[off:off + 4])[0]
    return j, f[off + 8:off + 8 + bl]


def accessor(j, bin_, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(bin_, dtype=np.float32, count=a['count'] * n, offset=start).reshape(a['count'], n).astype(np.float64)


class Skel:
    def __init__(self, j):
        self.nodes = j['nodes']
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get('children', []):
                self.parent[c] = i
        self.byname = {n.get('name'): i for i, n in enumerate(self.nodes)}
        self.order = []                                     # parents before children
        seen = set()
        def visit(i):
            if i in seen: return
            p = self.parent.get(i)
            if p is not None: visit(p)
            seen.add(i); self.order.append(i)
        for i in range(len(self.nodes)): visit(i)

    def rest_r(self, i): return R.from_quat(self.nodes[i].get('rotation', [0, 0, 0, 1]))
    def rest_t(self, i): return np.array(self.nodes[i].get('translation', [0, 0, 0]), dtype=float)

    def worlds(self, local_r):
        """local_r: {node: Rotation} overriding the rest rotation; returns {node: world Rotation}"""
        w = {}
        for i in self.order:
            l = local_r.get(i, self.rest_r(i))
            p = self.parent.get(i)
            w[i] = l if p is None else w[p] * l
        return w


js, bs = load_glb(src_path)
S = Skel(js)
S_rest = S.worlds({})
anims = {a['name']: a for a in js['animations']}

targets = {}
for gender, fname in (('m', 'male_base.glb'), ('f', 'female_base.glb')):
    jt, _ = load_glb(f'{out_dir}/{fname}')
    targets[gender] = (jt, Skel(jt))

out = {}
for cname in clip_names:
    a = anims[cname]
    chan = {}
    times = None
    for c in a['channels']:
        node, path = c['target']['node'], c['target']['path']
        smp = a['samplers'][c['sampler']]
        chan[(node, path)] = accessor(js, bs, smp['output'])
        t = accessor(js, bs, smp['input'])[:, 0]
        if times is None or len(t) > len(times): times = t
    nf = len(times)
    # source world rotations per frame
    src_w = []
    for k in range(nf):
        local = {}
        for (node, path), v in chan.items():
            if path == 'rotation': local[node] = R.from_quat(v[min(k, len(v) - 1)])
        src_w.append(S.worlds(local))
    pel = S.byname['pelvis']
    pel_t = chan.get((pel, 'translation'))
    clip = {'duration': float(times[-1]), 'times': [round(float(x), 4) for x in times], 'm': {}, 'f': {}}
    for gender, (jt, T) in targets.items():
        T_rest = T.worlds({})
        tgt_of = {T.byname[tn]: S.byname[sn] for sn, tn in MAP.items()}
        pel_ti = T.byname['pelvis']
        scale = T.rest_t(pel_ti)[1] / abs(S_rest[S.parent[pel]].apply(S.rest_t(pel))[1])          # target hip height / source hip height (world)
        tracks = {}
        for k in range(nf):
            tw = {}
            for i in T.order:
                p = T.parent.get(i)
                if i in tgt_of:
                    si = tgt_of[i]
                    delta = src_w[k][si] * S_rest[si].inv()                  # world-space change of the source bone since rest
                    tw[i] = delta * T_rest[i]
                else:
                    tw[i] = T_rest[i] if p is None else tw[p] * T.rest_r(i)
                if i in tgt_of:
                    parent_w = tw[p] if p is not None else R.identity()
                    local = (parent_w.inv() * tw[i]).as_quat()
                    name = SAN(T.nodes[i]['name'])
                    q = tracks.setdefault(name, {'q': []})['q']
                    if q and np.dot(q[-1], local) < 0: local = -local        # keep neighbouring keys in the same hemisphere
                    q.append(local)
        for name, tr in tracks.items():
            tr['q'] = [[round(float(x), 5) for x in qq] for qq in tr['q']]
        if pel_t is not None:                                                  # the pelvis moves (a flinch): its change from rest, in the target's scale
            base = pel_t[0]
            pw = S_rest[S.parent[pel]]                                           # (the source stores it in its parent's frame: Z-up, so turn it to world)
            tracks['pelvis']['pos'] = [[round(float(x), 5) for x in pw.apply(pel_t[min(k, len(pel_t) - 1)] - base) * scale] for k in range(nf)]
        clip[gender] = tracks
    out[cname] = clip
    print(cname, nf, 'frames', round(clip['duration'], 2), 's', len(clip['m']), 'tracks')

path = f'{out_dir}/anim_extra.json'
try:
    old = json.load(open(path))
except Exception:
    old = {}
old.update(out)
json.dump(old, open(path, 'w'), separators=(',', ':'))
print('wrote', path, len(json.dumps(old)), 'bytes')
