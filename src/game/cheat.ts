// The testing cheat (owner, 2026-12-16): type the code on the main menu to open every level and max every upgrade and
// special; type it again to get the save back as it was (core/progress.ts toggleCheat).

export const CHEAT_CODE = 'MAXOUT';

/**
 * A keydown listener that calls `onCode` when the letters of `code` are typed in a row while `active()`. Only letter
 * keys count; anything typed elsewhere is forgotten.
 */
export function cheatWatcher(code: string, active: () => boolean, onCode: () => void): (e: KeyboardEvent) => void {
  let typed = '';
  return (e) => {
    if (!active()) {
      typed = '';
      return;
    }
    if (e.repeat || !/^Key[A-Z]$/.test(e.code)) return;
    typed = (typed + e.code.slice(3)).slice(-code.length);
    if (typed === code) {
      typed = '';
      onCode();
    }
  };
}

/**
 * The testing brackets (owner, 2026-12-18): MAX and a level number (MAX10, MAX20 ... MAX150; MAX0 puts your save
 * back), typed on the main menu, digits from the top row or the keypad. The number counts once no digit follows for a
 * moment (so MAX100 isn't taken for MAX10), or at once on Enter.
 */
export function bracketWatcher(active: () => boolean, onBracket: (level: number) => void, wait = 900): (e: KeyboardEvent) => void {
  let typed = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    timer = null;
    const m = /MAX(\d{1,3})$/.exec(typed);
    typed = '';
    if (m && active()) onBracket(Number(m[1]));
  };
  return (e) => {
    if (!active()) {
      typed = '';
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (timer && /MAX\d+$/.test(typed)) {
        clearTimeout(timer);
        fire();
      }
      return;
    }
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    const letter = /^Key([A-Z])$/.exec(e.code)?.[1];
    if (!digit && !letter) return;
    typed = (typed + (digit ?? letter)).slice(-8);
    if (timer) clearTimeout(timer);
    timer = /MAX\d+$/.test(typed) ? setTimeout(fire, wait) : null;
  };
}

/** The chat's cheats: what is typed (lower case), and what it does, giving the chat's answer. None yet. */
const CHAT_CHEATS: Readonly<Record<string, () => string>> = {};

/**
 * Playing alone, or with friends on this PC, a chat message can be a cheat (owner, 2026-12-29: which ones comes later).
 * Returns what the chat answers, or null for an ordinary message.
 */
export function chatCheat(text: string): string | null {
  return CHAT_CHEATS[text.trim().toLowerCase()]?.() ?? null;
}
