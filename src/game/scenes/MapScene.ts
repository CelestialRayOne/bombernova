// Level map (owner: a rich map with a clear line of progress and a small illustration of every level's type).
// 150 levels in six sectors of 25. Each sector is a winding route: the path glows where you have been, pulses
// up to where you are, and is a faint dotted trail beyond. Every stop shows its level type's picture (bosses show
// the boss), its number, and badges: cleared, hidden upgrade found. The cadet's helmet marks where you are. Levels
// you can't play yet are greyed out and faded, and show nothing on hover (owner). Keys and controllers move between
// the open stops; LB/RB (or Q/E) change sector.
import Phaser from 'phaser';
import { coopScoreOf } from '../../core/coopScore';
import { isHardcore } from '../../core/hardcore';
import { BOSSES, levelInfo } from '../../core/levels';
import { lastOpenLevel } from '../../core/progress';
import { LEVEL_COUNT, type LevelType } from '../../core/types';
import { toInt } from '../art/paint';
import { THEMES } from '../art/themes';
import { CSS, UI } from '../config';
import { type Focusable, NavLayer } from '../nav';
import { ctx } from '../services';
import { ROBOT_NAMES, TYPE_NAMES } from '../strings';
import { bar, button, chamferFill, chamferStroke, drawPanel, formatGold, formatScore, menuBackdrop, navItem, text } from '../ui';
import { bossPortrait } from '../view/bossPortrait';

const PER_PAGE = 25;
const SECTORS = Math.ceil(LEVEL_COUNT / PER_PAGE);
const SECTOR_NAMES = ['ORBITAL DOCKS', 'FROST BELT', 'WARP YARDS', 'CRYSTAL REACH', 'DEEP STATION', 'THE CORE'];
/** Opacity of the stops you can't play yet (greyed out as well). */
const LOCKED_ALPHA = 0.4;

export class MapScene extends Phaser.Scene {
  static readonly KEY = 'Map';
  private page = 0;

  constructor() {
    super(MapScene.KEY);
  }

  init(data: { page?: number }): void {
    const unlocked = ctx().progress.unlocked;
    this.page = data.page ?? Math.floor((Math.min(LEVEL_COUNT, unlocked) - 1) / PER_PAGE);
  }

  create(): void {
    ctx().music('musicMenu');
    const rebuild = () => this.scene.restart({ page: this.page });
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    this.draw();
  }

  private draw(): void {
    const c = ctx();
    const p = c.progress;
    const { width, height } = this.scale;
    const compact = height < 560;
    menuBackdrop(this);
    // A level opens once every level before it is cleared (owner: no jumping ahead); `?unlock=1` is a test switch,
    // and the testing cheat (owner) opens every level too.
    const unlockAll = c.services.flags.unlockAll;
    const current = Math.min(LEVEL_COUNT, p.unlocked);
    const open = lastOpenLevel(p);
    const reached = (lv: number) => unlockAll || lv <= open;
    // Only levels you've reached count as cleared here (a save from testing may hold clears beyond them).
    const done = (lv: number) => reached(lv) && p.cleared.includes(lv);
    const clearedCount = p.cleared.filter(reached).length;
    const page = (dp: number) => {
      const to = Phaser.Math.Clamp(this.page + dp, 0, SECTORS - 1);
      if (to === this.page) return;
      c.sfx('uiClick');
      this.scene.restart({ page: to });
    };
    const back = () => this.scene.start('Campaign');
    const layer = new NavLayer(this, { back, tabs: page });

    // ---- Header: back, title, overall progress, scraps, Gear Shop ----
    const titleY = compact ? 26 : 36;
    const mapTitle = text(this, width / 2, titleY, 'LEVEL MAP', compact ? 28 : 38, CSS.ink, { title: true }).setOrigin(0.5);
    // The hardcore campaign's map says so (owner, 2026-12-19: two campaigns).
    if (isHardcore(p)) text(this, width / 2 - mapTitle.width / 2 - 14, titleY, 'HARDCORE', compact ? 14 : 17, CSS.red, { title: true }).setOrigin(1, 0.5);
    button(this, 66, titleY, 110, compact ? 38 : 46, 'BACK', back, { icon: 'icon_back', iconScale: 0.5, navId: 'back' });
    button(this, width - 86, titleY, 150, compact ? 38 : 46, 'GEAR SHOP', () => this.scene.start('Workshop', { next: p.unlocked, from: MapScene.KEY }), { navId: 'shop' });
    const statY = compact ? 58 : 78;
    const g0 = this.add.graphics();
    const bw = Math.min(360, width * 0.3);
    const bx = width / 2 - bw / 2;
    bar(g0, bx, statY - 6, bw, 12, clearedCount / LEVEL_COUNT, UI.lime);
    text(this, bx - 10, statY, `${clearedCount}/${LEVEL_COUNT}`, compact ? 14 : 16, CSS.ink).setOrigin(1, 0.5);
    text(this, bx + bw + 10, statY, `${Math.round((clearedCount / LEVEL_COUNT) * 100)}%`, compact ? 14 : 16, CSS.dim).setOrigin(0, 0.5);
    this.add.image(compact ? 24 : 30, statY, 'icon_gold').setScale(0.4);
    text(this, compact ? 40 : 48, statY, formatGold(p.gold), compact ? 14 : 16, CSS.gold).setOrigin(0, 0.5);
    this.add.image(width - (compact ? 90 : 110), statY, 'icon_plus').setScale(0.4);
    text(this, width - (compact ? 76 : 94), statY, `${p.found.length} found`, compact ? 14 : 16, CSS.gold).setOrigin(0, 0.5);

    // ---- Sector tabs, each with its own progress ----
    const tabY = compact ? 86 : 116;
    const tabW = Math.min(170, (width - 40) / SECTORS - 8);
    const tabH = compact ? 30 : 40;
    const tabsX = width / 2 - ((tabW + 8) * SECTORS - 8) / 2;
    for (let sct = 0; sct < SECTORS; sct++) {
      const lo = sct * PER_PAGE + 1;
      const hi = Math.min(LEVEL_COUNT, lo + PER_PAGE - 1);
      const doneHere = p.cleared.filter((l) => l >= lo && l <= hi && reached(l)).length;
      const x = tabsX + sct * (tabW + 8);
      const on = sct === this.page;
      const open = reached(lo);
      const tg = this.add.graphics();
      tg.fillStyle(on ? UI.panel2 : UI.panel, on ? 1 : 0.75);
      chamferFill(tg, x, tabY - tabH / 2, tabW, tabH, 8);
      tg.lineStyle(on ? 3 : 1.5, on ? UI.cyan : UI.edge, open ? 1 : 0.5);
      chamferStroke(tg, x, tabY - tabH / 2, tabW, tabH, 8);
      tg.fillStyle(UI.lime, 0.85).fillRect(x + 6, tabY + tabH / 2 - 6, (tabW - 12) * (doneHere / (hi - lo + 1)), 3);
      text(this, x + tabW / 2, tabY - (compact ? 3 : 5), compact ? `${lo}-${hi}` : `SECTOR ${sct + 1} · ${lo}-${hi}`, compact ? 11 : 13, open ? (on ? CSS.ink : CSS.dim) : CSS.mute).setOrigin(0.5);
      const z = this.add.zone(x + tabW / 2, tabY, tabW, tabH).setInteractive({ useHandCursor: true });
      const pick = () => {
        c.sfx('uiClick');
        this.scene.restart({ page: sct });
      };
      z.on('pointerup', pick);
      navItem(this, { id: `sector:${sct}`, rect: () => ({ x, y: tabY - tabH / 2, w: tabW, h: tabH }), activate: pick, hover: [z], pad: 4 });
    }

    // ---- The route ----
    const first = this.page * PER_PAGE + 1;
    const last = Math.min(LEVEL_COUNT, first + PER_PAGE - 1);
    const cols = 5;
    const top = tabY + tabH / 2 + (compact ? 8 : 16);
    const infoH = compact ? 34 : 52;
    const areaW = Math.min(width - 120, 1040);
    const areaH = height - top - infoH - (compact ? 10 : 20);
    const x0 = (width - areaW) / 2;
    const panel = this.add.graphics();
    drawPanel(panel, x0 - 16, top - 6, areaW + 32, areaH + 12, UI.edge, 20, UI.panel, 0.55);
    const rows = Math.ceil((last - first + 1) / cols);
    const cw = areaW / cols;
    const ch = areaH / rows;
    const pos = (i: number) => {
      const r = Math.floor(i / cols);
      const col = i % cols;
      // Snake order, with a gentle wave so it reads as a route rather than a grid.
      const cx = x0 + (r % 2 ? cols - 1 - col : col) * cw + cw / 2;
      const cy = top + r * ch + ch / 2 + Math.sin((i * Math.PI) / 2.5) * ch * 0.08;
      return { x: cx, y: cy };
    };
    const radius = Math.min(cw * 0.24, ch * 0.3);

    // Path segments.
    const path = this.add.graphics();
    const glowPath = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    const segPoints = (i: number): Phaser.Math.Vector2[] => {
      const a = pos(i);
      const b = pos(i + 1);
      const sameRow = Math.floor(i / cols) === Math.floor((i + 1) / cols);
      const ctrl = sameRow
        ? new Phaser.Math.Vector2((a.x + b.x) / 2, (a.y + b.y) / 2 - ch * 0.12)
        : new Phaser.Math.Vector2(a.x + (Math.floor(i / cols) % 2 ? -1 : 1) * cw * 0.55, (a.y + b.y) / 2);
      return new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(a.x, a.y), ctrl, new Phaser.Math.Vector2(b.x, b.y)).getPoints(24);
    };
    const pulse: Phaser.Math.Vector2[][] = [];
    for (let i = 0; i < last - first; i++) {
      const lv = first + i;
      const pts = segPoints(i);
      const walked = done(lv) && (done(lv + 1) || lv + 1 === current);
      if (walked) {
        glowPath.lineStyle(14, UI.lime, 0.18).strokePoints(pts);
        path.lineStyle(6, UI.lime, 0.95).strokePoints(pts);
      } else if (reached(lv + 1)) {
        path.lineStyle(5, UI.cyan, 0.55).strokePoints(pts);
        if (lv + 1 === current) pulse.push(pts);
      } else {
        for (let k = 0; k < pts.length; k += 3) path.fillStyle(UI.mute, 0.55).fillCircle(pts[k]!.x, pts[k]!.y, 2.2);
      }
    }
    // The leg leading to the current level pulses.
    if (pulse.length) {
      const pg = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.addCounter({
        from: 0, to: 1, duration: 1200, repeat: -1, onUpdate: (tw) => {
          const t = tw.getValue() ?? 0;
          pg.clear();
          for (const pts of pulse) {
            const k = Math.floor(t * (pts.length - 1));
            const pt = pts[k]!;
            pg.fillStyle(UI.cyan, 0.9).fillCircle(pt.x, pt.y, 6);
            pg.fillStyle(UI.cyan, 0.25).fillCircle(pt.x, pt.y, 13);
          }
        },
      });
    }

    // ---- Stops ----
    let info: Phaser.GameObjects.Text | null = null;
    const describe = (lv: number): string => {
      const li = levelInfo(lv);
      const bossName = li.boss ? BOSSES[lv / 10 - 1]?.name : null;
      const parts = [`LEVEL ${lv}`, bossName ? `BOSS: ${bossName.toUpperCase()}` : TYPE_NAMES[li.type].toUpperCase()];
      if (li.newRobot) parts.push(`NEW: ${ROBOT_NAMES[li.newRobot].toUpperCase()}`);
      if (li.introducesType) parts.push('NEW LEVEL TYPE');
      parts.push(done(lv) ? 'CLEARED' : 'OPEN');
      if (p.found.includes(lv)) parts.push('UPGRADE FOUND');
      const coop = p.coop[p.campaign].best[lv];
      if (coop) parts.push(`CO-OP BEST ${formatScore(coopScoreOf(lv, coop))}`);
      return parts.join('   ·   ');
    };
    // The strip's resting text: where you are, else this sector's first level; a locked sector says what opens it
    // instead of describing a level you can't play yet (owner: no details for locked levels).
    const resting = (): string => {
      if (current >= first && current <= last) return describe(current);
      if (reached(first)) return describe(first);
      return `SECTOR LOCKED   ·   CLEAR LEVEL ${first - 1} TO OPEN IT`;
    };
    // Stops you can't play yet (owner): the generic "not available" look, greyed out and faded as one layer.
    const lockedLayer = this.add.container(0, 0).setAlpha(LOCKED_ALPHA);
    lockedLayer.enableFilters();
    lockedLayer.filters?.internal.addColorMatrix().colorMatrix.grayscale(1);
    let here: Focusable | null = null;
    let firstOpen: Focusable | null = null;
    for (let i = 0; i <= last - first; i++) {
      const lv = first + i;
      const li = levelInfo(lv);
      const { x, y } = pos(i);
      const open = reached(lv);
      const cleared = done(lv);
      const boss = !!li.boss;
      const r = boss ? radius * 1.18 : radius;
      const accent = boss ? UI.red : li.type !== 'regular' ? toInt(THEMES[li.type as LevelType].wallAccent) : UI.cyan;
      const node = this.add.container(x, y);
      const ring = this.add.graphics();
      ring.fillStyle(0x000000, 0.45).fillCircle(3, 5, r + 4);
      ring.fillStyle(boss ? 0x3a0a18 : UI.panel2, 1).fillCircle(0, 0, r + 4);
      ring.lineStyle(lv === current ? 5 : 3, cleared ? UI.lime : accent, 1).strokeCircle(0, 0, r + 4);
      node.add(ring);
      // The picture: the level type, or the boss itself.
      const art = this.add.image(0, 0, `lt_${li.type}`).setScale((r * 2) / 96);
      node.add(art);
      if (boss && li.boss) {
        // The boss as it looks in the fight (its front view), filling the stop; the level's own picture only a dim
        // backdrop behind it.
        art.setAlpha(0.3);
        const bpx = r * 1.62;
        const bimg = this.add.image(0, r * 0.04, bossPortrait(this, li.boss, bpx));
        bimg.setScale(bpx / Math.max(bimg.width, bimg.height));
        node.add(bimg);
        // A red skull-ish crown of spikes instead of a text label.
        const crown = this.add.graphics();
        crown.fillStyle(UI.red, 1);
        for (let k = -1; k <= 1; k++) crown.fillTriangle(k * r * 0.35 - 5, -r - 2, k * r * 0.35 + 5, -r - 2, k * r * 0.35, -r - 12 - (k === 0 ? 4 : 0));
        node.add(crown);
      }
      // Number pill.
      const pill = this.add.graphics();
      const pw = compact ? 30 : 38;
      const ph = compact ? 16 : 20;
      pill.fillStyle(0x060a1c, 0.92).fillRoundedRect(-pw / 2, r - ph / 2 + 2, pw, ph, ph / 2);
      pill.lineStyle(2, accent, 0.9).strokeRoundedRect(-pw / 2, r - ph / 2 + 2, pw, ph, ph / 2);
      node.add(pill);
      node.add(text(this, 0, r + 2, `${lv}`, compact ? 12 : 15, CSS.ink, { title: true }).setOrigin(0.5));
      if (cleared) node.add(this.add.image(r * 0.78, -r * 0.78, 'icon_check').setScale(compact ? 0.3 : 0.38));
      // Hidden upgrade found: a bold gold "+" standing apart from the stop, to its right (owner).
      if (open && p.found.includes(lv)) node.add(this.add.image(r + (compact ? 14 : 20), -r * 0.35, 'icon_plus').setScale(compact ? 0.42 : 0.55));
      // You are here.
      if (lv === current) {
        // The cadet's helmet hovers beside the stop you're on.
        const helm = this.add.image(-r - (compact ? 14 : 20), -r * 0.2, 'cadet_head_front').setScale(compact ? 0.36 : 0.48);
        node.add(helm);
        this.tweens.add({ targets: helm, y: helm.y - 5, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: ring, alpha: 0.6, duration: 600, yoyo: true, repeat: -1 });
      }
      if (open) {
        const z = this.add.zone(x, y, r * 2.2, r * 2.2).setInteractive({ useHandCursor: true });
        const lift = (on: boolean) => {
          this.tweens.add({ targets: node, scale: on ? 1.1 : 1, duration: 120 });
          info?.setText(on ? describe(lv) : resting());
        };
        const play = () => {
          c.sfx('uiClick');
          this.scene.start('Play', { level: lv });
        };
        z.on('pointerover', () => lift(true));
        z.on('pointerout', () => lift(false));
        z.on('pointerup', play);
        // Keys and controllers: the same as hovering, and pressing plays it.
        const f = navItem(this, {
          id: `stop:${lv}`, rect: () => ({ x: x - r * 1.1, y: y - r * 1.1, w: r * 2.2, h: r * 2.2 }), activate: play, hover: [z],
          onFocus: (on) => lift(on), color: 0xffffff, pad: 9, round: true,
        });
        if (lv === current) here = f;
        firstOpen ??= f;
      } else {
        // Not available yet: faded and greyed with the other locked stops, no lock drawn (owner); no hover, no click.
        lockedLayer.add(node);
      }
    }

    // ---- Info strip: the hovered stop (or where you are) ----
    const iy = height - infoH / 2 - (compact ? 4 : 8);
    const ig = this.add.graphics();
    ig.fillStyle(0x060a1c, 0.8);
    chamferFill(ig, x0, iy - infoH / 2 + 4, areaW, infoH - 8, 10);
    text(this, x0 + 16, iy, SECTOR_NAMES[this.page] ?? '', compact ? 12 : 15, CSS.cyan, { title: true }).setOrigin(0, 0.5);
    info = text(this, width / 2 + (compact ? 40 : 60), iy, resting(), compact ? 12 : 16, CSS.ink).setOrigin(0.5);
    // Sector arrows.
    const arrow = (dx: number, label: string, ok: boolean) => {
      const b = button(this, dx < 0 ? 34 : width - 34, top + areaH / 2, 44, 70, label, () => this.scene.restart({ page: this.page + dx }), { navId: dx < 0 ? 'prev' : 'next' });
      b.setEnabled(ok);
    };
    arrow(-1, '◀', this.page > 0);
    arrow(1, '▶', this.page < SECTORS - 1);
    // The focus starts on the level you're on (or this sector's first open level).
    layer.initial(here ?? firstOpen);
  }
}
