// Cosmetics (owner, 2026-12-17; first the Skin Shop, then the Boutique): looks for your cadet, sold for scraps at
// prices meant to be out of reach. Three tabs: the cadet's suit colour, its flames and its bombs; LB/RB (Q/E) switch.
// A look you own is worn by choosing it; one you don't is bought after a confirmation (and worn at once). The flame
// and bomb tabs also choose whether the Golden Flame special still turns them gold (owner: no by default, your colour
// comes first).
import Phaser from 'phaser';
import {
  buySkin, ownsSkin, type SkinCategory, type SkinItem, skinsOf, wearSkin, wornSkin, type BombSkin, type FlameSkin,
} from '../../core/skins';
import { cosmeticScraps, cosmeticSplit, walletOf } from '../../core/hardcore';
import { CADET_COLORS, cadetPrefix, PLAYER_TINTS } from '../art/cadet';
import { FLAME_GLOW } from '../art/fx';
import { CSS, UI } from '../config';
import { type Focusable, NavLayer } from '../nav';
import { ctx } from '../services';
import { button, dimmer, drawPanel, formatGold, menuBackdrop, navItem, text } from '../ui';
import * as V from '../vignettes';
import { selector } from '../widgets';

type Ctr = Phaser.GameObjects.Container;

const TABS: readonly { cat: SkinCategory; label: string }[] = [
  { cat: 'cadet', label: 'CADET' },
  { cat: 'flame', label: 'FLAMES' },
  { cat: 'bomb', label: 'BOMBS' },
];

/** An item's own colour, for its card's glow and the purchase card. */
function itemColor(it: SkinItem): number {
  if (it.cat === 'cadet') return PLAYER_TINTS[it.value as number] ?? UI.cyan;
  if (it.cat === 'flame') return FLAME_GLOW[it.value as FlameSkin];
  return ({ black: 0x5d6a9a, blue: 0x3a7cf4, red: 0xe03a4c, orange: 0xff8a3a, white: 0xf2f5fb } as Record<BombSkin, number>)[it.value as BombSkin];
}

/** The texture of a bomb in a colour from Cosmetics. */
const bombKey = (b: BombSkin) => (b === 'black' ? 'bomb_normal' : `bomb_normal_${b}`);

export class CosmeticsScene extends Phaser.Scene {
  static readonly KEY = 'Cosmetics';
  private tab: SkinCategory = 'cadet';
  /** The card to come back to after the screen is rebuilt. */
  private focusId: string | null = null;
  private firstItem: Focusable | null = null;
  private note: Phaser.GameObjects.Text | null = null;

  constructor() {
    super(CosmeticsScene.KEY);
  }

  init(data: { tab?: SkinCategory; focus?: string | null }): void {
    this.tab = data.tab ?? this.tab;
    this.focusId = data.focus ?? null;
    this.firstItem = null;
  }

  create(): void {
    ctx().music('musicMenu');
    const rebuild = () => this.redraw();
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    this.draw();
  }

  private redraw(focus: string | null = null): void {
    this.scene.restart({ tab: this.tab, focus });
  }

  private compact(): boolean {
    return this.scale.height < 560;
  }

  private draw(): void {
    const c = ctx();
    const p = c.progress;
    const { width, height } = this.scale;
    const compact = this.compact();
    menuBackdrop(this);
    const layer = new NavLayer(this, {
      back: () => this.scene.start('Title'),
      tabs: (dir) => {
        const i = TABS.findIndex((t) => t.cat === this.tab);
        this.tab = TABS[(i + dir + TABS.length) % TABS.length]!.cat;
        c.sfx('uiClick');
        this.redraw();
      },
    });
    const titleY = compact ? 28 : 40;
    text(this, width / 2, titleY, 'COSMETICS', compact ? 32 : 42, CSS.gold, { title: true }).setOrigin(0.5);
    if (!compact) text(this, width / 2, 80, 'Looks for your cadet, paid in scraps. They change nothing in play.', 15, CSS.dim).setOrigin(0.5);
    // Your scraps, top right: every scrap the save has (owner, 2026-12-19: both campaigns' and the hardcore deposits,
    // summed), and under it where they are.
    const gx = width - (compact ? 24 : 36);
    const gt = text(this, gx, titleY, formatGold(cosmeticScraps(p)), compact ? 22 : 26, CSS.gold).setOrigin(1, 0.5);
    this.add.image(gx - gt.width - 20, titleY, 'icon_gold').setScale(compact ? 0.5 : 0.6);
    const w = walletOf(p);
    // Short screens: shorter names, clear of the tabs.
    const parts = [`${compact ? 'SOFT' : 'SOFTCORE'} ${formatGold(w.soft)}`, `${compact ? 'HARD' : 'HARDCORE'} ${formatGold(w.hard)}`];
    if (w.vault > 0) parts.unshift(`${compact ? 'FALLEN' : 'FALLEN RUNS'} ${formatGold(w.vault)}`);
    text(this, gx, titleY + (compact ? 20 : 30), parts.join(compact ? ' · ' : '  ·  '), compact ? 11 : 13, CSS.dim).setOrigin(1, 0.5);

    // Tabs.
    const tabY = compact ? 70 : 122;
    const tw = compact ? 150 : 180;
    const tabH = compact ? 36 : 44;
    TABS.forEach((t, i) => {
      button(this, width / 2 + (i - 1) * (tw + 10), tabY, tw, tabH, t.label, () => {
        if (this.tab === t.cat) return;
        this.tab = t.cat;
        this.redraw();
      }, { muted: this.tab !== t.cat, size: compact ? 15 : 17, navId: `tab:${t.cat}` });
    });
    text(this, width / 2 + 1.5 * (tw + 10) + 14, tabY, 'LB / RB', 12, CSS.mute).setOrigin(0, 0.5);

    // The bottom row: BACK, and on the flame and bomb tabs the Golden Flame switch.
    const rowY = height - (compact ? 30 : 46);
    const bw = compact ? 170 : 220;
    const bh = compact ? 40 : 50;
    button(this, (compact ? 20 : 40) + bw / 2, rowY, bw, bh, 'BACK', () => this.scene.start('Title'), { icon: 'icon_back', iconScale: 0.5, navId: 'back' });
    if (this.tab !== 'cadet') this.goldSwitch(rowY, bh);
    this.note = text(this, width / 2, rowY - bh / 2 - (compact ? 14 : 20), '', compact ? 14 : 16, CSS.red).setOrigin(0.5).setAlpha(0);

    const top = tabY + tabH / 2 + (compact ? 10 : 22);
    const bottom = rowY - bh / 2 - (compact ? 26 : 40);
    this.cards(top, bottom);
    layer.initial(this.firstItem);
  }

  /** The cards of the open tab, every look of its kind, the free one first and then cheapest to dearest. */
  private cards(top: number, bottom: number): void {
    const { width } = this.scale;
    const items = skinsOf(this.tab);
    const cols = this.tab === 'cadet' ? 4 : items.length;
    const rows = Math.ceil(items.length / cols);
    const gap = this.compact() ? 10 : 18;
    const cw = Math.min(this.tab === 'cadet' ? 236 : 214, (width - 40 - gap * (cols - 1)) / cols);
    const ch = Math.min(this.tab === 'cadet' ? 250 : 330, (bottom - top - gap * (rows - 1)) / rows);
    const x0 = (width - (cols * cw + (cols - 1) * gap)) / 2;
    const y0 = top + Math.max(0, (bottom - top - (rows * ch + (rows - 1) * gap)) / 2);
    items.forEach((it, k) => {
      const x = x0 + (k % cols) * (cw + gap);
      const y = y0 + Math.floor(k / cols) * (ch + gap);
      this.card(it, x, y, cw, ch);
    });
  }

  private card(it: SkinItem, x: number, y: number, w: number, h: number): void {
    const c = ctx();
    const p = c.progress;
    const owned = ownsSkin(p, it.id);
    const worn = wornSkin(p, it.cat).id === it.id;
    const can = owned || cosmeticScraps(p) >= it.price;
    const small = h < 200;
    const g = this.add.graphics();
    drawPanel(g, x, y, w, h, worn ? UI.lime : UI.edge, 16, UI.panel, 0.94);
    if (worn) {
      g.lineStyle(3, UI.lime, 1);
      g.strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 14);
    }
    // The look itself, alive, with its colour glowing behind it.
    const cont: Ctr = this.add.container(0, 0);
    const ph = h - (small ? 58 : 78);
    const cx = x + w / 2;
    const cy = y + 10 + ph / 2;
    const glow = this.add.image(cx, cy, 'puff').setTint(itemColor(it)).setAlpha(0.22).setScale(Math.min(w, ph) / 64 * 1.1);
    cont.add(glow);
    if (it.cat === 'cadet') V.cadet(this, cont, cx, y + 10 + ph * 0.92, ph * 1.02, { dir: 2, prefix: cadetPrefix(it.value as number), phase: (it.value as number) * 0.6 });
    else if (it.cat === 'flame') V.blast(this, cont, cx, cy, Math.min(w - 20, ph - 10), it.value as FlameSkin);
    else V.bomb(this, cont, cx, cy + ph * 0.05, Math.min(w, ph) * 0.52, bombKey(it.value as BombSkin));
    // Its name, and what choosing it does.
    const ny = y + h - (small ? 44 : 58);
    const plate = it.cat === 'cadet' ? CADET_COLORS[it.value as number]!.plate : null;
    const nameCss = plate ? `rgb(${plate[0]},${plate[1]},${plate[2]})` : CSS.ink;
    text(this, cx, ny, it.name, small ? 16 : 20, nameCss, { title: true }).setOrigin(0.5);
    const sy = y + h - (small ? 20 : 26);
    if (worn) text(this, cx, sy, 'WEARING', small ? 13 : 15, CSS.lime, { title: true }).setOrigin(0.5);
    else if (owned) text(this, cx, sy, 'OWNED  ·  WEAR IT', small ? 12 : 14, CSS.cyan).setOrigin(0.5);
    else {
      const price = text(this, cx + 12, sy, formatGold(it.price), small ? 16 : 19, can ? CSS.gold : CSS.red).setOrigin(0.5);
      this.add.image(price.x - price.width / 2 - 14, sy, 'icon_gold').setScale(small ? 0.36 : 0.42);
    }
    const choose = () => this.choose(it);
    const z = this.add.zone(cx, y + h / 2, w, h).setInteractive({ useHandCursor: true }).on('pointerup', choose);
    const f = navItem(this, { id: `skin:${it.id}`, rect: () => ({ x, y, w, h }), activate: choose, hover: [z], color: worn ? UI.lime : UI.cyan, pad: 4 });
    // Focus comes back to the card last chosen, else the one worn.
    if (this.focusId ? this.focusId === it.id : worn) this.firstItem = f;
  }

  private choose(it: SkinItem): void {
    const c = ctx();
    const p = c.progress;
    if (wornSkin(p, it.cat).id === it.id) return;
    if (ownsSkin(p, it.id)) {
      wearSkin(p, it.id);
      c.sfx('uiClick');
      c.commit();
      this.redraw(it.id);
      return;
    }
    if (cosmeticScraps(p) < it.price) {
      c.sfx('uiError');
      this.flash(`NOT ENOUGH SCRAPS: ${formatGold(it.price)} NEEDED, YOU HAVE ${formatGold(cosmeticScraps(p))}`);
      return;
    }
    this.confirm(it);
  }

  /** A line over the BACK row for a moment. */
  private flash(s: string): void {
    const n = this.note;
    if (!n) return;
    this.tweens.killTweensOf(n);
    n.setText(s).setAlpha(1);
    this.tweens.add({ targets: n, alpha: 0, delay: 1800, duration: 500 });
  }

  /** Buying something costs a lot: a card to say yes on first. */
  private confirm(it: SkinItem): void {
    const c = ctx();
    const p = c.progress;
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0).setDepth(1000);
    cont.add(dimmer(this, 0.78).setInteractive());
    const pw = Math.min(560, width - 24);
    const ph = Math.min(390, height - 24);
    const px = (width - pw) / 2;
    const py = (height - ph) / 2;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, UI.gold, 20);
    cont.add(g);
    const kind = it.cat === 'cadet' ? 'SUIT' : it.cat === 'flame' ? 'FLAMES' : 'BOMBS';
    cont.add(text(this, width / 2, py + 40, `BUY ${it.name} ${kind}?`, 26, CSS.gold, { title: true }).setOrigin(0.5));
    // The look again, large.
    const art: Ctr = this.add.container(0, 0);
    cont.add(art);
    const ay = py + ph * 0.42;
    const glow = this.add.image(width / 2, ay, 'puff').setTint(itemColor(it)).setAlpha(0.25).setScale(2.6);
    art.add(glow);
    if (it.cat === 'cadet') V.cadet(this, art, width / 2, ay + ph * 0.2, ph * 0.52, { dir: 2, prefix: cadetPrefix(it.value as number) });
    else if (it.cat === 'flame') V.blast(this, art, width / 2, ay, ph * 0.46, it.value as FlameSkin);
    else V.bomb(this, art, width / 2, ay, ph * 0.3, bombKey(it.value as BombSkin));
    const priceY = py + ph - 140;
    const price = text(this, width / 2 + 14, priceY, `${it.price.toLocaleString('en-US')} SCRAPS`, 22, CSS.gold, { title: true }).setOrigin(0.5);
    cont.add(price);
    cont.add(this.add.image(price.x - price.width / 2 - 18, priceY, 'icon_gold').setScale(0.5));
    const have = cosmeticScraps(p);
    cont.add(text(this, width / 2, priceY + 30, `You have ${have.toLocaleString('en-US')}; ${(have - it.price).toLocaleString('en-US')} left after.`, 15, CSS.dim).setOrigin(0.5));
    // Where it comes from (choice): fallen hardcore runs' scraps first, then softcore's, hardcore's last.
    const take = cosmeticSplit(p, it.price);
    if (take) {
      const from = [[take.vault, 'fallen runs'], [take.soft, 'softcore'], [take.hard, 'hardcore']] as const;
      const said = from.filter(([n]) => n > 0).map(([n, what]) => `${n.toLocaleString('en-US')} ${what}`);
      cont.add(text(this, width / 2, priceY + 52, `Paid from: ${said.join(' + ')}`, 14, CSS.mute).setOrigin(0.5));
    }
    const by = py + ph - 40;
    const layer = NavLayer.modal(this, cont, { back: () => cont.destroy() });
    const cancel = button(this, width / 2 - 110, by, 190, 50, 'CANCEL', () => cont.destroy(), { navId: 'cancel' });
    cont.add(cancel.root);
    cont.add(button(this, width / 2 + 110, by, 190, 50, 'BUY', () => {
      cont.destroy();
      if (buySkin(p, it.id)) {
        c.sfx('uiBuy');
        c.commit();
        this.redraw(it.id);
      } else c.sfx('uiError');
    }, { sound: false, navId: 'buy' }).root);
    layer.initial(cancel.nav);
  }

  /** Golden Flame over your colour or not (owner: not by default, your colour comes first), for this tab's kind. */
  private goldSwitch(y: number, h: number): void {
    const c = ctx();
    const s = c.progress.skins;
    const { width } = this.scale;
    const compact = this.compact();
    const flame = this.tab === 'flame';
    const w = Math.min(compact ? 360 : 470, width - (compact ? 230 : 320));
    const x = width - (compact ? 20 : 40) - w;
    const on = flame ? s.goldOverFlame : s.goldOverBomb;
    selector(this, x, y - h / 2, w, h, compact ? 'GOLDEN FLAME WINS' : 'GOLDEN FLAME OVER MY COLOUR', ['ON', 'OFF'], on ? 0 : 1, (i) => {
      if (flame) s.goldOverFlame = i === 0;
      else s.goldOverBomb = i === 0;
      c.commit();
    }, { id: `gold:${this.tab}`, valueW: compact ? 90 : 110, size: compact ? 14 : 16, accent: UI.gold });
    if (!compact) {
      const what = flame ? 'flames' : 'bombs';
      text(this, x + w / 2, y - h / 2 - 14, `With the Golden Flame special your ${what} turn gold (ON) or keep your colour (OFF).`, 13, CSS.mute).setOrigin(0.5);
    }
  }
}
