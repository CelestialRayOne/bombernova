// Survival's scoreboards (owner, 2026-12-17): the ten best scores of every level type, the plain arena too, and the
// ten best of them all, solo and co-op apart. Reached from the Survival setup and from a run's result card.
import Phaser from 'phaser';
import { BOARD_TYPES, boardOf, type OverallEntry, overallBoard, type ScoreEntry } from '../../core/scores';
import type { SurvivalDifficulty } from '../../core/survivalRules';
import type { LevelType } from '../../core/types';
import { CSS, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { TYPE_NAMES } from '../strings';
import { clockOf, drawPanel, formatScore, menuBackdrop, text } from '../ui';
import { selector } from '../widgets';

/** A board's name: the level type's (PLAIN ARENA for the one with none), or ALL LEVEL TYPES. */
export function boardName(t: LevelType | 'all'): string {
  if (t === 'all') return 'ALL LEVEL TYPES';
  if (t === 'regular') return 'PLAIN ARENA';
  return TYPE_NAMES[t].toUpperCase();
}

/** A difficulty's name (owner, 2026-12-17: Easy, Normal, Hard). */
export const DIFFICULTY_NAMES: Readonly<Record<SurvivalDifficulty, string>> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export interface ScoresData {
  /** The board to open on (default: all of them). */
  type?: LevelType | 'all';
  coop?: boolean;
}

export class ScoresScene extends Phaser.Scene {
  static readonly KEY = 'Scores';
  private board: LevelType | 'all' = 'all';
  private coop = false;
  private table: Phaser.GameObjects.Container | null = null;

  constructor() {
    super(ScoresScene.KEY);
  }

  init(data: ScoresData): void {
    this.board = data?.type ?? 'all';
    this.coop = data?.coop ?? false;
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const rebuild = () => this.scene.restart({ type: this.board, coop: this.coop } satisfies ScoresData);
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const back = () => this.scene.start('SurvivalSetup');
    const layer = new NavLayer(this, { back });
    const top = header(this, 'SCOREBOARDS', back, 'SURVIVAL');
    const { width, height } = this.scale;
    const avail = Math.min(1080, width - 60);
    const x0 = (width - avail) / 2;
    const boards: (LevelType | 'all')[] = ['all', ...BOARD_TYPES];
    const sw = Math.round((avail - 20) / 2);
    const pick = selector(this, x0, top + 6, Math.round(avail * 0.6), 46, 'BOARD', boards.map(boardName), boards.indexOf(this.board), (i) => {
      this.board = boards[i]!;
      this.draw(x0, top + 66, avail, height);
    }, { id: 'board', valueW: Math.round(avail * 0.6 * 0.62) });
    selector(this, x0 + Math.round(avail * 0.6) + 20, top + 6, avail - Math.round(avail * 0.6) - 20, 46, 'PLAYERS', ['SOLO', 'CO-OP'], this.coop ? 1 : 0, (i) => {
      this.coop = i === 1;
      this.draw(x0, top + 66, avail, height);
    }, { id: 'players', valueW: Math.min(160, sw * 0.5) });
    this.draw(x0, top + 66, avail, height);
    layer.initial(pick.nav);
  }

  /** The board picked: a row for each of its scores, best first. */
  private draw(x0: number, y0: number, w: number, height: number): void {
    this.table?.destroy();
    const cont = this.add.container(0, 0);
    this.table = cont;
    const all = this.board === 'all';
    const saved = ctx().progress.modes.survival.scores ?? {};
    const rows: (ScoreEntry | OverallEntry)[] = all ? overallBoard(saved, this.coop) : [...boardOf(saved, this.board as LevelType, this.coop)];
    const rowH = Math.max(30, Math.min(40, (height - y0 - 110) / 11));
    const ph = rowH * 11 + 30;
    const g = this.add.graphics();
    drawPanel(g, x0, y0, w, ph, all ? UI.gold : UI.edge, 18, UI.panel, 0.92);
    cont.add(g);
    // Columns: place, score, level type (all of them), hazards, time, robots, players, date.
    const cols: { key: string; label: string; x: number; w: number }[] = [];
    const add = (key: string, label: string, share: number) => {
      const last = cols[cols.length - 1];
      cols.push({ key, label, x: last ? last.x + last.w : x0 + 22, w: share * (w - 44) });
    };
    // (How many played only shows on the co-op boards: a solo one is always one.)
    const k = all ? 0.86 : 1.06;
    add('rank', '#', 0.05);
    add('score', 'SCORE', 0.15 * k);
    if (all) add('type', 'LEVEL TYPE', 0.19);
    add('hazards', 'HAZARDS', 0.14 * k);
    add('difficulty', 'DIFFICULTY', 0.13 * k);
    add('time', 'LASTED', 0.1 * k);
    add('kills', 'ROBOTS', 0.1 * k);
    if (this.coop) add('players', 'PLAYERS', 0.09 * k);
    add('date', 'DATE', 0.13);
    const hy = y0 + 22;
    for (const col of cols) cont.add(text(this, col.x, hy, col.label, 13, CSS.dim, { title: true }).setOrigin(0, 0.5));
    if (!rows.length) {
      const what = this.coop ? 'a run with friends' : 'a run';
      cont.add(text(this, x0 + w / 2, y0 + ph / 2, `No scores here yet. Play ${what} to get on this board.`, 18, CSS.mute).setOrigin(0.5));
      return;
    }
    rows.forEach((e, k) => {
      const y = hy + rowH * (k + 1);
      if (k % 2 === 0) {
        g.fillStyle(0xffffff, 0.04);
        g.fillRect(x0 + 10, y - rowH / 2, w - 20, rowH);
      }
      const type = 'type' in e ? e.type : (this.board as LevelType);
      const cell: Record<string, string> = {
        rank: `${k + 1}`,
        score: formatScore(e.score),
        type: boardName(type),
        hazards: type === 'regular' ? '-' : e.escalating ? 'ESCALATING' : 'CLASSIC',
        difficulty: DIFFICULTY_NAMES[e.difficulty].toUpperCase(),
        time: clockOf(e.time),
        kills: `${e.kills}`,
        players: `${e.players}`,
        date: e.date,
      };
      for (const col of cols) {
        const color = col.key === 'score' ? (k === 0 ? CSS.gold : CSS.ink) : col.key === 'rank' ? (k === 0 ? CSS.gold : CSS.cyan) : CSS.dim;
        const size = col.key === 'score' ? 18 : 15;
        cont.add(text(this, col.x, y, cell[col.key] ?? '', size, color, { title: col.key === 'score' || col.key === 'rank' }).setOrigin(0, 0.5));
      }
    });
  }
}
