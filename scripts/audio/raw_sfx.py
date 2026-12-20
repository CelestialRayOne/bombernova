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
    pool = json.load(open(os.path.join(M.POOL, key, 'pool.json'), encoding='utf8'))
    lo, hi = part.get('minDur', 0.15), part.get('maxDur', 12)
    drop = set(str(i) for i in part.get('drop', []))
    out = [r for r in pool if not r.get('failed') and lo <= r['duration'] <= hi and str(r['id']) not in drop
           and not says(r, part.get('excludeMore', [])) and os.path.exists(os.path.join(M.POOL, key, f"{r['id']}.wav"))]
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
            if str(r['id']) in seen or users.get(r['user'], 0) >= 2:
                continue
            x = M.read(os.path.join(M.POOL, key, f"{r['id']}.wav"))
            if len(x) == 0 or np.abs(x).max() < 0.01:
                continue
            x = M.trim(x)
            cut = part.get('cut') and len(x) > part['cut'] * M.SR
            if cut:
                x = M.trim(loudest(x, part['cut']))
            if len(x) < 0.15 * M.SR:
                continue
            users[r['user']] = users.get(r['user'], 0) + 1
            seen.add(str(r['id']))
            kept += 1
            n = len(meta) + 1
            meta.append(dict(n=n, title=r['title'], author=r['user'], page=r['page'], freesoundId=int(r['id']), license='CC0',
                             tags=r.get('tags', [])[:6], origDuration=r['duration'], file=f'{n:02d}.wav', duration=round(len(x) / M.SR, 3),
                             bytes=44 + 2 * len(x), note=f"{label} · {'its loudest %g s' % part['cut'] if cut else 'as recorded'}", found=r['how'][:3], _x=x))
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
