// The game's whole state for online play: a copy to roll back to and put back in place, a checksum that peers
// compare to make sure they are still in step, and a text form to send a peer that fell out of step (resync).
//
// The simulation (src/core) is deterministic: the same state and the same inputs give the same next state, bit for
// bit, on every PC running the same build (no Math.random, no clocks; V8's Math functions are its own fdlibm code,
// the same everywhere for one Electron version, which the lobby checks). So a state is all a peer needs.
import { Rng } from '../core/rng';
import type { World } from '../core/world';

/**
 * Not part of the game's state. `events` only passes from a step to the screen. The camera writes the view span;
 * robots wake by it in the campaign only (robots.ts inView), and online play is Battle and Survival, which never
 * read it (Survival's robots are always awake, Battle has none). An online campaign must first move it into the
 * simulation.
 */
const NOT_STATE = new Set<string>(['events', 'viewX0', 'viewX1', 'viewSpans']);

/** A deep copy of a world at the start of a step. Never stepped itself: `restore` copies it again. */
export type Snapshot = World & { readonly __snapshot: true };

/** A copy of the world as it is now (its passing events left out). About 0.2 ms for a full Battle. */
export function snapshot(w: World): Snapshot {
  const events = w.events;
  w.events = [];
  try {
    return structuredClone(w) as Snapshot;
  } finally {
    w.events = events;
  }
}

/**
 * Puts a snapshot's state into the live world object, in place: the scene and the view keep their reference to it.
 * Everything inside is new (the snapshot itself stays as it was, for another roll back to the same step).
 */
export function restore(w: World, s: Snapshot): void {
  const fresh = structuredClone(s) as World;
  revive(fresh);
  adopt(w, fresh);
}

/** Makes the live world object hold another world's state (the other one is used up: its insides move over). */
export function adopt(w: World, fresh: World): void {
  const live = w as unknown as Record<string, unknown>;
  for (const k of Object.keys(live)) if (!(k in fresh)) delete live[k];
  Object.assign(live, fresh);
  w.events = [];
}

/** A copy loses its classes: the random number generator is the only class in a world. */
function revive(w: World): void {
  Object.setPrototypeOf(w.rng, Rng.prototype);
}

// ---------------------------------------------------------------------------------------------------------------
// Checksum

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

/** Murmur3's 32-bit mixing step. */
function mix(h: number, k: number): number {
  k = Math.imul(k, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  k = Math.imul(k, 0x1b873593);
  h ^= k;
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}

// Tags keep different shapes with the same contents apart.
const T_UNDEF = 1;
const T_NULL = 2;
const T_FALSE = 3;
const T_TRUE = 4;
const T_NUM = 5;
const T_STR = 6;
const T_ARR = 7;
const T_OBJ = 8;
const T_MAP = 9;
const T_SET = 10;
const T_BYTES = 11;
const T_TYPED = 12;
const T_SEEN = 13;
const T_END = 14;

/**
 * A 32-bit checksum of everything in a world that is its state (every number to the bit, in order), the same on
 * every peer that is in step. About 0.1-0.3 ms; online play takes one every half second.
 */
export function hashWorld(w: World): number {
  return hashValue(w, NOT_STATE);
}

/** The same checksum of any plain value (`skip`: top-level keys left out). */
export function hashValue(root: unknown, skip: ReadonlySet<string> = new Set()): number {
  const seen = new Map<object, number>();
  let h = 0x9747b28c;
  const num = (n: number): void => {
    if (Number.isInteger(n) && n >= -0x80000000 && n <= 0x7fffffff && !Object.is(n, -0)) {
      h = mix(mix(h, T_NUM), n | 0);
      return;
    }
    f64[0] = n;
    h = mix(mix(mix(h, T_NUM + 100), u32[0]!), u32[1]!);
  };
  const str = (s: string): void => {
    h = mix(mix(h, T_STR), s.length);
    for (let i = 0; i < s.length; i += 2) h = mix(h, s.charCodeAt(i) | ((i + 1 < s.length ? s.charCodeAt(i + 1) : 0) << 16));
  };
  const value = (v: unknown, top = false): void => {
    switch (typeof v) {
      case 'number':
        num(v);
        return;
      case 'string':
        str(v);
        return;
      case 'boolean':
        h = mix(h, v ? T_TRUE : T_FALSE);
        return;
      case 'undefined':
        h = mix(h, T_UNDEF);
        return;
      case 'object':
        break;
      default:
        // Functions and the like are never part of a world (a snapshot couldn't copy them).
        throw new Error(`hashWorld: ${typeof v} in the world`);
    }
    if (v === null) {
      h = mix(h, T_NULL);
      return;
    }
    // The same object twice (the first cadet is also w.player): the second time, only where it was first seen.
    const at = seen.get(v);
    if (at !== undefined) {
      h = mix(mix(h, T_SEEN), at);
      return;
    }
    seen.set(v, seen.size);
    if (v instanceof Uint8Array) {
      h = mix(mix(h, T_BYTES), v.length);
      let i = 0;
      for (; i + 3 < v.length; i += 4) h = mix(h, v[i]! | (v[i + 1]! << 8) | (v[i + 2]! << 16) | (v[i + 3]! << 24));
      for (; i < v.length; i++) h = mix(h, v[i]!);
      return;
    }
    if (ArrayBuffer.isView(v)) {
      const a = v as unknown as ArrayLike<number>;
      h = mix(mix(h, T_TYPED), a.length);
      for (let i = 0; i < a.length; i++) num(a[i]!);
      return;
    }
    if (Array.isArray(v)) {
      h = mix(mix(h, T_ARR), v.length);
      for (const x of v) value(x);
      return;
    }
    if (v instanceof Map) {
      h = mix(mix(h, T_MAP), v.size);
      for (const [k, x] of v) {
        value(k);
        value(x);
      }
      return;
    }
    if (v instanceof Set) {
      h = mix(mix(h, T_SET), v.size);
      for (const x of v) value(x);
      return;
    }
    h = mix(h, T_OBJ);
    const o = v as Record<string, unknown>;
    for (const k in o) {
      if (top && skip.has(k)) continue;
      str(k);
      value(o[k]);
    }
    h = mix(h, T_END);
  };
  value(root, true);
  return h >>> 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Text form (resync): JSON, tagged for what JSON can't hold. Parsing it never runs code, whoever sent it.

const TYPED: Record<string, new (b: ArrayBuffer) => ArrayBufferView> = {
  Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array,
};

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/**
 * The world as text: every number exactly (JSON prints the shortest form that reads back to the same double),
 * what JSON can't hold tagged ($n: NaN, the infinities, -0; $u: undefined; $m, $s: Map, Set; $t: typed arrays in
 * base 64; $rng), and an object reached twice written once ($id) and then pointed to ($ref).
 */
export function encodeWorld(w: World): string {
  const events = w.events;
  w.events = [];
  try {
    return encodeValue(w);
  } finally {
    w.events = events;
  }
}

/** The same text form for any value (encodeWorld's rules). */
export function encodeValue(root: unknown): string {
  // First pass: what is reached more than once.
  const count = new Map<object, number>();
  const walk = (v: unknown): void => {
    if (typeof v !== 'object' || v === null) return;
    const n = (count.get(v) ?? 0) + 1;
    count.set(v, n);
    if (n > 1 || ArrayBuffer.isView(v) || v instanceof Rng) return;
    if (Array.isArray(v) || v instanceof Set) for (const x of v) walk(x);
    else if (v instanceof Map) for (const [k, x] of v) {
      walk(k);
      walk(x);
    }
    else for (const k in v as Record<string, unknown>) walk((v as Record<string, unknown>)[k]);
  };
  {
    walk(root);
    const ids = new Map<object, number>();
    const enc = (v: unknown): unknown => {
      if (typeof v === 'number') {
        if (Number.isNaN(v)) return { $n: 'NaN' };
        if (v === Infinity) return { $n: 'Inf' };
        if (v === -Infinity) return { $n: '-Inf' };
        if (Object.is(v, -0)) return { $n: '-0' };
        return v;
      }
      if (v === undefined) return { $u: 1 };
      if (typeof v !== 'object' || v === null) return v;
      const id = ids.get(v);
      if (id !== undefined) return { $ref: id };
      const shared = (count.get(v) ?? 0) > 1;
      const tag = (body: Record<string, unknown>): Record<string, unknown> => {
        if (!shared) return body;
        const n = ids.size;
        ids.set(v, n);
        return { $id: n, ...body };
      };
      if (v instanceof Rng) return tag({ $rng: (v as unknown as { s: number }).s });
      if (ArrayBuffer.isView(v)) {
        const name = v.constructor.name;
        if (!(name in TYPED)) throw new Error(`encodeWorld: ${name}`);
        return tag({ $t: name, b: toBase64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) });
      }
      // Shared ones get their id before their insides, so a way back to them (a cycle) finds it.
      if (Array.isArray(v)) {
        if (!shared) return v.map(enc);
        const body = tag({ $a: null });
        body.$a = v.map(enc);
        return body;
      }
      if (v instanceof Map) {
        const body = tag({ $m: null });
        body.$m = [...v].map(([k, x]) => [enc(k), enc(x)]);
        return body;
      }
      if (v instanceof Set) {
        const body = tag({ $s: null });
        body.$s = [...v].map(enc);
        return body;
      }
      const o = v as Record<string, unknown>;
      const inner: Record<string, unknown> = {};
      const body = shared ? tag({ $o: inner }) : null;
      for (const k in o) {
        if (k.startsWith('$')) throw new Error(`encodeWorld: key ${k}`);
        inner[k] = enc(o[k]);
      }
      return body ?? inner;
    };
    return JSON.stringify(enc(root));
  }
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A world back from encodeWorld's text. Throws on anything malformed (a peer's text is never trusted). */
export function decodeWorld(text: string): World {
  return asWorld(decodeValue(text));
}

/** A world, checked for the shape of one (from decodeValue, or a part of a bigger value). */
export function asWorld(w: unknown): World {
  if (!isRec(w) || !Array.isArray(w.players) || !(w.rng instanceof Rng) || !(w.tiles instanceof Uint8Array)) {
    throw new Error('decodeWorld: not a world');
  }
  const world = w as unknown as World;
  world.events = [];
  return world;
}

/** Any value back from encodeValue's text. Throws on anything malformed. */
export function decodeValue(text: string): unknown {
  const ids = new Map<number, unknown>();
  const dec = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(dec);
    if (!isRec(v)) return v;
    if ('$ref' in v) {
      if (!ids.has(v.$ref as number)) throw new Error('decodeWorld: dangling reference');
      return ids.get(v.$ref as number);
    }
    if ('$n' in v) {
      const n = { NaN, Inf: Infinity, '-Inf': -Infinity, '-0': -0 }[v.$n as string];
      if (n === undefined) throw new Error('decodeWorld: bad number');
      return n;
    }
    if ('$u' in v) return undefined;
    const id = typeof v.$id === 'number' ? v.$id : null;
    const keep = <T>(x: T): T => {
      if (id !== null) ids.set(id, x);
      return x;
    };
    if ('$rng' in v) {
      const r = new Rng(1);
      (r as unknown as { s: number }).s = Number(v.$rng) >>> 0;
      return keep(r);
    }
    if ('$t' in v) {
      const Ctor = TYPED[v.$t as string];
      if (!Ctor || typeof v.b !== 'string') throw new Error('decodeWorld: bad typed array');
      const bytes = fromBase64(v.b);
      return keep(new Ctor(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer));
    }
    if ('$a' in v) {
      const out: unknown[] = keep([]);
      if (!Array.isArray(v.$a)) throw new Error('decodeWorld: bad array');
      for (const x of v.$a) out.push(dec(x));
      return out;
    }
    if ('$m' in v) {
      const out = keep(new Map<unknown, unknown>());
      if (!Array.isArray(v.$m)) throw new Error('decodeWorld: bad map');
      for (const e of v.$m) {
        if (!Array.isArray(e) || e.length !== 2) throw new Error('decodeWorld: bad map entry');
        out.set(dec(e[0]), dec(e[1]));
      }
      return out;
    }
    if ('$s' in v) {
      const out = keep(new Set<unknown>());
      if (!Array.isArray(v.$s)) throw new Error('decodeWorld: bad set');
      for (const x of v.$s) out.add(dec(x));
      return out;
    }
    const src = '$o' in v ? v.$o : v;
    if (!isRec(src)) throw new Error('decodeWorld: bad object');
    const out: Record<string, unknown> = keep({});
    for (const k in src) out[k] = dec(src[k]);
    return out;
  };
  return dec(JSON.parse(text));
}

/** A deep copy of a world snapshot as a live world (its classes back). */
export function worldOf(s: Snapshot): World {
  const w = structuredClone(s) as World;
  revive(w);
  w.events = [];
  return w;
}
