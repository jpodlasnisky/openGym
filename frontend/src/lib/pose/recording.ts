// The pose recorder of the pose lab: the 33 points of every frame, for the test library of the
// rep rules (spec, "Método de teste"). Kept on the device, never synced. Pure.
import type { PerfMinute } from './perf.ts'
import type { PoseDelegate, PoseFrame, PoseModel } from './types.ts'

export interface Recording {
  v: 1
  exercise: string
  device: string
  model: PoseModel
  delegate: PoseDelegate
  startedAt: number
  truncated: boolean
  frames: PoseFrame[]
  perf: PerfMinute[]
}

/** 30 minutes at 30 fps. A longer session stops adding frames and says it was cut. */
export const MAX_FRAMES = 54000

const r4 = (n: number) => Math.round(n * 1e4) / 1e4

export function createRecorder(meta: Pick<Recording, 'exercise' | 'device' | 'model' | 'delegate'>, startedAt: number) {
  const frames: PoseFrame[] = []
  let truncated = false
  return {
    add(f: PoseFrame): void {
      if (frames.length >= MAX_FRAMES) { truncated = true; return }
      frames.push({ t: Math.round(f.t), lm: f.lm ? f.lm.map(p => ({ x: r4(p.x), y: r4(p.y), z: r4(p.z), v: r4(p.v) })) : null })
    },
    finish(perf: PerfMinute[]): Recording {
      return { v: 1, ...meta, startedAt, truncated, frames: frames.slice(), perf }
    },
  }
}

const two = (n: number) => String(n).padStart(2, '0')

/** pose-<exercise>-YYYYMMDD-HHMMSS.json, in the device's local time. */
export function recordingFileName(r: Recording): string {
  const d = new Date(r.startedAt)
  const ex = r.exercise.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pose'
  const day = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`
  const time = `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
  return `pose-${ex}-${day}-${time}.json`
}
