// The pose source of phase 1: MediaPipe's Pose Landmarker in the page (WASM, GPU when it can).
// The WASM runtime and the models come from the app itself (scripts/mediapipe-assets.mjs), never a
// CDN, so it works offline and nothing about the camera leaves the device. If the GPU delegate
// cannot start (no WebGL in this WebView, a Safari quirk), it starts on the CPU and says so in info.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { toPoseFrame } from './landmarks.ts'
import type { PoseDelegate, PoseFrame, PoseModel, PoseSource } from './types.ts'

type VideoWithFrames = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number) => void) => number
  cancelVideoFrameCallback?: (id: number) => void
}

const appBase = (): string => (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export async function createMediaPipeSource(opts: { model: PoseModel; base?: string }): Promise<PoseSource> {
  const base = (opts.base ?? appBase()).replace(/\/*$/, '/')
  const fileset = await FilesetResolver.forVisionTasks(base + 'mediapipe/wasm')
  const options = (delegate: PoseDelegate) => ({
    baseOptions: { modelAssetPath: `${base}mediapipe/models/pose_landmarker_${opts.model}.task`, delegate },
    runningMode: 'VIDEO' as const,
    numPoses: 1,
  })

  let delegate: PoseDelegate = 'GPU'
  let landmarker: PoseLandmarker
  try {
    landmarker = await PoseLandmarker.createFromOptions(fileset, options('GPU'))
  } catch {
    delegate = 'CPU'
    landmarker = await PoseLandmarker.createFromOptions(fileset, options('CPU'))
  }

  const listeners = new Set<(f: PoseFrame, inferMs: number) => void>()
  let video: VideoWithFrames | null = null
  let running = false
  let closed = false
  let busy = false
  let handle: number | null = null
  let lastTs = -Infinity
  let lastVideoTime = -1

  const schedule = () => {
    if (!running || !video) return
    handle = video.requestVideoFrameCallback
      ? video.requestVideoFrameCallback(step)
      : requestAnimationFrame(step)
  }
  const cancel = () => {
    if (handle === null || !video) return
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(handle)
    else cancelAnimationFrame(handle)
    handle = null
  }

  // One frame at a time: detectForVideo is synchronous, and `busy` keeps a re-entrant callback out.
  function step(): void {
    handle = null
    if (!running || !video || busy) return schedule()
    // Without requestVideoFrameCallback the loop runs per screen refresh: skip repeats of a frame.
    if (!video.requestVideoFrameCallback && video.currentTime === lastVideoTime) return schedule()
    lastVideoTime = video.currentTime
    busy = true
    try {
      // MediaPipe wants timestamps that only go up.
      const ts = Math.max(now(), lastTs + 1)
      lastTs = ts
      const t0 = now()
      const result = landmarker.detectForVideo(video, ts)
      const inferMs = now() - t0
      const frame = toPoseFrame(result, ts)
      for (const cb of listeners) cb(frame, inferMs)
    } finally {
      busy = false
    }
    schedule()
  }

  return {
    get info() { return { model: opts.model, delegate } },
    async start(v: HTMLVideoElement) {
      if (closed) throw new Error('This pose source was stopped. Make a new one.')
      cancel()
      video = v as VideoWithFrames
      running = true
      schedule()
    },
    stop() {
      running = false
      cancel()
      listeners.clear()
      if (!closed) { closed = true; landmarker.close() }
    },
    onFrame(cb) {
      listeners.add(cb)
      return () => { listeners.delete(cb) }
    },
  }
}
