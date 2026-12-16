# Dev-only: the nine special-level music tracks (owner picks from dev/sfx-candidates/musicPool, 2026-12-16), cleaned,
# looped and loudness-matched to musicLevel. Needs: pip install numpy scipy soundfile lameenc (Python 3.12/3.13).
# Usage: python -I scripts/audio/level_music.py [outDir=E:/bomber_frenzy/src/assets/music] [ids...] [--work DIR]
#   [--seams DIR]
#   ids: musicIce musicConveyor musicTeleport musicQuantum musicLaser musicWater musicAsteroid musicTrain musicToxic
#   (none = all). Writes <outDir>/<id>.mp3 and <outDir>/loops.json ({id: loopStart s}, merged with an existing one),
#   and <seams>/<id>_seam.mp3 (last 8 s of the loop + first 8 s after loopStart, decoded output, for listening;
#   default dev/sfx-candidates/musicLoops, git-ignored, which the dev sound picker lists).
#   --work DIR also saves the pre-encode PCM (.npy) and stats.json there, for checking the outputs elsewhere.
#   Also the ids musicBoss2 musicBoss3 (only when named): the two boss tracks from 48 kHz recordings, redone on
#   2026-12-16 at 44.1 kHz and matched to musicBoss's loudness (see BOSS_JOBS).
#
# How the game plays them: decodeAudioData, then an AudioBufferSourceNode from 0 with loop = true and
# loopStart = loops.json value, loopEnd = end of the buffer. So each file is [intro played once][loop], and the last
# sample of the file must flow into the sample at loopStart. loopStart is on a grid that 4 decimals of a second hit
# exactly (441 samples at 44.1 kHz, 24 at 48 kHz), so the value in loops.json is sample-exact; to get there the file
# start (leading-silence trim) or, where the music starts at sample 0, both loop points move by less than 10 ms.
#
# Per track (source = candidate number; times are in the source unless "loopStart"; analysis in the report):
#   musicTrain    #19 "Midnight Drive" (MilkyTracker render, beat = 33000 samples = 80.18 BPM, 4/4). 47.926-72.021 s
#                 repeats bit-exactly at +5280000 samples (160 beats = 40 bars) up to the fade-out (191.749 s): loop
#                 47.926-167.654 s, no crossfade (the material after the cut is identical to that at loopStart).
#                 loopStart 47.9000 s, loop 119.728 s.
#   musicQuantum  #06 "Cyberpunk Moonlight Sonata" (3/4, beat 0.2778 s = 216 BPM, 140 bars of 0.8333 s, no outro):
#                 no internal repeats long enough, but the end runs into the start like any of its bar lines (spectral
#                 change at the wrap = median bar line): the whole song loops (loopStart 0). The MP3 has no gapless tag:
#                 the music is samples 1105 (LAME delay) .. 5146060 (the last 45 samples of the 140 bars are near-silent;
#                 cut, so the wrap has no 1 ms dropout); the small sample step at the wrap is smoothed over ~1 ms.
#   musicWater    #09 "Underwater Theme" (110 BPM 4/4, FM pads/bells): the file ends at a designed loop point - its last
#                 12 s match the 12 s before bar 12 (26.21 s) at exactly 66 bars (144.000 s; low band -16 dB): loop from
#                 bar 12 to the end, 1 s correlation-aware equal-power crossfade. loopStart 26.1900 s, loop 144.000 s.
#   musicTeleport #07 "Synth Wave by Alex" (92 BPM 4/4; A1 bars 0-7, B1, break, A2, break, B2, break, A3 = A1, ending):
#                 A3 repeats A1 45 bars later (not sample-exact: synths/drums differ): loop bar 3 (7.852 s) .. bar 48
#                 (125.243 s), 0.3 s equal-power crossfade ending on the bar 3 downbeat. loopStart 7.8300 s, loop
#                 117.391 s. Its section-dependent DC offset (up to 0.0137 = -37 dBFS) goes with a 5 Hz zero-phase high-pass.
#   musicLaser    #13 "Space City" (115 BPM, exactly 56 bars, gapless MP3, tagged loopable; filter-sweep outro runs into
#                 the filter-sweep intro): whole file loops as is (loopStart 0, 116.870 s).
#   musicToxic    #16 "Night Prowler" (110.0025 BPM: bar = 96216 samples, file = 70 bars exactly): the end matches the
#                 1-2 s before bar 4 (8.727 s; -10 dB, low band -14 dB, 0 samples offset): loop bar 4 .. end (66 bars),
#                 0.3 s equal-power crossfade; bars 0-3 (filtered intro) play once. loopStart 8.7200 s, loop 143.997 s.
#   musicConveyor #28 "The Gears of Progress" (110 BPM, file = 84 bars exactly): the end matches the 8.5 s before
#                 bar 24 (52.364 s; -10 dB, low band -17 dB): loop bar 24 .. end (60 bars), 0.3 s equal-power
#                 crossfade; the intro section (bars 0-23) plays once. loopStart 52.3600 s, loop 130.909 s. (Very hot
#                 master: 3-6 % of samples at full scale; the clipping is baked in and is not repaired.)
#   musicAsteroid #20 "Long Road" (48 kHz source resampled to 44.1 kHz, 70 BPM bars of 3.4286 s; no exact repeats - played/varied): the late B''
#                 section repeats B's chords 36-40 bars later; the seam is at the B -> C section change: loop bar 15
#                 (51.437 s) .. bar 55 (188.58 s), 40 bars, 0.3 s equal-power crossfade. loopStart 51.4345 s, 137.142 s.
#   musicIce      #01 "Synth ambient theme" (pulse 0.3 s, bars of 2.4 s, 8-bar chord cycle of 19.2 s; four cycles then
#                 a fade-out from 76.8 s; waveforms do not repeat, only the harmony): loop bar 5 (12.03 s) .. bar 29
#                 (69.63 s), 3 cycles = 24 bars, 2.4 s (one bar) equal-power crossfade. loopStart 12.0100 s, 57.600 s.
#
# Loudness: integrated loudness (ITU-R BS.1770-4: K-weighting, 400 ms blocks, absolute and relative gates) of the part
# that loops, measured as a loop (filters in steady state, blocks wrap around), matched to musicLevel.mp3 measured the
# same way (-16.00 LUFS). MP3 at 192 kbps loses ~0.27 dB (LAME rounds slightly toward zero), so the gain is corrected
# from the decoded file until it is within 0.02 LU. Peaks over 0.97 would go through the loop-aware limiter (none of
# these need it). The encoder is primed with the loop's own context around the file edges (see encode), so the
# decoded end of the file joins loopStart as cleanly as the middle of the file does.
import numpy as np, soundfile as sf, lameenc, json, sys, os
from scipy.signal import butter, lfilter, resample_poly, sosfiltfilt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lametag import add_info_tag

ROOT = 'E:/bomber_frenzy/'
POOL = ROOT + 'dev/sfx-candidates/musicPool/'
REF = ROOT + 'src/assets/music/musicLevel.mp3'
KBPS = 192

# id: (source file, mode, parameters) - sample positions are in the decoded source (soundfile / libsndfile).
#   whole: loop the file [s, e) from its start (s, e: source samples); declick: smooth the step at the wrap.
#   loop:  file = source [s, b), loopStart = a. 'a' = loopStart, 'L' = loop length (b = a + L) or 'end' = b fixed at
#          the end of the music; 'nudge' = which point moves (and how far, ms) to best match the low band across the
#          crossfade; 'xf' = crossfade seconds (0 = the two sides are identical, no crossfade); s 'auto' = trim the
#          leading silence to a few ms before the first sound. 'bar' = bar length in samples (for the seam check).
JOBS = {
    'musicTrain': ('19.ogg', 'loop', dict(a=2113535, L=5280000, xf=0.0, nudge=None, s='auto', bar=132000)),
    'musicQuantum': ('06.mp3', 'whole', dict(s=1105, e=5146060, declick=True, bar=36750)),
    'musicWater': ('09.mp3', 'loop', dict(end='music', L=6350400, xf=1.0, nudge=('a', 5), s='auto', bar=96218.18)),
    'musicTeleport': ('07.mp3', 'loop', dict(a=346290, L=5176968, xf=0.3, nudge=('b', 5), s='auto', hp=5.0,
                                             bar=115043.48)),
    'musicLaser': ('13.mp3', 'whole', dict(s=0, e=None, declick=False, bar=92034.78)),
    'musicToxic': ('16.ogg', 'loop', dict(end='file', L=6350256, xf=0.3, nudge=('a', 2), s=0, bar=96216)),
    'musicConveyor': ('28.ogg', 'loop', dict(end='file', L=5773091, xf=0.3, nudge=('a', 2), s=0, bar=96218.18)),
    # 48 kHz source, resampled to 44.1 kHz first like every other track (the game's audio runs at 44.1 kHz, so no
    # track is resampled while it plays); 70 BPM = 37800 samples a beat there, so the 40-bar loop is exactly 6048000.
    'musicAsteroid': ('20.ogg', 'loop', dict(rate=44100, a=2268266, L=6048000, xf=0.3, nudge=('b', 5), s=0, bar=151200)),
    'musicIce': ('01.mp3', 'loop', dict(a=530523, L=2540160, xf=2.4, nudge=None, s='auto', bar=105840)),
}


# The boss tracks (musicBoss set, 2026-11-27 picks, cut exactly as scripts/audio/process.py cut them), redone on
# 2026-12-16: the two from 48 kHz recordings are resampled to 44.1 kHz like all the other music (the game's audio runs
# at 44.1 kHz), and both are matched to musicBoss's loudness as a loop (process.py matched plain RMS, which left
# musicBoss3 4 LU louder than the other two). id: (source, a, b in seconds, crossfade s, equal-power).
BOSS_JOBS = {
    'musicBoss2': ('04.mp3', 0.971, 56.971, 0.03, False),
    'musicBoss3': ('15.mp3', 24.85, 24.85 + 72 * 1.3248 + 0.017, 0.3, True),
}
BOSS_REF = ROOT + 'src/assets/music/musicBoss.mp3'


# ---------- measurement ----------

def kweight(x, sr):
    """BS.1770 K-weighting (shelf + RLB high-pass) for any rate, from the analog prototype (as libebur128)."""
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    K = np.tan(np.pi * f0 / sr)
    Vh, a0 = 10 ** (G / 20), 1 + K / Q + K * K
    Vb = Vh ** 0.4996667741545416
    b1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0]
    a1 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    f0, Q = 38.13547087602444, 0.5003270373238773
    K = np.tan(np.pi * f0 / sr)
    a2 = [1, 2 * (K * K - 1) / (1 + K / Q + K * K), (1 - K / Q + K * K) / (1 + K / Q + K * K)]
    return lfilter([1.0, -2.0, 1.0], a2, lfilter(b1, a1, x, axis=0), axis=0)


def lufs(x, sr, loop=True):
    """Integrated loudness, LUFS (BS.1770-4). loop=True: x is measured as an endless loop."""
    if loop:
        warm = min(len(x), 2 * sr)
        y = kweight(np.concatenate([x[-warm:], x]), sr)[warm:]
    else:
        y = kweight(x, sr)
    T, S = int(round(0.4 * sr)), int(round(0.1 * sr))
    p = (y ** 2).sum(1)
    if loop:
        p, nb = np.concatenate([p, p[:T]]), len(y) // S
    else:
        nb = (len(y) - T) // S + 1
    c = np.concatenate([[0], np.cumsum(p)])
    z = (c[np.arange(nb) * S + T] - c[np.arange(nb) * S]) / T
    l = -0.691 + 10 * np.log10(z + 1e-20)
    za = z[l > -70]
    rel = -0.691 + 10 * np.log10(za.mean()) - 10
    return -0.691 + 10 * np.log10(z[(l > -70) & (l > rel)].mean())


def rms_db(x):
    """Plain RMS of the mono mix, dBFS (as in process.py)."""
    m = x.mean(1) if x.ndim > 1 else x
    return 20 * np.log10(np.sqrt((m ** 2).mean()) + 1e-12)


def lsd(a, b, sr, n=2048):
    """Log-spectral distance (dB, 40 Hz - 12 kHz) between the average spectra of two mono segments."""
    def spec(z):
        w = np.hanning(n)
        fr = [z[i:i + n] * w for i in range(0, max(1, len(z) - n + 1), n // 2)]
        return 10 * np.log10(np.mean([np.abs(np.fft.rfft(f, n)) ** 2 for f in fr], 0) + 1e-12)
    f = np.fft.rfftfreq(n, 1 / sr)
    m = (f > 40) & (f < 12000)
    return float(np.sqrt(np.mean((spec(a)[m] - spec(b)[m]) ** 2)))


# ---------- editing ----------

def lowpass(x, sr, fc=300):
    return sosfiltfilt(butter(4, fc, fs=sr, output='sos'), x, axis=0)


def best_shift(ref, x, i, n, D):
    """Shift d in [-D, D] maximising the normalised correlation of x[i+d-n : i+d] with ref (mono, low band)."""
    best = (-2, 0)
    for d in range(-D, D + 1):
        seg = x[i + d - n:i + d]
        c = float(np.dot(seg, ref) / (np.sqrt(np.dot(seg, seg) * np.dot(ref, ref)) + 1e-12))
        best = max(best, (c, d))
    return best[1], best[0]


def xfade_gains(n, rho):
    """Equal-power crossfade corrected for the correlation rho of the two sides, so the power stays constant
    (rho = 0: plain sin/cos; rho = 1: gains sum to 1)."""
    th = (np.arange(n) + 0.5) / n * np.pi / 2
    gi, go = np.sin(th), np.cos(th)
    norm = np.sqrt(1 + 2 * max(0.0, min(1.0, rho)) * gi * go)
    return (gi / norm)[:, None], (go / norm)[:, None]


def first_sound(x, rel_db=-40):
    pk = np.abs(x).max()
    return int(np.argmax(np.abs(x).max(1) >= pk * 10 ** (rel_db / 20)))


def declick_wrap(y, sr, tau=0.001):
    """Make the wrap y[-1] -> y[0] continuous: half the step is removed on each side with an exponential (tau)."""
    step = y[0] - y[-1]
    k = np.arange(int(8 * tau * sr))
    w = np.exp(-k / (tau * sr))[:, None]
    y = y.copy()
    y[:len(k)] -= 0.5 * step * w
    y[-len(k):] += 0.5 * step * w[::-1]
    return y, step


def limit_gain(x, sr, ceil=0.97, look=0.005, release=0.06):
    """process.py's look-ahead peak limiter (1 ms blocks, 5 ms hold, 60 ms release), as a gain curve, no wrap."""
    blk = int(sr * 0.001)
    nb = -(-len(x) // blk)
    pk = np.abs(np.pad(x, ((0, nb * blk - len(x)), (0, 0)))).max(1).reshape(nb, blk).max(1)
    need = np.minimum(1, ceil / np.maximum(pk, 1e-9))
    k = int(look * 1000)
    held = np.lib.stride_tricks.sliding_window_view(np.concatenate([np.ones(k), need, np.ones(k)]), 2 * k + 1).min(1)
    r = np.exp(-1 / (release * 1000))
    g, cur = np.empty(nb), 1.0
    for i in range(nb):
        cur = held[i] if held[i] < cur else held[i] + (cur - held[i]) * r
        g[i] = cur
    return np.interp(np.arange(len(x)) / blk, np.arange(nb) + 0.5, g)


def limit_intro_loop(y, sr, A, ceil=0.97):
    """Loop-aware limiting for [intro][loop]: the gain is computed on intro + loop x 3 and the loop gets the middle
    (steady-state) pass, so the wrap end -> loopStart stays seamless."""
    loop = y[A:]
    u = np.concatenate([y[:A], loop, loop, loop])
    g = limit_gain(u, sr, ceil)
    Lp = len(loop)
    return y * np.concatenate([g[:A], g[A + Lp:A + 2 * Lp]])[:, None]


PRIME = 2048  # samples of loop context coded around the file edges (two MP3 granules + the filterbank window)


def encode(y, sr, path, A=None):
    """CBR MP3 with a gapless LAME tag. A = loopStart: the encoder is primed with what the game plays around the file
    edges (the loop's end before a whole-file loop starts, the loop's start after the end); those samples go into
    the tag's encoder delay / padding, so decoders drop them and the loop's ends are coded like mid-stream audio."""
    pre = y[-PRIME:] if A == 0 else y[:0]
    post = y[A:A + PRIME] if A is not None else y[:0]
    enc = lameenc.Encoder()
    enc.set_bit_rate(KBPS); enc.set_in_sample_rate(sr); enc.set_out_sample_rate(sr); enc.set_channels(2); enc.set_quality(2)
    pcm = (np.clip(np.concatenate([pre, y, post]), -1, 1) * 32767).round().astype('<i2')
    data = bytes(enc.encode(pcm.tobytes()) + enc.flush())
    data, pad = add_info_tag(data, len(y), delay=576 + len(pre))  # decoders trim delay + 529 and the padding
    with open(path, 'wb') as f:
        f.write(data)
    return pad


def seam_check(y, sr, A, bar):
    """Numbers for the join end -> loopStart as the game plays it, each compared with the loop's own bar lines (the
    join sits on a bar line, so that is the fair reference): sample step, click energy (2nd difference in +-1 ms) and
    spectral change (23 ms either side), as the join's value and its percentile among the bar lines. For a file with
    an intro, also how far the played join is from the file's own transition into loopStart (residual, dB)."""
    W, w, q = 4096, 1024, int(0.001 * sr)
    loop = y[A:]
    N = len(loop)

    def metrics(sig):
        m = sig.mean(1)
        return (float(np.abs(sig[W] - sig[W - 1]).max()), float((np.diff(m[W - q:W + q], 2) ** 2).mean()),
                lsd(m[W - w:W], m[W:W + w], sr, w))
    seam = metrics(np.concatenate([loop[-W:], loop[:W]]))
    lines = [int(round(k * bar)) for k in range(1, int(N // bar)) if W <= k * bar <= N - W]
    ref = np.array([metrics(loop[i - W:i + W]) for i in lines])
    out = dict(bar_lines=len(lines))
    for j, name in enumerate(('step', 'click', 'lsd')):
        out[name] = seam[j]
        out[name + '_pct'] = float((ref[:, j] < seam[j]).mean() * 100)
        out[name + '_median'] = float(np.median(ref[:, j]))
    out['click_db'] = float(10 * np.log10(seam[1] / (out['click_median'] + 1e-20)))
    if A >= W:  # played join vs the natural transition into loopStart (same music, never spliced)
        played = np.concatenate([loop[-W:], loop[:W]])
        nat = y[A - W:A + W]
        r = lambda a, b: float(10 * np.log10(((a - b) ** 2).sum() / ((b ** 2).sum() + 1e-20) + 1e-20))
        out['vs_natural_db'] = r(played, nat)
        out['vs_natural_2ms_db'] = r(played[W - 2 * q:W + 2 * q], nat[W - 2 * q:W + 2 * q])
        out['click_natural_db'] = float(10 * np.log10(metrics(nat)[1] / (out['click_median'] + 1e-20)))
    return out


# ---------- main ----------

def build(job, x, sr):
    """The file before gain: returns (PCM, loopStart A in file samples, info)."""
    mode, p = job[1], job[2]
    info = {}
    if p.get('hp'):
        dc_before = [float(np.abs(x[i:i + 10 * sr].mean(0)).max()) for i in range(0, len(x) - 10 * sr, 10 * sr)]
        x = sosfiltfilt(butter(2, p['hp'], 'high', fs=sr, output='sos'), x, axis=0)
        info['dc'] = f"high-pass {p['hp']} Hz zero-phase: max 10 s DC {max(dc_before):.4f} -> " \
                     f"{max(float(np.abs(x[i:i + 10 * sr].mean(0)).max()) for i in range(0, len(x) - 10 * sr, 10 * sr)):.4f}"
    if mode == 'whole':
        s, e = p['s'], p['e'] or len(x)
        y = x[s:e].copy()
        info.update(s=s, e=e)
        if p['declick']:
            y, step = declick_wrap(y, sr)
            info['declick_step'] = [round(float(v), 4) for v in step]
        return y, 0, info
    # intro + loop
    g = sr // np.gcd(sr, 10000)  # loopStart grid that 4 decimals of a second hit exactly
    L = p['L']
    if 'end' in p:
        if p['end'] == 'file':
            b = len(x)
        else:  # last sample of the music: the MP3 padding after it is at least 40 dB down
            b = len(x) - int(np.argmax(np.abs(x[::-1]).max(1) >= np.abs(x).max() * 0.01))
        a = b - L
    else:
        a = p['a']
        b = a + L
    n = int(round(p['xf'] * sr))
    if p['nudge']:
        which, ms = p['nudge']
        ml = lowpass(x.mean(1), sr)
        nn = max(n, int(0.2 * sr))
        if which == 'a':  # b fixed (end of file): find a whose lead-in best matches the end
            d, nc = best_shift(ml[b - nn:b], ml, a, nn, int(ms * sr / 1000))
            a += d
        else:
            d, nc = best_shift(ml[a - nn:a], ml, b, nn, int(ms * sr / 1000))
            b += d
        info.update(nudge=f'{which} {d:+d} samples (low-band corr {nc:.3f})')
    # place the file start / loop point on the grid
    if p['s'] == 'auto':
        fs = first_sound(x)
        smax = fs - int(0.001 * sr)
        s = smax - ((smax - a) % g)
        if s < 0:
            s += g * ((-s + g - 1) // g)
        info['lead_ms'] = round((fs - s) / sr * 1000, 1)
    else:
        s = p['s']
        dlt = (a - s) % g
        a, b = a - dlt, b - dlt
        if dlt:
            info['grid_shift'] = f'-{dlt} samples'
    y = x[s:b].copy()
    A = a - s
    if n:
        out, inc = x[b - n:b], x[a - n:a]
        rho = float((out * inc).sum() / np.sqrt((out ** 2).sum() * (inc ** 2).sum()))
        gi, go = xfade_gains(n, rho)
        y[-n:] = out * go + inc * gi
        info['xf'] = f"{p['xf']:.2f} s equal-power (side correlation {rho:.2f})"
        info['xf_before_resid_db'] = round(float(10 * np.log10(((out - inc) ** 2).sum() / (inc ** 2).sum())), 1)
    else:
        same = float(np.abs(x[b:b + int(0.5 * sr)] - x[a:a + int(0.5 * sr)]).max())
        info['xf'] = f'none (max |difference| over the 0.5 s after the cut: {same:.2e})'
    info.update(s=int(s), a=int(a), b=int(b), loop_samples=int(b - a))
    return y, int(A), info


def boss(id_, out):
    """A boss track: the process.py loop cut at 44.1 kHz (material after the cut crossfaded into the start), matched
    to musicBoss's loudness, encoded gapless with the loop's own context around the edges."""
    src, a, b, xf, power = BOSS_JOBS[id_]
    x, sr = sf.read(ROOT + 'dev/sfx-candidates/musicBoss/' + src, always_2d=True)
    if x.shape[1] == 1:
        x = np.repeat(x, 2, axis=1)
    if sr != 44100:
        g = int(np.gcd(44100, int(sr)))
        x = resample_poly(x, 44100 // g, int(sr) // g, axis=0)
        sr = 44100
    ia, ib, n = int(round(a * sr)), int(round(b * sr)), int(xf * sr)
    y = x[ia:ib].copy()
    t = np.linspace(0, 1, n)[:, None]
    gi, go = (np.sin(t * np.pi / 2), np.cos(t * np.pi / 2)) if power else (t, 1 - t)
    y[:n] = y[:n] * gi + x[ib:ib + n] * go
    ref, rsr = sf.read(BOSS_REF, always_2d=True)
    target = lufs(ref, rsr)
    before = lufs(y, sr)
    gain = target - before
    path = f'{out}/{id_}.mp3'
    lim = 'not needed'
    for _ in range(4):
        z = y * 10 ** (gain / 20)
        if np.abs(z).max() > 0.97:
            z = limit_intro_loop(z, sr, 0)
            lim = 'applied'
        encode(z, sr, path, 0)
        dec, dsr = sf.read(path, always_2d=True)
        assert dsr == sr and len(dec) == len(z), (dsr, len(dec), len(z))
        got = lufs(dec, sr)
        if abs(got - target) < 0.02:
            break
        gain += target - got
    print(f"{id_:13s} {src} -> 44100 Hz: loop {len(dec) / sr:.3f}s | {before:.2f} LUFS, gain {gain:+.2f} dB -> {got:.2f}"
          f" (musicBoss {target:.2f}), peak {np.abs(z).max():.3f}, limiter {lim}")


def main():
    args = sys.argv[1:]
    work = None
    if '--work' in args:
        i = args.index('--work'); work = args[i + 1]; del args[i:i + 2]
        os.makedirs(work, exist_ok=True)
    seams = ROOT + 'dev/sfx-candidates/musicLoops'
    if '--seams' in args:
        i = args.index('--seams'); seams = args[i + 1]; del args[i:i + 2]
    out = ROOT + 'src/assets/music' if not args or args[0] in JOBS or args[0] in BOSS_JOBS else args.pop(0)
    for id_ in [a for a in args if a in BOSS_JOBS]:
        boss(id_, out)
    if any(a in BOSS_JOBS for a in args) and not any(a in JOBS for a in args):
        return
    ids = [a for a in args if a in JOBS] or list(JOBS)
    os.makedirs(seams, exist_ok=True)
    ref, rsr = sf.read(REF, always_2d=True)
    target = lufs(ref, rsr)
    print(f'target: musicLevel {target:.2f} LUFS (as a loop), RMS {rms_db(ref):.2f} dBFS')
    loops_path = out + '/loops.json'
    loops = json.load(open(loops_path)) if os.path.exists(loops_path) else {}
    stats = {'target_lufs': target}
    for id_ in ids:
        job = JOBS[id_]
        x, sr = sf.read(POOL + job[0], always_2d=True)
        to = job[2].get('rate')
        if to and to != sr:
            # Polyphase resampling of the whole source (the loop's end has the real music after it, so no edge effects).
            g = int(np.gcd(int(to), int(sr)))
            x = resample_poly(x, int(to) // g, int(sr) // g, axis=0)
            sr = int(to)
        src_lufs, src_rms, src_pk = lufs(x, sr, False), rms_db(x), float(np.abs(x).max())
        y, A, info = build(job, x, sr)
        loop_lufs0, loop_rms0 = lufs(y[A:], sr), rms_db(y[A:])
        gain = target - loop_lufs0
        path = f'{out}/{id_}.mp3'
        lim = 'not needed'
        for it in range(4):
            z = y * 10 ** (gain / 20)
            want = loop_lufs0 + gain  # pre-encode loudness that decodes to the target
            if np.abs(z).max() > 0.97:  # never clip: limit (loop-aware), then re-match the loudness
                dry = z.copy()
                for _ in range(4):
                    z = limit_intro_loop(z, sr, A)
                    now = lufs(z[A:], sr)
                    if abs(now - want) < 0.1:
                        break
                    z *= 10 ** ((want - now) / 20)
                z = limit_intro_loop(z, sr, A)
                gr = -20 * np.log10(np.abs(z).max(1) / np.maximum(np.abs(dry).max(1), 1e-9) + 1e-12)
                gr = gr[np.abs(dry).max(1) > 0.05]
                lim = f'max {gr.max():.1f} dB, >1 dB on {(gr > 1).mean() * 100:.2f}% of samples'
            pad = encode(z, sr, path, A)
            dec, dsr = sf.read(path, always_2d=True)
            assert dsr == sr and len(dec) == len(z), (dsr, len(dec), len(z))
            got = lufs(dec[A:], sr)
            if abs(got - target) < 0.02:
                break
            gain += target - got
        st = seam_check(dec, sr, A, job[2]['bar'])
        st_pre = seam_check(z, sr, A, job[2]['bar'])
        # listening file for the join: last 8 s of the loop, then the first 8 s after loopStart, as decoded
        k = 8 * sr
        prev = np.concatenate([dec[max(A, len(dec) - k):], dec[A:A + k]])
        encode(prev, sr, f'{seams}/{id_}_seam.mp3')
        loops[id_] = round(A / sr, 4)
        assert round(loops[id_] * sr) == A
        rec = dict(src=job[0], sr=sr, src_lufs=src_lufs, src_rms=src_rms, src_peak=src_pk, info=info, A=A,
                   len=len(dec), loop_len=len(dec) - A, loop_lufs_before=loop_lufs0, loop_rms_before=loop_rms0,
                   gain_db=gain, loop_lufs=got, loop_rms=rms_db(dec[A:]), file_lufs=lufs(dec, sr, False),
                   intro_lufs=lufs(dec[:A], sr, False) if A > 2 * sr else None,
                   peak_pcm=float(np.abs(z).max()), peak_dec=float(np.abs(dec).max()), limiter=lim, mp3_pad=pad,
                   seam=st, seam_pcm=st_pre, loopStart=loops[id_])
        stats[id_] = rec
        print(f"{id_:13s} #{job[0]} {sr} Hz: file {len(dec) / sr:7.3f}s loopStart {A / sr:8.4f}s loop {(len(dec) - A) / sr:7.3f}s"
              f" | gain {gain:+.2f} dB -> {got:.2f} LUFS, RMS {rec['loop_rms']:.2f}, peak {rec['peak_pcm']:.3f}"
              f" (decoded {rec['peak_dec']:.3f}), limiter {lim}")
        print(f"{'':13s} {info}")
        nat = f", vs natural transition {st['vs_natural_db']:.1f} dB (2 ms: {st['vs_natural_2ms_db']:.1f}," \
              f" its click {st['click_natural_db']:+.1f} dB)" if 'vs_natural_db' in st else ''
        print(f"{'':13s} seam vs {st['bar_lines']} bar lines: step {st['step']:.4f} ({st['step_pct']:.0f} pct),"
              f" click {st['click_db']:+.1f} dB re median ({st['click_pct']:.0f} pct), spectral change"
              f" {st['lsd']:.1f} dB ({st['lsd_pct']:.0f} pct, median {st['lsd_median']:.1f}){nat}")
        if work:
            np.save(f'{work}/{id_}.npy', z.astype(np.float32))
    with open(loops_path, 'w', newline='\n') as f:
        json.dump(dict(sorted(loops.items())), f, indent=2)
        f.write('\n')
    if work:
        with open(f'{work}/stats.json', 'w', newline='\n') as f:
            json.dump(stats, f, indent=1, default=float)


if __name__ == '__main__':
    main()
