import { describe, expect, it } from '@effect/vitest'
import { DEVICE_PANEL_PARAMS, buildDevicePanelParams, devicePanelKey } from './device-cockpit-panels.ts'

describe('device panel params', () => {
  it('declares the thread, optional target and composite panel key', () => {
    expect(DEVICE_PANEL_PARAMS).toEqual(['threadId', 'platform', 'deviceId', 'panelKey'])
  })

  it('builds one distinct key per thread and target', () => {
    const picker = buildDevicePanelParams({ threadId: 'thread-1' })
    const pickerOther = buildDevicePanelParams({ threadId: 'thread-2' })
    const ios = buildDevicePanelParams({ threadId: 'thread-1', platform: 'ios', deviceId: 'fake-ios-phone' })
    const iosOther = buildDevicePanelParams({ threadId: 'thread-2', platform: 'ios', deviceId: 'fake-ios-phone' })
    const android = buildDevicePanelParams({ threadId: 'thread-1', platform: 'android', deviceId: 'fake-ios-phone' })
    expect(picker.panelKey).toBe('thread-1:picker')
    expect(pickerOther.panelKey).not.toBe(picker.panelKey)
    expect(ios.panelKey).toBe('thread-1:ios:fake-ios-phone')
    expect(iosOther.panelKey).not.toBe(ios.panelKey)
    expect(android.panelKey).not.toBe(ios.panelKey)
    expect(devicePanelKey({ threadId: 'thread 1', platform: 'ios', deviceId: 'a:b' })).toBe('thread%201:ios:a%3Ab')
    expect(buildDevicePanelParams({ threadId: 't', platform: 'ios' })).toEqual({ threadId: 't', panelKey: 't:picker:ios', platform: 'ios' })
  })
})
