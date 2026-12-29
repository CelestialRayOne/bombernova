// Online play over Steam (main process). Steam's lobbies are how players find each other: by a lobby code, by an
// invite, or from the friends list ("Join Game"); Steam's relayed peer-to-peer connections (ISteamNetworkingSockets,
// carried by Valve's relays: nobody's IP address is shown to anyone) carry the game's messages. Every member connects
// to every other one (the member with the lower Steam ID starts the connection), and only members of our lobby are
// let in. The game page sees only "send to a peer" and "these came in" (src/net/steam.ts).
//
// Written against the small part of steamworks-ffi-node it uses (NetSdk), so it can be tested with a pretend Steam.

/** The parts of steamworks-ffi-node's SteamworksSDK this uses. */
export interface NetSdk {
  matchmaking: {
    createLobby(type: number, max: number): Promise<{ success: boolean; lobbyId?: string; error?: string }>;
    joinLobby(id: string): Promise<{ success: boolean; lobbyId?: string; response: number; locked: boolean; error?: string }>;
    leaveLobby(id: string): void;
    setLobbyData(id: string, key: string, value: string): boolean;
    getLobbyData(id: string, key: string): string;
    getLobbyMembers(id: string): string[];
    getLobbyOwner(id: string): string;
    setLobbyJoinable(id: string, on: boolean): boolean;
    requestLobbyList(): Promise<{ success: boolean; count: number; lobbies: string[] }>;
    addRequestLobbyListStringFilter(key: string, value: string, cmp: number): void;
    addRequestLobbyListFilterSlotsAvailable(n: number): void;
    addRequestLobbyListDistanceFilter(d: number): void;
    addRequestLobbyListResultCountFilter(n: number): void;
    addRequestLobbyListNearValueFilter(key: string, value: number): void;
    onGameLobbyJoinRequested(h: (e: { lobbyId: string; friendSteamId: string }) => void): () => void;
    getConnectLobbyIdFromCommandLine(): string | null;
  };
  networkingSockets: {
    createListenSocketP2P(port?: number): number;
    closeListenSocket(s: number): boolean;
    connectP2P(id: string, port?: number): number;
    acceptConnection(c: number): number;
    closeConnection(c: number, reason?: number, debug?: string, linger?: boolean): boolean;
    sendMessage(c: number, data: Buffer, flags?: number): { success: boolean; result: number };
    createPollGroup(): number;
    destroyPollGroup(g: number): boolean;
    setConnectionPollGroup(c: number, g: number): boolean;
    receiveMessagesOnPollGroup(g: number, max?: number): { data: Buffer; connection: number; identityPeer: string }[];
    getConnectionRealTimeStatus(c: number): { ping: number; state: number } | null;
    runCallbacks(): void;
    onConnectionStateChange(h: (c: { connection: number; oldState: number; newState: number; info: { identityRemote: string } }) => void): () => void;
    onConnectionRequest(h: (r: { connection: number; identityRemote: string; listenSocket: number }) => void): () => void;
  };
  networkingUtils: { initRelayNetworkAccess(): void };
  overlay: { activateGameOverlayInviteDialog(lobby: string): void };
  friends: { getFriendPersonaName(id: string): string };
}

// Steam's values (steamworks-ffi-node's enums, kept here so the main process doesn't load the library to know them).
const LOBBY_PUBLIC = 2;
const CMP_EQUAL = 0;
const DISTANCE_WORLDWIDE = 3;
const SEND_UNRELIABLE_NO_NAGLE = 1;
const SEND_RELIABLE_NO_NAGLE = 9;
const STATE_CONNECTED = 3;
const STATE_CLOSED_BY_PEER = 4;
const STATE_PROBLEM = 5;
const ENTER_SUCCESS = 1;
const INVALID = 0;
/** Steam's largest message. */
const MAX_MESSAGE = 512 * 1024;
/** People in a lobby, by what it is for (src/net/lobby.ts lobbyMax). */
const MAX_MEMBERS = { battle: 8, survival: 4 } as const;

/** The lobby data that marks ours, and what it says. */
const KEY_GAME = 'bn';
const KEY_BUILD = 'build';
const KEY_CODE = 'code';
const KEY_QUICK = 'quick';
const KEY_OPEN = 'open';
const KEY_MODE = 'mode';
/** Ranked lobbies: the host's rating, how far from it they take players by now, and when they were made. */
const KEY_RANKED = 'ranked';
const KEY_RATING = 'rating';
const KEY_SPAN = 'span';
const KEY_MADE = 'made';
const MAX_RANKED = 4;
/** Past this span the search goes a region further, and with no limit at all, around the world. */
const FAR_SPAN = 200;
const DISTANCE_DEFAULT = 1;
const DISTANCE_FAR = 2;

/** What a lobby is (src/platform/bridge.d.ts). */
export interface LobbySpec {
  mode: 'battle' | 'survival';
  quick?: boolean;
  /** Ranked: this player's rating, and how far from it a search goes by now (null: any). */
  ranked?: { rating: number; span: number | null };
}

/** A spec from the game page, checked. */
export function lobbySpec(v: unknown): LobbySpec {
  const s = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const r = (typeof s.ranked === 'object' && s.ranked !== null ? s.ranked : {}) as Record<string, unknown>;
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 100_000;
  return {
    mode: s.mode === 'survival' ? 'survival' : 'battle', quick: s.quick === true,
    ...(num(r.rating) ? { ranked: { rating: Math.round(r.rating), span: num(r.span) ? Math.round(r.span) : null } } : {}),
  };
}

export type JoinError = 'no-steam' | 'none' | 'full' | 'version' | 'failed' | 'taken' | 'ranked';

export interface NetJoin {
  ok: boolean;
  error?: JoinError;
  lobby?: string;
  /** This player's Steam ID, the lobby's owner and its code. */
  self?: string;
  owner?: string;
  code?: string;
}

export interface NetPump {
  msgs: { from: string; data: Uint8Array }[];
  lost: string[];
  /** Lobbies a friend's invite or "Join Game" asked to join. */
  joins: string[];
}

const less = (a: string, b: string): boolean => {
  try {
    return BigInt(a) < BigInt(b);
  } catch {
    return a < b;
  }
};

export class SteamNet {
  lobby: string | null = null;
  private listen = INVALID;
  private group = INVALID;
  private readonly conns = new Map<string, number>();
  private readonly byConn = new Map<number, string>();
  private members = new Set<string>();
  private lostQ: string[] = [];
  private joinQ: string[] = [];
  private lastSync = 0;
  private readonly off: (() => void)[] = [];

  constructor(private readonly sdk: NetSdk, readonly self: string, private readonly log: (level: 'info' | 'warn' | 'error', ...p: unknown[]) => void) {}

  /** Once, with Steam up: warm up the relays (the first connection is quicker), and listen for invites. */
  start(): void {
    const ns = this.sdk.networkingSockets;
    try {
      this.sdk.networkingUtils.initRelayNetworkAccess();
    } catch (e) {
      this.log('warn', 'net: relay access', e);
    }
    this.off.push(ns.onConnectionRequest((r) => this.onRequest(r.connection, r.identityRemote)));
    this.off.push(ns.onConnectionStateChange((c) => this.onState(c.connection, c.newState)));
    this.off.push(this.sdk.matchmaking.onGameLobbyJoinRequested((e) => this.joinQ.push(e.lobbyId)));
    // Started by an invite ("+connect_lobby <id>" on the command line).
    try {
      const l = this.sdk.matchmaking.getConnectLobbyIdFromCommandLine();
      if (l && /^\d+$/.test(l)) this.joinQ.push(l);
    } catch {
      // none
    }
  }

  // ---- Lobbies ----

  /**
   * A new lobby, searchable by its code (and by Quick Match when `spec.quick`); friends see it in their friends list. The
   * code is the lobby's alone (owner, 2026-12-18): if any open lobby of the game, of any version, has it, 'taken' (the
   * game picks another); checked again once ours is made, in case two were made with it at the same moment: the older
   * lobby (the smaller Steam ID) keeps it.
   */
  async host(code: string, build: string, spec: LobbySpec = { mode: 'battle' }): Promise<NetJoin> {
    this.leave();
    const mm = this.sdk.matchmaking;
    if ((await this.withCode(code)).length) return { ok: false, error: 'taken' };
    const r = await mm.createLobby(LOBBY_PUBLIC, spec.ranked ? MAX_RANKED : MAX_MEMBERS[spec.mode]);
    if (!r.success || !r.lobbyId) return { ok: false, error: 'failed' };
    const id = r.lobbyId;
    mm.setLobbyData(id, KEY_GAME, '1');
    mm.setLobbyData(id, KEY_BUILD, build);
    mm.setLobbyData(id, KEY_CODE, code);
    mm.setLobbyData(id, KEY_QUICK, spec.quick ? '1' : '0');
    mm.setLobbyData(id, KEY_MODE, spec.mode);
    mm.setLobbyData(id, KEY_RANKED, spec.ranked ? '1' : '0');
    if (spec.ranked) {
      mm.setLobbyData(id, KEY_RATING, String(spec.ranked.rating));
      mm.setLobbyData(id, KEY_SPAN, String(spec.ranked.span ?? ''));
      mm.setLobbyData(id, KEY_MADE, String(Date.now()));
    }
    mm.setLobbyData(id, KEY_OPEN, '1');
    if ((await this.withCode(code)).some((l) => l !== id && less(l, id))) {
      mm.leaveLobby(id);
      return { ok: false, error: 'taken' };
    }
    this.enter(id);
    return { ok: true, lobby: id, self: this.self, owner: this.self, code };
  }

  /** The game's lobbies with this code, anywhere in the world (null on a failed search: none known). */
  private async withCode(code: string): Promise<string[]> {
    const mm = this.sdk.matchmaking;
    mm.addRequestLobbyListStringFilter(KEY_GAME, '1', CMP_EQUAL);
    mm.addRequestLobbyListStringFilter(KEY_CODE, code, CMP_EQUAL);
    mm.addRequestLobbyListDistanceFilter(DISTANCE_WORLDWIDE);
    mm.addRequestLobbyListResultCountFilter(10);
    try {
      const list = await mm.requestLobbyList();
      return list.success ? list.lobbies : [];
    } catch {
      return [];
    }
  }

  /** The lobby with this code, wherever in the world, if it runs this build and has room. */
  async joinCode(code: string, build: string): Promise<NetJoin> {
    const mm = this.sdk.matchmaking;
    const list = await this.withCode(code);
    if (!list.length) return { ok: false, error: 'none' };
    // Codes are one lobby's each; should two ever share one for a moment, the older (the one that keeps it).
    const id = [...list].sort((x, y) => (less(x, y) ? -1 : less(y, x) ? 1 : 0)).find((l) => mm.getLobbyData(l, KEY_BUILD) === build) ?? list[0]!;
    return this.joinLobby(id, build);
  }

  /** Quick Match: an open quick lobby of the same mode with room, the nearest first; none: null (host one instead). */
  async findQuick(build: string, spec: LobbySpec = { mode: 'battle' }): Promise<string | null> {
    const mm = this.sdk.matchmaking;
    mm.addRequestLobbyListStringFilter(KEY_GAME, '1', CMP_EQUAL);
    mm.addRequestLobbyListStringFilter(KEY_QUICK, '1', CMP_EQUAL);
    mm.addRequestLobbyListStringFilter(KEY_OPEN, '1', CMP_EQUAL);
    mm.addRequestLobbyListStringFilter(KEY_MODE, spec.mode, CMP_EQUAL);
    mm.addRequestLobbyListStringFilter(KEY_BUILD, build, CMP_EQUAL);
    mm.addRequestLobbyListStringFilter(KEY_RANKED, spec.ranked ? '1' : '0', CMP_EQUAL);
    mm.addRequestLobbyListFilterSlotsAvailable(1);
    if (spec.ranked) return this.findRanked(spec.ranked);
    mm.addRequestLobbyListResultCountFilter(10);
    const list = await mm.requestLobbyList();
    return list.success && list.lobbies.length ? list.lobbies[0]! : null;
  }

  /**
   * Ranked: the lobby nearest in rating of those close enough, going by whichever of the two has waited longer (owner:
   * the longer the wait, the looser the search). Hosting one ourselves meanwhile, only an older one will do: of two
   * hosts waiting alone, the newer goes to the older, never both.
   */
  private async findRanked(want: { rating: number; span: number | null }): Promise<string | null> {
    const mm = this.sdk.matchmaking;
    const own = this.lobby;
    if (own) mm.setLobbyData(own, KEY_SPAN, String(want.span ?? ''));
    mm.addRequestLobbyListNearValueFilter(KEY_RATING, want.rating);
    mm.addRequestLobbyListDistanceFilter(want.span === null ? DISTANCE_WORLDWIDE : want.span >= FAR_SPAN ? DISTANCE_FAR : DISTANCE_DEFAULT);
    mm.addRequestLobbyListResultCountFilter(50);
    const list = await mm.requestLobbyList();
    if (!list.success) return null;
    const age = (id: string) => Number(mm.getLobbyData(id, KEY_MADE)) || Infinity;
    const older = (id: string) => !own || age(id) < age(own) || (age(id) === age(own) && less(id, own));
    const span = (s: string) => (s === '' ? Infinity : Number(s));
    const gap = (id: string) => Math.abs(Number(mm.getLobbyData(id, KEY_RATING)) - want.rating);
    const ok = list.lobbies.filter((id) => id !== own && gap(id) <= Math.max(want.span ?? Infinity, span(mm.getLobbyData(id, KEY_SPAN))) && older(id));
    return ok.sort((a, b) => gap(a) - gap(b))[0] ?? null;
  }

  /** A lobby by its Steam ID (an invite, the friends list, a code found); a ranked one only from a ranked search. */
  async joinLobby(id: string, build: string, ranked = false): Promise<NetJoin> {
    if (!/^\d+$/.test(id)) return { ok: false, error: 'none' };
    this.leave();
    const mm = this.sdk.matchmaking;
    const r = await mm.joinLobby(id);
    if (!r.success || r.response !== ENTER_SUCCESS) return { ok: false, error: r.locked ? 'full' : 'failed' };
    if (mm.getLobbyData(id, KEY_GAME) !== '1') {
      mm.leaveLobby(id);
      return { ok: false, error: 'none' };
    }
    if (mm.getLobbyData(id, KEY_BUILD) !== build) {
      mm.leaveLobby(id);
      return { ok: false, error: 'version' };
    }
    if (mm.getLobbyData(id, KEY_RANKED) === '1' && !ranked) {
      mm.leaveLobby(id);
      return { ok: false, error: 'ranked' };
    }
    this.enter(id);
    return { ok: true, lobby: id, self: this.self, owner: mm.getLobbyOwner(id), code: mm.getLobbyData(id, KEY_CODE) };
  }

  /** In a lobby: ready for the others' connections, and connecting to those it is our turn to. */
  private enter(id: string): void {
    const ns = this.sdk.networkingSockets;
    this.lobby = id;
    if (this.listen === INVALID) this.listen = ns.createListenSocketP2P(0);
    if (this.group === INVALID) this.group = ns.createPollGroup();
    this.members = new Set();
    this.sync(true);
  }

  /** Whether Quick Match may still find it (it always may now: people join a match that's on, owner 2026-12-18). */
  setOpen(open: boolean): void {
    if (!this.lobby) return;
    this.sdk.matchmaking.setLobbyData(this.lobby, KEY_OPEN, open ? '1' : '0');
  }

  leave(): void {
    if (!this.lobby) return;
    const id = this.lobby;
    this.lobby = null;
    for (const c of this.byConn.keys()) this.sdk.networkingSockets.closeConnection(c, 1000, 'left', true);
    this.conns.clear();
    this.byConn.clear();
    this.members.clear();
    try {
      this.sdk.matchmaking.leaveLobby(id);
    } catch (e) {
      this.log('warn', 'net: leave lobby', e);
    }
  }

  /** Steam's invite window, for this lobby. */
  invite(): void {
    if (this.lobby) this.sdk.overlay.activateGameOverlayInviteDialog(this.lobby);
  }

  /** The lobby's members as Steam knows them, with their names. */
  roster(): { id: string; name: string }[] {
    if (!this.lobby) return [];
    return this.sdk.matchmaking.getLobbyMembers(this.lobby).map((id) => ({ id, name: this.nameOf(id) }));
  }

  private nameOf(id: string): string {
    try {
      return this.sdk.friends.getFriendPersonaName(id) || '';
    } catch {
      return '';
    }
  }

  // ---- Connections ----

  /** Members in, members out: connect to new ones (our turn when our ID is the lower), let go of the gone. */
  private sync(force = false): void {
    if (!this.lobby) return;
    const now = Date.now();
    if (!force && now - this.lastSync < 250) return;
    this.lastSync = now;
    let list: string[];
    try {
      list = this.sdk.matchmaking.getLobbyMembers(this.lobby);
    } catch {
      return;
    }
    const next = new Set(list.filter((m) => /^\d+$/.test(m)));
    for (const m of next) {
      if (m === this.self || this.conns.has(m) || !less(this.self, m)) continue;
      const c = this.sdk.networkingSockets.connectP2P(m, 0);
      if (c === INVALID) continue;
      this.sdk.networkingSockets.setConnectionPollGroup(c, this.group);
      this.conns.set(m, c);
      this.byConn.set(c, m);
    }
    for (const m of this.members) {
      if (next.has(m) || m === this.self) continue;
      this.drop(m);
    }
    this.members = next;
  }

  private drop(id: string): void {
    const c = this.conns.get(id);
    if (c !== undefined) {
      this.sdk.networkingSockets.closeConnection(c, 1000, 'gone', false);
      this.byConn.delete(c);
      this.conns.delete(id);
    }
    this.lostQ.push(id);
  }

  /** Someone connecting to us: let in only members of our lobby. */
  private onRequest(c: number, from: string): void {
    const ns = this.sdk.networkingSockets;
    const member = !!this.lobby && this.sdk.matchmaking.getLobbyMembers(this.lobby).includes(from) && from !== this.self;
    if (!member) {
      ns.closeConnection(c, 1001, 'not in the lobby', false);
      return;
    }
    // One connection per pair: a second one (they reconnect) replaces the first.
    const old = this.conns.get(from);
    if (old !== undefined && old !== c) {
      ns.closeConnection(old, 1000, 'replaced', false);
      this.byConn.delete(old);
    }
    ns.acceptConnection(c);
    ns.setConnectionPollGroup(c, this.group);
    this.conns.set(from, c);
    this.byConn.set(c, from);
    this.members.add(from);
  }

  private onState(c: number, state: number): void {
    const id = this.byConn.get(c);
    if (id === undefined) return;
    if (state === STATE_CLOSED_BY_PEER || state === STATE_PROBLEM) {
      this.sdk.networkingSockets.closeConnection(c, 1000, 'closed', false);
      this.byConn.delete(c);
      if (this.conns.get(id) === c) this.conns.delete(id);
      this.lostQ.push(id);
    } else if (state === STATE_CONNECTED) {
      this.sdk.networkingSockets.setConnectionPollGroup(c, this.group);
    }
  }

  /** A message to a member ('*': every member). Too big, or not a member: dropped. */
  send(to: string, data: Uint8Array, reliable: boolean): void {
    if (!this.lobby || data.length > MAX_MESSAGE) return;
    const flags = reliable ? SEND_RELIABLE_NO_NAGLE : SEND_UNRELIABLE_NO_NAGLE;
    const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const targets = to === '*' ? [...this.conns.keys()] : [to];
    for (const t of targets) {
      const c = this.conns.get(t);
      if (c === undefined) continue;
      this.sdk.networkingSockets.sendMessage(c, buf, flags);
    }
  }

  /** Round trip to a member as Steam measures it (ms), if connected. */
  pingOf(id: string): number | null {
    const c = this.conns.get(id);
    if (c === undefined) return null;
    const s = this.sdk.networkingSockets.getConnectionRealTimeStatus(c);
    return s && s.state === STATE_CONNECTED ? s.ping : null;
  }

  /** Every couple of milliseconds: Steam's connection news, new members to connect to, and what came in. */
  pump(): NetPump {
    const ns = this.sdk.networkingSockets;
    try {
      ns.runCallbacks();
    } catch (e) {
      this.log('warn', 'net: callbacks', e);
    }
    this.sync();
    const msgs: NetPump['msgs'] = [];
    if (this.group !== INVALID && this.lobby) {
      for (let round = 0; round < 8; round++) {
        const got = ns.receiveMessagesOnPollGroup(this.group, 256);
        for (const m of got) {
          const from = this.byConn.get(m.connection);
          // Only from a connection we let in (its Steam ID as Steam says, not as the message says).
          if (from === undefined || m.data.length > MAX_MESSAGE) continue;
          msgs.push({ from, data: new Uint8Array(m.data) });
        }
        if (got.length < 256) break;
      }
    }
    const lost = this.lostQ;
    this.lostQ = [];
    const joins = this.joinQ;
    this.joinQ = [];
    return { msgs, lost, joins };
  }

  /** Steam is going away: everything closed. */
  close(): void {
    this.leave();
    const ns = this.sdk.networkingSockets;
    if (this.listen !== INVALID) ns.closeListenSocket(this.listen);
    if (this.group !== INVALID) ns.destroyPollGroup(this.group);
    this.listen = INVALID;
    this.group = INVALID;
    for (const f of this.off) f();
  }
}
