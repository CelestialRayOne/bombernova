// Chat's rules (owner, 2026-12-29): what may be said, the bad-word filter, the spam limit, muting, and messages going
// round a lobby.
import { describe, expect, it } from 'vitest';
import { defaultModes } from '../core/modes';
import { CHAT_KEEP, CHAT_MAX, ChatLimit, ChatRoom, cleanChat, filterChat, type MutedPlayer } from './chat';
import { Lobby } from './lobby';
import { LoopbackTransport } from './transport';

describe('a message', () => {
  it('is one line of what can be shown, cut to length', () => {
    expect(cleanChat('  hello \n\t there ')).toBe('hello there');
    expect(cleanChat('a\u202Eb\u200Bc\u0007')).toBe('abc');
    expect(cleanChat(`e${'\u0316'.repeat(30)}`)!.length).toBeLessThan(5);
    expect([...cleanChat('😀'.repeat(300))!].length).toBeLessThanOrEqual(CHAT_MAX);
    for (const v of ['', '   ', '\u200B', null, 7, {}]) expect(cleanChat(v)).toBeNull();
  });
});

describe('the bad-word filter', () => {
  it('stars out bad words, however they are dressed up', () => {
    expect(filterChat('what the fuck')).toBe('what the ****');
    expect(filterChat('Oh SHIT!')).toBe('Oh ****!');
    for (const s of ['sh1t', '$hit', 'fuuuuuck', 'f u c k', 'f.u.c.k', 'FÜCK', 'motherfucker', 'b1tch', 'сука', 'pizda', 'kill yourself']) expect(filterChat(s), s).not.toMatch(/\p{L}/u);
    expect(filterChat('you f u c k off')).toBe('you * * * * off');
  });

  it('leaves ordinary words alone', () => {
    const fine = [
      'Scunthorpe', 'snigger', 'Niger and Nigeria', 'shiitake', 'cocktail', 'Dickens', 'grape', 'class assassin', 'document', 'cucumber', 'I am 15, 3 v 3?', 'gg wp!!',
      'a b c d', 'peacock', 'title', 'raccoon', 'spice', 'computer', 'nice shot!', '1337', 'привет', 'bomb the Reaper', 'kill your bot',
    ];
    for (const s of fine) expect(filterChat(s), s).toBe(s);
  });
});

describe('the spam limit', () => {
  it('a few at once, then one now and then', () => {
    const l = new ChatLimit();
    const got = Array.from({ length: 8 }, (_, i) => l.take(`m${i}`, 1000));
    expect(got.slice(0, 4)).toEqual([0, 0, 0, 0]);
    expect(got.slice(4).every((w) => w > 0)).toBe(true);
    expect(l.take('later', 1000 + got[4]! + 1)).toBe(0);
  });

  it('the same words over and over are stopped sooner', () => {
    const l = new ChatLimit();
    expect(l.take('gg', 0)).toBe(0);
    expect(l.take('GG', 5000)).toBe(0);
    expect(l.take('gg', 10_000)).toBeGreaterThan(0);
    expect(l.take('good game', 10_000)).toBe(0);
  });
});

describe('a chat', () => {
  const room = (muted: MutedPlayer[] = [], sent: string[] = []) => {
    const clock = { t: 0 };
    return { clock, sent, muted, r: new ChatRoom({ self: 'me', name: 'ME', now: () => clock.t, muted, send: (s) => sent.push(s) }) };
  };

  it('says what the others will see, and tells you when it did not go', () => {
    const { r, sent } = room();
    expect(r.say('nice, shit')).toBe(true);
    expect(sent).toEqual(['nice, ****']);
    expect(r.lines[0]).toMatchObject({ from: 'me', name: 'ME', text: 'nice, ****' });
    for (let i = 0; i < 10; i++) r.say(`x${i}`);
    expect(sent.length).toBe(4);
    expect(r.lines.at(-1)!.text).toMatch(/^Slow down/);
  });

  it('holds a changed game to the same rules', () => {
    const { r } = room();
    for (let i = 0; i < 100; i++) r.receive('bob', 'BOB', `fuck ${i} \u202E`);
    expect(r.lines.length).toBeLessThanOrEqual(8);
    expect(r.lines.every((l) => l.text.startsWith('**** '))).toBe(true);
  });

  it('muting hides what they said and what they say, on this PC, until they are heard again', () => {
    const { r, muted, clock } = room();
    r.receive('bob', 'BOB', 'one');
    r.receive('ann', 'ANN', 'hello');
    r.receive('bob', 'BOB', 'two');
    expect(r.lastSpeaker()).toEqual({ id: 'bob', name: 'BOB' });
    expect(r.toggleMute('bob', 'BOB')).toBe(true);
    expect(muted).toEqual([{ id: 'bob', name: 'BOB' }]);
    r.receive('bob', 'BOB', 'three');
    expect(r.visible().filter((l) => l.from).map((l) => l.text)).toEqual(['hello']);
    expect(r.toggleMute('bob', 'BOB')).toBe(false);
    clock.t = 60_000;
    r.receive('bob', 'BOB', 'four');
    expect(r.visible().at(-1)!.text).toBe('four');
    expect(r.toggleMute('me', 'ME')).toBe(false);
    expect(muted).toEqual([]);
  });

  it('keeps only the last lines, and alone a message may be a command', () => {
    const r = new ChatRoom({ self: 'me', name: 'ME', now: () => 0, muted: [], command: (s) => (s === 'open sesame' ? 'Open.' : null) });
    for (let i = 0; i < CHAT_KEEP + 20; i++) expect(r.say(`n${i}`)).toBe(true);
    expect(r.lines.length).toBe(CHAT_KEEP);
    r.say('open sesame');
    expect(r.lines.at(-1)).toMatchObject({ from: null, text: 'Open.' });
  });
});

describe('round a lobby', () => {
  it('a message reaches every member; one from outside the lobby is ignored', () => {
    const nets = new Map<string, LoopbackTransport>();
    const make = (id: string) => {
      const t: LoopbackTransport = new LoopbackTransport(id, (to, data) => {
        for (const [k, x] of nets) if (k !== id && (to === k || !nets.has(to))) x.deliver(id, data);
      });
      nets.set(id, t);
      return t;
    };
    const heard: string[] = [];
    const lobby = (id: string, host: boolean) => {
      const l = new Lobby({ transport: make(id), me: { name: id, suit: null }, build: 'b', code: 'ABC', now: () => 0, ...(host ? { setup: defaultModes().battle } : { host: 'ann' }) });
      l.onChat = (from, text) => heard.push(`${id}<${from}:${String(text)}`);
      return l;
    };
    const ls = new Map([['ann', lobby('ann', true)], ['bob', lobby('bob', false)], ['cat', lobby('cat', false)]]);
    const pump = () => {
      for (let k = 0; k < 6; k++) for (const [id, l] of ls) for (const m of nets.get(id)!.poll()) l.receive(m.from, m.data);
    };
    for (const l of ls.values()) l.tick();
    pump();
    ls.get('bob')!.say('hi all');
    pump();
    expect(heard.sort()).toEqual(['ann<bob:hi all', 'cat<bob:hi all']);
    heard.length = 0;
    // Someone who was never let in.
    const out = lobby('eve', false);
    nets.get('ann')!.deliver('eve', new Uint8Array([3, ...new TextEncoder().encode(JSON.stringify({ t: 'chat', text: 'spam' }))]));
    pump();
    void out;
    expect(heard).toEqual([]);
  });
});
