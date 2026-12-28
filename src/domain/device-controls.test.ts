import { describe, expect, it } from '@effect/vitest'
import {
  androidFoldOptions,
  androidOrientationOptions,
  androidRotateOptions,
  appearanceTooltip,
  colorFilterOptions,
  duoShapeOptions,
  duoStanceOptions,
  formatEventTime,
  isDuoDevice,
  locationFixFromInput,
  locationPresets,
  nextAppearance,
  nextIosOrientation,
  parseLatitude,
  parseLongitude,
  permissionOptions,
  railEntries,
  sanitizeScreenshotName,
  screenshotFileName,
  textSizeOptions,
  toggleOptions,
  toolsSectionOrder,
} from './device-controls.ts'

describe('device controls rules', () => {
  it('orders the rail controls for iOS and Android', () => {
    expect(railEntries('ios').map(entry => (entry.kind === 'divider' ? '|' : entry.id))).toEqual([
      'home',
      'rotate',
      '|',
      'appearance',
      'textSize',
      'tools',
      'screenshot',
      'more',
      '|',
      'view3d',
      'flat',
    ])
    expect(railEntries('android').map(entry => (entry.kind === 'divider' ? '|' : entry.id))).toEqual([
      'home',
      'back',
      'recents',
      'rotate',
      '|',
      'appearance',
      'textSize',
      'tools',
      'screenshot',
      'more',
      '|',
      'view3d',
      'flat',
    ])
  })

  it('cycles iOS orientation and flips appearance', () => {
    expect(nextIosOrientation(null)).toBe('landscape_left')
    expect(nextIosOrientation('portrait')).toBe('landscape_left')
    expect(nextIosOrientation('landscape_left')).toBe('portrait_upside_down')
    expect(nextIosOrientation('portrait_upside_down')).toBe('landscape_right')
    expect(nextIosOrientation('landscape_right')).toBe('portrait')
    expect(appearanceTooltip(null)).toBe('Switch device to dark mode')
    expect(appearanceTooltip('light')).toBe('Switch device to dark mode')
    expect(appearanceTooltip('dark')).toBe('Switch device to light mode')
    expect(nextAppearance(null)).toBe('dark')
    expect(nextAppearance('dark')).toBe('light')
    expect(androidRotateOptions).toEqual([
      { value: 'portrait', label: 'Portrait' },
      { value: 'landscape_left', label: 'Landscape' },
    ])
  })

  it('lists the exact labels of the Tools panel choices', () => {
    expect(textSizeOptions.map(option => option.label)).toEqual(['Small', 'Default', 'Large', 'Extra large'])
    expect(colorFilterOptions.map(option => option.label)).toEqual([
      'None',
      'Grayscale',
      'Red / green (protanopia)',
      'Green / red (deuteranopia)',
      'Blue / yellow (tritanopia)',
    ])
    expect(androidOrientationOptions.map(option => option.label)).toEqual(['Portrait', 'Landscape left', 'Upside down', 'Landscape right'])
    expect(permissionOptions('ios').map(option => option.label)).toEqual([
      'Camera',
      'Microphone',
      'Photos',
      'Contacts',
      'Calendar',
      'Reminders',
      'Location',
      'Notifications',
      'Motion',
      'Media library',
      'Face ID',
    ])
    expect(permissionOptions('android').map(option => option.label)).toEqual([
      'Camera',
      'Microphone',
      'Photos',
      'Contacts',
      'Calendar',
      'Location',
      'Notifications',
    ])
    expect(toggleOptions('ios').map(option => [option.value, option.label])).toEqual([
      ['reduceMotion', 'Reduce Motion'],
      ['increaseContrast', 'Increase Contrast'],
      ['reduceTransparency', 'Reduce Transparency'],
      ['showBorders', 'Show Borders'],
      ['voiceOver', 'VoiceOver'],
    ])
    expect(toggleOptions('android').map(option => [option.value, option.label])).toEqual([
      ['reduceMotion', 'Reduce Motion'],
      ['networkEnabled', 'Network'],
    ])
    expect(toolsSectionOrder('ios')).toEqual(['app', 'platform', 'accessibility', 'location', 'permissions', 'push', 'eventLog'])
    expect(toolsSectionOrder('android')).toEqual(['app', 'platform', 'accessibility', 'location', 'permissions'])
  })

  it('validates location input and keeps the five fixed presets', () => {
    expect(locationPresets.map(preset => [preset.label, preset.latitude, preset.longitude])).toEqual([
      ['San Francisco', '37.7749', '-122.4194'],
      ['New York', '40.7128', '-74.006'],
      ['London', '51.5074', '-0.1278'],
      ['Stockholm', '59.3293', '18.0686'],
      ['Tokyo', '35.6762', '139.6503'],
    ])
    expect(locationFixFromInput('37.7749', '-122.4194')).toEqual({ latitude: 37.7749, longitude: -122.4194 })
    expect(locationFixFromInput('', '10')).toBeNull()
    expect(locationFixFromInput('  ', '0')).toBeNull()
    expect(locationFixFromInput('90.1', '0')).toBeNull()
    expect(locationFixFromInput('-90', '0')).toEqual({ latitude: -90, longitude: 0 })
    expect(locationFixFromInput('0', '180')).toEqual({ latitude: 0, longitude: 180 })
    expect(locationFixFromInput('0', '-180.5')).toBeNull()
    expect(parseLatitude('abc')).toBeNull()
    expect(parseLatitude('1e2')).toBeNull()
    expect(parseLongitude(' .5 ')).toBe(0.5)
  })

  it('names fold controls for the Duo stance and Android posture', () => {
    expect(isDuoDevice('iPhone Duo')).toBe(true)
    expect(isDuoDevice('Fake iPhone Duo')).toBe(true)
    expect(isDuoDevice('iPhone 17')).toBe(false)
    expect(duoShapeOptions('laptop').map(option => option.label)).toEqual(['Closed', 'Open', 'Laptop'])
    expect(duoShapeOptions('tent').map(option => option.label)).toEqual(['Closed', 'Open', 'Book'])
    expect(duoShapeOptions(null).map(option => option.label)).toEqual(['Closed', 'Open', 'Laptop'])
    expect(duoStanceOptions.map(option => option.label)).toEqual(['Laptop stand', 'Tent stand'])
    expect(androidFoldOptions.map(option => [option.value, option.label])).toEqual([
      ['closed', 'Fold device'],
      ['open', 'Unfold device'],
    ])
  })

  it('sanitizes screenshot names, timestamps them and formats event times', () => {
    expect(sanitizeScreenshotName('Fake iPhone 17')).toBe('Fake-iPhone-17')
    expect(sanitizeScreenshotName('../evil/name')).toBe('evil-name')
    expect(sanitizeScreenshotName('   ')).toBe('device')
    expect(screenshotFileName('Fake iPhone 17', Date.UTC(2026, 11, 28, 9, 5, 7, 123))).toBe('Fake-iPhone-17-2026-12-28-09-05-07-123.png')
    const at = new Date(2026, 0, 2, 3, 4, 5).getTime()
    expect(formatEventTime(at)).toBe('03:04:05')
  })
})
