// The pose lab: phase 1 of the camera rep counter (docs/superpowers/specs/2026-12-11-camera-reps-design.md).
// The live camera with the skeleton MediaPipe reads over it, how fast it reads, and a recorder
// that keeps the 33 points of every frame as JSON for the rules' test library. Behind the
// experimental camreps module, reached from Stats. No rep counting yet.
//
// Nothing leaves the device: the picture is read in the page and dropped, and the recording is
// saved to the phone (the app) or downloaded (the browser). The camera stops whenever the page is
// hidden or left, and a recording that was running is kept up to that moment.
import { useEffect, useRef, useState, type JSX } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { MOBILE } from '../lib/mobile.js'
import { useWakeLock } from '../lib/wakelock.js'
import { containRect } from '../lib/camera-frame.js'
import { cameraError } from '../components/PhotoCamera.jsx'
import IconJs from '../components/Icon.jsx'
import { createMediaPipeSource } from '../lib/pose/mediapipe-source.ts'
import { createPerfMeter, type PerfSnapshot } from '../lib/pose/perf.ts'
import { createRecorder, recordingFileName, type Recording } from '../lib/pose/recording.ts'
import { drawPose } from '../lib/pose/draw.ts'
import type { PoseDelegate, PoseModel, PoseSource } from '../lib/pose/types.ts'
import './PoseLab.css'

// Icon.jsx is plain JavaScript whose props TypeScript reads as all required; here only the name is given.
const Icon = IconJs as unknown as (p: { name: string }) => JSX.Element

type Status = 'starting' | 'loading' | 'live' | 'denied' | 'unavailable' | 'failed'
type Facing = 'environment' | 'user'
const EXERCISES = ['squat', 'pushup', 'curl'] as const
type Exercise = typeof EXERCISES[number]

const exerciseLabel = (e: Exercise): string => (e === 'squat' ? t('Squat') : e === 'pushup' ? t('Push-up') : t('Biceps curl'))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const EMPTY: PerfSnapshot = { fps: 0, inferP50: 0, inferP95: 0, frames: 0 }

/** Saves a recording where the person can reach it: the share sheet in the app, a download in the browser. */
export async function saveRecording(r: Recording): Promise<string> {
  const name = recordingFileName(r)
  const json = JSON.stringify(r)
  if (MOBILE) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    type Directory = import('@capacitor/filesystem').Directory
    const { Share } = await import('@capacitor/share')
    // Kept in Documents/openGym/pose, written in pieces: a 20-minute session is tens of MB, too
    // much for one string across the native bridge. Where Documents says no (Android 10 and
    // older without storage access), the app's cache holds it until it is shared.
    const path = `openGym/pose/${name}`
    const CHUNK = 1 << 20
    const write = async (directory: Directory) => {
      for (let o = 0; o < json.length; o += CHUNK) {
        const data = json.slice(o, o + CHUNK)
        if (o === 0) await Filesystem.writeFile({ path, directory, data, encoding: Encoding.UTF8, recursive: true })
        else await Filesystem.appendFile({ path, directory, data, encoding: Encoding.UTF8 })
      }
      return directory
    }
    let directory: Directory = Directory.Documents
    try { await write(directory) } catch { directory = await write(Directory.Cache) }
    const { uri } = await Filesystem.getUri({ path, directory })
    try { await Share.share({ title: name, url: uri }) } catch (e) {
      // Closed without sharing: fine when the file stays in Documents, a lost recording in the cache.
      if (directory !== Directory.Documents) throw e
    }
    return name
  }
  // The share sheet where the browser can hand over files (Safari, the iPhone home-screen app,
  // where a blob download does not reach the Files app). Closed without saving is a failed save.
  const file = typeof File === 'function' ? new File([json], name, { type: 'application/json' }) : null
  const nav = globalThis.navigator as Navigator | undefined
  if (file && nav?.canShare?.({ files: [file] }) && nav.share) {
    await nav.share({ files: [file], title: name })
    return name
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return name
}

interface Props {
  /** Where a finished recording goes. Saved to the device unless a test says otherwise. */
  onRecording?: (r: Recording) => void | Promise<unknown>
}

export default function PoseLab({ onRecording = saveRecording }: Props) {
  const nav = useNavigate()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const recorderRef = useRef<ReturnType<typeof createRecorder> | null>(null)
  const meterRef = useRef(createPerfMeter())
  const deliver = useRef(onRecording)
  deliver.current = onRecording

  const [facing, setFacing] = useState<Facing>('environment')
  const [model, setModel] = useState<PoseModel>('lite')
  const [exercise, setExercise] = useState<Exercise>('squat')
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden')
  const [status, setStatus] = useState<Status>('starting')
  const [delegate, setDelegate] = useState<PoseDelegate | null>(null)
  const [snap, setSnap] = useState<PerfSnapshot>(EMPTY)
  const [recording, setRecording] = useState(false)
  const [recStart, setRecStart] = useState(0)
  const [openedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const [note, setNote] = useState('')
  // A recording whose save failed, kept until a save works (or the screen closes).
  const [unsaved, setUnsaved] = useState<Recording | null>(null)
  const exerciseRef = useRef(exercise)
  exerciseRef.current = exercise

  useWakeLock(status === 'live')

  // A recording ends here, from the Stop button or because the camera went away.
  const finishRecording = () => {
    const rec = recorderRef.current
    if (!rec) return
    recorderRef.current = null
    setRecording(false)
    save(rec.finish(meterRef.current.minutes()))
  }
  const save = (r: Recording) => {
    setUnsaved(null)
    Promise.resolve()
      .then(() => deliver.current(r))
      .then(() => setNote(r.truncated ? t('Recording saved. It stopped at 30 minutes.') : t('Recording saved.')))
      .catch(() => { setUnsaved(r); setNote(t('Could not save the recording.')) })
  }
  const finishRef = useRef(finishRecording)
  finishRef.current = finishRecording

  // The page hidden (app in the background, screen locked) stops everything; back, it starts again.
  useEffect(() => {
    const on = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])

  // The camera and the pose reader, started again on a flip, a model change or a return to the page.
  useEffect(() => {
    if (hidden) return undefined
    let stream: MediaStream | null = null
    let source: PoseSource | null = null
    let done = false
    let lastUi = -Infinity
    meterRef.current = createPerfMeter()
    setSnap(EMPTY)
    setDelegate(null)
    setStatus('starting')
    ;(async () => {
      const md = globalThis.navigator?.mediaDevices
      if (!md || typeof md.getUserMedia !== 'function') { setStatus('unavailable'); return }
      try {
        stream = await md.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      } catch (e) { if (!done) setStatus(cameraError(e)); return }
      if (done) { stream.getTracks().forEach(tr => tr.stop()); return }
      const v = videoRef.current
      if (!v) return
      v.srcObject = stream
      try { await v.play() } catch { /* autoplay rules: it runs once the page lets it */ }
      if (done) return
      setStatus('loading')
      // The reader failing, now or later, lets go of the camera at once: no light left on
      // behind an error message.
      const giveUp = () => {
        if (done) return
        if (stream) stream.getTracks().forEach(tr => tr.stop())
        stream = null
        setStatus('failed')
      }
      let s: PoseSource
      try { s = await createMediaPipeSource({ model, onError: giveUp }) } catch { giveUp(); return }
      if (done) { s.stop(); return }
      source = s
      setDelegate(s.info.delegate)
      s.onFrame((f, inferMs) => {
        meterRef.current.tick(f.t, inferMs)
        recorderRef.current?.add(f)
        const c = canvasRef.current, vid = videoRef.current
        const ctx = c?.getContext?.('2d')
        if (c && vid && ctx) {
          const w = c.clientWidth, h = c.clientHeight, dpr = globalThis.devicePixelRatio || 1
          if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          ctx.clearRect(0, 0, w, h)
          drawPose(ctx, f, containRect(vid.videoWidth, vid.videoHeight, w, h))
        }
        // The numbers on screen four times a second, not at the camera's rate.
        if (f.t - lastUi >= 250) { lastUi = f.t; setSnap(meterRef.current.snapshot()); setNow(Date.now()); setDelegate(s.info.delegate) }
      })
      try { await s.start(v) } catch { giveUp(); return }
      if (!done) setStatus('live')
    })()
    return () => {
      done = true
      finishRef.current()
      if (source) source.stop()
      if (stream) stream.getTracks().forEach(tr => tr.stop())
      const v = videoRef.current
      if (v) v.srcObject = null
    }
  }, [facing, model, hidden])

  const toggleRecording = () => {
    if (recorderRef.current) { finishRecording(); return }
    const device = globalThis.navigator?.userAgent || 'unknown'
    recorderRef.current = createRecorder({ exercise, device, model, delegate: delegate || 'CPU' }, Date.now())
    setRecStart(Date.now())
    setNote('')
    setRecording(true)
  }

  const failed = status === 'denied' || status === 'unavailable' || status === 'failed'
  const mirror = facing === 'user' ? ' mirror' : ''
  const seconds = Math.max(0, Math.round((now - (recording ? recStart : openedAt)) / 1000))

  return <div className="pl">
    <div className="hdr">
      <button className="iconbtn" data-back="/stats" onClick={() => nav('/stats')} aria-label={t('Stats')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12 }}><h1>{t('Pose lab')}</h1>
        <div className="sub">{t('The camera reads your movement. For the phone test, nothing is counted yet.')}</div></div>
      {!failed && <button type="button" className="iconbtn" aria-label={t('Switch camera')} disabled={recording}
        onClick={() => setFacing(f => (f === 'user' ? 'environment' : 'user'))}><Icon name="repeat" /></button>}
    </div>

    <div className="pl-stage" data-swipe-ignore>
      {failed
        ? <div className="pl-msg" role="alert">
            <Icon name="camera" />
            <p>{status === 'denied'
              ? t('The camera is switched off for openGym. Allow it in your settings, then come back.')
              : status === 'unavailable'
                ? t('No live camera here (a browser only offers one on HTTPS).')
                : t('The pose reader could not start on this device.')}</p>
          </div>
        : <>
            <video ref={videoRef} className={'pl-video' + mirror} playsInline muted autoPlay />
            <canvas ref={canvasRef} className={'pl-canvas' + mirror} aria-hidden="true" />
            {status !== 'live' && <div className="pl-wait" aria-live="polite">
              {status === 'loading' ? t('Loading the pose model…') : t('Waking up the camera…')}</div>}
            <div className="pl-panel" aria-live="off">
              <div><b>{snap.fps}</b> fps</div>
              <div>{t('Reading {0} ms, slowest {1} ms', snap.inferP50, snap.inferP95)}</div>
              <div>{model} · {delegate || '…'}</div>
              <div>{recording ? '● ' : ''}{clock(seconds)}</div>
            </div>
          </>}
    </div>

    {!failed && <div className="pl-controls">
      <div className="pl-row" role="group" aria-label={t('Exercise')}>
        {EXERCISES.map(e => <button key={e} type="button" className={'pl-chip' + (exercise === e ? ' on' : '')} aria-pressed={exercise === e}
          disabled={recording} onClick={() => setExercise(e)}>{exerciseLabel(e)}</button>)}
      </div>
      <div className="pl-row" role="group" aria-label={t('Model')}>
        {(['lite', 'full'] as const).map(m => <button key={m} type="button" className={'pl-chip' + (model === m ? ' on' : '')} aria-pressed={model === m}
          disabled={recording} onClick={() => setModel(m)}>{m === 'lite' ? t('Lite') : t('Full')}</button>)}
      </div>
      <button type="button" className={'btn ' + (recording ? 'tinted pl-stop' : 'primary')} disabled={status !== 'live'} onClick={toggleRecording}>
        <span>{recording ? t('Stop') : t('Record')}</span>
      </button>
    </div>}
    {failed && <div className="pl-controls">
      <button type="button" className="btn tinted" onClick={() => nav('/stats')}><span>{t('Back')}</span></button>
    </div>}
    <div className="pl-note small dim" aria-live="polite">{note}</div>
    {unsaved && <button type="button" className="btn tinted" onClick={() => save(unsaved)}><span>{t('Save again')}</span></button>}
  </div>
}
