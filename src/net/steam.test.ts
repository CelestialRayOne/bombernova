import { describe, expect, it } from 'vitest';
import type { NetBridge, NetIncoming, NetJoin } from '../platform/bridge';
import { SteamLink } from './steam';

/** A pretend desktop app: records what the game asks of Steam, and can hand it what "came in". */
function fakeBridge() {
  const calls: string[] = [];
  const batches: { to: string; data: Uint8Array; reliable: boolean }[][] = [];
  let incoming: ((r: NetIncoming) => void) | null = null;
  const ok = (code: string): NetJoin => ({ ok: true, lobby: '1234', self: '765', owner: '765', code });
  const bridge: NetBridge = {
    host: async (code) => {
      calls.push(`host ${code}`);
      return ok(code);
    },
    join: async (code) => {
      calls.push(`join ${code}`);
      return code === 'NOPE' ? { ok: false, error: 'none' } : ok(code);
    },
    joinLobby: async (l) => {
      calls.push(`joinLobby ${l}`);
      return ok('X');
    },
    quick: async () => null,
    leave: () => calls.push('leave'),
    invite: () => calls.push('invite'),
    setOpen: (o) => calls.push(`open ${o}`),
    send: (b) => batches.push(b),
    onIncoming: (cb) => {
      incoming = cb;
      return () => (incoming = null);
    },
  };
  return { bridge, calls, batches, deliver: (r: NetIncoming) => incoming?.(r) };
}

describe('online play over Steam, the game side (src/net/steam.ts)', () => {
  it('hosting gives a transport: a frame\'s messages go out in one batch, what comes in is polled', async () => {
    const f = fakeBridge();
    const link = new SteamLink(f.bridge);
    const { join, transport } = await link.host('ABCDEF', 'b', { mode: 'battle' });
    expect(join.ok).toBe(true);
    expect(transport!.self).toBe('765');
    transport!.send('111', new Uint8Array([1]), false);
    transport!.send('*', new Uint8Array([2]), true);
    expect(f.batches).toEqual([]);
    await Promise.resolve();
    expect(f.batches).toEqual([[{ to: '111', data: new Uint8Array([1]), reliable: false }, { to: '*', data: new Uint8Array([2]), reliable: true }]]);
    f.deliver({ msgs: [{ from: '111', data: new Uint8Array([9]) }], lost: ['222'], joins: [] });
    expect(transport!.poll()).toEqual([{ from: '111', data: new Uint8Array([9]) }]);
    expect(transport!.poll()).toEqual([]);
    expect(transport!.lost()).toEqual(['222']);
  });

  it("a friend's invite comes as a lobby to join, kept until it is joined", async () => {
    const f = fakeBridge();
    const link = new SteamLink(f.bridge);
    const asked: string[] = [];
    link.onJoin = (l) => asked.push(l);
    f.deliver({ msgs: [], lost: [], joins: ['5555'] });
    expect(asked).toEqual(['5555']);
    expect(link.pendingJoin).toBe('5555');
    await link.joinLobby('5555', 'b');
    expect(link.pendingJoin).toBeNull();
    expect(f.calls).toEqual(['joinLobby 5555']);
  });

  it("closing leaves the lobby, but an old transport closing late never leaves a newer lobby", async () => {
    const f = fakeBridge();
    const link = new SteamLink(f.bridge);
    const a = (await link.host('AAAAAA', 'b', { mode: 'battle' })).transport!;
    const b = (await link.join('BBBBBB', 'b')).transport!;
    // The first one's late close (the hub lets goodbyes go first) after the second lobby was joined.
    a.close();
    expect(f.calls).toEqual(['host AAAAAA', 'join BBBBBB']);
    a.send('1', new Uint8Array([1]), true);
    await Promise.resolve();
    expect(f.batches).toEqual([]);
    b.close();
    expect(f.calls).toEqual(['host AAAAAA', 'join BBBBBB', 'leave']);
    // A code that leads nowhere: no transport.
    expect((await link.join('NOPE', 'b')).transport).toBeNull();
  });
});
