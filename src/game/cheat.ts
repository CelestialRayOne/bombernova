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
