// The chat on screen (owner, 2026-12-29): messages at the bottom left in every lobby and in game, playing alone too.
// Enter (or the player's own chat key; Y on a controller) opens it, Enter sends, Esc closes. Nothing pauses, and
// whatever is typed goes nowhere else: no cadet moves, no menu is pressed. It is a piece of the page over the game's
// canvas, so typing is the system's own (accents, other alphabets, paste, a console's on-screen keyboard).
// Muting takes one click on a name, or Tab while the chat is open for whoever spoke last.
import type Phaser from 'phaser';
import { ChatRoom, CHAT_MAX, type MutedPlayer } from '../net/chat';
import type { NetHub } from '../net/online';
import { CADET_COLORS } from './art/cadet';
import { chatCheat } from './cheat';
import { keyLabel, setTyping } from './input';
import { inputDevice, setNavTyping, topLayer } from './nav';
import { pollPads } from './pad';
import { ctx } from './services';

/** In game a message shows this long (ms), then fades; with the chat open, and in a lobby, the last ones stay. */
const SHOW_FOR = 9000;
const LINES = { play: 6, lobby: 3, open: 9 } as const;

/** Where the chat is: a lobby, or a game being played (`open`: it can be opened now). */
interface Place {
  kind: 'lobby' | 'play';
  open: boolean;
}

interface PlayLike extends Phaser.Scene {
  paused: boolean;
  online: { mySeat: number; match: { seats: { color: number }[] }; session: { seatOf(id: string): number } } | null;
  colors: number[];
  cadetsOnScreen(): { x: number; y: number; tile: number }[];
}

const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9z"/><path class="on" d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12"/><path class="off" d="M16 9l6 6M22 9l-6 6"/></svg>';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

/** A button that never takes the keyboard (the game, or the line being typed, keeps it). */
function press(parent: HTMLElement, cls: string, fn: () => void): HTMLButtonElement {
  const b = el('button', cls, parent);
  b.type = 'button';
  b.tabIndex = -1;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', fn);
  return b;
}

export class ChatUi {
  isOpen = false;
  private readonly root: HTMLDivElement;
  private readonly log: HTMLDivElement;
  private readonly who: HTMLDivElement;
  private readonly box: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private readonly help: HTMLDivElement;
  private readonly cue: HTMLButtonElement;
  private place: Place | null = null;
  private readonly rooms = new WeakMap<NetHub, ChatRoom>();
  private alone: ChatRoom | null = null;
  private shown = '';
  private padY = true;

  constructor(private readonly game: Phaser.Game) {
    this.root = el('div', 'chat', document.body);
    this.root.id = 'chat';
    this.log = el('div', 'chat-log', this.root);
    this.who = el('div', 'chat-who', this.root);
    this.box = el('div', 'chat-box', this.root);
    this.input = el('input', 'chat-input', this.box);
    this.input.type = 'text';
    this.input.maxLength = CHAT_MAX;
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    this.input.placeholder = 'Say something...';
    this.input.setAttribute('aria-label', 'Chat message');
    // Clicked away (or another window in front): the chat closes, and what was typed waits for next time.
    this.input.addEventListener('blur', () => this.close());
    this.help = el('div', 'chat-help', this.root);
    this.cue = press(this.root, 'chat-cue', () => this.open());
    // Before every other key listener but the held-keys record (src/game/input.ts, which stops for typing).
    window.addEventListener('keydown', (e) => this.key(e), { capture: true });
    game.events.on('poststep', () => this.update());
  }

  // ---- Which chat ----

  /** The chat of the lobby we're in, or this PC's own when nobody else can read it. */
  get room(): ChatRoom {
    const hub = ctx().net;
    const muted: MutedPlayer[] = (ctx().progress.settings.muted ??= []);
    const now = () => performance.now();
    if (!hub) return (this.alone ??= new ChatRoom({ self: 'me', name: 'YOU', now, muted, command: chatCheat }));
    let r = this.rooms.get(hub);
    if (!r) {
      const l = hub.lobby;
      const nameOf = (id: string) => l.info?.members.find((m) => m.id === id)?.name ?? 'A PLAYER';
      r = new ChatRoom({ self: l.self, name: nameOf(l.self), now, muted, send: (s) => l.say(s) });
      const made = r;
      l.onChat = (id, text) => made.receive(id, nameOf(id), text);
      this.rooms.set(hub, r);
    }
    return r;
  }

  /** Mute a player or hear them again (kept in the save). */
  toggleMute(id: string, name: string): void {
    this.room.toggleMute(id, name);
    ctx().sfx('uiClick');
    ctx().commit();
  }

  isMuted(id: string): boolean {
    return this.room.isMuted(id);
  }

  private others(): { id: string; name: string }[] {
    const l = ctx().net?.lobby;
    return l?.info?.members.filter((m) => m.id !== l.self) ?? [];
  }

  // ---- Where ----

  private play(): PlayLike | null {
    const s = this.game.scene.getScene('Play') as PlayLike | null;
    return s && (s.sys.isActive() || s.sys.isPaused()) ? s : null;
  }

  private where(): Place | null {
    let hub: NetHub | null;
    try {
      hub = ctx().net;
    } catch {
      return null; // Still loading.
    }
    const on = (k: string) => this.game.scene.isActive(k);
    const top = topLayer();
    const play = this.play();
    if (play) {
      if (on('Settings') || on('Workshop')) return null;
      // Online the match never waits: only its menu is in the way (over a round's card, Enter is still the chat).
      return { kind: 'play', open: play.sys.isActive() && !play.paused && (!!play.online || top === null) };
    }
    if (on('Online') && hub?.lobby.status === 'in') return { kind: 'lobby', open: !top?.modal };
    if (on('Lobby')) return { kind: 'lobby', open: !top?.modal };
    return null;
  }

  // ---- Opening and typing ----

  open(): void {
    if (this.isOpen || !this.where()?.open) return;
    this.isOpen = true;
    setTyping(true);
    setNavTyping(true);
    this.shown = '';
    this.update();
    this.input.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    setTyping(false);
    setNavTyping(false);
    this.input.blur();
    this.shown = '';
  }

  private send(): void {
    const text = this.input.value;
    // Too fast: what was typed stays, to send in a moment.
    if (text.trim() && !this.room.say(text)) {
      this.shown = '';
      return;
    }
    this.input.value = '';
    this.close();
  }

  private key(e: KeyboardEvent): void {
    if (!this.isOpen) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      let keys: string[];
      try {
        keys = ctx().progress.settings.keys.chat ?? [];
      } catch {
        return;
      }
      if (!keys.includes(e.code) || !this.where()?.open) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.open();
      return;
    }
    // Typing: no key goes anywhere else (the F keys still do: full screen, screenshots).
    if (/^F\d+$/.test(e.code)) return;
    e.stopImmediatePropagation();
    if (e.isComposing) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (!e.repeat) this.send();
    } else if (e.code === 'Escape') {
      e.preventDefault();
      this.input.value = '';
      this.close();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      const last = e.repeat ? null : this.room.lastSpeaker();
      if (last) this.toggleMute(last.id, last.name);
    }
  }

  // ---- Every frame ----

  private update(): void {
    this.place = this.where();
    if (this.isOpen && !this.place?.open) this.close();
    // This PC's own chat ends with the game it was in.
    if (!this.place && this.alone && !ctx().net) this.alone.clear();
    const y = this.place ? pollPads().held.has('Y') : true;
    if (y && !this.padY) {
      if (this.isOpen) this.close();
      else this.open();
    }
    this.padY = y;
    this.draw();
    this.clearOfCadets();
  }

  /** A player's colour: their seat's in the match, or the suit they wear. */
  private color(id: string): string {
    const play = this.play();
    const members = ctx().net?.lobby.info?.members ?? [];
    const seat = play?.online?.session.seatOf(id) ?? -1;
    const suit = play && !play.online ? play.colors[0] : seat >= 0 ? play?.online?.match.seats[seat]?.color : members.find((m) => m.id === id)?.suit ?? members.findIndex((m) => m.id === id);
    const p = CADET_COLORS[suit ?? 0]?.plate ?? [255, 255, 255];
    return `rgb(${p[0]},${p[1]},${p[2]})`;
  }

  private draw(): void {
    const place = this.place;
    if (!place) {
      if (this.shown !== 'off') {
        this.shown = 'off';
        this.root.className = 'chat';
      }
      return;
    }
    const room = this.room;
    const now = performance.now();
    const all = room.visible();
    const lines = this.isOpen ? all.slice(-LINES.open) : place.kind === 'lobby' ? all.slice(-LINES.lobby) : all.filter((l) => now - l.at < SHOW_FOR).slice(-LINES.play);
    const others = this.others();
    const pad = inputDevice() === 'pad';
    const keys = ctx().progress.settings.keys.chat ?? [];
    const state = [
      place.kind, place.open, this.isOpen, pad, keys[0], room.rev, lines.map((l) => l.id).join(), others.map((o) => `${o.id}${o.name}${room.isMuted(o.id)}`).join(),
    ].join('|');
    if (state === this.shown) return;
    this.shown = state;
    this.root.className = `chat ${place.kind}${this.isOpen ? ' open' : ''}`;
    this.log.replaceChildren();
    for (const l of lines) {
      const row = el('div', l.from === null ? 'chat-line note' : 'chat-line', this.log);
      if (l.from !== null) {
        const id = l.from;
        if (id === room.self) el('span', 'chat-name', row).textContent = l.name;
        else {
          const b = press(row, 'chat-name', () => this.toggleMute(id, l.name));
          b.textContent = l.name;
          b.title = `Mute ${l.name}`;
        }
        (row.firstChild as HTMLElement).style.color = this.color(id);
      }
      el('span', 'chat-text', row).textContent = l.text;
    }
    this.who.replaceChildren();
    if (this.isOpen) {
      for (const o of others) {
        const off = room.isMuted(o.id);
        const b = press(this.who, off ? 'chat-chip muted' : 'chat-chip', () => this.toggleMute(o.id, o.name));
        b.innerHTML = SPEAKER;
        el('span', '', b).textContent = o.name;
        b.title = off ? `Hear ${o.name} again` : `Mute ${o.name}`;
      }
    }
    const last = room.lastSpeaker();
    this.help.textContent = `ENTER sends  ·  ESC closes${last ? `  ·  TAB ${room.isMuted(last.id) ? 'hears' : 'mutes'} ${last.name}` : ''}`;
    this.cue.textContent = pad ? 'Y  ·  CHAT' : keys[0] ? `${keyLabel(keys[0]).toUpperCase()}  ·  CHAT` : 'CHAT';
  }

  /** In game a cadet under the messages shows through them (as the popups do: owner, 2026-12-23). */
  private clearOfCadets(): void {
    let near = false;
    const play = this.place?.kind === 'play' ? this.play() : null;
    if (play && this.log.childElementCount) {
      const r = this.root.getBoundingClientRect();
      const c = this.game.canvas.getBoundingClientRect();
      const k = c.width / this.game.scale.width;
      near = play.cadetsOnScreen().some((p) => {
        const x = c.left + p.x * k;
        const y = c.top + p.y * k;
        const m = p.tile * k;
        return x > r.left - m && x < r.right + m && y > r.top - m && y < r.bottom + m;
      });
    }
    this.root.classList.toggle('near', near);
  }
}

let ui: ChatUi | null = null;

export function attachChat(game: Phaser.Game): ChatUi {
  return (ui ??= new ChatUi(game));
}

export function chatUi(): ChatUi {
  if (!ui) throw new Error('chat not ready');
  return ui;
}
