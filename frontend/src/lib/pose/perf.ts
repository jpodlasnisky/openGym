// How fast the pose reading runs: frames per second over a sliding window, inference time
// percentiles, and one line per whole minute for the 20-minute phone test. Pure: the caller
// passes the clock.

export interface PerfSnapshot { fps: number; inferP50: number; inferP95: number; frames: number }
export interface PerfMinute { minute: number; fps: number; inferP50: number }

const LAST = 300 // inference times kept for the percentiles

const pct = (xs: number[], p: number): number => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] ?? 0
}
const round1 = (n: number) => Math.round(n * 10) / 10

export function createPerfMeter(windowMs = 1000) {
  const times: number[] = []   // tick times inside the window
  const infer: number[] = []   // the last LAST inference times
  const done: PerfMinute[] = []
  let frames = 0
  let t0: number | null = null
  let minute = 0
  let minuteTicks = 0
  let minuteInfer: number[] = []

  const closeMinute = () => {
    done.push({ minute, fps: round1(minuteTicks / 60), inferP50: round1(pct(minuteInfer, 0.5)) })
    minute++
    minuteTicks = 0
    minuteInfer = []
  }

  return {
    tick(t: number, inferMs: number): void {
      if (t0 === null) t0 = t
      // A gap of more than a minute (the page was hidden) leaves its empty minutes at 0 fps.
      while (t - t0 >= (minute + 1) * 60000) closeMinute()
      minuteTicks++
      minuteInfer.push(inferMs)
      frames++
      times.push(t)
      while (times.length && times[0]! <= t - windowMs) times.shift()
      infer.push(inferMs)
      if (infer.length > LAST) infer.shift()
    },
    snapshot(): PerfSnapshot {
      const n = times.length
      const span = n >= 2 ? times[n - 1]! - times[0]! : 0
      const fps = span > 0 ? round1((n - 1) * 1000 / span) : 0
      return { fps, inferP50: round1(pct(infer, 0.5)), inferP95: round1(pct(infer, 0.95)), frames }
    },
    minutes(): PerfMinute[] { return done.slice() },
  }
}
