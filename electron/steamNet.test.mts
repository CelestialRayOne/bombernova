// Online play's Steam side (main process), against a pretend Steam: lobbies found by code, members connecting to one
// another, messages both ways, only members let in, and members leaving (run by vitest).
import { describe, expect, it } from 'vitest';
import { type NetSdk, SteamNet } from './steamNet.cts';

/** One pretend Steam for several players: lobbies, lobby searches, and connections between players. */
class FakeSteam {
  lobbies = new Map<string, { owner: string; members: string[]; data: Record<string, string>; max: number }>();
  /** Connections: handle → its owner, the other end's player and its handle there. */
  conns = new Map<number, { me: string; peer: string; other: number; state: number; inbox: { data: Buffer; connection: number; identityPeer: string }[]; group: number }>();
  /** Connections waiting for the other player to accept. */
  private next = 100;
  private nextLobby = 9000;
  sent: { from: string; to: string; flags: number; size: number }[] = [];
  /** Players' handlers. */
  handlers = new Map<string, { req?: (r: { connection: number; identityRemote: string; listenSocket: number }) => void; state?: (c: { connection: number; oldState: number; newState: number; info: { identityRemote: string } }) => void; join?: (e: { lobbyId: string; friendSteamId: string }) => void }>();
  pending: (() => void)[] = [];

  /** Everything a connection does happens when the "callbacks run", as in Steam. */
  flush(): void {
    const p = this.pending;
    this.pending = [];
    for (const f of p) f();
  }

  sdkFor(me: string): NetSdk {
    const h = () => {
      if (!this.handlers.has(me)) this.handlers.set(me, {});
      return this.handlers.get(me)!;
    };
    let filters: ((id: string) => boolean)[] = [];
    return {
      matchmaking: {
        createLobby: async (_t, max) => {
          const id = String(this.nextLobby++);
          this.lobbies.set(id, { owner: me, members: [me], data: {}, max });
          return { success: true, lobbyId: id };
        },
        joinLobby: async (id) => {
          const l = this.lobbies.get(id);
          if (!l) return { success: false, response: 2, locked: false };
          if (l.members.length >= l.max) return { success: false, response: 4, locked: true };
          if (!l.members.includes(me)) l.members.push(me);
          return { success: true, lobbyId: id, response: 1, locked: false };
        },
        leaveLobby: (id) => {
          const l = this.lobbies.get(id);
          if (!l) return;
          l.members = l.members.filter((m) => m !== me);
          if (l.owner === me && l.members.length) l.owner = l.members[0]!;
          if (!l.members.length) this.lobbies.delete(id);
        },
        setLobbyData: (id, k, v) => {
          const l = this.lobbies.get(id);
          if (!l || l.owner !== me) return false;
          l.data[k] = v;
          return true;
        },
        getLobbyData: (id, k) => this.lobbies.get(id)?.data[k] ?? '',
        getLobbyMembers: (id) => [...(this.lobbies.get(id)?.members ?? [])],
        getLobbyOwner: (id) => this.lobbies.get(id)?.owner ?? '0',
        setLobbyJoinable: () => true,
        requestLobbyList: async () => {
          const out = [...this.lobbies.keys()].filter((id) => filters.every((f) => f(id)));
          filters = [];
          return { success: true, count: out.length, lobbies: out };
        },
        addRequestLobbyListStringFilter: (k, v) => {
          filters.push((id) => this.lobbies.get(id)?.data[k] === v);
        },
        addRequestLobbyListFilterSlotsAvailable: (n) => {
          filters.push((id) => {
            const l = this.lobbies.get(id)!;
            return l.max - l.members.length >= n;
          });
        },
        addRequestLobbyListDistanceFilter: () => {},
        addRequestLobbyListResultCountFilter: () => {},
        addRequestLobbyListNearValueFilter: () => {},
        onGameLobbyJoinRequested: (f) => {
          h().join = f;
          return () => {};
        },
        getConnectLobbyIdFromCommandLine: () => null,
      },
      networkingSockets: {
        createListenSocketP2P: () => 1,
        closeListenSocket: () => true,
        connectP2P: (id) => {
          const a = this.next++;
          const b = this.next++;
          this.conns.set(a, { me, peer: id, other: b, state: 1, inbox: [], group: 0 });
          this.conns.set(b, { me: id, peer: me, other: a, state: 1, inbox: [], group: 0 });
          // The other player hears of it when its callbacks run.
          this.pending.push(() => this.handlers.get(id)?.req?.({ connection: b, identityRemote: me, listenSocket: 1 }));
          return a;
        },
        acceptConnection: (c) => {
          const x = this.conns.get(c);
          if (!x) return 2;
          x.state = 3;
          const o = this.conns.get(x.other);
          if (o) o.state = 3;
          return 1;
        },
        closeConnection: (c) => {
          const x = this.conns.get(c);
          if (!x) return false;
          this.conns.delete(c);
          const o = this.conns.get(x.other);
          if (o && o.state !== 4) {
            o.state = 4;
            this.pending.push(() => this.handlers.get(o.me)?.state?.({ connection: x.other, oldState: 3, newState: 4, info: { identityRemote: x.me } }));
          }
          return true;
        },
        sendMessage: (c, data, flags) => {
          const x = this.conns.get(c);
          if (!x || x.state === 4) return { success: false, result: 3 };
          this.sent.push({ from: me, to: x.peer, flags: flags ?? 0, size: data.length });
          const o = this.conns.get(x.other);
          o?.inbox.push({ data: Buffer.from(data), connection: x.other, identityPeer: me });
          return { success: true, result: 1 };
        },
        createPollGroup: () => 7,
        destroyPollGroup: () => true,
        setConnectionPollGroup: (c, g) => {
          const x = this.conns.get(c);
          if (x) x.group = g;
          return !!x;
        },
        receiveMessagesOnPollGroup: (g) => {
          const out: { data: Buffer; connection: number; identityPeer: string }[] = [];
          for (const [, x] of this.conns) {
            if (x.me !== me || x.group !== g) continue;
            out.push(...x.inbox.splice(0));
          }
          return out;
        },
        getConnectionRealTimeStatus: (c) => (this.conns.has(c) ? { ping: 42, state: this.conns.get(c)!.state } : null),
        runCallbacks: () => this.flush(),
        onConnectionStateChange: (f) => {
          h().state = f;
          return () => {};
        },
        onConnectionRequest: (f) => {
          h().req = f;
          return () => {};
        },
      },
      networkingUtils: { initRelayNetworkAccess: () => {} },
      overlay: { activateGameOverlayInviteDialog: () => {} },
      friends: { getFriendPersonaName: (id) => `name-${id}` },
    };
  }
}

const quiet = () => {};
const ids = ['76561198000000001', '76561198000000002', '76561198000000003'];

function setup() {
  const steam = new FakeSteam();
  const nets = ids.map((id) => {
    const n = new SteamNet(steam.sdkFor(id), id, quiet);
    n.start();
    return n;
  });
  const pumpAll = (times = 3) => {
    const out = nets.map(() => ({ msgs: [] as { from: string; data: Uint8Array }[], lost: [] as string[] }));
    for (let k = 0; k < times; k++) {
      nets.forEach((n, i) => {
        // Members are looked at every 250 ms at most: let each pump look.
        (n as unknown as { lastSync: number }).lastSync = 0;
        const r = n.pump();
        out[i]!.msgs.push(...r.msgs);
        out[i]!.lost.push(...r.lost);
      });
    }
    return out;
  };
  return { steam, nets, pumpAll };
}

describe('online play over Steam (electron/steamNet.cts, a pretend Steam)', () => {
  it('a host and two who join with the code: everyone connected to everyone, messages both ways', async () => {
    const { steam, nets, pumpAll } = setup();
    const [a, b, c] = nets;
    const host = await a!.host('ABC123', 'build-1');
    expect(host.ok).toBe(true);
    expect(await b!.joinCode('ABC123', 'build-1')).toMatchObject({ ok: true, lobby: host.lobby, owner: ids[0], code: 'ABC123' });
    expect(await c!.joinCode('ABC123', 'build-1')).toMatchObject({ ok: true, lobby: host.lobby });
    pumpAll();
    // One connection per pair, started by the lower Steam ID.
    for (const [x, y] of [[a, b], [a, c], [b, c]] as const) {
      x!.send(y!.self, new Uint8Array([1, 2, 3]), false);
      y!.send(x!.self, new Uint8Array([9]), true);
    }
    const got = pumpAll();
    expect(got[0]!.msgs.map((m) => [m.from, [...m.data]])).toEqual(expect.arrayContaining([[ids[1], [9]], [ids[2], [9]]]));
    expect(got[1]!.msgs.map((m) => [m.from, [...m.data]])).toEqual(expect.arrayContaining([[ids[0], [1, 2, 3]], [ids[2], [9]]]));
    expect(got[2]!.msgs.map((m) => [m.from, [...m.data]])).toEqual(expect.arrayContaining([[ids[0], [1, 2, 3]], [ids[1], [1, 2, 3]]]));
    // Inputs go unreliable and at once; the rest reliable and at once.
    expect(new Set(steam.sent.map((s) => s.flags))).toEqual(new Set([1, 9]));
    // '*' reaches every other member.
    a!.send('*', new Uint8Array([5]), true);
    const all = pumpAll();
    expect(all[1]!.msgs.some((m) => m.data[0] === 5)).toBe(true);
    expect(all[2]!.msgs.some((m) => m.data[0] === 5)).toBe(true);
    expect(a!.pingOf(ids[1]!)).toBe(42);
    expect(a!.roster().map((r) => r.name)).toEqual(ids.map((i) => `name-${i}`));
  });

  it('a code that leads nowhere, another build, a full lobby: refused, and nothing left joined', async () => {
    const { steam, nets } = setup();
    const [a, b, c] = nets;
    expect(await b!.joinCode('NOSUCH', 'build-1')).toEqual({ ok: false, error: 'none' });
    const host = await a!.host('QQQQQQ', 'build-1');
    expect(await b!.joinCode('QQQQQQ', 'build-2')).toEqual({ ok: false, error: 'version' });
    expect(steam.lobbies.get(host.lobby!)!.members).toEqual([ids[0]]);
    steam.lobbies.get(host.lobby!)!.max = 1;
    expect(await c!.joinCode('QQQQQQ', 'build-1')).toEqual({ ok: false, error: 'full' });
  });

  it('only members are let in: a stranger connecting is turned away, and its messages never reach the game', async () => {
    const { steam, nets, pumpAll } = setup();
    const [a, b] = nets;
    await a!.host('ZZZZZZ', 'build-1');
    // A stranger (not in the lobby) connects to the host.
    const stranger = steam.sdkFor('76561198000000099').networkingSockets;
    const c = stranger.connectP2P(ids[0]!, 0);
    pumpAll();
    stranger.sendMessage(c, Buffer.from([7]), 1);
    const got = pumpAll();
    expect(got[0]!.msgs).toEqual([]);
    // The host closed its end: the stranger sees its connection closed by the other side.
    expect(steam.conns.get(c)!.state).toBe(4);
    expect(steam.conns.has(steam.conns.get(c)!.other)).toBe(false);
    void b;
  });

  it('a member leaving the lobby, or its connection closing, is reported lost; the lobby goes on', async () => {
    const { nets, pumpAll } = setup();
    const [a, b, c] = nets;
    const host = await a!.host('LLLLLL', 'build-1');
    await b!.joinLobby(host.lobby!, 'build-1');
    await c!.joinLobby(host.lobby!, 'build-1');
    pumpAll();
    c!.leave();
    const after = pumpAll();
    expect(after[0]!.lost).toContain(ids[2]);
    expect(after[1]!.lost).toContain(ids[2]);
    // The others still talk.
    a!.send(ids[1]!, new Uint8Array([4]), true);
    expect(pumpAll()[1]!.msgs.map((m) => m.data[0])).toEqual([4]);
  });

  it("a lobby code is one lobby's alone: one another open lobby has is taken; two made at once, the older keeps it", async () => {
    const { steam, nets } = setup();
    const [a, b] = nets;
    const first = await a!.host('SAME11', 'build-1');
    expect(first.ok).toBe(true);
    // Another version's lobby counts too (the code finds one lobby, whatever its version).
    expect(await b!.host('SAME11', 'build-2')).toEqual({ ok: false, error: 'taken' });
    expect([...steam.lobbies.values()].filter((l) => l.data.code === 'SAME11').length).toBe(1);
    // Made at the very same moment (each search before the other's lobby was there): the newer one gives way.
    const steam2 = new FakeSteam();
    const x = new SteamNet(steam2.sdkFor(ids[0]!), ids[0]!, quiet);
    const y = new SteamNet(steam2.sdkFor(ids[1]!), ids[1]!, quiet);
    const [rx, ry] = await Promise.all([x.host('TWIN22', 'b'), y.host('TWIN22', 'b')]);
    expect([rx.ok, ry.ok].filter(Boolean).length).toBe(1);
    const kept = (rx.ok ? rx : ry).lobby!;
    expect([...steam2.lobbies.entries()].filter(([, l]) => l.data.code === 'TWIN22').map(([id]) => id)).toEqual([kept]);
    // And the code finds it.
    const z = new SteamNet(steam2.sdkFor(ids[2]!), ids[2]!, quiet);
    expect(await z.joinCode('TWIN22', 'b')).toMatchObject({ ok: true, lobby: kept });
  });

  it("a friend's invite or Join Game arrives as a lobby to join", async () => {
    const { steam, nets } = setup();
    steam.handlers.get(ids[1]!)!.join!({ lobbyId: '9123', friendSteamId: ids[0]! });
    expect(nets[1]!.pump().joins).toEqual(['9123']);
    expect(nets[1]!.pump().joins).toEqual([]);
  });

  it('Quick Match finds only its own kind: Battle or Survival, ranked or casual', async () => {
    const { nets } = setup();
    const [a, b] = nets;
    const quick = { mode: 'survival' as const, quick: true };
    const casual = await a!.host('AAAAAA', 'b', quick);
    expect(await b!.findQuick('b', { mode: 'battle', quick: true })).toBeNull();
    expect(await b!.findQuick('b', { ...quick, ranked: { rating: 1000, span: null } })).toBeNull();
    expect(await b!.findQuick('b', quick)).toBe(casual.lobby);
    const ranked = await a!.host('BBBBBB', 'b', { ...quick, ranked: { rating: 1000, span: 50 } });
    expect(await b!.findQuick('b', quick)).toBeNull();
    expect(await b!.findQuick('b', { ...quick, ranked: { rating: 1040, span: 50 } })).toBe(ranked.lobby);
    // A friend can't get into a ranked lobby from the friends list or with its code: only a ranked search finds it.
    expect(await b!.joinLobby(ranked.lobby!, 'b')).toEqual({ ok: false, error: 'ranked' });
    expect(await b!.joinCode('BBBBBB', 'b')).toEqual({ ok: false, error: 'ranked' });
    expect((await b!.joinLobby(ranked.lobby!, 'b', true)).ok).toBe(true);
  });

  it('ranked: a search loosens as either side waits (owner), the nearest rating first; of two waiting hosts the newer goes to the older', async () => {
    const { steam, nets } = setup();
    const [a, b, c] = nets;
    const spec = (rating: number, span: number | null) => ({ mode: 'battle' as const, quick: true, ranked: { rating, span } });
    const first = await a!.host('AAAAAA', 'b', spec(1000, 50));
    expect(await c!.findQuick('b', spec(1300, 50))).toBeNull();
    expect(await c!.findQuick('b', spec(1300, 400))).toBe(first.lobby);
    // The host has waited longer: it takes them now, however new they are.
    expect(await a!.findQuick('b', spec(1000, null))).toBeNull();
    expect(await c!.findQuick('b', spec(1300, 50))).toBe(first.lobby);
    const second = await b!.host('BBBBBB', 'b', spec(1250, 50));
    steam.lobbies.get(second.lobby!)!.data.made = String(Date.now() + 5);
    expect(await c!.findQuick('b', spec(1300, 50))).toBe(second.lobby);
    expect(await a!.findQuick('b', spec(1000, null))).toBeNull();
    expect(await b!.findQuick('b', spec(1250, 50))).toBe(first.lobby);
  });
});
