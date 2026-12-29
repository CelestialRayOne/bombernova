// Composition root: platform services (the desktop app, or a browser in development), lifecycle, input hygiene,
// Phaser boot.
import Phaser from 'phaser';
import { createPlatform, createSaveStore, onVisibilityChange, readSafeArea, webAudio } from './platform';
import { BASE_HEIGHT, BASE_WIDTH, PAGE_BG, parseFlags } from './game/config';
import { bracketWatcher, CHEAT_CODE, cheatWatcher } from './game/cheat';
import { attachChat } from './game/chat';
import { attachNav } from './game/nav';
import { BattleSetupScene } from './game/scenes/BattleSetupScene';
import { BootScene } from './game/scenes/BootScene';
import { CampaignScene } from './game/scenes/CampaignScene';
import { CosmeticsScene } from './game/scenes/CosmeticsScene';
import { CreditsScene } from './game/scenes/CreditsScene';
import { HudScene } from './game/scenes/HudScene';
import { MapScene } from './game/scenes/MapScene';
import { MenuScene } from './game/scenes/MenuScene';
import { damagePlayer } from './core/combat';
import type { BattleSetup, SurvivalSetup } from './core/modes';
import { newMatch, newRun } from './game/match';
import { wornSuit } from './core/skins';
import type { LocalPlayer } from './game/party';
import { PlayScene } from './game/scenes/PlayScene';
import { ScoresScene } from './game/scenes/ScoresScene';
import { SettingsScene } from './game/scenes/SettingsScene';
import { SurvivalSetupScene } from './game/scenes/SurvivalSetupScene';
import { LobbyScene } from './game/scenes/LobbyScene';
import { OnlineScene } from './game/scenes/OnlineScene';
import { TitleScene } from './game/scenes/TitleScene';
import { WorkshopScene } from './game/scenes/WorkshopScene';
import { CadetRig, RobotRig } from './game/view/rigs';
import { ctx, provideServices } from './game/services';

const flags = parseFlags(location.search);
const platform = createPlatform();
const audio = webAudio();
const save = createSaveStore();
let lastTouch = 0;
window.addEventListener('touchstart', () => { lastTouch = Date.now(); }, { capture: true, passive: true });
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const forceTouch = new URLSearchParams(location.search).get('touch') === '1';

provideServices({
  platform, audio, save, flags, dev: import.meta.env.DEV, readSafeArea: () => readSafeArea(),
  isTouch: () => forceTouch || coarse || lastTouch > 0,
});

// Audio may only start inside a user gesture (iOS).
const unlock = () => audio.unlock();
for (const type of ['pointerdown', 'pointerup', 'mousedown', 'click', 'touchstart', 'touchend', 'keydown']) window.addEventListener(type, unlock, { capture: true });
// Muted whenever the page loses focus (another window, the desktop, the taskbar), back on focus.
window.addEventListener('blur', () => audio.setFocused(false));
window.addEventListener('focus', () => audio.setFocused(document.hasFocus()));
audio.setFocused(document.hasFocus());
// Try right away too: browsers that allow autoplay (an engaged site, a portal that already had a click) start the
// menu music immediately; the others keep the context suspended until the first click or key press anywhere.
unlock();

// Input hygiene: no page scrolling from keys or wheel (nor Ctrl+wheel zoom), no context menu.
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Spacebar', 'PageUp', 'PageDown']);
window.addEventListener('keydown', (e) => { if (SCROLL_KEYS.has(e.key)) e.preventDefault(); }, { passive: false });
window.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
window.addEventListener('contextmenu', (e) => e.preventDefault());

/** Render scale: about one canvas px per device px, capped for fill rate and memory. */
function renderScale(): number {
  const el = document.getElementById('game');
  const cssW = el?.clientWidth || window.innerWidth;
  const cssH = el?.clientHeight || window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const fit = Math.min(cssW / BASE_WIDTH, cssH / BASE_HEIGHT) * dpr;
  return Math.min(1.5, Math.max(0.6, fit));
}
let baseScale = renderScale();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: PAGE_BG,
  banner: false,
  disableContextMenu: true,
  audio: { noAudio: true },
  input: { activePointers: 4 },
  render: { antialias: true, antialiasGL: true, powerPreference: 'high-performance' },
  scale: {
    mode: Phaser.Scale.EXPAND,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: Math.round(BASE_WIDTH * baseScale),
    height: Math.round(BASE_HEIGHT * baseScale),
  },
  scene: [
    BootScene, TitleScene, MenuScene, CampaignScene, BattleSetupScene, SurvivalSetupScene, LobbyScene, OnlineScene, CreditsScene, MapScene,
    WorkshopScene, CosmeticsScene, ScoresScene, PlayScene, HudScene, SettingsScene,
  ],
});

// The testing cheat (owner): typed on the main menu. Registered before the menus' own key handling so every letter
// reaches it, even one a menu uses for moving.
window.addEventListener('keydown', cheatWatcher(CHEAT_CODE, () => game.scene.isActive('Title'), () => game.events.emit('cheat')), { capture: true });
// The testing brackets (owner): MAX10, MAX20 ... on the main menu.
window.addEventListener('keydown', bracketWatcher(() => game.scene.isActive('Title'), (n) => game.events.emit('bracket', n)), { capture: true });
// The chat (owner, 2026-12-29): before the menus' keys, so what is typed never reaches them.
attachChat(game);
// Keys and controllers in every menu (the player's own movement, bomb and pause keys work there too).
attachNav(game, () => ctx().progress.settings.keys);

// Hidden (minimised, another tab) or, in the desktop app, out of focus (Alt+Tab, another window): silence audio and
// pause the level, as PC games do.
onVisibilityChange((visible) => {
  audio.suspend(!visible);
  if (visible) return;
  const play = game.scene.getScene(PlayScene.KEY) as PlayScene | null;
  if (play?.scene.isActive() && !play.paused) play.togglePause(true);
}, { includeFocus: platform.kind === 'desktop' });

function updateRenderScale(): void {
  const k = renderScale();
  if (Math.abs(k - baseScale) < 0.02) return;
  baseScale = k;
  const cfg = game.config as unknown as { width: number; height: number };
  cfg.width = Math.round(BASE_WIDTH * k);
  cfg.height = Math.round(BASE_HEIGHT * k);
  game.scale.refresh();
}
window.addEventListener('resize', updateRenderScale);
window.visualViewport?.addEventListener('resize', updateRenderScale);

// A GPU reset (driver update, a crash) can drop the WebGL context; textures are painted at boot, so reload
// (progress is saved).
game.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), false);
game.canvas.addEventListener('webglcontextrestored', () => location.reload(), false);

if (flags.debug || import.meta.env.DEV) {
  const play = () => game.scene.getScene(PlayScene.KEY) as PlayScene | null;
  (window as unknown as { __game: unknown }).__game = {
    game,
    world: () => play()?.world,
    play: (level: number) => {
      for (const s of game.scene.getScenes(true)) if (s.scene.key !== PlayScene.KEY) game.scene.stop(s.scene.key);
      game.scene.start(PlayScene.KEY, { level });
    },
    /** Same-screen co-op on a level with these devices (tests): ['keys1', 'keys2', 'pad0', ...]. */
    coop: (level: number, devices: string[]) => {
      for (const s of game.scene.getScenes(true)) if (s.scene.key !== PlayScene.KEY) game.scene.stop(s.scene.key);
      const players: LocalPlayer[] = devices.map((d, color) => ({
        color,
        device: d.startsWith('pad') ? { kind: 'pad', index: Number(d.slice(3)) } : { kind: 'keys', set: d === 'keys2' ? 2 : 1 },
      }));
      ctx().party = players;
      game.scene.start(PlayScene.KEY, { level, players });
    },
    win: () => play()?.debugWin(),
    /** A Battle match with the saved setup, changed by `over` (tests). */
    battle: (over: Record<string, unknown> = {}) => {
      for (const s of game.scene.getScenes(true)) if (s.scene.key !== PlayScene.KEY) game.scene.stop(s.scene.key);
      const setup = { ...ctx().progress.modes.battle, ...over } as BattleSetup;
      game.scene.start(PlayScene.KEY, { level: 1, battle: newMatch(setup, null, 12345, wornSuit(ctx().progress)) });
    },
    /** A Survival run with the saved setup, changed by `over` (tests). */
    survival: (over: Record<string, unknown> = {}, seed = 777) => {
      for (const s of game.scene.getScenes(true)) if (s.scene.key !== PlayScene.KEY) game.scene.stop(s.scene.key);
      const setup = { ...ctx().progress.modes.survival, ...over } as SurvivalSetup;
      game.scene.start(PlayScene.KEY, { level: 1, survival: newRun(setup, null, seed) });
    },
    /** Hurts a cadet through the game's own damage (tests: going down in co-op). */
    hurt: (pid: number, dmg: number) => {
      const w = play()?.world;
      const p = w?.players[pid];
      if (w && p) damagePlayer(w, dmg, 'a test', 'kinetic', p);
    },
    progress: () => ctx().progress,
    /** Online play: the hub (lobby, match), and the final checksums of the match being played (tests). */
    net: () => ctx().net,
    netChecks: () => [...(ctx().net?.match?.session.finalChecks() ?? new Map<number, number>())],
    give: (gold: number) => { ctx().progress.gold += gold; ctx().commit(); },
    /** The track playing and the audio's sample rate (tests). */
    audio: () => audio.state(),
    /** Rig classes, for animation contact sheets (scripts/sheet.mjs). */
    rigs: { CadetRig, RobotRig },
  };
  window.addEventListener('keydown', (e) => {
    const p = play();
    if (!p?.scene.isActive()) return;
    if (e.code === 'KeyN' && e.shiftKey) p.debugWin();
    if (e.code === 'KeyR' && e.shiftKey) p.restart();
  });
}
