import { describe, expect, it } from 'vitest'
import { createRecorder, MAX_FRAMES, recordingFileName } from './recording.ts'

const meta = { exercise: 'squat', device: 'test', model: 'lite', delegate: 'GPU' } as const

describe('pose recording', () => {
  it('recording rounds coordinates to 4 decimals', () => { const r = createRecorder(meta, 0); r.add({ t: 1, lm: [{ x: .123456, y: 0, z: 0, v: 1 }] }); expect(r.finish([]).frames[0]!.lm![0]!.x).toBe(.1235) })
  it('recording stops at MAX_FRAMES and says so', () => { const r = createRecorder(meta, 0); for (let i = 0; i < MAX_FRAMES + 5; i++) r.add({ t: i, lm: null }); const out = r.finish([]); expect(out.frames).toHaveLength(MAX_FRAMES); expect(out.truncated).toBe(true) })
  it('a short recording is not truncated and carries its meta and perf', () => { const r = createRecorder(meta, 7); r.add({ t: 1, lm: null }); const out = r.finish([{ minute: 0, fps: 29, inferP50: 11 }]); expect(out).toMatchObject({ v: 1, ...meta, startedAt: 7, truncated: false, perf: [{ minute: 0, fps: 29, inferP50: 11 }] }) })
  it('file name carries exercise and start time', () => { expect(recordingFileName({ ...createRecorder(meta, 1765480000000).finish([]) })).toMatch(/^pose-squat-\d{8}-\d{6}\.json$/) })
})
