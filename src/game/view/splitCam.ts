// Same-screen play (owner, 2026-12-16). No zoom and no changed levels: while everyone fits, one view as usual. With two
// players, when one heads off the shared view the screen splits down the middle and each half follows its own player;
// the part of the level between them isn't shown, and as they come back together the halves close in until they join
// and the screen is whole again (the moment it splits, the two halves still show exactly the old view: nothing jumps).
// Three or four players get a quarter of the screen each, all 17 rows at half the tile size; with three, the fourth
// quarter shows the whole level.
import Phaser from 'phaser';

type Cam = Phaser.Cameras.Scene2D.Camera;
export type SplitMode = 'one' | 'two' | 'quad';

/** How close (tiles of world px, see `edge`) a player may come to the shared view's edge before it splits. */
const EDGE_TILES = 3;
/** Extra closeness before the halves start joining again, so it doesn't flicker at the threshold. */
const JOIN_TILES = 1.5;
/** How fast the views ease to where they should be (per second). */
const EASE = 6;

/**
 * Where the views of two players should be (left edges, world px): together `one` (the shared view's left edge) when
 * both fit with a margin, else apart, each half centred on its player. Pure, for the tests.
 */
export function twoViews(xa: number, xb: number, vw: number, levelW: number, edge: number): { one: number; apart: [number, number]; fits: boolean } {
  const lo = Math.min(xa, xb);
  const hi = Math.max(xa, xb);
  const half = vw / 2;
  const clamp = (v: number, w: number) => (levelW <= w ? (levelW - w) / 2 : Phaser.Math.Clamp(v, 0, levelW - w));
  const one = clamp((lo + hi) / 2 - half, vw);
  const l = clamp(lo - half / 2, half);
  const r = Math.max(l + half, clamp(hi - half / 2, half));
  return { one, apart: [l, r], fits: hi - lo <= vw - 2 * edge };
}

export class SplitCam {
  mode: SplitMode = 'one';
  /** Viewports on screen (the HUD draws the lines between them). */
  rects: { x: number; y: number; w: number; h: number }[] = [];
  private readonly cams: Cam[] = [];
  /** Where each view is centred (world px), as last placed. */
  private readonly centres: number[] = [];
  private left = 0;
  private lefts: [number, number] = [0, 0];
  private zoom = 1;
  private top = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly view: { widthPx: number; heightPx: number }, private readonly players: number, private readonly tile: number) {
    this.cams.push(scene.cameras.main);
    this.mode = players >= 3 ? 'quad' : 'one';
  }

  /** The screen area below the HUD (`top` px), split for the current mode. */
  layout(top: number): void {
    this.top = top;
    const { width, height } = this.scene.scale;
    const h = height - top;
    this.zoom = h / this.view.heightPx;
    const want = this.mode === 'quad' ? 4 : this.mode === 'two' ? 2 : 1;
    while (this.cams.length < want) {
      const c = this.scene.cameras.add(0, 0, 10, 10);
      c.setBackgroundColor('#050814');
      this.cams.push(c);
    }
    this.cams.forEach((c, i) => c.setVisible(i < want));
    if (this.mode === 'one') {
      this.rects = [{ x: 0, y: top, w: width, h }];
      this.cams[0]!.setViewport(0, top, width, h).setZoom(this.zoom);
    } else if (this.mode === 'two') {
      const hw = Math.floor(width / 2);
      this.rects = [{ x: 0, y: top, w: hw, h }, { x: hw, y: top, w: width - hw, h }];
      this.cams[0]!.setViewport(0, top, hw, h).setZoom(this.zoom);
      this.cams[1]!.setViewport(hw, top, width - hw, h).setZoom(this.zoom);
    } else {
      const hw = Math.floor(width / 2);
      const hh = Math.floor(h / 2);
      this.rects = [{ x: 0, y: top, w: hw, h: hh }, { x: hw, y: top, w: width - hw, h: hh }, { x: 0, y: top + hh, w: hw, h: h - hh }, { x: hw, y: top + hh, w: width - hw, h: h - hh }];
      this.rects.forEach((r, i) => {
        const c = this.cams[i]!;
        c.setViewport(r.x, r.y, r.w, r.h);
        // Three players: the fourth quarter shows the whole level.
        if (i >= this.players) c.setZoom(Math.min(r.w / this.view.widthPx, r.h / this.view.heightPx));
        else c.setZoom(r.h / this.view.heightPx);
      });
    }
  }

  /** The shared view's width in world px (one or two), or a quarter's. */
  private vw(i = 0): number {
    const c = this.cams[i]!;
    return c.width / c.zoom;
  }

  /**
   * Places the views: `xs` are the players' x (world px, by player id; null = gone: dead or through the portal).
   * `snap` jumps straight there (level start).
   */
  update(xs: readonly (number | null)[], dt: number, snap = false): void {
    const k = snap ? 1 : Math.min(1, dt * EASE);
    const ease = (from: number, to: number) => from + (to - from) * k;
    const W = this.view.widthPx;
    if (this.mode === 'quad') {
      this.cams.forEach((c, i) => {
        if (!c.visible) return;
        const vw = this.vw(i);
        if (i >= this.players) {
          this.centre(i, W / 2);
          return;
        }
        // A player who is gone (dead, or through the portal): their quarter stays where it was.
        const x = xs[i] ?? null;
        const now = this.centres[i] ?? W / 2;
        const target = W <= vw ? W / 2 : Phaser.Math.Clamp(x ?? now, vw / 2, W - vw / 2);
        this.centre(i, snap ? target : ease(now, target));
      });
      return;
    }
    const live = xs.filter((x): x is number => x !== null);
    const vw = this.mode === 'one' ? this.vw(0) : this.vw(0) * 2;
    const edge = EDGE_TILES * this.tile;
    if (live.length === 0) {
      if (this.mode === 'two') this.placeTwo();
      else this.place(this.left);
      return;
    }
    const xa = live[0]!;
    const xb = live.length > 1 ? live[live.length - 1]! : xa;
    const v = twoViews(Math.min(xa, xb), Math.max(xa, xb), vw, W, edge);
    if (this.mode === 'one') {
      this.left = snap ? v.one : ease(this.left, v.one);
      if (live.length === 2 && !v.fits && this.players === 2) {
        // Split: the two halves show exactly the shared view to begin with.
        this.mode = 'two';
        this.lefts = [this.left, this.left + vw / 2];
        this.layout(this.top);
        this.placeTwo();
        return;
      }
      this.place(this.left);
      return;
    }
    // Apart: each half eases to its player; close enough again, both ease back to the shared view, then join.
    const join = live.length < 2 || Math.max(xa, xb) - Math.min(xa, xb) <= vw - 2 * edge - JOIN_TILES * this.tile;
    const [tl, tr] = join ? [v.one, v.one + vw / 2] : v.apart;
    this.lefts = [snap ? tl : ease(this.lefts[0], tl), snap ? tr : ease(this.lefts[1], tr)];
    if (join && Math.abs(this.lefts[0] - tl) < 2 && Math.abs(this.lefts[1] - tr) < 2) {
      this.mode = 'one';
      this.left = tl;
      this.layout(this.top);
      this.place(this.left);
      return;
    }
    this.placeTwo();
  }

  private centre(i: number, x: number): void {
    this.centres[i] = x;
    this.cams[i]!.centerOn(x, this.view.heightPx / 2);
  }

  private place(left: number): void {
    this.centre(0, left + this.vw(0) / 2);
  }

  private placeTwo(): void {
    const half = this.vw(0);
    this.centre(0, this.lefts[0] + half / 2);
    this.centre(1, this.lefts[1] + half / 2);
  }

  /** What each player's view shows (world px, left and right edge); the 3-player overview doesn't count. */
  spans(): [number, number][] {
    const out: [number, number][] = [];
    this.cams.forEach((c, i) => {
      if (!c.visible || (this.mode === 'quad' && i >= this.players)) return;
      const half = this.vw(i) / 2;
      const x = this.centres[i] ?? half;
      out.push([x - half, x + half]);
    });
    return out;
  }

  /** From the leftmost view's left edge to the rightmost one's right edge. */
  span(): [number, number] {
    const s = this.spans();
    return [Math.min(...s.map((v) => v[0])), Math.max(...s.map((v) => v[1]))];
  }

  /** Middle of what is shown (sound panning). */
  middle(): number {
    const [lo, hi] = this.span();
    return (lo + hi) / 2;
  }

  shake(ms: number, intensity: number): void {
    for (const c of this.cams) if (c.visible) c.shake(ms, intensity);
  }
}
