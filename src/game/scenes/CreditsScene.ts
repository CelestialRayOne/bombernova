// Credits: what the game is made with, the fonts, and everyone whose recordings are in it (read from CREDITS.md at
// build time, so the list always matches the sounds in the game).
import Phaser from 'phaser';
import creditsMd from '../../../CREDITS.md?raw';
import { CSS, GAME_TITLE, STUDIO, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { drawPanel, menuBackdrop, text } from '../ui';

/** The authors in CREDITS.md's sound table (its "Author" column, notes in brackets left out), A to Z. */
export function soundAuthors(md: string): string[] {
  const out = new Set<string>();
  for (const line of md.split(/\r?\n/)) {
    const cells = line.split('|').map((c) => c.trim());
    // | Id | File | Source | Author | Licence |
    if (cells.length < 7 || !cells[1]?.startsWith('`')) continue;
    const author = (cells[4] ?? '').replace(/\s*\(.*?\)\s*/g, '').trim();
    if (author) out.add(author);
  }
  return [...out].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

export class CreditsScene extends Phaser.Scene {
  static readonly KEY = 'Credits';

  constructor() {
    super(CreditsScene.KEY);
  }

  /** The roll: each line and where it sits in it (px from its top), the panel it scrolls through, how far it is. */
  private roll: { obj: Phaser.GameObjects.Text; y: number }[] = [];
  private view = { top: 0, bottom: 0 };
  private scroll = 0;
  private length = 0;

  create(): void {
    ctx().music('musicMenu');
    const rebuild = () => this.scene.restart();
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const back = () => this.scene.start('Title');
    new NavLayer(this, { back });
    const top = header(this, 'CREDITS', back);
    const { width, height } = this.scale;
    const pw = Math.min(1100, width - 60);
    const px = (width - pw) / 2;
    const py = top + 4;
    const ph = height - py - 24;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, UI.edge, 20, UI.panel, 0.9);
    // Owner, 2026-12-20: a roll that scrolls up by itself (nothing to scroll by hand), not a still page.
    this.roll = [];
    let y = 0;
    const put = (t: Phaser.GameObjects.Text, gap: number) => {
      this.roll.push({ obj: t, y });
      y += t.height + gap;
    };
    const head = (s: string) => put(text(this, width / 2, 0, s, 18, CSS.cyan, { title: true }).setOrigin(0.5, 0), 14);
    const line = (s: string, color: string = CSS.ink, size = 17) =>
      put(text(this, width / 2, 0, s, size, color, { style: { align: 'center', wordWrap: { width: pw - 80 } } }).setOrigin(0.5, 0), 10);
    put(text(this, width / 2, 0, GAME_TITLE.toUpperCase(), 40, CSS.ink, { title: true }).setOrigin(0.5, 0).setShadow(0, 4, '#ff3fa4', 0, true, true), 16);
    put(text(this, width / 2, 0, `A GAME BY ${STUDIO.toUpperCase()}`, 18, CSS.gold, { title: true }).setOrigin(0.5, 0), 70);
    head('MADE WITH');
    line('Phaser (game engine)');
    line('Electron (desktop app)');
    line('Steamworks through steamworks-ffi-node');
    y += 60;
    head('FONTS');
    line('Russo One by Jovanny Lemonad');
    line('Chakra Petch by Cadson Demak');
    line('(SIL Open Font License)', CSS.dim, 15);
    y += 60;
    head('SOUND AND MUSIC');
    line('Recordings from Freesound (freesound.org), all CC0 (public domain). Thank you:', CSS.dim, 15);
    y += 8;
    // The sound authors three to a row.
    const names = soundAuthors(creditsMd);
    const colW = Math.min(300, (pw - 80) / 3);
    for (let i = 0; i < names.length; i += 3) {
      const row = names.slice(i, i + 3);
      let h = 0;
      row.forEach((n, k) => {
        const t = text(this, width / 2 + (k - (row.length - 1) / 2) * colW, 0, n, 16, CSS.ink).setOrigin(0.5, 0);
        if (t.width > colW - 12) t.setScale((colW - 12) / t.width);
        this.roll.push({ obj: t, y });
        h = Math.max(h, t.height);
      });
      y += h + 8;
    }
    y += 90;
    put(text(this, width / 2, 0, 'Thank you for playing!', 22, CSS.gold, { title: true }).setOrigin(0.5, 0), 0);
    this.view = { top: py + 14, bottom: py + ph - 14 };
    this.length = y;
    // It starts with its title already coming in near the bottom of the panel.
    this.scroll = -(this.view.bottom - this.view.top) * 0.6;
    this.place();
  }

  /** Scrolls on by itself: a steady pace, and over again from the bottom once it has all gone by. */
  override update(_t: number, dtMs: number): void {
    const span = this.view.bottom - this.view.top;
    this.scroll += (CREDITS_SPEED * Math.min(dtMs, 100)) / 1000;
    if (this.scroll > this.length + 40) this.scroll = -span;
    this.place();
  }

  /** Each line where the roll has it: faded in at the panel's bottom edge and out at its top, hidden outside it. */
  private place(): void {
    const { top, bottom } = this.view;
    const fade = 48;
    for (const r of this.roll) {
      const y = top + r.y - this.scroll;
      const k = Math.min((y - top) / fade, (bottom - (y + r.obj.displayHeight)) / fade, 1);
      r.obj.setY(y).setVisible(k > 0).setAlpha(Math.max(0, k));
    }
  }
}

/** How fast the credits roll (px a second). */
export const CREDITS_SPEED = 90;
