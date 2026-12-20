# Dev-only: build a boss move's 20 candidates from the pool scripts/match-sfx.mjs gathered, by how close each comes to
# the sound the game plays for the move now (owner, 2026-12-19: the current sounds fit, the first candidates did not).
#
# The reference is the recycled sound as the game plays it (src/game/bossSfx.ts: the clip at its pitch), every installed
# variant. For each pooled recording, at pitches a semitone apart from x0.44 to x1.41 (every third semitone first,
# then, for the 60 best recordings, the semitones next to their two best), every stretch the reference's length is
# compared with it on: the loudness envelope (its shape: a build-up, a hit, a swell), the tone colour (24 bands, energy weighted, at
# the start, middle and end), the brightness over time (a rising charge must rise), how noisy it is, and its bass. A
# recording that is a steady bed of hiss under the event, clipped, or dull (a phone recording) loses points. The best
# stretch and pitch of each recording are kept; the 20 best recordings (at most 2 per uploader) become the set:
# cut to that stretch, pitched (baked in: the game plays an installed pick at its own pitch), the end faded as the
# reference's, and levelled to the reference's loudness in the game, so row 00 and a candidate compare at equal level.
#
# Usage: python scripts/audio/match_sfx.py <id> [<id> ...]   (needs numpy, Pillow)
#        python scripts/audio/match_sfx.py --index   (every built set into the picker's index; for runs side by side,
#        each with NOINDEX=1)
#   reads dev/sfx-raw/_pool/<id>/ and dev/sfx-raw/_pool/refs.json (node scripts/match-sfx.mjs writes both);
#   writes dev/sfx-candidates/<id>/NN.wav + meta.json (the old set is moved to dev/sfx-candidates/_old5/<id>/), the
#   index entry in dev/sfx-candidates/index.json, and a spectrogram sheet dev/sfx-raw/_pool/<id>/sheet.png.
import json, math, os, re, shutil, sys, wave
from concurrent.futures import ProcessPoolExecutor
# One thread per process: numpy's maths library otherwise starts a thread per core for every matrix product, and a
# run meant for 2 cores takes the whole machine. Set before numpy loads; the workers inherit it.
for _v in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ.setdefault(_v, '1')
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
POOL = os.path.join(ROOT, 'dev', 'sfx-raw', '_pool')
CAND = os.path.join(ROOT, 'dev', 'sfx-candidates')
SFX = os.path.join(ROOT, 'src', 'assets', 'sfx')
SR = 22050
N, H = 1024, 256
SCORE_V = 5  # raise when the scoring changes: cached scores (dev/sfx-raw/_pool/<id>/scores.json) are then redone
KEEP = 20


def read(p):
    with wave.open(p) as w:
        d = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64) / 32767
        if w.getnchannels() > 1:
            d = d.reshape(-1, w.getnchannels()).mean(1)
        # Another rate (brickBreak-1.wav is 48 kHz): brought to 22050 Hz, as the browser plays it.
        return d if w.getframerate() == SR else resample(d, w.getframerate() / SR)


def write(p, x):
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(np.round(np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def resample(x, rate):
    """Played at playbackRate `rate`: `rate` times faster and higher. FFT resampling (band-limited, no aliasing)."""
    if abs(rate - 1) < 1e-6 or len(x) < 4:
        return x.copy()
    n = len(x)
    m = max(4, int(round(n / rate)))
    X = np.fft.rfft(x)
    k = m // 2 + 1
    Y = np.zeros(k, dtype=complex)
    c = min(k, len(X))
    Y[:c] = X[:c]
    return np.fft.irfft(Y, m) * (m / n)


# Bands of 4 semitones from 40 Hz (24, to 10.2 kHz), on the grid the pitches step along. A recording is analysed at a
# pitch straight from its own samples (exact_at), never resampled (owner, 2026-12-19: the first version resampled every
# clip at every pitch and kept the CPU at 100% for hours).
SEMI = 2 ** (1 / 12)
FQ = np.fft.rfftfreq(N, 1 / SR)
EDGES = 40 * SEMI ** (4 * np.arange(25))
WIN = np.hanning(N)
_PK = (FQ >= 80) & (FQ <= 5000)
KS = list(range(-14, 7))              # pitches x0.45 .. x1.41, a semitone apart


def _smooth(n):
    """The nearest whole number with no prime factor above 5 (a fast FFT size)."""
    def ok(m):
        for f in (2, 3, 5):
            while m % f == 0:
                m //= f
        return m == 1
    for d in range(0, 64):
        for m in (n - d, n + d):
            if m > 0 and ok(m):
                return m
    return n


# Each pitch k: the playback rate whose frame (N times it) is a fast FFT size, within 1% of k semitones.
RATE_OF = {k: _smooth(int(round(N * 2 ** (k / 12)))) / N for k in KS}


_COARSE_OF_BIN = np.floor(3 * np.log2(np.maximum(FQ, 1e-9) / 40)).astype(int)   # 4 semitones a band
_CB = np.where((FQ > 0) & (_COARSE_OF_BIN >= 0) & (_COARSE_OF_BIN < 24))[0]
_CB_START = np.searchsorted(_COARSE_OF_BIN[_CB], np.arange(24))                  # first bin of each band (in _CB)
_CB_EMPTY = np.bincount(_COARSE_OF_BIN[_CB], minlength=24)[:24] == 0
_WINS = {}


def exact_at(x, r):
    """The features of x played at rate r, exactly, without resampling it: the pitched clip's frames of N samples a
    hop H apart are the original's frames of N*r samples a hop H*r apart, its FFT bins the same bins."""
    n = max(8, int(round(N * r)))
    h = H * r
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    nf = 1 + int((len(x) - n) / h)
    if n not in _WINS:
        _WINS[n] = np.hanning(n).astype(np.float32)
    idx = np.arange(n)[None, :] + np.round(h * np.arange(nf)).astype(int)[:, None]
    A = np.abs(np.fft.rfft(x.astype(np.float32)[idx] * _WINS[n], axis=1)).astype(np.float32) / r
    nb = len(FQ)
    A = A[:, :nb] if A.shape[1] >= nb else np.pad(A, ((0, 0), (0, nb - A.shape[1])))
    S = A * A
    pw = S.sum(1, dtype=np.float64) + 1e-12
    b = np.add.reduceat(S[:, _CB], _CB_START, axis=1).astype(np.float64)
    b[:, _CB_EMPTY] = 0
    b += 1e-12
    cen = (S @ FQ.astype(np.float32)) / pw
    flat = np.exp(np.log(S + 1e-12).mean(1)) / (S.mean(1) + 1e-12)
    pt = np.log2(FQ[_PK][np.argmax(A[:, _PK], 1)])
    return b, pw, cen, flat.astype(np.float64), pt


def frames(x):
    """Per frame: power in 24 bands, total power, spectral centroid, flatness."""
    return exact_at(x, 1.0)[:4]


def frames_pt(x):
    return exact_at(x, 1.0)


def peak_track(x):
    return exact_at(x, 1.0)[4]


def env_db(pw):
    db = 10 * np.log10(pw / pw.max())
    return np.clip(db, -50, 0)


def flux(b):
    """Per frame, how much the tone colour changed since the frame before (0: steady). A sweep repeated over and over
    (a pulsing or warbling sound) changes all the time; a steady whine or a slow rise hardly does."""
    v = np.log10(b)
    v = v - v.mean(1, keepdims=True)
    f = np.abs(np.diff(v, axis=0)).mean(1)
    return np.concatenate([f[:1], f]) if len(f) else np.zeros(len(b))


def onsets(ldb, top):
    """Per frame, 1 where a new hit starts: the level jumps 8 dB or more over the quietest of the 3 frames before,
    within 25 dB of `top` (the loudest). A jump that carries on over the next frames counts once."""
    if len(ldb) < 5:
        return np.zeros(len(ldb))
    prev = np.minimum(np.minimum(np.roll(ldb, 1), np.roll(ldb, 2)), np.roll(ldb, 3))
    o = (ldb - prev >= 8) & (ldb >= top - 25)
    o[:3] = False
    return (o & ~np.roll(o, 1)).astype(float)


def slope(y, w):
    """Weighted least-squares slope of y per second."""
    t = np.arange(len(y)) * H / SR
    sw = w.sum()
    if sw <= 0 or len(y) < 3:
        return 0.0
    tm = (w * t).sum() / sw; ym = (w * y).sum() / sw
    v = (w * (t - tm) ** 2).sum()
    return float((w * (t - tm) * (y - ym)).sum() / v) if v > 0 else 0.0


def trim(x):
    """Leading silence (below -40 dB of the peak) and the quiet tail (below -45 dB) cut off."""
    a = np.abs(x)
    pk = a.max() + 1e-12
    on = np.argmax(a > pk * 0.01)
    w = 256
    e = np.array([a[i:i + w].max() for i in range(0, len(a), w)])
    last = len(e) - 1
    while last > 0 and e[last] < pk * 0.0056:
        last -= 1
    return x[max(0, on - 64):min(len(x), (last + 1) * w + 256)]


class Ref:
    def __init__(self, x):
        self.x = x
        b, pw, cen, flat = frames(x)
        self.n = len(pw)
        self.env = env_db(pw)
        w = pw / pw.sum()
        self.b = b
        self.pw = pw
        self.flux = float(np.average(flux(b), weights=pw))
        self.logcen = np.log(cen + 50)
        self.sweep = float(np.std(self.logcen[self.env > -30])) if (self.env > -30).sum() > 3 else 0
        self.flat = float((flat * w).sum())
        self.low = float((b[:, :6].sum(1)).sum() / b.sum())
        act = self.env > -30
        self.rms = float(np.sqrt((x ** 2).mean()))
        self.act_rms = float(np.sqrt(np.mean(pw[act]))) if act.any() else self.rms
        self.floor = float(np.percentile(self.env, 10))
        self.rough = rough(self.env)
        ldb = 10 * np.log10(pw)
        self.hits = max(1, int(onsets(ldb, ldb.max()).sum()) + (1 if self.env[:3].max() > -20 else 0))
        pt = peak_track(x)[:self.n]
        self.rise = slope(pt, pw[:len(pt)] * (self.env[:len(pt)] > -30))

    @staticmethod
    def split(n):
        t = max(1, n // 3)
        return [slice(0, t), slice(t, 2 * t), slice(2 * t, n)]

    def thirds(self, mask):
        out = []
        for prt in self.split(self.n):
            v = np.log10((self.b[prt] * (self.pw[prt] / self.pw[prt].sum())[:, None]).sum(0))[mask]
            out.append(v - v.mean())
        return out


def corr(a, b):
    a = a - a.mean(); b = b - b.mean()
    d = math.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d > 0 else 0.0


def _sw(a, L, stride):
    return np.lib.stride_tricks.sliding_window_view(a, L, axis=0)[::stride]


def _csum(a):
    return np.concatenate([np.zeros((1,) + a.shape[1:]), np.cumsum(a, 0)], 0)


def _rowcorr(A, b):
    A = A - A.mean(1, keepdims=True); b = b - b.mean()
    d = np.sqrt((A * A).sum(1) * (b * b).sum())
    return np.where(d > 0, (A * b).sum(1) / np.maximum(d, 1e-12), 0.0)


def rough(env):
    """How much the loudness jumps from frame to frame (a pulsing or stuttering sound is rough, a swell smooth)."""
    act = env > -30
    d = np.abs(np.diff(env))[act[1:]] if act.sum() > 2 else np.zeros(1)
    return float(d.mean()) if len(d) else 0.0


def band_mask(top_hz):
    """The bands both sounds reach: a pitched-down clip has nothing above 11 kHz times its pitch, and that must not
    count against (or for) a candidate."""
    # Bands under 160 Hz are narrower than two FFT bins (21.5 Hz apart): some hold no bin at all, so their tone is noise.
    # The bass still counts, as `low` (the share below 160 Hz).
    return (EDGES[:-1] >= 159) & (EDGES[1:] <= top_hz)


def best_window(ref, x, pitch=1.0, ref_rate=1.0, F=None):
    """The best stretch of x (already pitched) for the reference: (score, start frame, parts). All stretches at once.
    F: frames_pt(x), when already computed."""
    mask = band_mask(0.92 * SR / 2 * min(1.0, pitch, ref_rate))
    thirds = ref.thirds(mask)
    b, pw, cen, flat, pt = F if F is not None else frames_pt(x)
    L = ref.n
    if len(pw) < L:
        pad = L - len(pw)
        b = np.vstack([b, np.full((pad, 24), 1e-12)]); pw = np.concatenate([pw, np.full(pad, 1e-12)])
        cen = np.concatenate([cen, np.zeros(pad)]); flat = np.concatenate([flat, np.ones(pad)])
    stride = max(1, L // 60)
    nf = len(pw)
    starts = np.arange(0, nf - L + 1, stride)
    ldb = 10 * np.log10(pw)
    Wd = _sw(ldb, L, stride)                     # (nw, L)
    wmax = Wd.max(1)
    ok = wmax - ldb.max() >= -12                 # the window must hold the recording's main sound
    if not ok.any():
        return None
    env = np.clip(Wd - wmax[:, None], -50, 0)
    e = _rowcorr(env, ref.env)
    gap = np.minimum(1.0, np.abs(env - ref.env).mean(1) / 25)
    # Tone colour per third: energy-weighted mean band power, from running sums.
    cbp = _csum(b * pw[:, None]); cp = _csum(pw)
    parts = Ref.split(L)
    tone = np.zeros(len(starts))
    for i, prt in enumerate(parts):
        s0 = starts + prt.start; s1 = starts + prt.stop
        v = np.log10((cbp[s1] - cbp[s0]) / np.maximum(cp[s1] - cp[s0], 1e-20)[:, None] + 1e-20)[:, mask]
        v = v - v.mean(1, keepdims=True)
        tone += np.sqrt(((v - thirds[i]) ** 2).mean(1))
    tone /= 3
    s0, s1 = starts, starts + L
    fl = (_csum(flat * pw)[s1] - _csum(flat * pw)[s0]) / np.maximum(cp[s1] - cp[s0], 1e-20)
    cb = _csum(b.sum(1)); cl = _csum(b[:, :6].sum(1))
    low = (cl[s1] - cl[s0]) / np.maximum(cb[s1] - cb[s0], 1e-20)
    score = 1.6 * e - 1.4 * gap - 1.5 * tone - 1.2 * np.abs(fl - ref.flat) - 1.2 * np.abs(low - ref.low)
    swc = np.zeros(len(starts))
    if ref.sweep > 0.08:
        act = np.where(ref.env > -30)[0]
        if len(act) > 4:
            C = _sw(np.log(cen + 50), L, stride)[:, act]
            swc = _rowcorr(C, ref.logcen[act])
            score = score + 0.9 * swc
    # Pulsing where the reference is smooth, or the other way round.
    dE = np.abs(np.diff(env, axis=1))
    am = (env[:, 1:] > -30)
    rg = (dE * am).sum(1) / np.maximum(am.sum(1), 1)
    score = score - 0.6 * np.abs(rg - ref.rough) / max(1.0, ref.rough)
    # Tone changing frame to frame where the reference holds steady (or the other way round).
    cf = _csum(flux(b) * pw)
    fx = (cf[s1] - cf[s0]) / np.maximum(cp[s1] - cp[s0], 1e-20)
    score = score - 2.0 * np.abs(np.log((fx + 0.02) / (ref.flux + 0.02)))
    # Rising (or falling) pitch: the slope of the strongest frequency, in octaves a second, against the reference's.
    if len(pt) < len(pw):
        pt = np.concatenate([pt, np.full(len(pw) - len(pt), pt[-1] if len(pt) else 0)])
    pt = pt[:len(pw)]
    wgt = pw * (10 * np.log10(pw / pw.max()) > -30)
    t = np.arange(len(pw)) * H / SR
    c0, c1, c2 = _csum(wgt), _csum(wgt * t), _csum(wgt * t * t)
    cy, cty = _csum(wgt * pt), _csum(wgt * t * pt)
    W0 = np.maximum(c0[s1] - c0[s0], 1e-20)
    St, Stt = c1[s1] - c1[s0], c2[s1] - c2[s0]
    Sy, Sty = cy[s1] - cy[s0], cty[s1] - cty[s0]
    var = Stt - St * St / W0
    rise = np.where(var > 1e-9, (Sty - St * Sy / W0) / np.maximum(var, 1e-9), 0.0)
    # Separate hits: a single kick against a drum roll or a run of knocks. The stretch's first frame, loud already,
    # counts as a hit as the reference's does.
    co = _csum(onsets(ldb, ldb.max()))
    nh = (co[s1] - co[s0]) + (env[:, :3].max(1) > -20)
    if ref.hits <= 3:
        # A single event (a whistle, a kick) followed by a second (a bang, a splash) is the worst mismatch of all.
        score = score - (0.8 if ref.hits == 1 else 0.45) * np.minimum(3, np.abs(nh - ref.hits))
    if abs(ref.rise) > 0.25:
        score = score - 0.5 * np.minimum(3.0, np.abs(rise - ref.rise) / abs(ref.rise))
    score = np.where(ok, score, -1e9)
    k = int(np.argmax(score))
    return (float(score[k]), int(starts[k]), dict(env=round(float(e[k]), 3), gap=round(float(gap[k]), 3), tone=round(float(tone[k]), 3),
            sweep=round(float(swc[k]), 3), flat=round(float(fl[k]), 3), low=round(float(low[k]), 3), rough=round(float(rg[k]), 2),
            flux=round(float(fx[k]), 3), refFlux=round(ref.flux, 3), rise=round(float(rise[k]), 2), refRise=round(ref.rise, 2),
            hits=int(nh[k]), refHits=ref.hits))


def quality(raw):
    """Penalty for the recording as a whole: a hiss bed, clipping, no top end (before any pitch)."""
    pen = 0.0
    why = []
    clip = float((np.abs(raw) > 0.985).mean())
    if clip > 0.002:
        pen += min(1.0, clip * 50); why.append('clipped')
    b, pw, cen, flat, pt = exact_at(raw, 1.0)
    db = 10 * np.log10(pw / pw.max())
    floor = float(np.percentile(db, 5))
    # Energy above 5 kHz, relative to the whole: real recordings at 44.1 kHz keep some; a dull phone take keeps none.
    hi = float(b[:, 21:].sum() / b.sum())
    if hi < 0.0005:
        pen += 0.4; why.append('dull')
    return pen, floor, why


_R = None
_RATE = 1.0


def _init(R, rate):
    global _R, _RATE
    _R, _RATE = R, rate


def _score_at(raw, qpen, floor, why, k):
    r = RATE_OF[k]
    P = exact_at(raw, r)
    best = None
    for ri, ref in enumerate(_R):
        w = best_window(ref, None, r, _RATE, P)
        if w is None:
            continue
        # A steady bed of noise where the reference is quiet: the reference's floor vs this recording's.
        pen = qpen + (0.5 if floor > ref.floor + 12 and ref.floor < -25 else 0)
        sc = w[0] - pen - 0.25 * abs(math.log(r))
        if best is None or sc > best['score']:
            best = dict(score=round(sc, 3), pitch=round(r, 3), k=k, start=w[1], ref=ri, parts=w[2], why=why)
    return best


def _score_one(job):
    """A recording's best stretch and pitch against the references, at the pitches asked: (path, ks). Returns the best
    and the scores at each pitch looked at."""
    p, ks = job
    raw = read(p)
    if np.abs(raw).max() < 1e-3:
        return None, {}
    raw = raw / np.abs(raw).max()
    qpen, floor, why = quality(raw)
    seen = {k: _score_at(raw, qpen, floor, why, k) for k in ks if KS[0] <= k <= KS[-1]}
    found = [v for v in seen.values() if v]
    return (max(found, key=lambda v: v['score']) if found else None), {k: (v['score'] if v else None) for k, v in seen.items()}


COARSE = KS[1::3]   # every third semitone: x0.47, 0.56, 0.66, 0.79, 0.95, 1.13, 1.32
REFINE = 60         # recordings looked at again around their two best pitches


def _run(jobs):
    workers = int(os.environ.get('WORKERS', 2))
    if workers <= 1 or len(jobs) < 8:
        return [_score_one(j) for j in jobs]
    with ProcessPoolExecutor(workers, initializer=_init, initargs=(_R, _RATE)) as ex:
        return list(ex.map(_score_one, jobs, chunksize=4))


def score_all(paths):
    """Every recording at the coarse pitches; the best REFINE of them again next to their two best pitches."""
    first = _run([(p, COARSE) for p in paths])
    best = {p: b for p, (b, _) in zip(paths, first)}
    order = sorted((p for p in paths if best[p]), key=lambda p: -best[p]['score'])[:REFINE]
    jobs = []
    for p in order:
        seen = dict(first[paths.index(p)][1])
        top = sorted((k for k in seen if seen[k] is not None), key=lambda k: -seen[k])[:2]
        extra = sorted({k + d for k in top for d in (-1, 1)} - set(seen))
        if extra:
            jobs.append((p, extra))
    for (p, _), (b, _) in zip(jobs, _run(jobs)):
        if b and b['score'] > best[p]['score']:
            best[p] = b
    return best


def variants_of(ref):
    """The installed files of a game sound ("robotSwing"), or one of them ("robotSwing-3")."""
    m = re.match(r'^(\w+?)(?:-(\d+))?$', ref)
    name, v = m.group(1), m.group(2)
    return sorted(f for f in os.listdir(SFX) if re.fullmatch(re.escape(name) + '-' + (v or r'\d+') + r'\.wav', f))


def refs_for(sid, refs, cfg):
    """The sounds a set is scored against, and the current one (row 00, the loudness every candidate is set to).

    By default the current sound; `match` in the id's config ([[sound, pitch], ...], `len` seconds at most) when the
    owner named the kind of sound wanted (2026-12-20: the claw's catch "a metal clamp/clack/touch"), scored against
    sounds of that kind already in the game."""
    src, vol, rate = refs[sid]['recycled']
    cur = [Ref(trim(resample(read(os.path.join(SFX, f)), rate))) for f in variants_of(src)]
    c = cfg.get(sid, {})
    if not c.get('match'):
        return cur, cur, [src, rate, variants_of(src)]
    R = []
    for name, r in c['match']:
        for f in variants_of(name):
            x = trim(resample(read(os.path.join(SFX, f)), r))
            if c.get('len'):
                x = x[:int(c['len'] * SR)]
            R.append(Ref(x))
    return R, cur, [c['match'], c.get('len'), [variants_of(n) for n, _ in c['match']]]


def analyse(sid, refs):
    src, vol, rate = refs[sid]['recycled']
    cfg = json.load(open(os.path.join(ROOT, 'scripts', 'sfx-match.json'), encoding='utf8'))
    R, cur, ref_key = refs_for(sid, refs, cfg)
    pool = json.load(open(os.path.join(POOL, sid, 'pool.json'), encoding='utf8'))
    words = [w.lower() for w in cfg.get(sid, {}).get('exclude', cfg.get('_exclude', [])) + cfg.get(sid, {}).get('excludeMore', [])]
    rx = [re.compile(r'(^|[^a-z0-9])' + re.escape(w) + r'([^a-z0-9]|$)') for w in words]
    # The kind of sound the owner named: the title or tags must say so (as scripts/match-sfx.mjs gathers them).
    need = [w.lower() for w in cfg.get(sid, {}).get('require', [])]
    nrx = [re.compile(r'(^|[^a-z0-9])' + re.escape(w) + r'([^a-z0-9]|$)') for w in need]
    skip = set(str(x) for x in cfg.get(sid, {}).get('skipIds', []))
    # Words for the title only: people ("girl", someone "whistling"), a splash at the end; as tags they are common on
    # sounds that fit (a bomb's whistle is often tagged "whistling").
    rx += [re.compile(r'(^|[^a-z0-9])' + re.escape(w) + r'([^a-z0-9]|$)') for w in cfg.get('_excludeTitle', [])]
    # Tempo marks in a title ("[118bpm]", "128 BPM"): a slice of music.
    if cfg.get('_excludePattern'):
        rx.append(re.compile(cfg['_excludePattern']))
    jobs = []
    for r in pool:
        # "fallAndSplash" reads as "fall and splash".
        title = re.sub(r'([a-z])([A-Z])', r'\1 \2', r['title']).lower()
        if str(r['id']) in skip or any(x.search(title) for x in rx) or any(w in r.get('tags', []) for w in words):
            continue
        if need and not (any(x.search(title) for x in nrx) or any(w in r.get('tags', []) for w in need)):
            continue
        p = os.path.join(POOL, sid, f"{r['id']}.wav")
        if os.path.exists(p):
            jobs.append((r, p))
    # A recording's score never changes (same reference, same scoring): kept in scores.json, only new ones are scored.
    cache_p = os.path.join(POOL, sid, 'scores.json')
    cache = json.load(open(cache_p, encoding='utf8')) if os.path.exists(cache_p) else {}
    if cache.get('_v') != SCORE_V or cache.get('_ref') != ref_key:
        cache = {'_v': SCORE_V, '_ref': ref_key}
    todo = [p for r, p in jobs if str(r['id']) not in cache]
    if todo:
        _init(R, rate)
        for p, b in score_all(todo).items():
            cache[os.path.basename(p)[:-4]] = b
        with open(cache_p + '.tmp', 'w', encoding='utf8') as fh:
            json.dump(cache, fh)
        os.replace(cache_p + '.tmp', cache_p)
    results = [dict(cache[str(r['id'])]) if cache[str(r['id'])] else None for r, _ in jobs]
    out = []
    for (r, _), best in zip(jobs, results):
        if best is None:
            continue
        like = any(h.startswith('like') for h in r['how'])
        # Found from the current sound, or much downloaded: a small nudge, never more than the sound itself.
        best['score'] = round(best['score'] + (0.08 if like else 0) + 0.02 * math.log10(1 + r.get('downloads', 0)), 3)
        out.append((r, best))
    out.sort(key=lambda t: -t[1]['score'])
    return (R, cur), out


def cut(raw, best, ref):
    x = resample(raw / np.abs(raw).max(), best['pitch'])
    s = best['start'] * H
    # Start where the sound does: a stretch that opens on silence, against a reference that does not, moves to its onset.
    def onset(y):
        # First 5 ms window within 20 dB of the loudest (a click or a breath before the sound does not count).
        w = 110
        e = np.array([np.sqrt(np.mean(y[i:i + w] ** 2)) for i in range(0, max(1, len(y) - w), w)])
        return int(np.argmax(e > e.max() * 0.1)) * w if len(e) else 0
    on, ref_on = onset(x[s:s + len(ref.x)]), onset(ref.x)
    if on > ref_on + int(0.02 * SR):
        s += on - ref_on
    pre = 64
    L = len(ref.x)
    seg = x[max(0, s - pre):s + L].copy()
    # The end: faded as the reference ends (its last fifth), so it is no longer than the move's sound.
    f = max(64, int(len(seg) * 0.2))
    seg[-f:] *= np.linspace(1, 0, f) ** 1.5
    seg[:32] *= np.linspace(0, 1, 32)
    return seg


def level(seg, target_act_rms):
    b, pw, cen, flat = frames(seg)
    env = env_db(pw)
    act = env > -30
    a = float(np.sqrt(np.mean(pw[act]))) if act.any() else float(np.sqrt(np.mean(pw)))
    g = target_act_rms / max(1e-9, a)
    pk = np.abs(seg).max() * g
    if pk > 0.97:
        g *= 0.97 / pk
    return seg * g


SPEC_ROWS = 80
_SPEC_F = np.geomspace(50, 10500, SPEC_ROWS + 1)
_SPEC_BIN = [np.where((FQ >= _SPEC_F[i]) & (FQ < _SPEC_F[i + 1]))[0] for i in range(SPEC_ROWS)]
_SPEC_BIN = [b if len(b) else np.array([int(np.argmin(np.abs(FQ - _SPEC_F[i])))]) for i, b in enumerate(_SPEC_BIN)]


def _cmap(v):
    """0..1 to a dark-purple, red, yellow, white scale."""
    stops = np.array([[0, 0, 4], [60, 15, 110], [180, 40, 90], [250, 130, 30], [252, 250, 190]], dtype=float)
    t = np.clip(v, 0, 1) * (len(stops) - 1)
    i = np.minimum(t.astype(int), len(stops) - 2)
    f = (t - i)[..., None]
    return (stops[i] * (1 - f) + stops[i + 1] * f).astype(np.uint8)


def spec_img(x, width, height, secs, gain_db=0.0):
    """Log-frequency spectrogram of x (60 dB range below full scale, so louder looks brighter) on a fixed time scale
    (secs across `width`), with its envelope on top."""
    img = Image.new('RGB', (width, height), (0, 0, 4))
    if len(x) < N:
        x = np.pad(x, (0, N - len(x)))
    nf = 1 + (len(x) - N) // H
    idx = np.arange(N)[None, :] + H * np.arange(nf)[:, None]
    S = np.abs(np.fft.rfft(x[idx] * WIN, axis=1)) ** 2
    rows = np.stack([S[:, b].mean(1) for b in _SPEC_BIN], 1) + 1e-14
    db = 10 * np.log10(rows / (N * N / 16))
    cols = min(width, int(nf * H / SR / secs * width))
    if cols < 2:
        return img
    xs = np.linspace(0, nf - 1, cols).astype(int)
    eh = height // 5
    sh = height - eh
    ys = np.linspace(SPEC_ROWS - 1, 0, sh).astype(int)
    v = (db[xs][:, ys].T + 75) / 60
    img.paste(Image.fromarray(_cmap(v)), (0, eh))
    d = ImageDraw.Draw(img)
    pw = S.sum(1) + 1e-12
    env = np.clip(10 * np.log10(pw / (N * N / 4)), -60, 0)[xs]
    d.line([(i, int(eh - 1 - (env[i] + 60) / 60 * (eh - 2))) for i in range(cols)], fill=(120, 220, 255), width=1)
    return img


def sheet(sid, rows, secs, path):
    """Row 00 (the current sound) on top, then each candidate: number, title, pitch, score; spectrogram + envelope."""
    W, HH, LW = 560, 64, 330
    img = Image.new('RGB', (LW + W, HH * len(rows) + 22), (0, 0, 0))
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype('arial.ttf', 12)
    except OSError:
        font = ImageFont.load_default()
    d.text((4, 4), f'{sid}  ({secs:.2f} s across)', fill=(255, 255, 255), font=font)
    for i, (label, x) in enumerate(rows):
        y = 22 + i * HH
        d.text((4, y + 4), label[:52], fill=(255, 230, 120) if i == 0 else (230, 230, 230), font=font)
        if len(label) > 52:
            d.text((4, y + 20), label[52:104], fill=(160, 160, 160), font=font)
        img.paste(spec_img(x, W, HH - 3, secs), (LW, y))
    img.save(path)


def update_index(ids):
    """Each id's set into the picker's index (dev/sfx-candidates/index.json)."""
    refs = json.load(open(os.path.join(POOL, 'refs.json'), encoding='utf8'))
    index_p = os.path.join(CAND, 'index.json')
    index = json.load(open(index_p, encoding='utf8'))
    n = 0
    for sid in ids:
        mp = os.path.join(CAND, sid, 'meta.json')
        if not os.path.exists(os.path.join(CAND, sid, 'match.json')):
            continue
        entry = index['sfx'].get(sid, dict(desc=refs.get(sid, {}).get('desc', ''), loop=False))
        entry['candidates'] = json.load(open(mp, encoding='utf8'))
        index['sfx'][sid] = entry
        n += 1
    with open(index_p, 'w', encoding='utf8') as fh:
        json.dump(index, fh, ensure_ascii=False)
    print(f'index: {n} sets')


def boss_of(sid):
    """The boss an id belongs to ("bossGearheadHookAim" -> "Gearhead"; every boss's death is one group)."""
    m = re.match(r'boss([A-Z][a-z]+)', sid)
    return m.group(1) if m else sid


def main(ids):
    refs = json.load(open(os.path.join(POOL, 'refs.json'), encoding='utf8'))
    # One boss's moves never offer the same recording twice, and none takes all the best: the moves of a boss pick in
    # turns, a recording a round each (a draft), in the order given (fight order). Moves of one boss often play the same
    # sound now (the Meteor Caller's three meteors) and so look for the same recordings.
    ranked_of, R_of = {}, {}
    for sid in ids:
        R_of[sid], ranked_of[sid] = analyse(sid, refs)
    picks = {sid: [] for sid in ids}
    users = {sid: {} for sid in ids}
    pos = {sid: 0 for sid in ids}
    taken = {}
    for _ in range(KEEP):
        for sid in ids:
            t = taken.setdefault(boss_of(sid), set())
            rk = ranked_of[sid]
            while pos[sid] < len(rk):
                r, best = rk[pos[sid]]
                pos[sid] += 1
                if users[sid].get(r['user'], 0) >= 2 or str(r['id']) in t:
                    continue
                users[sid][r['user']] = users[sid].get(r['user'], 0) + 1
                picks[sid].append((r, best))
                t.add(str(r['id']))
                break
    cfg = json.load(open(os.path.join(ROOT, 'scripts', 'sfx-match.json'), encoding='utf8'))
    for sid in ids:
        (R, cur), ranked, picked = R_of[sid], ranked_of[sid], picks[sid]
        own_ref = R is not cur  # scored against sounds of the kind the owner named, not the current one
        src, vol, rate = refs[sid]['recycled']
        ratio = refs[sid]['levelRatio']
        dst = os.path.join(CAND, sid)
        if os.path.isdir(dst) and not os.path.exists(os.path.join(dst, 'match.json')):
            old = os.path.join(CAND, '_old5', sid)
            if os.path.exists(old):
                shutil.rmtree(old)
            os.makedirs(os.path.dirname(old), exist_ok=True)
            shutil.move(dst, old)
        if os.path.isdir(dst):
            shutil.rmtree(dst)
        os.makedirs(dst)
        meta = []
        rows = [(f'00 CURRENT {src} x{rate}', cur[0].x * min(1, ratio))]
        if own_ref:
            rows += [(f'   LIKE {n} x{r}', R[k].x) for k, (n, r) in enumerate((n, r) for n, r in cfg[sid]['match'] for _ in variants_of(n))]
        for n, (r, best) in enumerate(picked, 1):
            raw = read(os.path.join(POOL, sid, f"{r['id']}.wav"))
            ref = R[best['ref']]
            # As loud as row 00 (the current sound as the game plays it), so the two compare at one level.
            seg = level(cut(raw, best, ref), (cur[0] if own_ref else ref).act_rms * ratio)
            f = f'{n:02d}.wav'
            write(os.path.join(dst, f), seg)
            like = any(h.startswith('like') for h in r['how'])
            meta.append(dict(n=n, title=r['title'], author=r['user'], page=r['page'], freesoundId=int(r['id']), license='CC0',
                             tags=r.get('tags', [])[:6], origDuration=r['duration'], file=f, duration=round(len(seg) / SR, 3),
                             bytes=44 + 2 * len(seg), note=f"pitch x{best['pitch']}" + (' · like current' if like else ''),
                             match=dict(score=best['score'], **best['parts'], why=best['why']), found=r['how'][:3]))
            rows.append((f"{n:02d} {best['score']:+.2f} x{best['pitch']} {r['title']}", seg))
        json.dump(meta, open(os.path.join(dst, 'meta.json'), 'w', encoding='utf8'), indent=1, ensure_ascii=False)
        json.dump(dict(pool=len(ranked), ref=src, rate=rate, like=cfg.get(sid, {}).get('match')), open(os.path.join(dst, 'match.json'), 'w'))
        # The ranking, best first: scripts/match-sfx.mjs looks for more sounds like the best ones.
        json.dump([dict(id=r['id'], user=r['user'], score=b['score']) for r, b in ranked],
                  open(os.path.join(POOL, sid, 'rank.json'), 'w', encoding='utf8'), indent=0)
        secs = max(max(len(cur[0].x), len(R[0].x)) / SR * 1.15, 0.3)
        sheet(sid, rows, secs, os.path.join(POOL, sid, 'sheet.png'))
        print(f'{sid}: {len(ranked)} ranked, kept {len(picked)}; best {picked[0][1]["score"] if picked else "-"}, '
              f'20th {picked[-1][1]["score"] if picked else "-"}')
    if not os.environ.get('NOINDEX'):
        update_index(ids)


def low_priority():
    """Below-normal priority (Windows; nice elsewhere), so the machine stays responsive. The workers inherit it."""
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.GetCurrentProcess.restype = wintypes.HANDLE
        k.SetPriorityClass.argtypes = (wintypes.HANDLE, wintypes.DWORD)
        k.SetPriorityClass(k.GetCurrentProcess(), 0x4000)
    else:
        os.nice(10)


if __name__ == '__main__':
    low_priority()
    if sys.argv[1:2] == ['--index']:
        update_index(list(json.load(open(os.path.join(POOL, 'refs.json'), encoding='utf8'))))
    else:
        main(sys.argv[1:])
