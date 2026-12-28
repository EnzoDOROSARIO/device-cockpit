import { PORTRAIT_ASPECT } from './device-live-display.ts'
import type { DevicePlatform } from './device-values.ts'

export const FLOATING_EDGE_GAP = 12
export const FLOATING_DEFAULT_BOX = 320
export const FLOATING_TAP_SLOP = 6
export const FLOATING_MIN_LONG_SIDE = 240
export const FLOATING_MIN_SHORT_SIDE = 150
export const FLOATING_SHEET_MAX_WIDTH = 980
export const FLOATING_DEFAULT_RADIUS = 12
export const FLOATING_ANDROID_RADIUS_RATIO = 0.14
export const FLOATING_RESIZE_HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const
export type FloatingResizeHandle = (typeof FLOATING_RESIZE_HANDLES)[number]

export const isFloatingResizeHandle = (value: string): value is FloatingResizeHandle => FLOATING_RESIZE_HANDLES.some(handle => handle === value)

export interface FloatingSize {
  readonly width: number
  readonly height: number
}

export interface FloatingRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface FloatingBounds {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface FloatingPoint {
  readonly x: number
  readonly y: number
}

const finite = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback)

const aspectOf = (aspect: number): number => (Number.isFinite(aspect) && aspect > 0 ? aspect : PORTRAIT_ASPECT.ios)

const clampAxis = (value: number, minimum: number, maximum: number): number => {
  if (maximum < minimum) {
    return minimum
  }
  return Math.min(maximum, Math.max(minimum, value))
}

export const floatingAspect = (platform: DevicePlatform): number => PORTRAIT_ASPECT[platform]

export const floatingPageAllowsAutoShow = (pageWidth: number): boolean => Number.isFinite(pageWidth) && pageWidth > FLOATING_SHEET_MAX_WIDTH

export const floatingMinimumSize = (aspect: number): FloatingSize => {
  const ratio = aspectOf(aspect)
  const width = Math.max(FLOATING_MIN_SHORT_SIDE * Math.max(1, ratio), FLOATING_MIN_LONG_SIDE * Math.min(1, ratio))
  return { width, height: width / ratio }
}

export const defaultFloatingSize = (aspect: number): FloatingSize => {
  const ratio = aspectOf(aspect)
  const fittedWidth = Math.min(FLOATING_DEFAULT_BOX, FLOATING_DEFAULT_BOX * ratio)
  const minimum = floatingMinimumSize(ratio)
  const width = Math.max(minimum.width, fittedWidth)
  return { width, height: width / ratio }
}

export interface FloatingLimits {
  readonly minWidth: number
  readonly maxWidth: number
  readonly minHeight: number
  readonly maxHeight: number
}

export const floatingLimits = (bounds: FloatingBounds, aspect: number): FloatingLimits => {
  const ratio = aspectOf(aspect)
  const innerWidth = Math.max(1, finite(bounds.width, 1) - FLOATING_EDGE_GAP * 2)
  const innerHeight = Math.max(1, finite(bounds.height, 1) - FLOATING_EDGE_GAP * 2)
  const maxWidth = Math.max(1, Math.min(innerWidth, innerHeight * ratio))
  const minimum = floatingMinimumSize(ratio)
  const minWidth = Math.min(minimum.width, maxWidth)
  return { minWidth, maxWidth, minHeight: minWidth / ratio, maxHeight: maxWidth / ratio }
}

export const clampFloatingRect = (rect: FloatingRect, bounds: FloatingBounds, aspect: number): FloatingRect => {
  const ratio = aspectOf(aspect)
  const limits = floatingLimits(bounds, ratio)
  const width = Math.round(clampAxis(finite(rect.width, limits.minWidth), limits.minWidth, limits.maxWidth))
  const height = Math.max(1, Math.round(width / ratio))
  const minLeft = finite(bounds.left, 0) + FLOATING_EDGE_GAP
  const minTop = finite(bounds.top, 0) + FLOATING_EDGE_GAP
  const maxLeft = finite(bounds.left, 0) + finite(bounds.width, 1) - FLOATING_EDGE_GAP - width
  const maxTop = finite(bounds.top, 0) + finite(bounds.height, 1) - FLOATING_EDGE_GAP - height
  return {
    left: Math.round(clampAxis(finite(rect.left, minLeft), minLeft, maxLeft)),
    top: Math.round(clampAxis(finite(rect.top, minTop), minTop, maxTop)),
    width,
    height,
  }
}

export const defaultFloatingRect = (bounds: FloatingBounds, aspect: number): FloatingRect => {
  const ratio = aspectOf(aspect)
  const limits = floatingLimits(bounds, ratio)
  const size = defaultFloatingSize(ratio)
  const width = Math.round(clampAxis(size.width, limits.minWidth, limits.maxWidth))
  const height = Math.max(1, Math.round(width / ratio))
  const left = finite(bounds.left, 0) + finite(bounds.width, 1) - FLOATING_EDGE_GAP - width
  const top = finite(bounds.top, 0) + finite(bounds.height, 1) - FLOATING_EDGE_GAP - height
  return clampFloatingRect({ left, top, width, height }, bounds, ratio)
}

export const moveFloatingRect = (rect: FloatingRect, deltaX: number, deltaY: number, bounds: FloatingBounds): FloatingRect => {
  const minLeft = finite(bounds.left, 0) + FLOATING_EDGE_GAP
  const minTop = finite(bounds.top, 0) + FLOATING_EDGE_GAP
  const maxLeft = finite(bounds.left, 0) + finite(bounds.width, 1) - FLOATING_EDGE_GAP - rect.width
  const maxTop = finite(bounds.top, 0) + finite(bounds.height, 1) - FLOATING_EDGE_GAP - rect.height
  return {
    ...rect,
    left: Math.round(clampAxis(rect.left + finite(deltaX, 0), minLeft, maxLeft)),
    top: Math.round(clampAxis(rect.top + finite(deltaY, 0), minTop, maxTop)),
  }
}

export const dragFloatingRect = (
  rect: FloatingRect,
  from: FloatingPoint,
  to: FloatingPoint,
  bounds: FloatingBounds,
  slop: number = FLOATING_TAP_SLOP,
): FloatingRect => {
  const deltaX = finite(to.x, 0) - finite(from.x, 0)
  const deltaY = finite(to.y, 0) - finite(from.y, 0)
  const threshold = Number.isFinite(slop) && slop >= 0 ? slop : FLOATING_TAP_SLOP
  if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < threshold) {
    return rect
  }
  return moveFloatingRect(rect, deltaX, deltaY, bounds)
}

export const resizeFloatingRect = (
  rect: FloatingRect,
  handle: FloatingResizeHandle,
  from: FloatingPoint,
  to: FloatingPoint,
  bounds: FloatingBounds,
  aspect: number,
): FloatingRect => {
  const ratio = aspectOf(aspect)
  const deltaX = finite(to.x, 0) - finite(from.x, 0)
  const deltaY = finite(to.y, 0) - finite(from.y, 0)
  const west = handle.includes('w')
  const east = handle.includes('e')
  const north = handle.includes('n')
  const south = handle.includes('s')
  const horizontal = west || east
  const vertical = north || south
  const widthFromX = rect.width + (east ? deltaX : west ? -deltaX : 0)
  const widthFromY = (rect.height + (south ? deltaY : north ? -deltaY : 0)) * ratio
  const candidateWidth =
    horizontal && vertical
      ? Math.abs(widthFromX - rect.width) >= Math.abs(widthFromY - rect.width)
        ? widthFromX
        : widthFromY
      : horizontal
        ? widthFromX
        : widthFromY
  const innerLeft = finite(bounds.left, 0) + FLOATING_EDGE_GAP
  const innerTop = finite(bounds.top, 0) + FLOATING_EDGE_GAP
  const innerRight = finite(bounds.left, 0) + finite(bounds.width, 1) - FLOATING_EDGE_GAP
  const innerBottom = finite(bounds.top, 0) + finite(bounds.height, 1) - FLOATING_EDGE_GAP
  let maxWidth = Math.max(1, Math.min(innerRight - innerLeft, (innerBottom - innerTop) * ratio))
  if (west) {
    maxWidth = Math.min(maxWidth, rect.left + rect.width - innerLeft)
  } else if (east) {
    maxWidth = Math.min(maxWidth, innerRight - rect.left)
  }
  if (north) {
    maxWidth = Math.min(maxWidth, (rect.top + rect.height - innerTop) * ratio)
  } else if (south) {
    maxWidth = Math.min(maxWidth, (innerBottom - rect.top) * ratio)
  }
  maxWidth = Math.max(1, maxWidth)
  const minimum = floatingMinimumSize(ratio)
  const minWidth = Math.min(minimum.width, maxWidth)
  const width = Math.round(clampAxis(finite(candidateWidth, rect.width), minWidth, maxWidth))
  const height = Math.max(1, Math.round(width / ratio))
  const left = west ? rect.left + rect.width - width : rect.left
  const top = north ? rect.top + rect.height - height : rect.top
  return {
    left: Math.round(clampAxis(left, innerLeft, innerRight - width)),
    top: Math.round(clampAxis(top, innerTop, innerBottom - height)),
    width,
    height,
  }
}

export const floatingCornerRadius = (platform: DevicePlatform, width: number, height: number): number => {
  if (platform !== 'android') {
    return FLOATING_DEFAULT_RADIUS
  }
  const shortSide = Math.max(0, Math.min(finite(width, 0), finite(height, 0)))
  return Math.max(FLOATING_DEFAULT_RADIUS, Math.round(shortSide * FLOATING_ANDROID_RADIUS_RATIO))
}

export const floatingDragHandleInset = (radius: number): number => Math.max(8, Math.round(Math.max(0, finite(radius, 0)) * 0.55))

export const floatingDragHandleSize = (coarsePointer: boolean): number => (coarsePointer ? 32 : 12)

export const floatingPillOffset = (coarsePointer: boolean): number => (coarsePointer ? 10 : 0)
