import { describe, expect, it } from 'vitest'
import { createPerfMeter } from './perf.ts'

describe('perf meter', () => {
  it('perf: 30 ticks a second reads 30 fps', () => { const m = createPerfMeter(1000); for (let i = 0; i <= 60; i++) m.tick(i * 1000 / 30, 20); expect(m.snapshot().fps).toBeCloseTo(30, 0) })
  it('perf: p95 of inference times', () => { const m = createPerfMeter(); for (let i = 0; i < 100; i++) m.tick(i * 33, i < 95 ? 10 : 80); expect(m.snapshot().inferP95).toBeGreaterThanOrEqual(10); expect(m.snapshot().inferP50).toBe(10) })
  it('perf: one entry per full minute', () => { const m = createPerfMeter(); for (let i = 0; i < 30 * 125; i++) m.tick(i * 1000 / 30, 15); expect(m.minutes().map(x => x.minute)).toEqual([0, 1]) })
  it('perf: a minute records its own fps and median', () => { const m = createPerfMeter(); for (let i = 0; i < 30 * 61; i++) m.tick(i * 1000 / 30, 12); const [first] = m.minutes(); expect(first!.fps).toBeCloseTo(30, 0); expect(first!.inferP50).toBe(12) })
  it('perf: nothing yet reads zero', () => { expect(createPerfMeter().snapshot()).toEqual({ fps: 0, inferP50: 0, inferP95: 0, frames: 0 }) })
})
