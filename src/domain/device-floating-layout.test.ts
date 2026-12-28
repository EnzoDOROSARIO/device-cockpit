import { describe, expect, it } from '@effect/vitest'
import {
  clampFloatingRect,
  defaultFloatingRect,
  defaultFloatingSize,
  dragFloatingRect,
  floatingAspect,
  floatingCornerRadius,
  floatingDragHandleInset,
  floatingDragHandleSize,
  floatingLimits,
  floatingMinimumSize,
  floatingPageAllowsAutoShow,
  floatingPillOffset,
  moveFloatingRect,
  resizeFloatingRect,
} from './device-floating-layout.ts'
import type { FloatingBounds, FloatingRect } from './device-floating-layout.ts'

const bounds: FloatingBounds = { left: 0, top: 0, width: 1000, height: 800 }
const ios = floatingAspect('ios')
const android = floatingAspect('android')

const rect = (left: number, top: number, width: number, height: number): FloatingRect => ({ left, top, width, height })

describe('floating window layout', () => {
  it('uses the smaller of 320 and the width of a 320 high picture as default width, then enforces the minimum', () => {
    expect(defaultFloatingSize(ios)).toEqual({ width: 150, height: 325 })
    expect(defaultFloatingSize(android).width).toBe(150)
    expect(defaultFloatingSize(2)).toEqual({ width: 320, height: 160 })
    expect(floatingMinimumSize(1)).toEqual({ width: 240, height: 240 })
    expect(floatingMinimumSize(0.5)).toEqual({ width: 150, height: 300 })
    expect(floatingMinimumSize(2)).toEqual({ width: 300, height: 150 })
  })

  it('places a new window 12 px from the lower-right corner and clamps it inside the container margins', () => {
    const placed = defaultFloatingRect(bounds, ios)
    expect(placed).toEqual({ left: 1000 - 12 - 150, top: 800 - 12 - 325, width: 150, height: 325 })
    const clamped = clampFloatingRect(rect(-40, 2000, 150, 325), bounds, ios)
    expect(clamped).toEqual({ left: 12, top: 800 - 12 - 325, width: 150, height: 325 })
    const shrunk = clampFloatingRect(rect(500, 300, 900, 1900), bounds, ios)
    expect(shrunk).toEqual({ left: 500, top: 12, width: 358, height: 776 })
  })

  it('clamps a stored width per layout without discarding it when there is room', () => {
    const smallBounds: FloatingBounds = { left: 100, top: 50, width: 400, height: 500 }
    const kept = clampFloatingRect(rect(120, 80, 200, 433), smallBounds, ios)
    expect(kept.width).toBe(200)
    expect(kept.height).toBe(433)
    const limited = clampFloatingRect(rect(120, 80, 200, 433), { left: 0, top: 0, width: 220, height: 500 }, ios)
    expect(limited.width).toBe(196)
    expect(limited.height).toBe(425)
    expect(limited.left).toBe(12)
    expect(limited.top).toBe(500 - 12 - 425)
  })

  it('moves by drag delta only after the 6 px tap slop and stays inside the margins', () => {
    const start = rect(300, 200, 150, 325)
    expect(dragFloatingRect(start, { x: 10, y: 10 }, { x: 15, y: 14 }, bounds)).toEqual(start)
    expect(dragFloatingRect(start, { x: 10, y: 10 }, { x: 16, y: 10 }, bounds)).toEqual(moveFloatingRect(start, 6, 0, bounds))
    expect(moveFloatingRect(start, -1000, -1000, bounds)).toEqual(rect(12, 12, 150, 325))
    expect(moveFloatingRect(start, 1000, 1000, bounds)).toEqual(rect(1000 - 12 - 150, 800 - 12 - 325, 150, 325))
  })

  it('resizes with aspect kept and the opposite edge held still on each handle', () => {
    const start = rect(300, 200, 150, 325)
    const east = resizeFloatingRect(start, 'e', { x: 0, y: 0 }, { x: 50, y: 0 }, bounds, ios)
    expect(east).toEqual(rect(300, 200, 200, 433))
    const west = resizeFloatingRect(start, 'w', { x: 0, y: 0 }, { x: -50, y: 0 }, bounds, ios)
    expect(west).toEqual(rect(250, 200, 200, 433))
    const south = resizeFloatingRect(start, 's', { x: 0, y: 0 }, { x: 0, y: 100 }, bounds, ios)
    expect(south.width).toBe(196)
    expect(south.height).toBe(425)
    expect(south.left).toBe(300)
    expect(south.top).toBe(200)
    const north = resizeFloatingRect(start, 'n', { x: 0, y: 0 }, { x: 0, y: -100 }, bounds, ios)
    expect(north.width).toBe(196)
    expect(north.top + north.height).toBe(start.top + start.height)
    const northeast = resizeFloatingRect(start, 'ne', { x: 0, y: 0 }, { x: 50, y: -100 }, bounds, ios)
    expect(northeast.left).toBe(300)
    expect(northeast.top + northeast.height).toBe(200 + 325)
    expect(northeast.width).toBeGreaterThan(150)
  })

  it('clamps resizing to the minimum and the container maximum', () => {
    const start = rect(300, 200, 150, 325)
    const tooSmall = resizeFloatingRect(start, 'se', { x: 0, y: 0 }, { x: -500, y: -500 }, bounds, ios)
    expect(tooSmall).toEqual(rect(300, 200, 150, 325))
    const tooBig = resizeFloatingRect(start, 'e', { x: 0, y: 0 }, { x: 2000, y: 0 }, bounds, ios)
    const limits = floatingLimits(bounds, ios)
    expect(tooBig.width).toBe(Math.round(limits.maxWidth))
    expect(tooBig.height).toBe(Math.round(tooBig.width / ios))
    expect(tooBig.left + tooBig.width).toBeLessThanOrEqual(bounds.width - 12)
  })

  it('uses 12 px corners except dynamic Android corners based on the short side', () => {
    expect(floatingCornerRadius('ios', 150, 325)).toBe(12)
    expect(floatingCornerRadius('ios', 50, 100)).toBe(12)
    expect(floatingCornerRadius('android', 150, 325)).toBe(21)
    expect(floatingCornerRadius('android', 300, 650)).toBe(42)
    expect(floatingCornerRadius('android', 40, 80)).toBe(12)
  })

  it('sets handle inset, coarse pointer sizes and the wide-page threshold', () => {
    expect(floatingDragHandleInset(12)).toBe(8)
    expect(floatingDragHandleInset(42)).toBe(23)
    expect(floatingDragHandleSize(false)).toBe(12)
    expect(floatingDragHandleSize(true)).toBe(32)
    expect(floatingPillOffset(false)).toBe(0)
    expect(floatingPillOffset(true)).toBe(10)
    expect(floatingPageAllowsAutoShow(980)).toBe(false)
    expect(floatingPageAllowsAutoShow(981)).toBe(true)
    expect(floatingPageAllowsAutoShow(1440)).toBe(true)
    expect(floatingPageAllowsAutoShow(390)).toBe(false)
  })
})
