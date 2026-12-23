# Dev-only: a boss move's candidates found by the kind of sound the owner named, kept as recorded (owner, 2026-12-20:
# "For the example requests ... just paste non-modified sounds. Do not bother to modify them.").
#
# scripts/match-sfx.mjs scripts/sfx-raw.json gathers each set's pool (searches for that kind only, every recording's
# title or tags naming it). Here the pool is ranked by how many of the searches found a recording, then by how often
# it was downloaded (those naming a preferred word first); at most 2 recordings per uploader, none twice for one boss. Each kept one is the decoded preview (mono,
# 22050 Hz) with only its leading silence and quiet tail trimmed: no cut, no pitch, no levelling.
# A set of several parts (keys <id>@<part> in scripts/sfx-raw.json, in that order) numbers them on: the Locomotor's
# charge is 01-20 trains on their tracks, then 21-40 train horns.
#
# Options of a part (scripts/sfx-raw.json): cut <s> (a longer one is cut to its loudest <s> seconds), maxLen / minLen <s>
# (as trimmed), sudden <s> (its peak comes within <s>), split {<freesound id>: [[from, to], ...]} (one recording holding
# several takes, each a candidate), auto {min, max[, gap, rise]} (each event of a long
# recording a candidate of its own: every swell rising `rise` dB over the lulls around it), pool <key> (another set's
# recordings), muffle <Hz> (put under water: a low-pass, levelled back), perUser <n>,
# clear true (a muffled, overloaded recording made clear),
# level <dB> (a quiet one turned up until its loudest 50 ms reach that, never past full scale; none turned down),
# pick [ids] (chosen and ordered by hand on review: exactly these).
#
# Usage: python scripts/audio/raw_sfx.py [<id> ...]   (default: every set in scripts/sfx-raw.json)
#   writes dev/sfx-candidates/<id>/NN.wav + meta.json (the old set is moved to dev/sfx-candidates/_old6/<id>/), the
#   set's entry in dev/sfx-candidates/index.json, and marks it new in dev/sfx-candidates/pending.json.
import datetime, json, math, os, re, shutil, sys

sys.path.insert(0, os.path.dirname(__file__))
import match_sfx as M  # noqa: E402  (its WAV reading and writing, trim, low priority)
import numpy as np  # noqa: E402

CFG = os.path.join(M.ROOT, 'scripts', 'sfx-raw.json')


def says(r, words):
    """The recording's title or tags name one of the words (whole words, as the harvester tests them)."""
    title = re.sub(r'\.(wav|mp3|ogg|flac|aif|aiff)$', '', r['title'].lower())
    tags = [t.lower() for t in r.get('tags', [])]
    return any(re.search(r'(?<![a-z])' + re.escape(w.lower()) + r'(?![a-z])', title) or w.lower() in tags for w in words)


def ranked(key, part):
    """The part's pool, best first: naming a preferred word, found by more of its searches, then more downloaded.
    Words excluded since the pool was gathered and recordings dropped on review are left out."""
    key = part.get('pool', key)
    pool = json.load(open(os.path.join(M.POOL, key, 'pool.json'), encoding='utf8'))
    lo, hi = part.get('minDur', 0.15), part.get('maxDur', 12)
    drop = set(str(i) for i in part.get('drop', []))
    out = [r for r in pool if not r.get('failed') and lo <= r['duration'] <= hi and str(r['id']) not in drop
           and not says(r, part.get('excludeMore', [])) and os.path.exists(os.path.join(M.POOL, key, f"{r['id']}.wav"))]
    if part.get('pick'):
        at = {str(i): k for k, i in enumerate(part['pick'])}
        return sorted((r for r in out if str(r['id']) in at), key=lambda r: at[str(r['id'])])
    pre = part.get('prefer', [])
    out.sort(key=lambda r: (not says(r, pre) if pre else 0, -len(set(r['how'])), -math.log10(r.get('downloads', 0) + 1), r['id']))
    return out


def loudest(x, sec):
    """The loudest sec seconds of x (a passing train: the pass), 20 ms fades at a cut end."""
    n = int(sec * M.SR)
    if len(x) <= n:
        return x
    c = np.concatenate([[0], np.cumsum(x * x)])
    i = int(np.argmax(c[n:] - c[:-n]))
    y = x[i:i + n].copy()
    f = int(0.02 * M.SR)
    if i > 0:
        y[:f] *= np.linspace(0, 1, f)
    if i + n < len(x):
        y[-f:] *= np.linspace(1, 0, f)
    return y


def muffle(x, hz):
    """x as heard under water: falling 12 dB an octave above hz, its edges faded, brought back to the peak it had."""
    s = np.fft.rfft(np.concatenate([x, np.zeros(M.SR // 4)]))
    f = np.fft.rfftfreq(len(x) + M.SR // 4, 1 / M.SR)
    y = np.fft.irfft(s / np.sqrt(1 + (f / hz) ** 4), len(x) + M.SR // 4)[:len(x)]
    k = min(len(y) // 2, int(0.01 * M.SR))
    y[:k] *= np.linspace(0, 1, k)
    y[-k:] *= np.linspace(1, 0, k)
    return y * min(8.0, max(np.abs(x).max(), 0.7) / max(1e-6, np.abs(y).max()))


def clear(x):
    """A muffled, boomy, overloaded recording made clear (owner, 2026-12-23, the Reaper's lightsaber: "clear it up a
    bit"): its flattened peaks drawn round again, the boom under 250 Hz down, what is over 1 kHz up, and the missing
    top (over 4 kHz) filled with overtones of its own 1-4 kHz, which rise and fall with it."""
    x = np.array(x, dtype=float)
    top = np.abs(x).max()
    bad = np.abs(x) > 0.94 * top
    i = np.arange(len(x))
    if top > 0.9 and 0 < bad.sum() < len(x) // 10:
        # Each flat run becomes the cubic through the good samples and slopes beside it.
        edges = np.flatnonzero(np.diff(np.concatenate([[0], bad.astype(int), [0]])))
        for a, b in zip(edges[::2], edges[1::2]):
            if a < 2 or b > len(x) - 2:
                continue
            h = b - a + 1
            y0, y1, d0, d1 = x[a - 1], x[b], (x[a - 1] - x[a - 2]) * h, (x[b + 1] - x[b]) * h
            t = (i[a:b] - a + 1) / h
            y = (2 * t**3 - 3 * t**2 + 1) * y0 + (t**3 - 2 * t**2 + t) * d0 + (3 * t**2 - 2 * t**3) * y1 + (t**3 - t**2) * d1
            x[a:b] = np.sign(y0) * np.clip(np.abs(y), np.abs(x[a:b]), 1.6 * top)
    n = len(x) + M.SR // 4
    f = np.fft.rfftfreq(n, 1 / M.SR)
    band = lambda y, g: np.fft.irfft(np.fft.rfft(y, n) * g, n)[:len(x)]
    up = lambda hz, k: 1 / (1 + (np.maximum(f, 1) / hz) ** -k)  # 0 under hz, 1 over it
    lift = 10 ** ((-10 * (1 - up(250, 4)) + 13 * up(1100, 3)) / 20) * up(45, 6)
    y = band(x, lift)
    mid = band(y, up(1200, 6) * (1 - up(4200, 8)))
    env = np.sqrt(np.convolve(mid * mid, np.ones(220) / 220, 'same')) + 1e-5
    drive = mid / env
    over = band((np.abs(drive) - 0.8 + np.tanh(2 * drive)) * env, up(4200, 10) * (1 - up(9500, 8)))
    y = y + over * math.sqrt(float((mid * mid).mean()) / max(1e-12, float((over * over).mean()))) * 0.25
    # As loud as it was: up to a loudest 50 ms of 0.4, the peaks that then stick out rounded off.
    loud = math.sqrt(float(np.convolve(y * y, np.ones(M.SR // 20) / (M.SR // 20), 'valid').max()))
    y = np.tanh(y * 0.4 / max(1e-6, loud))
    k = min(len(y) // 2, int(0.004 * M.SR))
    y[:k] *= np.linspace(0, 1, k)
    y[-k:] *= np.linspace(1, 0, k)
    return y / max(1e-6, np.abs(y).max()) * 0.95


def level(x, db):
    """x turned up (never down): its loudest 50 ms at db, its peak at 0.97 at most."""
    n = min(len(x), int(0.05 * M.SR))
    c = np.concatenate([[0], np.cumsum(x * x)])
    loud = math.sqrt(float((c[n:] - c[:-n]).max()) / n)
    return x * max(1.0, min(10 ** (db / 20) / max(1e-6, loud), 0.97 / max(1e-6, np.abs(x).max())))


def events(x, o):
    """[from, to] of each swell in a long recording, loudest-first capped at `most`, in time order."""
    h = M.SR // 50
    n = len(x) // h
    e = np.sqrt((x[:n * h].reshape(n, h) ** 2).mean(axis=1)) + 1e-6
    s = 20 * np.log10(np.convolve(e, np.ones(5) / 5, 'same') + 1e-6)
    gap = int(o.get('gap', 0.35) * 50)
    peaks = [i for i in range(n) if s[i] == s[max(0, i - gap):i + gap + 1].max() and s[i] > s.max() - o.get('range', 24)]
    out = []
    for i in peaks:
        a = i
        while a > 0 and i - a < o['max'] * 50 * 0.5 and s[a] > s[i] - 30 and not (s[a] < s[i] - o.get('rise', 8) and s[a - 1] > s[a] + 0.5):
            a -= 1
        b = i
        while b < n - 1 and b - a < o['max'] * 50 and s[b] > s[i] - 30 and not (s[b] < s[i] - o.get('rise', 8) and s[b + 1] > s[b] + 0.5):
            b += 1
        lull = min(s[max(0, a - 2):a + 3].min(), s[max(0, b - 2):b + 3].min())
        if s[i] - lull < o.get('rise', 8) or (b - a) / 50 < o['min'] or (out and a / 50 < out[-1][1] - 0.05):
            continue
        out.append([a / 50, b / 50, s[i]])
    keep = sorted(out, key=lambda t: -t[2])[:o.get('most', 99)]
    return sorted([t[0], t[1]] for t in keep)


def takes(x, part, r):
    """The recording's candidates: itself, or its takes (split)."""
    spans = part.get('split', {}).get(str(r['id']))
    if not spans and part.get('auto') and len(x) > part['auto'].get('over', 4) * M.SR:
        spans = events(x, part['auto'])
    if not spans:
        return [(x, '')]
    f = int(0.03 * M.SR)
    out = []
    for k, (a, b) in enumerate(spans):
        y = x[int(a * M.SR):int(b * M.SR)].copy()
        y[:f] *= np.linspace(0, 1, f)
        y[-f:] *= np.linspace(1, 0, f)
        out.append((y, f' · take {k + 1} of {len(spans)}, at {int(a) // 60}:{a % 60:04.1f}'))
    return out


def build(sid, cfg, seen):
    """seen: recordings a set of the same boss already offers (none is offered twice)."""
    parts = [(k, v) for k, v in cfg.items() if k.split('@')[0] == sid and '@' in k]
    meta = []
    for key, part in parts:
        users, kept = {}, 0
        label = key.split('@')[1]
        for r in ranked(key, part):
            if kept >= part.get('n', 20):
                break
            if (str(r['id']) in seen and not part.get('pool')) or users.get(r['user'], 0) >= part.get('perUser', 2):
                continue
            x = M.read(os.path.join(M.POOL, part.get('pool', key), f"{r['id']}.wav"))
            if len(x) == 0 or np.abs(x).max() < 0.01:
                continue
            used = False
            for x, take in takes(x, part, r):
                if kept >= part.get('n', 20):
                    break
                x = M.trim(x)
                cut = part.get('cut') and len(x) > part['cut'] * M.SR
                if cut:
                    x = M.trim(loudest(x, part['cut']))
                if part.get('muffle'):
                    x = M.trim(muffle(x, part['muffle']))
                if part.get('clear'):
                    x = M.trim(clear(x))
                if not max(0.1, part.get('minLen', 0.15)) <= len(x) / M.SR <= part.get('maxLen', 1e9):
                    continue
                if part.get('sudden') and np.argmax(np.abs(x)) / M.SR > part['sudden']:
                    continue
                if 'level' in part:
                    x = level(x, part['level'])
                used = True
                kept += 1
                n = len(meta) + 1
                as_is = f"its loudest {part['cut']:g} s" if cut else 'as recorded'
                as_is += take + (' · put under water' if part.get('muffle') else '') + (' · cleared up' if part.get('clear') else '')
                meta.append(dict(n=n, title=r['title'], author=r['user'], page=r['page'], freesoundId=int(r['id']) if str(r['id']).isdigit() else r['id'], license='CC0',
                                 **({'source': 'archive'} if str(r['id']).startswith('ia') else {}),
                                 tags=r.get('tags', [])[:6], origDuration=r['duration'], file=f'{n:02d}.wav', duration=round(len(x) / M.SR, 3),
                                 bytes=44 + 2 * len(x), note=f'{label} · {as_is}', found=r['how'][:3], _x=x))
            if used:
                users[r['user']] = users.get(r['user'], 0) + 1
                seen.add(str(r['id']))
        print(f'{key}: {len(ranked(key, part))} in the pool, kept {kept}')
    dst = os.path.join(M.CAND, sid)
    if os.path.isdir(dst):
        old = os.path.join(M.CAND, '_old6', sid)
        if os.path.exists(old):  # the set before the raw searches is kept there; this is a raw set built again
            shutil.rmtree(dst)
        else:
            os.makedirs(os.path.dirname(old), exist_ok=True)
            shutil.move(dst, old)
    os.makedirs(dst)
    for c in meta:
        M.write(os.path.join(dst, c['file']), c.pop('_x'))
    json.dump(meta, open(os.path.join(dst, 'meta.json'), 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    return meta


def main(ids):
    cfg = json.load(open(CFG, encoding='utf8'))
    every = list(dict.fromkeys(k.split('@')[0] for k in cfg if not k.startswith('_')))
    ids = ids or every
    index_p = os.path.join(M.CAND, 'index.json')
    index = json.load(open(index_p, encoding='utf8'))
    pend_p = os.path.join(M.CAND, 'pending.json')
    pending = json.load(open(pend_p, encoding='utf8'))
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
    boss = lambda sid: re.match(r'boss[A-Z][a-z]+', sid).group(0)
    seen = {}
    for sid in every:
        if sid not in ids:  # what the boss's other sets offer, kept as they are
            mp = os.path.join(M.CAND, sid, 'meta.json')
            if os.path.exists(mp):
                seen.setdefault(boss(sid), set()).update(str(c.get('freesoundId')) for c in json.load(open(mp, encoding='utf8')))
    for sid in ids:
        meta = build(sid, cfg, seen.setdefault(boss(sid), set()))
        entry = index['sfx'].get(sid, dict(desc='', loop=False))
        entry['candidates'] = meta
        index['sfx'][sid] = entry
        pending[sid] = now
        print(f'{sid}: {len(meta)} candidates')
    with open(index_p, 'w', encoding='utf8') as fh:
        json.dump(index, fh, ensure_ascii=False)
    with open(pend_p, 'w', encoding='utf8') as fh:
        json.dump(pending, fh, indent=1)


if __name__ == '__main__':
    M.low_priority()
    main(sys.argv[1:])
