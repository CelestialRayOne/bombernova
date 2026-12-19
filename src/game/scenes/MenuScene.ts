// Card menus (owner, 2026-12-15): PLAY (Campaign, Battle, Survival), each mode's local / online choice, and co-op.
// Modes still being built show their place with a COMING SOON badge.
import Phaser from 'phaser';
import { isHardcore } from '../../core/hardcore';
import { UI } from '../config';
import { NavLayer } from '../nav';
import { type CardSpec, card, cardRow, header } from '../screens';
import { ctx } from '../services';
import { menuBackdrop } from '../ui';
import * as V from '../vignettes';
import { onlineWay } from './OnlineScene';

export type MenuId = 'play' | 'battle' | 'survival' | 'coop';

interface MenuSpec {
  title: string;
  sub?: string;
  back: () => void;
  cards: CardSpec[];
}

export class MenuScene extends Phaser.Scene {
  static readonly KEY = 'Menu';
  private menu: MenuId = 'play';

  constructor() {
    super(MenuScene.KEY);
  }

  init(data: { menu?: MenuId }): void {
    this.menu = data.menu ?? 'play';
  }

  create(): void {
    ctx().music('musicMenu');
    const rebuild = () => this.scene.restart({ menu: this.menu });
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const spec = this.spec();
    const layer = new NavLayer(this, { back: spec.back, memory: `Menu:${this.menu}` });
    const top = header(this, spec.title, spec.back, spec.sub);
    const { width, height } = this.scale;
    const n = spec.cards.length;
    const { xs, w } = cardRow(width, n, n > 2 ? 340 : 380);
    const h = Math.min(430, height - top - 40);
    const y = top + 10 + h / 2 + Math.max(0, (height - top - 40 - h) / 2 - 10);
    const made = spec.cards.map((c, i) => card(this, xs[i]!, y, w, h, c));
    // Cards slide up one after another.
    made.forEach((b, i) => {
      const y0 = b.root.y;
      b.root.setAlpha(0).setY(y0 + 26);
      this.tweens.add({ targets: b.root, alpha: 1, y: y0, duration: 320, delay: 60 + i * 80, ease: 'Back.easeOut' });
    });
    layer.initial(made.find((b) => b.enabled())?.nav ?? null);
  }

  private go(key: string, data?: object): void {
    this.scene.start(key, data);
  }

  private spec(): MenuSpec {
    const p = ctx().progress;
    const next = Math.min(p.unlocked, 150);
    switch (this.menu) {
      case 'play':
        return {
          title: 'PLAY',
          back: () => this.go('Title'),
          cards: [
            {
              id: 'campaign', title: 'CAMPAIGN',
              desc: '150 levels and 15 bosses. Upgrade your gear between missions. Alone or in co-op.',
              foot: `${isHardcore(p) ? 'HARDCORE  ·  ' : ''}${p.cleared.length ? `LEVEL ${next}  ·  ${p.cleared.length}/150 CLEARED` : 'START HERE'}`,
              art: (c, x, y, _w, h) => {
                V.cadet(this, c, x, y + h * 0.42, h * 0.9, { run: true });
              },
              go: () => this.go('Campaign'),
            },
            {
              id: 'battle', title: 'BATTLE',
              desc: 'Up to 8 players and bots on one arena. Last cadet standing wins the round.',
              art: (c, x, y, w, h) => {
                V.cadet(this, c, x - w * 0.26, y + h * 0.42, h * 0.82, { dir: 1 });
                V.cadet(this, c, x + w * 0.26, y + h * 0.42, h * 0.82, { dir: 3, prefix: 'voidcadet', phase: 0.7 });
                V.bomb(this, c, x, y + h * 0.3, h * 0.3);
              },
              go: () => this.go('Menu', { menu: 'battle' }),
            },
            {
              id: 'survival', title: 'SURVIVAL',
              desc: 'Robots pour out of portals, tougher by the second. How long can you last?',
              art: (c, x, y, w, h) => {
                V.portal(this, c, x + w * 0.24, y + h * 0.05, h * 0.62);
                V.robot(this, c, 'hunter', x - w * 0.04, y + h * 0.42, h * 0.55, 3, 0.4);
                V.robot(this, c, 'walker', x - w * 0.3, y + h * 0.42, h * 0.5, 3);
              },
              go: () => this.go('Menu', { menu: 'survival' }),
            },
          ],
        };
      case 'battle':
      case 'survival': {
        const battle = this.menu === 'battle';
        return {
          title: battle ? 'BATTLE' : 'SURVIVAL',
          back: () => this.go('Menu', { menu: 'play' }),
          cards: [
            {
              id: 'local', title: 'LOCAL PLAY',
              desc: battle ? 'You against bots, or friends on this PC.' : 'You alone, or friends on this PC.',
              art: (c, x, y, w, h) => {
                V.cadet(this, c, x - w * 0.16, y + h * 0.42, h * 0.86, { dir: 1 });
                if (battle) V.cadet(this, c, x + w * 0.2, y + h * 0.42, h * 0.8, { dir: 3, prefix: 'voidcadet', phase: 1.3 });
                else V.robot(this, c, 'walker', x + w * 0.22, y + h * 0.42, h * 0.55, 3);
              },
              go: () => this.go(battle ? 'BattleSetup' : 'SurvivalSetup'),
            },
            {
              id: 'online', title: 'ONLINE PLAY',
              desc: battle ? 'Queue with friends or random players on Steam. Empty seats fill with bots.' : 'Team up with up to 3 friends or random players on Steam.',
              art: (c, x, y, _w, h) => V.network(this, c, x, y, h * 0.42),
              // Battle online is built (testing between windows of this PC until Steam's networking is in).
              ...(battle && onlineWay() !== 'none' ? { go: () => this.go('Online') } : { soon: 'ONLINE: COMING SOON' }),
            },
          ],
        };
      }
      case 'coop':
        return {
          title: 'CO-OP CAMPAIGN',
          sub: 'Up to 4 cadets. Everyone brings their own upgrades.',
          back: () => this.go('Campaign'),
          cards: [
            {
              id: 'friends', title: 'WITH FRIENDS',
              desc: 'Invite friends from Steam, or share a lobby code.',
              art: (c, x, y, w, h) => {
                V.network(this, c, x + w * 0.2, y - h * 0.1, h * 0.28, UI.lime);
                V.cadet(this, c, x - w * 0.17, y + h * 0.42, h * 0.74, { dir: 1 });
              },
              soon: 'COMING SOON',
            },
            {
              id: 'quick', title: 'QUICK MATCH',
              desc: 'Join random players on Steam and play their mission.',
              art: (c, x, y, _w, h) => V.network(this, c, x, y, h * 0.42),
              soon: 'COMING SOON',
            },
            {
              id: 'couch', title: 'SAME SCREEN',
              desc: 'Play together on this PC: a controller each, or two on the keyboard.',
              art: (c, x, y, w, h) => {
                V.cadet(this, c, x - w * 0.18, y + h * 0.42, h * 0.78, { dir: 1, run: true });
                V.cadet(this, c, x + w * 0.18, y + h * 0.42, h * 0.78, { dir: 1, run: true, phase: 0.45, prefix: 'cadet1' });
              },
              go: () => this.go('Lobby', { mode: 'coop' }),
            },
          ],
        };
    }
  }
}
