// @vitest-environment happy-dom
// The pose lab (phase 1 of the camera rep counter). happy-dom has no camera and no MediaPipe, so
// getUserMedia and the pose source are stood in for, as in components/PhotoCamera.test.jsx.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PoseFrame } from '../lib/pose/types.ts'

const h = vi.hoisted(() => ({
  sources: [] as any[],
}))
vi.mock('../lib/pose/mediapipe-source.ts', () => ({
  createMediaPipeSource: vi.fn(async ({ model }: { model: 'lite' | 'full' }) => {
    const cbs = new Set<(f: PoseFrame, ms: number) => void>()
    const s = {
      info: { model, delegate: 'GPU' as const },
      start: vi.fn(async () => {}),
      stop: vi.fn(() => { cbs.clear() }),
      onFrame: (cb: (f: PoseFrame, ms: number) => void) => { cbs.add(cb); return () => cbs.delete(cb) },
      emit: (f: PoseFrame, ms = 12) => { for (const cb of cbs) cb(f, ms) },
    }
    h.sources.push(s)
    return s
  }),
}))

import PoseLab, { saveRecording } from './PoseLab.tsx'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement, root: Root, saved: PropertyDescriptor | undefined
const setDevices = (v: unknown) => Object.defineProperty(navigator, 'mediaDevices', { value: v, configurable: true })
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)) })
const body = () => Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, v: 1 }))
const camera = () => {
  const stop = vi.fn()
  const gum = vi.fn(async () => { const s: any = typeof MediaStream === 'function' ? new MediaStream() : {}; s.getTracks = () => [{ stop }]; return s })
  setDevices({ getUserMedia: gum })
  return { stop, gum }
}
const render = (onRecording = vi.fn()) => {
  act(() => root.render(<MemoryRouter><PoseLab onRecording={onRecording} /></MemoryRouter>))
  return onRecording
}
const thirtyFrames = (from = 0) => act(() => { for (let i = 0; i <= 30; i++) h.sources.at(-1).emit({ t: from + i * 1000 / 30, lm: body() }) })
const button = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === label || b.getAttribute('aria-label') === label) as HTMLButtonElement

beforeEach(() => {
  h.sources.length = 0
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  saved = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
})
afterEach(() => {
  act(() => root.unmount()); host.remove()
  if (saved) Object.defineProperty(navigator, 'mediaDevices', saved)
  else delete (navigator as any).mediaDevices
})

describe('PoseLab', () => {
  it('shows the denied message when the camera is refused', async () => {
    setDevices({ getUserMedia: vi.fn(async () => { const e = new Error('no'); e.name = 'NotAllowedError'; throw e }) })
    render()
    await flush()
    expect(host.textContent).toContain('The camera is switched off for openGym')
    expect(h.sources).toHaveLength(0)
  })

  it('without a camera it says so and offers the way back', async () => {
    setDevices(undefined)
    render()
    await flush()
    expect(host.textContent).toContain('No live camera here')
    expect(host.querySelector('[data-back]')).not.toBeNull()
  })

  it('asks for the rear camera at 640 x 480, no sound', async () => {
    const { gum } = camera()
    render()
    await flush()
    const c = (gum.mock.calls[0] as any)[0]
    expect(c).toMatchObject({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } } })
  })

  it('shows fps and the delegate once frames arrive', async () => {
    camera()
    render()
    await flush()
    thirtyFrames()
    const panel = host.querySelector('.pl-panel')!.textContent!
    expect(panel).toContain('30')
    expect(panel).toContain('GPU')
    expect(panel).toContain('lite')
  })

  it('stops every camera track and the source on unmount', async () => {
    const { stop } = camera()
    render()
    await flush()
    const s = h.sources.at(-1)
    act(() => root.render(null))
    expect(stop).toHaveBeenCalled()
    expect(s.stop).toHaveBeenCalled()
  })

  it('a recording holds the frames read while it ran, with the minutes measured', async () => {
    camera()
    const onRecording = render()
    await flush()
    act(() => button('Record').click())
    thirtyFrames()
    act(() => button('Stop').click())
    await flush()
    expect(onRecording).toHaveBeenCalledTimes(1)
    const r = onRecording.mock.calls[0]![0]
    expect(r.frames).toHaveLength(31)
    expect(r).toMatchObject({ v: 1, exercise: 'squat', model: 'lite', delegate: 'GPU', truncated: false })
  })

  it('hiding the page stops the camera and keeps the recording', async () => {
    const { stop } = camera()
    const onRecording = render()
    await flush()
    const s = h.sources.at(-1)
    act(() => button('Record').click())
    thirtyFrames()
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await flush()
    expect(stop).toHaveBeenCalled()
    expect(s.stop).toHaveBeenCalled()
    expect(onRecording).toHaveBeenCalledTimes(1)
    expect(onRecording.mock.calls[0]![0].frames).toHaveLength(31)
  })

  it('coming back to the page opens the camera again', async () => {
    const { gum } = camera()
    render()
    await flush()
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await flush()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await flush()
    expect(gum).toHaveBeenCalledTimes(2)
    expect(h.sources).toHaveLength(2)
  })

  it('the model and the camera cannot change mid-recording', async () => {
    camera()
    render()
    await flush()
    act(() => button('Record').click())
    expect(button('Full').disabled).toBe(true)
    expect(button('Switch camera').disabled).toBe(true)
  })

  it('a pose reader that cannot start lets go of the camera at once', async () => {
    const { createMediaPipeSource } = await import('../lib/pose/mediapipe-source.ts')
    ;(createMediaPipeSource as any).mockImplementationOnce(async () => { throw new Error('no wasm') })
    const { stop } = camera()
    render()
    await flush()
    expect(host.textContent).toContain('The pose reader could not start')
    expect(stop).toHaveBeenCalled()
  })

  it('a save that fails keeps the recording and offers to save it again', async () => {
    camera()
    const onRecording = vi.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValueOnce(undefined)
    render(onRecording)
    await flush()
    act(() => button('Record').click())
    thirtyFrames()
    act(() => button('Stop').click())
    await flush()
    expect(host.textContent).toContain('Could not save the recording.')
    act(() => button('Save again').click())
    await flush()
    expect(onRecording).toHaveBeenCalledTimes(2)
    expect(onRecording.mock.calls[1]![0]).toBe(onRecording.mock.calls[0]![0])
    expect(host.textContent).toContain('Recording saved.')
    expect(button('Save again')).toBeUndefined()
  })

  it('the reader moving to the CPU mid-session shows on the panel', async () => {
    camera()
    render()
    await flush()
    const s = h.sources.at(-1)
    s.info.delegate = 'CPU'
    thirtyFrames()
    expect(host.querySelector('.pl-panel')!.textContent).toContain('CPU')
  })
})

describe('saveRecording in the browser', () => {
  const rec = { v: 1, exercise: 'squat', device: 't', model: 'lite', delegate: 'GPU', startedAt: 0, truncated: false, frames: [], perf: [] } as any
  afterEach(() => { delete (navigator as any).share; delete (navigator as any).canShare })
  it('hands the file to the share sheet where files can be shared (the iPhone home-screen app)', async () => {
    const share = vi.fn(async () => {})
    Object.assign(navigator, { canShare: () => true, share })
    await saveRecording(rec)
    const files = (share.mock.calls[0] as any)[0].files
    expect(files[0].name).toMatch(/^pose-squat-.*\.json$/)
  })
  it('a share closed without saving is a failed save, so the recording is kept', async () => {
    Object.assign(navigator, { canShare: () => true, share: vi.fn(async () => { const e = new Error('x'); e.name = 'AbortError'; throw e }) })
    await expect(saveRecording(rec)).rejects.toThrow()
  })
})
