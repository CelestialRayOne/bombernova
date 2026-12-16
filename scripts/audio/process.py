# Dev-only audio post-processing (sound agent, 2026-11-27): bossDeath mix, beamHum de-static, music loop re-cuts with
# loudness matching and gapless LAME headers. Needs: pip install numpy soundfile lameenc. Usage: python scripts/audio/process.py <ids...>
# (ids: music, musicBoss, bossDeath, beamHum; none = all)
import numpy as np, soundfile as sf, lameenc, wave, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lametag import add_info_tag

ROOT = 'E:/bomber_frenzy/'
C = ROOT + 'dev/sfx-candidates/'
what = set(sys.argv[1:])


def rms_db(x):
    m = x.mean(1) if x.ndim > 1 else x
    return 20 * np.log10(np.sqrt((m ** 2).mean()) + 1e-12)


def read_wav(p):
    with wave.open(p) as w:
        d = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64) / 32767
        return d, w.getframerate()


def write_wav(p, x, sr=22050):
    x = np.clip(x, -1, 1)
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.round(x * 32767)).astype('<i2').tobytes())


def write_mp3(p, x, sr, kbps=160):
    enc = lameenc.Encoder()
    enc.set_bit_rate(kbps); enc.set_in_sample_rate(sr); enc.set_channels(2); enc.set_quality(2)
    pcm = (np.clip(x, -1, 1) * 32767).round().astype('<i2')
    data = enc.encode(pcm.tobytes()) + enc.flush()
    data, _ = add_info_tag(bytes(data), len(x))  # gapless: decoders trim the encoder delay/padding
    open(p, 'wb').write(data)


def loop_cut(x, sr, a, b, xf=0.03, power=False):
    """x[a:b] (seconds) as a seamless loop: the material after b is crossfaded into the start.
    power=True: equal-power crossfade (for a splice whose two sides are not sample-identical)."""
    ia, ib, n = int(round(a * sr)), int(round(b * sr)), int(xf * sr)
    seg = x[ia:ib].copy()
    t = np.linspace(0, 1, n)[:, None]
    gi, go = (np.sin(t * np.pi / 2), np.cos(t * np.pi / 2)) if power else (t, 1 - t)
    seg[:n] = seg[:n] * gi + x[ib:ib + n] * go
    return seg


def limit_loop(x, sr, ceil=0.97, look=0.005, release=0.06):
    """Look-ahead peak limiter for a loop (wraps around, so the loop point stays seamless). Returns (y, stats)."""
    blk = int(sr * 0.001)
    nb = -(-len(x) // blk)
    pk = np.abs(np.pad(x, ((0, nb * blk - len(x)), (0, 0)), mode='wrap')).max(1).reshape(nb, blk).max(1)
    need = np.minimum(1, ceil / np.maximum(pk, 1e-9))
    k = int(look * 1000)
    ext = np.concatenate([need[-k:], need, need[:k]])
    held = np.lib.stride_tricks.sliding_window_view(ext, 2 * k + 1).min(1)  # each block's gain covers its neighbours
    r = np.exp(-1 / (release * 1000))
    g = held.copy()
    for _ in range(2):  # two passes so the release state wraps across the loop point
        cur = g[-1]
        for i in range(nb):
            cur = held[i] if held[i] < cur else held[i] + (cur - held[i]) * r
            g[i] = cur
    gs = np.interp(np.arange(len(x)) / blk, np.arange(nb) + 0.5, g, period=nb)
    return x * gs[:, None]


if not what or what & {'music', 'musicBoss'}:
    # 'music': every music track; 'musicBoss': just the three boss tracks.
    TARGET = -16.0  # RMS dBFS for menu / level2; musicLevel 1.5 dB lower
    jobs = [
        # musicMenu: musicLevel2 #1 "Synthwave.wav". The file is one 15.36 s cycle repeated three times, the first
        # with a volume fade-in, the last with a fade-out; the full-level middle cycle (16.00-31.36 s) loops seamlessly.
        ('musicMenu', '01', 16.0, 16.0 + 15.36, TARGET),
        # musicLevel: musicLevel2 #2 "Circuit Synthwave Alt": three 30.968 s cycles then a quiet outro and fade-out;
        # the three cycles (0-92.903 s) loop on the beat grid.
        ('musicLevel', '02', 0.0, 3 * 30.96775, TARGET - 1.5),
        # (musicLevel2, the special levels' shared track, was retired on 2026-12-16: every special level type has its
        # own track now, made by scripts/audio/level_music.py.)
    ]
    jobs = [('musicLevel2', *j, 0.03, False) for j in jobs] if not what or 'music' in what else []
    jobs += [
            # Boss tracks from the musicBoss set (2026-11-27 picks #1, #4, #15); the game picks one at random per fight.
            # #1 "Darksynth Theme", 120 BPM: bar 2 (0.16 s grid) to bar 34 repeats sample-exactly (64 s, 32 bars).
            ('musicBoss', 'musicBoss', '01', 2.16, 66.16, TARGET, 0.03, False),
            # #4 "New York Cyberpunk", 120 BPM: 0.971-56.971 s (28 bars) repeats sample-exactly.
            ('musicBoss2', 'musicBoss', '04', 0.971, 56.971, TARGET, 0.03, False),
            # #15 "epic game music" (Kris Klavenes), 181.16 BPM, played (no exact repeats): from the phrase after the
            # quiet intro (24.85 s) for 72 bars, end nudged +17 ms to the best low-band match, 0.3 s equal-power splice.
            # Very dynamic (peaks 18 dB over RMS), so it goes through limit_loop (see `lim` in the printout).
            ('musicBoss3', 'musicBoss', '15', 24.85, 24.85 + 72 * 1.3248 + 0.017, TARGET, 0.3, True),
        ]
    for out, src, n, a, b, tgt, xf, power in jobs:
        x, sr = sf.read(C + f'{src}/{n}.mp3')
        seg = loop_cut(x, sr, a, b, xf, power)
        g = 10 ** ((tgt - rms_db(seg)) / 20)
        seg *= g
        lim = ''
        if np.abs(seg).max() > 0.97:  # never clip: limit the peaks (loop-aware), then re-match the loudness
            dry = seg.copy()
            for _ in range(4):
                seg = limit_loop(seg, sr)
                if abs(rms_db(seg) - tgt) < 0.2:
                    break
                seg *= 10 ** ((tgt - rms_db(seg)) / 20)
            seg = limit_loop(seg, sr)
            gr = -20 * np.log10(np.abs(seg).max(1) / np.maximum(np.abs(dry).max(1) * 10 ** ((rms_db(seg) - rms_db(dry)) / 20), 1e-9) + 1e-12)
            gr = gr[np.abs(dry).max(1) > 0.05]
            lim = f'; limiter: max {gr.max():.1f} dB, >1 dB {(gr > 1).mean() * 100:.1f}% / >3 dB {(gr > 3).mean() * 100:.1f}% of samples'

        w = sr // 2
        env = [rms_db(seg[i:i + w]) for i in range(0, len(seg) - w, w)]
        print(out, f'{len(seg) / sr:.3f}s gain {20 * np.log10(g):+.1f} dB rms {rms_db(seg):.1f} peak {np.abs(seg).max():.2f}'
              f' half-second rms min {min(env):.1f} max {max(env):.1f}{lim}')
        write_mp3(ROOT + f'src/assets/music/{out}.mp3', seg, sr)

if not what or 'bossDeath' in what:
    a, sr = read_wav(C + 'bossDeath/17.wav')
    b, _ = read_wav(C + 'bossDeath/06.wav')
    on = lambda d: int(np.argmax(np.abs(d) > 0.3 * np.abs(d).max()))
    sa, sb = on(a), on(b)
    off = sa - sb  # shift b so both transients line up
    n = max(len(a), len(b) + off) - min(0, off)
    mix = np.zeros(n)
    ia, ib = max(0, -off), max(0, off)
    mix[ia:ia + len(a)] += a
    mix[ib:ib + len(b)] += b
    mix *= 0.9 / np.abs(mix).max()
    f = int(0.05 * sr)
    mix[-f:] *= np.linspace(1, 0, f) ** 1.5
    print('bossDeath onsets', sa, sb, 'len', round(n / sr, 3), 'rms', round(rms_db(mix), 1))
    write_wav(ROOT + 'src/assets/sfx/bossDeath-1.wav', mix, sr)

if not what or 'beamHum' in what:
    x, sr = sf.read(ROOT + 'dev/sfx-raw/beamHum/222680.mp3')
    if x.ndim > 1:
        x = x.mean(1)
    L48 = 320 * 147  # 0.98 s at 48 kHz; 21609 samples at 22050 Hz
    seg = x[480:480 + L48]
    X = np.fft.rfft(seg)
    f = np.fft.rfftfreq(L48, 1 / sr)
    # f0 from the strongest low peaks (harmonics 1 and 3) with parabolic interpolation.
    def peak(lo, hi):
        m = np.where((f > lo) & (f < hi))[0]
        i = m[np.argmax(np.abs(X[m]))]
        y0, y1, y2 = np.log(np.abs(X[i - 1:i + 2]) + 1e-12)
        return f[i] + (y0 - y2) / (2 * (y0 - 2 * y1 + y2)) * (f[1] - f[0])
    f0 = (peak(45, 55) + peak(140, 160) / 3) / 2
    keep = np.zeros_like(f, dtype=bool)
    k = 1
    while k * f0 < 6000:
        keep |= np.abs(f - k * f0) <= 2.5
        k += 1
    removed = 1 - (np.abs(X[keep]) ** 2).sum() / (np.abs(X) ** 2).sum()
    Y = np.where(keep, X, 0)
    # Resample to 22050 by keeping the bins below 11025 Hz (all kept harmonics are below 6 kHz); the inverse FFT is
    # periodic, so the loop is seamless by construction.
    L22 = 21609
    Y22 = Y[:L22 // 2 + 1] * (L22 / L48)
    y = np.fft.irfft(Y22, L22)
    y *= 0.9 / np.abs(y).max()
    print(f'beamHum f0 {f0:.2f} Hz, removed {10 * np.log10(1 - removed + 1e-12):.1f} dB of energy '
          f'({removed * 100:.2f}%), loop {L22 / 22050:.3f}s, boundary jump {abs(y[0] - y[-1]):.4f}')
    write_wav(ROOT + 'src/assets/sfx/beamHum-1.wav', y)
