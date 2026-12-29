// Online play over Steam, the game's side (the desktop app does the Steam part: electron/steamNet.cts). One link for
// the whole game: it hears what comes in from the first moment (a friend's invite or "Join Game" may come while on
// any screen), and gives the lobby and the match a Transport whose messages go out once a frame, together.
import type { LobbySpec, NetBridge, NetIncoming, NetJoin } from '../platform/bridge';
import { ANYONE } from './local';
import type { PeerId } from './session';
import type { Incoming, Transport } from './transport';

/** A Transport over Steam's relays: this player's Steam ID, the members' Steam IDs ('*': all of them). */
class SteamTransport implements Transport {
  private inbox: Incoming[] = [];
  private gone: PeerId[] = [];
  private out: { to: string; data: Uint8Array; reliable: boolean }[] = [];
  private queued = false;
  closed = false;

  constructor(readonly self: PeerId, private readonly bridge: NetBridge, private readonly current: () => boolean) {}

  take(r: NetIncoming): void {
    if (this.closed) return;
    for (const m of r.msgs) this.inbox.push({ from: m.from, data: m.data instanceof Uint8Array ? m.data : new Uint8Array(m.data) });
    this.gone.push(...r.lost);
  }

  send(to: PeerId, data: Uint8Array, reliable: boolean): void {
    if (this.closed) return;
    this.out.push({ to: to === ANYONE ? '*' : to, data: data.slice(), reliable });
    // Everything sent this frame goes to the desktop app in one message.
    if (!this.queued) {
      this.queued = true;
      queueMicrotask(() => this.flush());
    }
  }

  private flush(): void {
    this.queued = false;
    if (!this.out.length) return;
    const batch = this.out;
    this.out = [];
    this.bridge.send(batch);
  }

  poll(): Incoming[] {
    const out = this.inbox;
    this.inbox = [];
    return out;
  }

  lost(): PeerId[] {
    const out = this.gone;
    this.gone = [];
    return out;
  }

  /** Done with it: leaves the Steam lobby too, unless another lobby has been made or joined since (it is then gone). */
  close(): void {
    if (this.closed) return;
    this.flush();
    this.closed = true;
    if (this.current()) this.bridge.leave();
  }

  /** Replaced by a new lobby's transport (the desktop app already left this lobby for the new one). */
  detach(): void {
    this.flush();
    this.closed = true;
  }
}

export class SteamLink {
  private transport: SteamTransport | null = null;
  /** A lobby a friend's invite (or "Join Game") asked to join, not yet acted on. */
  pendingJoin: string | null = null;
  /** Called when such a request comes (the game opens online play and joins). */
  onJoin?: (lobby: string) => void;

  constructor(readonly bridge: NetBridge) {
    bridge.onIncoming((r) => {
      this.transport?.take(r);
      for (const lobby of r.joins) {
        this.pendingJoin = lobby;
        this.onJoin?.(lobby);
      }
    });
  }

  private use(r: NetJoin): { join: NetJoin; transport: Transport | null } {
    // Hosting or joining has left any lobby before: the old transport just stops.
    this.transport?.detach();
    this.transport = null;
    if (!r.ok || !r.self) return { join: r, transport: null };
    const t: SteamTransport = new SteamTransport(r.self, this.bridge, () => this.transport === t);
    this.transport = t;
    return { join: r, transport: t };
  }

  async host(code: string, build: string, spec: LobbySpec): Promise<{ join: NetJoin; transport: Transport | null }> {
    return this.use(await this.bridge.host(code, build, spec));
  }

  async join(code: string, build: string): Promise<{ join: NetJoin; transport: Transport | null }> {
    return this.use(await this.bridge.join(code, build));
  }

  async joinLobby(lobby: string, build: string, ranked = false): Promise<{ join: NetJoin; transport: Transport | null }> {
    if (this.pendingJoin === lobby) this.pendingJoin = null;
    return this.use(await this.bridge.joinLobby(lobby, build, ranked));
  }

  /** Quick Match: an open quick lobby to join (null: none, host one). */
  quick(build: string, spec: LobbySpec): Promise<string | null> {
    return this.bridge.quick(build, spec);
  }

  invite(): void {
    this.bridge.invite();
  }

  setOpen(open: boolean): void {
    this.bridge.setOpen(open);
  }
}

let link: SteamLink | null = null;

/** The game's one Steam link (null without Steam's online play). */
export function steamLink(bridge: NetBridge | null): SteamLink | null {
  if (!bridge) return null;
  link ??= new SteamLink(bridge);
  return link;
}
