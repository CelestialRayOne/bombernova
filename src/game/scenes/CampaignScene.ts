// Campaign (owner, 2026-12-15): single player (continue, level map), co-op, and the Gear Shop, which only the
// campaign uses.
import Phaser from 'phaser';
import { BOSSES, levelInfo } from '../../core/levels';
import { LEVEL_COUNT } from '../../core/types';
import { CSS, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { TYPE_NAMES } from '../strings';
import { button, drawPanel, formatGold, menuBackdrop, text } from '../ui';
import * as V from '../vignettes';

export class CampaignScene extends Phaser.Scene {
  static readonly KEY = 'Campaign';

  constructor() {
    super(CampaignScene.KEY);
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
    const layer = new NavLayer(this, { back });
    const top = header(this, 'CAMPAIGN', back);
    const { width, height } = this.scale;
    const p = c.progress;
    const next = Math.min(p.unlocked, LEVEL_COUNT);
    const li = levelInfo(next);

    // Three panels: single player (wide), co-op, Gear Shop.
    const gap = 22;
    const avail = Math.min(1180, width - 80);
    const wMain = avail * 0.44;
    const wSide = (avail - wMain - gap * 2) / 2;
    const ph = Math.min(440, height - top - 50);
    const py = top + Math.max(16, (height - top - ph) / 2 - 16);
    const x0 = (width - avail) / 2;
    const panel = (x: number, w: number, title: string, accent: number) => {
      const g = this.add.graphics();
      drawPanel(g, x, py, w, ph, accent, 20);
      text(this, x + w / 2, py + 28, title, 20, CSS.ink, { title: true }).setOrigin(0.5);
    };

    // ---- Single player ----
    panel(x0, wMain, 'SINGLE PLAYER', UI.lime);
    const artS = Math.min(150, ph * 0.34);
    const ax = x0 + wMain / 2;
    const ay = py + 60 + artS / 2;
    const art = this.add.image(ax, ay, `lt_${li.type}`).setScale(artS / 96);
    void art;
    if (li.boss) {
      const b = this.add.image(ax, ay + artS * 0.18, `b_${li.boss}`);
      b.setScale((artS * 0.9) / Math.max(b.width, b.height));
    }
    const bossName = li.boss ? BOSSES[next / 10 - 1]?.name : null;
    text(this, ax, ay + artS / 2 + 20, `LEVEL ${next}  ·  ${bossName ? `BOSS: ${bossName.toUpperCase()}` : TYPE_NAMES[li.type].toUpperCase()}`, 18, CSS.ink).setOrigin(0.5);
    text(this, ax, ay + artS / 2 + 46, `${p.cleared.length}/${LEVEL_COUNT} levels cleared   ·   ${p.owned.length}/12 specials`, 15, CSS.dim).setOrigin(0.5);
    const bw = Math.min(330, wMain - 60);
    const by = py + ph - 116;
    const cont = button(this, ax, by, bw, 58, p.cleared.length ? `CONTINUE · LEVEL ${next}` : 'START CAMPAIGN', () => this.scene.start('Play', { level: next }), { accent: UI.lime, size: 22, navId: 'continue' });
    this.tweens.add({ targets: cont.root, scale: 1.03, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    button(this, ax, by + 70, bw, 50, 'LEVEL MAP', () => this.scene.start('Map'), { navId: 'map' });

    // ---- Co-op ----
    const cx = x0 + wMain + gap;
    panel(cx, wSide, 'CO-OP', UI.cyan);
    const vy = py + 60 + artS;
    const vc = this.add.container(0, 0);
    V.cadet(this, vc, cx + wSide / 2 - 34, vy, artS * 0.82, { dir: 1 });
    V.cadet(this, vc, cx + wSide / 2 + 34, vy, artS * 0.82, { dir: 3, phase: 0.8 });
    text(this, cx + wSide / 2, vy + 22, 'Up to 4 cadets, online or\non this PC. Everyone brings\ntheir own upgrades.', 15, CSS.dim, { style: { align: 'center' } }).setOrigin(0.5, 0);
    button(this, cx + wSide / 2, by + 35, wSide - 44, 54, 'PLAY CO-OP', () => this.scene.start('Menu', { menu: 'coop' }), { accent: UI.cyan, navId: 'coop' });

    // ---- Gear Shop ----
    const gx = cx + wSide + gap;
    panel(gx, wSide, 'GEAR SHOP', UI.gold);
    const gold = this.add.image(gx + wSide / 2, py + 60 + artS * 0.42, 'icon_gold').setScale(Math.min(1.5, artS / 80));
    this.tweens.add({ targets: gold, y: gold.y - 6, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    text(this, gx + wSide / 2, py + 60 + artS * 0.95, `${formatGold(p.gold)} scraps`, 22, CSS.gold).setOrigin(0.5);
    text(this, gx + wSide / 2, vy + 22, 'Upgrades and specials\nfor every mission,\nsolo and co-op.', 15, CSS.dim, { style: { align: 'center' } }).setOrigin(0.5, 0);
    button(this, gx + wSide / 2, by + 35, wSide - 44, 54, 'OPEN SHOP', () => this.scene.start('Workshop', { next, from: CampaignScene.KEY }), { accent: UI.gold, navId: 'shop' });

    layer.initial(cont.nav);
  }
}
