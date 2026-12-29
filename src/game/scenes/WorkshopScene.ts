// Workshop: basic upgrades and the four special categories (equip one per category, upgrade each category).
// Part of the campaign (owner, 2026-12-15): opened from the Campaign menu, the level map, a result card or the pause
// menu; BACK returns there. LB/RB (or Q/E) switch tabs.
import Phaser from 'phaser';
import { isHardcore } from '../../core/hardcore';
import { BOSSES } from '../../core/levels';
import {
  BASIC, basicCost, buyBasic, buyCategory, CATEGORY_MAX, CATEGORY_NAMES, categoryCost, equip, fuseOf, loadoutOf, PER_LEVEL, shortestFuse,
  SPECIALS,
} from '../../core/progress';
import { BASIC_UPGRADES, type BasicUpgrade, CATEGORIES, type Category, LEVEL_COUNT, LONGEST_FUSE, SPECIAL_CATEGORY, SPECIAL_IDS, type SpecialId } from '../../core/types';
import { CSS, UI } from '../config';
import { type Focusable, NavLayer } from '../nav';
import { ctx } from '../services';
import { BASIC_NAMES } from '../strings';
import { button, chamferFill, chamferStroke, dimmer, drawPanel, formatGold, menuBackdrop, navItem, text } from '../ui';
import { slider } from '../widgets';

/** The power-up panels (owner, 2026-12-17: the same pictures as on the floor). */
const PANEL_PX = 128;

export class WorkshopScene extends Phaser.Scene {
  static readonly KEY = 'Workshop';
  private tab: 'basic' | 'special' = 'basic';
  private next = 1;
  /** Opened from a level's pause menu: that level, kept asleep (owner); null otherwise. */
  private live: number | null = null;
  /** Gear changed since: the kept level restarts instead of resuming (owner). */
  private dirty = false;
  /** Where BACK goes: the screen the shop was opened from. */
  private from: 'Campaign' | 'Map' = 'Map';
  /** The first card's button: where the focus starts. */
  private firstItem: Focusable | null = null;

  constructor() {
    super(WorkshopScene.KEY);
  }

  init(data: { next?: number; tab?: 'basic' | 'special'; live?: number | null; dirty?: boolean; from?: 'Campaign' | 'Map' }): void {
    this.next = data.next ?? ctx().progress.unlocked;
    this.tab = data.tab ?? this.tab;
    this.live = data.live ?? null;
    this.dirty = data.dirty ?? false;
    this.from = data.from ?? 'Map';
    this.firstItem = null;
  }

  /** Leave the shop: resume the kept level if nothing changed, otherwise drop it and go to `key`. */
  private leave(key: 'Campaign' | 'Map' | 'Play', level?: number): void {
    if (this.live !== null && !this.dirty) {
      this.scene.stop();
      this.scene.wake('Hud');
      this.scene.wake('Play');
      return;
    }
    if (this.live !== null) {
      this.scene.stop('Hud');
      this.scene.stop('Play');
    }
    this.scene.start(key, key === 'Play' ? { level } : undefined);
  }

  /**
   * Buying or changing gear while a level is kept asleep restarts it (owner): ask the first time, then not again
   * (the level is already going to restart). `no`: what to do if they'd rather not.
   */
  private guard(fn: () => void, no: () => void = () => {}): void {
    if (this.live === null || this.dirty) {
      fn();
      return;
    }
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0).setDepth(1000);
    cont.add(dimmer(this, 0.75).setInteractive());
    const pw = Math.min(520, width - 24);
    const ph = 230;
    const g = this.add.graphics();
    drawPanel(g, (width - pw) / 2, (height - ph) / 2, pw, ph, UI.gold, 20);
    cont.add(g);
    cont.add(text(this, width / 2, (height - ph) / 2 + 42, 'RESTART THE LEVEL?', 28, CSS.gold, { title: true }).setOrigin(0.5));
    cont.add(text(this, width / 2, (height - ph) / 2 + 98, `Changing your gear restarts level ${this.live}.
Your progress in it will be lost.`, 18, CSS.ink, { style: { align: 'center' } }).setOrigin(0.5));
    const by = (height + ph) / 2 - 46;
    // Its own navigation layer: Esc / B cancel, and the shop behind can't be reached until it closes.
    const stay = () => {
      cont.destroy();
      no();
    };
    const layer = NavLayer.modal(this, cont, { back: stay });
    const cancel = button(this, width / 2 - 110, by, 190, 50, 'CANCEL', stay);
    cont.add(cancel.root);
    cont.add(button(this, width / 2 + 110, by, 190, 50, 'CONTINUE', () => {
      cont.destroy();
      this.dirty = true;
      fn();
    }).root);
    layer.initial(cancel.nav);
  }

  create(): void {
    ctx().music('musicMenu');
    const rebuild = () => this.redraw();
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    this.draw();
  }

  private redraw(): void {
    this.scene.restart({ next: this.next, tab: this.tab, live: this.live, dirty: this.dirty, from: this.from });
  }

  private draw(): void {
    const c = ctx();
    const p = c.progress;
    const { width, height } = this.scale;
    const compact = this.compact();
    menuBackdrop(this);
    const layer = new NavLayer(this, {
      back: () => this.leave(this.from),
      tabs: () => {
        this.tab = this.tab === 'basic' ? 'special' : 'basic';
        c.sfx('uiClick');
        this.redraw();
      },
    });
    const titleY = compact ? 30 : 38;
    const shopTitle = text(this, width / 2, titleY, 'GEAR SHOP', compact ? 32 : 40, CSS.gold, { title: true }).setOrigin(0.5);
    // The hardcore campaign's own shop says so: its scraps and upgrades are kept apart (owner, 2026-12-19).
    if (isHardcore(p)) text(this, width / 2 - shopTitle.width / 2 - 14, titleY, 'HARDCORE', compact ? 14 : 17, CSS.red, { title: true }).setOrigin(1, 0.5);
    const lv = Math.min(LEVEL_COUNT, this.next);
    // Owner: BACK and PLAY sit right by the upgrades, not up in the corners. Desktop: a row under the cards.
    // Phone (no room below): the row right above the cards, beside the tabs.
    // The taller Specials cards leave no room below, so there they flank the tabs, as on phones.
    const row = compact || this.tab === 'special';
    const actY = compact ? 76 : row ? 130 : Math.min(height - 46, 552);
    const backX = compact ? 62 : row ? width / 2 - 330 : width / 2 - 170;
    const playX = compact ? width - 104 : row ? width / 2 + 370 : width / 2 + 90;
    // BACK and PLAY the same size and colour (owner, 2026-12-17: every menu button alike).
    const aw = compact ? 184 : row ? 230 : 250;
    const ah = compact ? 40 : row ? 46 : 54;
    const backX2 = compact ? backX + (aw - 104) / 2 : row ? backX - (aw - 150) / 2 : backX - (aw - 150) / 2;
    button(this, backX2, actY, aw, ah, 'BACK', () => this.leave(this.from), { icon: 'icon_back', iconScale: 0.5, navId: 'back' });
    const resume = this.live !== null && !this.dirty;
    button(this, playX, actY, aw, ah, resume ? `RESUME LEVEL ${lv}` : `PLAY LEVEL ${lv}`, () => this.leave('Play', lv), { navId: 'play' });
    // Gold: under the title on desktop, beside it on phones.
    const goldX = compact ? width / 2 + 120 : width / 2 - 70;
    const goldY = compact ? titleY : 84;
    this.add.image(goldX, goldY, 'icon_gold').setScale(compact ? 0.5 : 0.6);
    text(this, goldX + 24, goldY, formatGold(p.gold), compact ? 22 : 26, CSS.gold).setOrigin(0, 0.5);

    const tb = compact ? 170 : 220;
    const tabY = compact ? 76 : 130;
    const tabH = compact ? 38 : 44;
    const tabX = compact ? width / 2 - 10 : width / 2;
    button(this, tabX - tb / 2 - 6, tabY, tb, tabH, 'UPGRADES', () => {
      this.tab = 'basic';
      this.redraw();
    }, { muted: this.tab !== 'basic', navId: 'tab:basic' });
    button(this, tabX + tb / 2 + 6, tabY, tb, tabH, 'SPECIALS', () => {
      this.tab = 'special';
      this.redraw();
    }, { muted: this.tab !== 'special', navId: 'tab:special' });
    const top = compact ? 104 : 170;
    if (this.tab === 'basic') this.drawBasic(top);
    else this.drawSpecials(top);
    layer.initial(this.firstItem);
  }

  /** Phone landscape and other short screens get a tighter layout. */
  private compact(): boolean {
    return this.scale.height < 560;
  }

  private drawBasic(top: number): void {
    const c = ctx();
    const p = c.progress;
    const { width, height } = this.scale;
    const load = loadoutOf(p);
    const n = BASIC_UPGRADES.length;
    const cw = Math.min(210, (width - 60) / n - 12);
    const compact = this.compact();
    const chh = Math.min(330, height - top - (compact ? 12 : 30));
    // Vertical positions inside a card: icon, name, level, value, pips.
    const Y = compact ? [36, 74, 96, 124, 146] : [52, 106, 132, 163, 187];
    const total = n * cw + (n - 1) * 14;
    const x0 = (width - total) / 2;
    const value: Record<BasicUpgrade, (lvl: number) => string> = {
      damage: (l) => `${20 + PER_LEVEL.damage * l}`,
      hp: (l) => `${100 + PER_LEVEL.hp * l}`,
      range: (l) => `${3 + l}`,
      speed: (l) => `${(3 + PER_LEVEL.speed * l).toFixed(1)}`,
      bombs: (l) => `${1 + l}`,
      fuse: (l) => `${(shortestFuse(l) / 10).toFixed(1)} s`,
    };
    void load;
    // Six cards on a small phone: what is too wide for its card is drawn smaller.
    const fit = (t: Phaser.GameObjects.Text) => t.setScale(Math.min(1, (cw - 14) / t.width));
    BASIC_UPGRADES.forEach((id, i) => {
      const x = x0 + i * (cw + 14);
      const g = this.add.graphics();
      drawPanel(g, x, top, cw, chh, UI.edge, 16);
      const lvl = p.basic[id];
      const max = BASIC[id].max;
      this.add.image(x + cw / 2, top + Y[0]!, `pw_${id}`).setScale((compact ? 58 : 84) / PANEL_PX);
      fit(text(this, x + cw / 2, top + Y[1]!, BASIC_NAMES[id].toUpperCase(), compact ? 16 : 18, CSS.ink, { title: true }).setOrigin(0.5));
      text(this, x + cw / 2, top + Y[2]!, `Level ${lvl} / ${max}`, compact ? 14 : 16, CSS.dim).setOrigin(0.5);
      const cur = value[id](lvl);
      const nxt = lvl < max ? value[id](lvl + 1) : null;
      fit(text(this, x + cw / 2, top + Y[3]!, nxt ? `${cur}  →  ${nxt}` : `${cur}  (MAX)`, compact ? 20 : 24, nxt ? CSS.lime : CSS.gold).setOrigin(0.5));
      // Pips.
      const pg = this.add.graphics();
      const pips = Math.min(max, 10);
      const filled = Math.round((lvl / max) * pips);
      const pw = (cw - 40) / pips;
      for (let k = 0; k < pips; k++) {
        pg.fillStyle(k < filled ? UI.gold : 0x22305a, 1);
        pg.fillRoundedRect(x + 20 + k * pw + 1, top + Y[4]!, pw - 3, 8, 3);
      }
      if (id === 'fuse' && lvl > 0) this.drawFuse(x, top + Y[4]! + 13, cw, compact);
      const cost = basicCost(id, lvl);
      const can = cost !== null && p.gold >= cost;
      const b = button(this, x + cw / 2, top + chh - (compact ? 32 : 44), cw - 30, compact ? 44 : 52, cost === null ? 'MAXED' : `${formatGold(cost)}`, () => {
        if (!can) {
          c.sfx('uiError');
          return;
        }
        this.guard(() => {
          if (buyBasic(p, id)) {
            c.sfx('uiBuy');
            c.commit();
            this.redraw();
          } else c.sfx('uiError');
        });
      }, { muted: !can, icon: cost === null ? undefined : 'icon_gold', iconScale: 0.55, sound: false, navId: `buy:${id}` });
      b.setEnabled(cost !== null);
      if (cost !== null && !can) b.label.setColor(CSS.red);
      if (cost !== null) this.firstItem ??= b.nav;
    });
  }

  /** The fuse your bombs have (owner, 2026-12-29): a slider from the shortest the upgrades allow to the usual one. */
  private drawFuse(x: number, y: number, cw: number, compact: boolean): void {
    const c = ctx();
    const p = c.progress;
    const least = shortestFuse(p.basic.fuse);
    const span = LONGEST_FUSE - least;
    const say = (tenths: number) => `Your bombs: ${(tenths / 10).toFixed(1)} s`;
    let want = fuseOf(p);
    const cap = text(this, x + cw / 2, y + 8, say(want), compact ? 12 : 14, CSS.cyan).setOrigin(0.5);
    slider(this, x + 10, y + 18, cw - 20, compact ? 26 : 30, 'FUSE', (want - least) / span, (v) => {
      want = least + Math.round(v * span);
      cap.setText(say(want));
    }, {
      id: 'fuse', bare: true, step: 1 / span,
      onRelease: () => {
        if (want === fuseOf(p)) return;
        this.guard(() => {
          p.fuse = want;
          c.commit();
        }, () => this.redraw());
      },
    });
  }

  private drawSpecials(top: number): void {
    const c = ctx();
    const p = c.progress;
    const { width, height } = this.scale;
    const n = CATEGORIES.length;
    const cw = Math.min(260, (width - 50) / n - 12);
    const compact = this.compact();
    const chh = height - top - (compact ? 12 : 20);
    const total = n * cw + (n - 1) * 12;
    const x0 = (width - total) / 2;
    const unlockLevel = (s: SpecialId) => (BOSSES.findIndex((b) => b.reward === s) + 1) * 10;
    CATEGORIES.forEach((cat: Category, i) => {
      const x = x0 + i * (cw + 12);
      const g = this.add.graphics();
      drawPanel(g, x, top, cw, chh, UI.edge, 16);
      this.add.image(x + 30, top + 30, `icon_cat_${cat}`).setScale(0.6);
      text(this, x + 56, top + 18, CATEGORY_NAMES[cat].toUpperCase(), 18, CSS.ink, { title: true });
      const cl = p.cat[cat];
      text(this, x + 56, top + 42, `Category level ${cl} / ${CATEGORY_MAX}`, 13, CSS.dim);
      // In the order the bosses give them (owner: Piercing Flame comes before Golden Flame).
      const order = (s: SpecialId) => {
        const k = BOSSES.findIndex((bs) => bs.reward === s);
        return k < 0 ? 99 : k;
      };
      const items = SPECIAL_IDS.filter((s) => SPECIAL_CATEGORY[s] === cat).sort((a, b) => order(a) - order(b));
      const onTap = (s: SpecialId, eq: boolean) => this.guard(() => {
        equip(p, eq ? null : s, cat);
        c.sfx('uiClick');
        c.commit();
        this.redraw();
      });
      const cost = categoryCost(cl);
      const can = cost !== null && p.gold >= cost;
      const upgrade = () => {
        if (!can) {
          c.sfx('uiError');
          return;
        }
        this.guard(() => {
          if (buyCategory(p, cat)) {
            c.sfx('uiBuy');
            c.commit();
            this.redraw();
          } else c.sfx('uiError');
        });
      };
      const sel = p.equipped[cat];
      const anyOwned = items.some((s) => p.owned.includes(s));

      if (compact) {
        // Items as a row of icon tiles; the equipped item's name and effect below.
        const gap = 8;
        const ts = Math.min(58, (cw - 20 - gap * (items.length - 1)) / items.length);
        const rowX = x + (cw - (items.length * ts + (items.length - 1) * gap)) / 2;
        const ty = top + 62;
        items.forEach((s, k) => {
          const tx = rowX + k * (ts + gap);
          const owned = p.owned.includes(s);
          const eq = sel === s;
          const ig = this.add.graphics();
          ig.fillStyle(eq ? 0x2a1a50 : 0x0f1730, 1);
          chamferFill(ig, tx, ty, ts, ts, 8);
          ig.lineStyle(eq ? 3 : 1.5, eq ? UI.magenta : owned ? UI.edge : 0x1c264a, 1);
          chamferStroke(ig, tx, ty, ts, ts, 8);
          const icon = this.add.image(tx + ts / 2, ty + ts / 2 - (owned ? 0 : 5), `pw_${s}`).setScale((ts * 0.8) / PANEL_PX);
          if (!owned) {
            icon.setTint(0x333a55);
            text(this, tx + ts / 2, ty + ts - 9, `LV ${unlockLevel(s)}`, 11, CSS.mute).setOrigin(0.5);
          } else {
            const z = this.add.zone(tx + ts / 2, ty + ts / 2, ts, ts).setInteractive({ useHandCursor: true }).on('pointerup', () => onTap(s, eq));
            const f = navItem(this, { id: `sp:${s}`, rect: () => ({ x: tx, y: ty, w: ts, h: ts }), activate: () => onTap(s, eq), hover: [z], color: UI.magenta, pad: 3 });
            this.firstItem ??= f;
          }
        });
        const ny = ty + ts + 8;
        const name = sel ? SPECIALS[sel].name : anyOwned ? 'Select an item to equip it.' : 'Defeat bosses to unlock specials.';
        text(this, x + 12, ny, name, sel ? 15 : 13, sel ? CSS.magenta : CSS.dim, { style: { wordWrap: { width: cw - 24 } } });
        if (sel) text(this, x + 12, ny + 20, SPECIALS[sel].describe(cl), 12, CSS.dim, { style: { wordWrap: { width: cw - 24 } } });
        const b = button(this, x + cw / 2, top + chh - 30, cw - 20, 42, cost === null ? 'MAXED' : `UPGRADE ${formatGold(cost)}`, upgrade,
          { muted: !can, sound: false, size: 15, navId: `cat:${cat}` });
        b.setEnabled(cost !== null);
        if (cost !== null && !can) b.label.setColor(CSS.red);
        return;
      }

      const ih = Math.min(56, (chh - 260) / items.length);
      items.forEach((s, k) => {
        const y = top + 70 + k * (ih + 8);
        const owned = p.owned.includes(s);
        const eq = p.equipped[cat] === s;
        const ig = this.add.graphics();
        ig.fillStyle(eq ? 0x2a1a50 : 0x0f1730, 1);
        chamferFill(ig, x + 10, y, cw - 20, ih, 8);
        ig.lineStyle(eq ? 3 : 1.5, eq ? UI.magenta : owned ? UI.edge : 0x1c264a, 1);
        chamferStroke(ig, x + 10, y, cw - 20, ih, 8);
        const icon = this.add.image(x + 10 + ih / 2 + 2, y + ih / 2, `pw_${s}`).setScale((ih * 0.84) / PANEL_PX);
        if (!owned) icon.setTint(0x333a55);
        text(this, x + ih + 18, y + ih / 2 - 10, SPECIALS[s].name, 16, owned ? CSS.ink : CSS.mute).setOrigin(0, 0.5);
        text(this, x + ih + 18, y + ih / 2 + 10, owned ? (eq ? 'EQUIPPED' : SPECIALS[s].short) : `Boss level ${unlockLevel(s)}`, 12, eq ? CSS.magenta : CSS.dim).setOrigin(0, 0.5);
        if (owned) {
          const z = this.add.zone(x + cw / 2, y + ih / 2, cw - 20, ih).setInteractive({ useHandCursor: true }).on('pointerup', () => onTap(s, eq));
          const f = navItem(this, { id: `sp:${s}`, rect: () => ({ x: x + 10, y, w: cw - 20, h: ih }), activate: () => onTap(s, eq), hover: [z], color: UI.magenta, pad: 3 });
          this.firstItem ??= f;
        }
      });
      // Description of the equipped item at this category level.
      const dy = top + 70 + items.length * (ih + 8) + 6;
      const desc = sel ? SPECIALS[sel].describe(cl) : anyOwned ? 'Select an item to equip it.' : 'Defeat bosses to unlock specials.';
      text(this, x + 14, dy, desc, 14, CSS.dim, { style: { wordWrap: { width: cw - 28 } } });
      if (sel && cl < CATEGORY_MAX) {
        text(this, x + 14, dy + 74, `Next: ${SPECIALS[sel].describe(cl + 1)}`, 13, CSS.lime, { style: { wordWrap: { width: cw - 28 } } });
      }
      const b = button(this, x + cw / 2, top + chh - 40, cw - 24, 50, cost === null ? 'MAXED' : `UPGRADE ${formatGold(cost)}`, upgrade,
        { muted: !can, sound: false, size: 17, navId: `cat:${cat}` });
      b.setEnabled(cost !== null);
      if (cost !== null && !can) b.label.setColor(CSS.red);
    });
  }
}
