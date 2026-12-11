// The skeleton over the live camera: one line per SKELETON edge and a dot per joint, scaled into
// the box where the video frame is shown (containRect of lib/camera-frame.js gives it). A point
// MediaPipe is unsure of (visibility under minV) is left out with its lines, so a guess is never
// drawn as if it were seen.
import { SKELETON } from './landmarks.ts'
import type { PoseFrame } from './types.ts'

export interface Box { x: number; y: number; w: number; h: number }

const LINE = 'rgba(255, 255, 255, 0.9)'
const JOINT = 'rgba(52, 199, 89, 1)'

export function drawPose(ctx: CanvasRenderingContext2D, f: PoseFrame, box: Box, minV = 0.5): void {
  const lm = f.lm
  if (!lm) return
  const seen = (i: number) => (lm[i]?.v ?? 0) >= minV
  const px = (i: number) => box.x + lm[i]!.x * box.w
  const py = (i: number) => box.y + lm[i]!.y * box.h
  const r = Math.max(2, Math.min(box.w, box.h) / 120)

  ctx.save()
  ctx.lineWidth = Math.max(2, r * 0.8)
  ctx.lineCap = 'round'
  ctx.strokeStyle = LINE
  const joints = new Set<number>()
  for (const [a, b] of SKELETON) {
    if (!seen(a) || !seen(b)) continue
    ctx.beginPath()
    ctx.moveTo(px(a), py(a))
    ctx.lineTo(px(b), py(b))
    ctx.stroke()
    joints.add(a).add(b)
  }
  ctx.fillStyle = JOINT
  for (const i of joints) {
    ctx.beginPath()
    ctx.arc(px(i), py(i), r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
