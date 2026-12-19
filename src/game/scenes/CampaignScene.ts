// Campaign (owner, 2026-12-15): single player (continue, level map), co-op, and the Gear Shop, which only the
// campaign uses. Two campaigns (owner, 2026-12-19), a tab each: SOFTCORE, the usual one, and HARDCORE, where one death
// starts it all over (core/hardcore.ts). Everything on the screen is the picked campaign's.
import Phaser from 'phaser';
import { HARDCORE_SCRAPS, hardcoreBest, isHardcore, switchCampaign } from '../../core/hardcore';
import { BOSSES, levelInfo } from '../../core/levels';
import { LEVEL_COUNT } from '../../core/types';
import { CSS, UI } from '../config';
import { type Focusable, NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { TYPE_NAMES } from '../strings';
import { button, dimmer, drawPanel, formatGold, menuBackdrop, text } from '../ui';
import { bossPortrait } from '../view/bossPortrait';
import * as V from '../vignettes';

type Kind = 'soft' | 'hard';
const TABS: readonly { kind: Kind; label: string }[] = [
  { kind: 'soft', label: 'SOFTCORE' },
  { kind: 'hard', label: 'HARDCORE' },
];
/** What each campaign means, under the tabs. */
const RULES: Readonly<Record<Kind, string>> = {
  soft: 'The usual campaign: a death costs the level\'s scraps and 5% of your savings. Upgrades are kept.',
  hard: `One death and the whole campaign starts over. +${Math.round((HARDCORE_SCRAPS - 1) * 100)}% scraps; when a run falls, every scrap it collected goes to Cosmetics.`,
};

export class CampaignScene extends Phaser.Scene {
  static readonly KEY = 'Campaign';
  /** The tab to focus after a rebuild (a campaign was just picked). */
  private focusTab: Kind | null = null;
  private note: Phaser.GameObjects.Text | null = null;
  private rule: Phaser.GameObjects.Text | null = null;

  constructor() {
    super(CampaignScene.KEY);
  }

  init(data: { tab?: Kind }): void {
    this.focusTab = data.tab ?? null;
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    // Back at the campaign screen, a same-screen co-op session is over (it went on through levels, map and shop).
    c.party = null;
    const rebuild = () => this.scene.restart();
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const back = () => this.scene.start('Menu', { menu: 'play' });
    const p = c.progress;
    const hard = isHardcore(p);
    const layer = new NavLayer(this, { back, tabs: () => this.pick(hard ? 'soft' : 'hard') });
    const head = header(this, 'CAMPAIGN', back);
    const { width, height } = this.scale;
    const next = Math.min(p.unlocked, LEVEL_COUNT);
    const li = levelInfo(next);

    // ---- Softcore / hardcore ----
    const compact = height < 560;
    const tabY = head + (compact ? 18 : 30);
    const tw = compact ? 170 : 200;
    const tabH = compact ? 36 : 44;
    let tabFocus: Focusable | null = null;
    TABS.forEach((t, i) => {
      const b = button(this, width / 2 + (i - 0.5) * (tw + 10), tabY, tw, tabH, t.label, () => this.pick(t.kind), {
        muted: p.campaign !== t.kind, size: compact ? 15 : 17, navId: `tab:${t.kind}`,
      });
      if (this.focusTab === t.kind) tabFocus = b.nav;
    });
    text(this, width / 2 + tw + 24, tabY, 'LB / RB', 12, CSS.mute).setOrigin(0, 0.5);
    const ruleY = tabY + tabH / 2 + (compact ? 14 : 20);
    this.rule = text(this, width / 2, ruleY, RULES[p.campaign], compact ? 13 : 15, hard ? CSS.red : CSS.dim).setOrigin(0.5);
    this.note = text(this, width / 2, ruleY, '', compact ? 13 : 15, CSS.red, { title: true }).setOrigin(0.5).setAlpha(0);
    const top = ruleY + (compact ? 4 : 10);

    // Three panels: single player (wide), co-op, Gear Shop.
    const gap = 22;
    const avail = Math.min(1180, width - 80);
    const wMain = avail * 0.44;
    const wSide = (avail - wMain - gap * 2) / 2;
    const ph = Math.min(440, height - top - 30);
    const py = top + Math.max(10, (height - top - ph) / 2 - 16);
    const x0 = (width - avail) / 2;
    const panel = (x: number, w: number, title: string, accent: number) => {
      const g = this.add.graphics();
      drawPanel(g, x, py, w, ph, accent, 20);
      text(this, x + w / 2, py + 28, title, 20, CSS.ink, { title: true }).setOrigin(0.5);
    };

    // ---- Single player ----
    panel(x0, wMain, hard ? 'SINGLE PLAYER · HARDCORE' : 'SINGLE PLAYER', hard ? UI.red : UI.lime);
    // Short screens: a smaller picture, so the tabs above leave the text room over the buttons.
    const artS = Math.min(150, ph * (compact ? 0.28 : 0.34));
    const ax = x0 + wMain / 2;
    const ay = py + 60 + artS / 2;
    const art = this.add.image(ax, ay, `lt_${li.type}`).setScale(artS / 96);
    void art;
    if (li.boss) {
      const bpx = artS * 0.9;
      const b = this.add.image(ax, ay + artS * 0.04, bossPortrait(this, li.boss, bpx));
      b.setScale(bpx / Math.max(b.width, b.height));
    }
    const bossName = li.boss ? BOSSES[next / 10 - 1]?.name : null;
    text(this, ax, ay + artS / 2 + 20, `LEVEL ${next}  ·  ${bossName ? `BOSS: ${bossName.toUpperCase()}` : TYPE_NAMES[li.type].toUpperCase()}`, 18, CSS.ink).setOrigin(0.5);
    text(this, ax, ay + artS / 2 + 46, `${p.cleared.length}/${LEVEL_COUNT} levels cleared   ·   ${p.owned.length}/12 specials`, 15, CSS.dim).setOrigin(0.5);
    // Every button on the screen the same size and colour (owner, 2026-12-17).
    const bw = Math.min(300, wMain - 60, wSide - 44);
    const bh = 54;
    const by = py + ph - 116;
    if (hard) {
      // The hardcore records (choice), when there is room above the buttons.
      const sy = ay + artS / 2 + 68;
      const best = hardcoreBest(p);
      if (by - bh / 2 - sy > 10 && (p.hcFalls > 0 || best > 0)) text(this, ax, sy, `BEST RUN: ${best} LEVEL${best === 1 ? '' : 'S'}   ·   RUNS LOST: ${p.hcFalls}`, 14, CSS.red, { title: true }).setOrigin(0.5);
    }
    const started = p.cleared.length > 0;
    const startLabel = started ? `CONTINUE · LEVEL ${next}` : hard ? 'START HARDCORE' : 'START CAMPAIGN';
    // A hardcore campaign not started yet says what it means first.
    const cont = button(this, ax, by, bw, bh, startLabel, () => (hard && !started ? this.confirmHardcore() : this.scene.start('Play', { level: next })), { navId: 'continue' });
    button(this, ax, by + 66, bw, bh, 'LEVEL MAP', () => this.scene.start('Map'), { navId: 'map' });

    // ---- Co-op ----
    const cx = x0 + wMain + gap;
    panel(cx, wSide, 'CO-OP', UI.cyan);
    const vy = py + 60 + artS;
    const vc = this.add.container(0, 0);
    V.cadet(this, vc, cx + wSide / 2 - 34, vy, artS * 0.82, { dir: 1 });
    V.cadet(this, vc, cx + wSide / 2 + 34, vy, artS * 0.82, { dir: 3, phase: 0.8 });
    const coopText = hard ? 'Up to 4 cadets, hardcore\ntoo: if every cadet goes\ndown, the run is over.' : 'Up to 4 cadets, online or\non this PC. Everyone brings\ntheir own upgrades.';
    text(this, cx + wSide / 2, vy + 22, coopText, 15, hard ? CSS.red : CSS.dim, { style: { align: 'center' } }).setOrigin(0.5, 0);
    button(this, cx + wSide / 2, by + 33, bw, bh, 'PLAY CO-OP', () => this.scene.start('Menu', { menu: 'coop' }), { navId: 'coop' });

    // ---- Gear Shop ----
    const gx = cx + wSide + gap;
    panel(gx, wSide, 'GEAR SHOP', UI.gold);
    const gold = this.add.image(gx + wSide / 2, py + 60 + artS * 0.42, 'icon_gold').setScale(Math.min(1.5, artS / 80));
    this.tweens.add({ targets: gold, y: gold.y - 6, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    text(this, gx + wSide / 2, py + 60 + artS * 0.95, `${formatGold(p.gold)} scraps`, 22, CSS.gold).setOrigin(0.5);
    // Each campaign has its own scraps and upgrades (owner): never shared between the two.
    const shopText = hard ? 'Hardcore\'s own upgrades\nand specials, bought with\nhardcore scraps.' : 'Upgrades and specials\nfor every mission,\nsolo and co-op.';
    text(this, gx + wSide / 2, vy + 22, shopText, 15, CSS.dim, { style: { align: 'center' } }).setOrigin(0.5, 0);
    button(this, gx + wSide / 2, by + 33, bw, bh, 'OPEN SHOP', () => this.scene.start('Workshop', { next, from: CampaignScene.KEY }), { navId: 'shop' });

    layer.initial(tabFocus ?? cont.nav);
  }

  /** Plays the other campaign (it goes on where it was left). */
  private pick(kind: Kind): void {
    const c = ctx();
    const p = c.progress;
    if (p.campaign === kind) return;
    if (!switchCampaign(p, kind)) {
      // The testing cheat and brackets act on the campaign being played: put the save back first (choice).
      c.sfx('uiError');
      const n = this.note;
      const r = this.rule;
      if (n && r) {
        // In place of the rules line for a moment.
        this.tweens.killTweensOf([n, r]);
        r.setAlpha(0);
        this.tweens.add({ targets: r, alpha: 1, delay: 2700, duration: 300 });
        n.setText(p.cheat ? 'TESTING CHEAT ON: TYPE MAXOUT AGAIN TO PICK THE OTHER CAMPAIGN' : 'TESTING BRACKET ON: TYPE MAX0 TO PICK THE OTHER CAMPAIGN').setAlpha(1);
        this.tweens.add({ targets: n, alpha: 0, delay: 2200, duration: 500 });
      }
      return;
    }
    c.sfx('uiClick');
    c.commit();
    this.scene.restart({ tab: kind });
  }

  /** Starting a hardcore campaign: what it means, then START or CANCEL. */
  private confirmHardcore(): void {
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0).setDepth(1000);
    cont.add(dimmer(this, 0.78).setInteractive());
    const pw = Math.min(640, width - 24);
    const ph = Math.min(390, height - 24);
    const px = (width - pw) / 2;
    const py = (height - ph) / 2;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, UI.red, 20);
    cont.add(g);
    cont.add(text(this, width / 2, py + 40, 'START A HARDCORE CAMPAIGN?', 26, CSS.red, { title: true }).setOrigin(0.5));
    const lines = [
      'One death and the whole hardcore campaign starts over from level 1: its levels, upgrades, specials and scraps.',
      'When a run falls, every scrap it collected, spent or not, goes to Cosmetics.',
      `Hardcore pays ${Math.round((HARDCORE_SCRAPS - 1) * 100)}% more scraps from everything.`,
      'Its scraps and upgrades are its own: your softcore campaign stays as it is.',
    ];
    let y = py + 84;
    for (const l of lines) {
      cont.add(text(this, px + 40, y, '•', 17, CSS.red));
      const t = text(this, px + 60, y, l, 17, CSS.ink, { style: { wordWrap: { width: pw - 100 } } });
      cont.add(t);
      y += t.height + 12;
    }
    const by = py + ph - 44;
    const layer = NavLayer.modal(this, cont, { back: () => cont.destroy() });
    const cancel = button(this, width / 2 - 110, by, 190, 50, 'CANCEL', () => cont.destroy(), { navId: 'cancel' });
    cont.add(cancel.root);
    cont.add(button(this, width / 2 + 110, by, 190, 50, 'START', () => this.scene.start('Play', { level: 1 }), { navId: 'start' }).root);
    layer.initial(cancel.nav);
  }
}
