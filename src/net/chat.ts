// Chat's rules, without a screen: what a message may hold, the bad-word filter, the spam limit, and one chat's lines
// and muted players (owner, 2026-12-29: chat in every lobby and in game, a bad-word filter, a spam limit, and muting
// someone made trivial). Every PC applies them to what it receives too: a changed game can't push past them.
import type { PeerId } from './session';

/** The longest message (characters). */
export const CHAT_MAX = 120;
/** Lines kept. */
export const CHAT_KEEP = 60;

/**
 * A message as it may be shown: one line, no control, invisible or direction-changing characters, at most two accents
 * on a letter (no towers of them over the arena), cut to length. Null: nothing left to say.
 */
export function cleanChat(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const flat = v.slice(0, CHAT_MAX * 8).normalize('NFC').replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim();
  const cut = [...flat].slice(0, CHAT_MAX).join('').trim();
  return cut || null;
}

// ---- Bad words ----

/** Hidden wherever they are inside a word. */
const INSIDE = ['fuck', 'asshole', 'arsehole', 'bullshit', 'dickhead', 'cocksuck', 'whore', 'faggot', 'hurensohn', 'arschloch', 'vaffancul'];
/** Hidden when a word starts with them. */
const STARTS = [
  'nigger', 'nigga', 'shitt', 'shithead', 'bitch', 'slut', 'cunt', 'twat', 'wank', 'retard', 'trann', 'rapist', 'motherf', 'bastard', 'pussy', 'pussies',
  'pizda', 'futut', 'curva', 'pendej', 'maricon', 'cabron', 'caralh', 'salop', 'encul', 'connard', 'fotze', 'wichser', 'schlampe', 'scheiss', 'stronz', 'puttan',
  'kurw', 'pierdol', 'jeban', 'блят', 'бляд', 'хуй', 'хуе', 'пизд', 'ебан', 'ебат', 'пидор', 'пидар',
];
/** Hidden as words of their own (with the usual endings). */
const WORDS = [
  'shit', 'fuk', 'fck', 'fag', 'kike', 'spic', 'chink', 'coon', 'paki', 'gook', 'wetback', 'rape', 'dick', 'cock', 'cum', 'jizz', 'penis', 'tits', 'kys',
  'pula', 'muie', 'puta', 'puto', 'mierda', 'porra', 'viado', 'putain', 'pute', 'merde', 'cazzo', 'chuj', 'сука', 'суки',
];
const ENDINGS = '(?:s|z|es|d|ed|r|er|ers|in|ing)?';

/** Letters written as digits and signs. */
const LEET: Readonly<Record<string, string>> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const isLetter = (ch: string | undefined): boolean => ch !== undefined && /\p{L}/u.test(ch);
/** A letter without its accents, lower case ('' for anything else). */
const plain = (ch: string): string => ch.normalize('NFKD').replace(/[^\p{L}]/gu, '').toLowerCase().slice(0, 1);

/** Each letter as many times as written, or more (fuuuck); "niger" is still a country. */
function stretch(word: string): string {
  const s = [...word].map(plain).join('');
  return s.replace(/(.)\1*/gu, (run, ch: string) => `${ch}{${[...run].length},}`);
}
const BAD = new RegExp([...INSIDE.map((w) => stretch(w)), ...STARTS.map((w) => `^${stretch(w)}`), ...WORDS.map((w) => `^${stretch(w)}${ENDINGS}$`)].join('|'), 'u');
const HARM = /\bk+i+l+\s+(?:yo)?u+r+\s*s+e+l+f+\b/giu;

/** The message with its bad words starred out, whole words, however they're dressed up (sh1t, f u c k, fuuuck). */
export function filterChat(text: string): string {
  const chars = [...text];
  interface Token { from: number; to: number; word: string }
  const tokens: Token[] = [];
  let cur: Token | null = null;
  chars.forEach((ch, i) => {
    // A sign or digit stands for a letter only beside one: "shit!" ends in an exclamation mark, "$hit" starts with an s.
    const stands = LEET[ch] !== undefined && (ch === '!' ? isLetter(chars[i - 1]) && isLetter(chars[i + 1]) : isLetter(chars[i - 1]) || isLetter(chars[i + 1]) || (cur !== null && LEET[chars[i + 1] ?? ''] !== undefined));
    const l = isLetter(ch) ? plain(ch) : stands ? LEET[ch]! : '';
    if (!l) {
      // An accent on its own stays with its letter.
      if (cur && /\p{M}/u.test(ch)) cur.to = i;
      else cur = null;
      return;
    }
    if (!cur) tokens.push((cur = { from: i, to: i, word: '' }));
    cur.word += l;
    cur.to = i;
  });
  const hide = (from: number, to: number) => {
    for (let i = from; i <= to; i++) if (chars[i] !== ' ') chars[i] = '*';
  };
  for (const t of tokens) if (BAD.test(t.word)) hide(t.from, t.to);
  // Spelled out one letter at a time.
  for (let i = 0; i < tokens.length; i++) {
    let j = i;
    while (tokens[j]?.word.length === 1) j++;
    if (j - i >= 3) {
      const run = tokens.slice(i, j);
      if (BAD.test(run.map((t) => t.word).join(''))) hide(run[0]!.from, run.at(-1)!.to);
    }
    i = Math.max(i, j - 1);
  }
  return chars.join('').replace(HARM, (s) => s.replace(/\S/gu, '*'));
}

// ---- Spam ----

/** So many at once, then one every so often (ms); and the same words at most twice in a row for a while. */
const BURST = 4;
const REFILL = 2500;
const SAME_MAX = 2;
const SAME_FOR = 20_000;

/** One player's messages, counted. `slack`: allowed that much more (a receiver, so the network's bunching is no spam). */
export class ChatLimit {
  private left: number;
  private at = 0;
  private last = '';
  private same = 0;
  private lastAt = -Infinity;

  constructor(private readonly slack = 1) {
    this.left = BURST * slack;
  }

  /** 0: it may go (and is counted); otherwise how long to wait (ms). */
  take(text: string, now: number): number {
    this.left = Math.min(BURST * this.slack, this.left + (Math.max(0, now - this.at) / REFILL) * this.slack);
    this.at = now;
    const key = text.toLowerCase();
    const again = key === this.last && now - this.lastAt < SAME_FOR;
    if (again && this.same >= SAME_MAX * this.slack) return Math.max(1, SAME_FOR - (now - this.lastAt));
    if (this.left < 1) return Math.max(1, ((1 - this.left) * REFILL) / this.slack);
    this.left -= 1;
    this.same = again ? this.same + 1 : 1;
    this.last = key;
    this.lastAt = now;
    return 0;
  }
}

// ---- One chat ----

export interface ChatLine {
  id: number;
  /** Who said it (null: the game itself). */
  from: PeerId | null;
  name: string;
  text: string;
  at: number;
}

export interface MutedPlayer {
  id: PeerId;
  name: string;
}

export interface ChatRoomOptions {
  self: PeerId;
  name: string;
  now: () => number;
  /** Players muted (kept in the save: someone muted stays muted the next time you meet). Changed in place. */
  muted: MutedPlayer[];
  /** To everyone else (none: nobody else on this chat). */
  send?: (text: string) => void;
  /** Alone: what a message does besides being said (a cheat, once there are any); its answer, or null. */
  command?: (text: string) => string | null;
}

/** Most players remembered as muted (the oldest are forgotten first). */
export const MUTED_MAX = 200;

export class ChatRoom {
  readonly lines: ChatLine[] = [];
  /** Counts every change to what is shown. */
  rev = 0;
  private seq = 0;
  private readonly mine = new ChatLimit();
  private readonly theirs = new Map<PeerId, ChatLimit>();

  constructor(private readonly o: ChatRoomOptions) {}

  get self(): PeerId {
    return this.o.self;
  }

  private add(from: PeerId | null, name: string, text: string): void {
    this.lines.push({ id: ++this.seq, from, name, text, at: this.o.now() });
    if (this.lines.length > CHAT_KEEP) this.lines.splice(0, this.lines.length - CHAT_KEEP);
    this.rev++;
  }

  /** The game's own word in the chat, on this PC only. */
  note(text: string): void {
    this.add(null, '', text);
  }

  /** Say something. False: it didn't go (nothing in it, or too much too fast: the chat says so). */
  say(raw: string): boolean {
    const text = cleanChat(raw);
    if (!text) return false;
    const answer = this.o.command?.(text) ?? null;
    if (answer !== null) {
      this.note(answer);
      return true;
    }
    const wait = this.o.send ? this.mine.take(text, this.o.now()) : 0;
    if (wait > 0) {
      this.note(`Slow down: you can write again in ${Math.ceil(wait / 1000)} s.`);
      return false;
    }
    // You see your message as the others do.
    const shown = filterChat(text);
    this.o.send?.(shown);
    this.add(this.o.self, this.o.name, shown);
    return true;
  }

  /** Someone else's message, as it came. */
  receive(from: PeerId, name: string, raw: unknown): void {
    if (from === this.o.self || this.isMuted(from)) return;
    const text = cleanChat(raw);
    if (!text) return;
    let limit = this.theirs.get(from);
    if (!limit) this.theirs.set(from, (limit = new ChatLimit(2)));
    if (limit.take(text, this.o.now()) > 0) return;
    this.add(from, name, filterChat(text));
  }

  isMuted(id: PeerId): boolean {
    return this.o.muted.some((m) => m.id === id);
  }

  /** Mute a player, or hear them again. They aren't told. Returns whether they are muted now. */
  toggleMute(id: PeerId, name: string): boolean {
    if (id === this.o.self) return false;
    const list = this.o.muted;
    const i = list.findIndex((m) => m.id === id);
    if (i >= 0) list.splice(i, 1);
    else {
      list.push({ id, name });
      if (list.length > MUTED_MAX) list.splice(0, list.length - MUTED_MAX);
    }
    this.note(i >= 0 ? `${name} can be heard again.` : `${name} is muted.`);
    return i < 0;
  }

  /** What is shown: a muted player's earlier messages go too. */
  visible(): ChatLine[] {
    return this.lines.filter((l) => l.from === null || !this.isMuted(l.from));
  }

  /** The last player heard from who can be muted. */
  lastSpeaker(): { id: PeerId; name: string } | null {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]!;
      if (l.from !== null && l.from !== this.o.self) return { id: l.from, name: l.name };
    }
    return null;
  }

  clear(): void {
    if (!this.lines.length) return;
    this.lines.length = 0;
    this.rev++;
  }
}
