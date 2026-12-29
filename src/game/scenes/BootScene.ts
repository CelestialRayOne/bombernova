// Boot: wait for fonts, the platform (display mode, Steam) and the save, paint textures, then the title (or a
// debug level).
import Phaser from 'phaser';
import { steamLink } from '../../net/steam';
import { defaultProgress } from '../../core/progress';
import { registerShared, registerTheme } from '../art/textures';
import { GameContext, getServices, setContext } from '../services';

/** The parts of Phaser's quad batch used below; its types leave them out. */
interface QuadBatch {
  maxTexturesPerBatch: number;
  finalizeTextureCount(count: number): void;
  programManager: { getCurrentProgramSuite(): unknown };
}

/**
 * Phaser builds one shader for each number of textures drawn together, the first time that number comes up: 20-40 ms,
 * a stutter in the middle of play (a level type's first broken block). Build them all here, behind the loading text.
 */
function buildShaders(scene: Phaser.Scene): void {
  const r = scene.renderer;
  if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;
  const quads = r.renderNodes.getNode('BatchHandlerQuad') as unknown as QuadBatch;
  for (let n = 1; n <= quads.maxTexturesPerBatch; n++) {
    quads.finalizeTextureCount(n);
    quads.programManager.getCurrentProgramSuite();
  }
}

export class BootScene extends Phaser.Scene {
  static readonly KEY = 'Boot';

  constructor() {
    super(BootScene.KEY);
  }

  create(): void {
    const sv = getServices();
    const { width, height } = this.scale;
    const t = this.add.text(width / 2, height / 2, 'LOADING…', { fontFamily: 'sans-serif', fontSize: '22px', color: '#3ee8ff' }).setOrigin(0.5);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    const fontsReady = fonts
      ? Promise.race([
        Promise.all([fonts.load('32px "Russo One"'), fonts.load('bold 20px "Chakra Petch"'), fonts.load('600 20px "Chakra Petch"')]),
        new Promise((r) => setTimeout(r, 2500)),
      ]).catch(() => {})
      : Promise.resolve();
    void Promise.all([fontsReady, sv.platform.init(), sv.save.load().catch(() => defaultProgress())]).then(([, , progress]) => {
      // Paint after a frame so the loading text shows.
      this.time.delayedCall(30, () => {
        registerShared(this);
        registerTheme(this, 'regular');
        buildShaders(this);
        const c = new GameContext(sv, progress);
        setContext(c);
        // Online play over Steam: a friend's invite or "Join Game" opens online play and joins their lobby (not in
        // the middle of an online match: then when it is over).
        c.steam = steamLink(sv.platform.net());
        c.rating = sv.platform.rating();
        if (c.steam) {
          const game = this.game;
          c.steam.onJoin = (lobby) => {
            if (c.net?.match && !c.net.match.over) return;
            for (const s of game.scene.getScenes(true)) game.scene.stop(s.scene.key);
            game.scene.start('Online', { joinLobby: lobby });
          };
        }
        t.destroy();
        const lv = sv.flags.level;
        if (lv && (sv.flags.debug || sv.dev)) this.scene.start('Play', { level: lv });
        else if (c.steam?.pendingJoin) this.scene.start('Online', { joinLobby: c.steam.pendingJoin });
        else this.scene.start('Title');
      });
    });
  }
}
