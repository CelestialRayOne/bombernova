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
    let y = py + 26;
    const head = (s: string) => {
      text(this, width / 2, y, s, 16, CSS.cyan, { title: true }).setOrigin(0.5, 0);
      y += 28;
    };
    const line = (s: string, color: string = CSS.ink, size = 16) => {
      const t = text(this, width / 2, y, s, size, color, { style: { align: 'center', wordWrap: { width: pw - 60 } } }).setOrigin(0.5, 0);
      y += t.height + 6;
    };
    text(this, width / 2, y, GAME_TITLE.toUpperCase(), 34, CSS.ink, { title: true }).setOrigin(0.5, 0).setShadow(0, 4, '#ff3fa4', 0, true, true);
    y += 48;
    text(this, width / 2, y, `A GAME BY ${STUDIO.toUpperCase()}`, 16, CSS.gold, { title: true }).setOrigin(0.5, 0);
    y += 34;
    head('MADE WITH');
    line('Phaser (game engine)   ·   Electron (desktop app)   ·   Steamworks through steamworks-ffi-node');
    y += 8;
    head('FONTS');
    line('Russo One by Jovanny Lemonad   ·   Chakra Petch by Cadson Demak   (SIL Open Font License)');
    y += 8;
    head('SOUND AND MUSIC');
    line('Recordings from Freesound (freesound.org), all CC0 (public domain). Thank you:', CSS.dim, 15);
    const names = soundAuthors(creditsMd);
    const cols = Math.max(3, Math.min(6, Math.floor((pw - 60) / 175)));
    const colW = (pw - 60) / cols;
    const rows = Math.ceil(names.length / cols);
    const rowH = Math.max(15, Math.min(21, (py + ph - y - 50) / rows));
    names.forEach((n, i) => {
      const col = Math.floor(i / rows);
      const row = i % rows;
      text(this, px + 30 + col * colW + colW / 2, y + row * rowH, n, rowH > 18 ? 15 : 13, CSS.ink).setOrigin(0.5, 0);
    });
    y += rows * rowH + 16;
    text(this, width / 2, Math.min(y, py + ph - 30), 'Thank you for playing!', 17, CSS.gold, { title: true }).setOrigin(0.5, 0);
  }
}
