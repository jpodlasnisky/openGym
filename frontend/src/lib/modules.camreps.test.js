// The camera rep counter (docs/superpowers/specs/2026-12-11-camera-reps-design.md) is experimental:
// unlike every other module it stays off until someone switches it on, and "Everything" leaves it out.
import { describe, expect, it } from 'vitest'
import { isOn, PRESET } from './modules.js'

describe('camreps module', () => {
  it('camreps is off for a profile that never chose', () => { expect(isOn({}, 'camreps')).toBe(false) })
  it('camreps follows an explicit choice', () => { expect(isOn({ modules: { camreps: true } }, 'camreps')).toBe(true) })
  it('other unknown ids stay on', () => { expect(isOn({}, 'future-thing')).toBe(true) })
  it('the Everything preset leaves camreps out', () => { expect(PRESET.all.on).not.toContain('camreps') })
})
