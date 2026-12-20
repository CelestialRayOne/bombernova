// dev/soundShape.ts: the picker's pitch and speed sliders (owner, 2026-12-20), the same code the install runs.
import { describe, expect, it } from 'vitest';
import { clampShape, parseShape, readWav, shapeLabel, shapeSound, writeWav } from './soundShape';

const SR = 22050;
const tone = (hz: number, secs: number): Float32Array => {
  const x = new Float32Array(Math.round(SR * secs));
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / SR);
  return x;
};
/** The frequency of a tone, from its upward zero crossings over the middle 60%. */
const freq = (y: Float32Array): number => {
  const a = Math.floor(y.length * 0.2);
  const b = Math.floor(y.length * 0.8);
  let z = 0;
  for (let i = a + 1; i < b; i++) if (y[i - 1]! < 0 && y[i]! >= 0) z++;
  return z / ((b - a) / SR);
};

describe('a sound\'s pitch and speed, apart (dev/soundShape.ts)', () => {
  it('the pitch changes by its %, the length stays', () => {
    const y = shapeSound(tone(440, 2), SR, { pitch: -30, speed: 0 });
    expect(y.length).toBe(2 * SR);
    expect(freq(y)).toBeCloseTo(440 * 0.7, -1);
    expect(freq(shapeSound(tone(440, 2), SR, { pitch: 50, speed: 0 }))).toBeCloseTo(660, -1);
  });

  it('the speed changes the length (nothing cut off), the pitch stays', () => {
    const fast = shapeSound(tone(440, 2), SR, { pitch: 0, speed: 50 });
    expect(fast.length).toBe(Math.round((2 * SR) / 1.5));
    expect(freq(fast)).toBeCloseTo(440, -1);
    const slow = shapeSound(tone(440, 2), SR, { pitch: 0, speed: -40 });
    expect(slow.length).toBe(Math.round((2 * SR) / 0.6));
    expect(freq(slow)).toBeCloseTo(440, -1);
    // And the sound is there end to end: no silent gap at the end of a stretch.
    const tail = slow.subarray(slow.length - SR / 2, slow.length - SR / 10);
    expect(Math.max(...tail.map(Math.abs))).toBeGreaterThan(0.4);
  });

  it('both by the same % is the game\'s own pitch: the tone and its length together', () => {
    const y = shapeSound(tone(440, 2), SR, { pitch: 40, speed: 40 });
    expect(y.length).toBe(Math.round((2 * SR) / 1.4));
    expect(freq(y)).toBeCloseTo(616, -1);
  });

  it('never louder than full scale; no change is the sound itself', () => {
    const loud = tone(300, 1).map((v) => v * 1.99);
    expect(Math.max(...shapeSound(loud, SR, { pitch: 80, speed: 0 }).map(Math.abs))).toBeLessThanOrEqual(0.999);
    const x = tone(300, 0.5);
    expect(shapeSound(x, SR, { pitch: 0, speed: 0 })).toEqual(x);
  });

  it('labels as chosen.json records them, read back the same; out-of-range values are brought in', () => {
    expect(shapeLabel({ pitch: -30, speed: 0 })).toBe('pitch -30%');
    expect(shapeLabel({ pitch: 0, speed: 20 })).toBe('speed +20%');
    expect(shapeLabel({ pitch: 15, speed: -10 })).toBe('pitch +15% speed -10%');
    expect(parseShape('pitch +15% speed -10%')).toEqual({ pitch: 15, speed: -10 });
    expect(parseShape('speed +20%')).toEqual({ pitch: 0, speed: 20 });
    expect(parseShape('old#6')).toBeNull();
    expect(clampShape({ pitch: -500, speed: 999.4 })).toEqual({ pitch: -60, speed: 150 });
    expect(clampShape({ pitch: 12.34, speed: -65.37 })).toEqual({ pitch: 12.3, speed: -65.4 });
    expect(clampShape({ pitch: 0, speed: -99 }).speed).toBe(-70);
  });

  it('16-bit WAV in and out, to the sample', () => {
    const x = tone(500, 0.1);
    const back = readWav(writeWav({ sr: SR, data: x }));
    expect(back.sr).toBe(SR);
    expect(back.data.length).toBe(x.length);
    for (let i = 0; i < x.length; i++) expect(Math.abs(back.data[i]! - x[i]!)).toBeLessThan(1 / 32000);
  });
});
