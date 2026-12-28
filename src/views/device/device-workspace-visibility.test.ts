import { describe, expect, it } from '@effect/vitest'
import { workspaceIsVisible } from './device-workspace-visibility.ts'

describe('workspace visibility', () => {
  it('is true only when the page is shown, the panel intersects and its box has size', () => {
    expect(workspaceIsVisible({ visibilityState: 'visible' }, { width: 300, height: 500 }, true)).toBe(true)
    expect(workspaceIsVisible({ visibilityState: 'hidden' }, { width: 300, height: 500 }, true)).toBe(false)
    expect(workspaceIsVisible({ visibilityState: 'visible' }, { width: 0, height: 500 }, true)).toBe(false)
    expect(workspaceIsVisible({ visibilityState: 'visible' }, { width: 300, height: 0 }, true)).toBe(false)
    expect(workspaceIsVisible({ visibilityState: 'visible' }, { width: 300, height: 500 }, false)).toBe(false)
  })
})
