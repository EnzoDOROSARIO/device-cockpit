import { Schema } from 'effect'
import {
  Appearance,
  ColorFilter,
  DeviceOrientation,
  FoldPosture,
  FoldShape,
  FoldStance,
  Latitude,
  LiquidGlass,
  Longitude,
  PermissionDecision,
  PermissionName,
  TextSize,
  ToggleSetting,
} from './device-values.ts'

const TrimmedNonEmptyString = Schema.String.check(Schema.isNonEmpty(), Schema.isTrimmed())

export const DeviceAction = Schema.Union([
  Schema.TaggedStruct('setAppearance', { value: Appearance }),
  Schema.TaggedStruct('setTextSize', { value: TextSize }),
  Schema.TaggedStruct('setToggle', { setting: ToggleSetting, value: Schema.Boolean }),
  Schema.TaggedStruct('setLiquidGlass', { value: LiquidGlass }),
  Schema.TaggedStruct('setColorFilter', { value: ColorFilter }),
  Schema.TaggedStruct('setOrientation', { value: DeviceOrientation }),
  Schema.TaggedStruct('setLocation', { latitude: Latitude, longitude: Longitude }),
  Schema.TaggedStruct('clearLocation', {}),
  Schema.TaggedStruct('setPermission', { appId: TrimmedNonEmptyString, permission: PermissionName, decision: PermissionDecision }),
  Schema.TaggedStruct('openUrl', { url: TrimmedNonEmptyString }),
  Schema.TaggedStruct('launchApp', { appId: TrimmedNonEmptyString }),
  Schema.TaggedStruct('terminateApp', { appId: TrimmedNonEmptyString }),
  Schema.TaggedStruct('sendPush', {
    appId: TrimmedNonEmptyString,
    payload: Schema.Union([Schema.String, Schema.Record(Schema.String, Schema.Json)]),
  }),
  Schema.TaggedStruct('shake', {}),
  Schema.TaggedStruct('setDuoFoldShape', { shape: FoldShape }),
  Schema.TaggedStruct('setDuoStance', { stance: FoldStance }),
  Schema.TaggedStruct('setFoldPosture', { posture: FoldPosture }),
])
export type DeviceAction = typeof DeviceAction.Type
export type DeviceActionTag = DeviceAction['_tag']

type PlatformSupport = Readonly<Record<'ios' | 'android', boolean>>

export const deviceActionPlatformSupport: Readonly<Record<DeviceActionTag, PlatformSupport>> = {
  setAppearance: { ios: true, android: true },
  setTextSize: { ios: true, android: true },
  setToggle: { ios: true, android: true },
  setLiquidGlass: { ios: true, android: false },
  setColorFilter: { ios: true, android: false },
  setOrientation: { ios: false, android: true },
  setLocation: { ios: true, android: true },
  clearLocation: { ios: true, android: true },
  setPermission: { ios: true, android: true },
  openUrl: { ios: true, android: true },
  launchApp: { ios: true, android: true },
  terminateApp: { ios: true, android: true },
  sendPush: { ios: true, android: false },
  shake: { ios: false, android: false },
  setDuoFoldShape: { ios: true, android: false },
  setDuoStance: { ios: true, android: false },
  setFoldPosture: { ios: false, android: true },
}

export const toggleSettingPlatformSupport: Readonly<Record<ToggleSetting, PlatformSupport>> = {
  reduceMotion: { ios: true, android: true },
  increaseContrast: { ios: true, android: false },
  reduceTransparency: { ios: true, android: false },
  showBorders: { ios: true, android: false },
  voiceOver: { ios: true, android: false },
  networkEnabled: { ios: false, android: true },
}

export const permissionPlatformSupport: Readonly<Record<PermissionName, PlatformSupport>> = {
  camera: { ios: true, android: true },
  microphone: { ios: true, android: true },
  photos: { ios: true, android: true },
  contacts: { ios: true, android: true },
  calendar: { ios: true, android: true },
  reminders: { ios: true, android: false },
  location: { ios: true, android: true },
  notifications: { ios: true, android: true },
  motion: { ios: true, android: true },
  'media-library': { ios: true, android: false },
  faceid: { ios: true, android: false },
}

const permissionLabels: Readonly<Record<PermissionName, Readonly<Record<'ios' | 'android', string>>>> = {
  camera: { ios: 'Camera', android: 'Camera' },
  microphone: { ios: 'Microphone', android: 'Microphone' },
  photos: { ios: 'Photos', android: 'Photos' },
  contacts: { ios: 'Contacts', android: 'Contacts' },
  calendar: { ios: 'Calendar', android: 'Calendar' },
  reminders: { ios: 'Reminders', android: 'Reminders' },
  location: { ios: 'Location', android: 'Location' },
  notifications: { ios: 'Notifications', android: 'Notifications' },
  motion: { ios: 'Motion', android: 'Physical activity' },
  'media-library': { ios: 'Media library', android: 'Media library' },
  faceid: { ios: 'Face ID', android: 'Face ID' },
}

export const permissionLabel = (platform: 'ios' | 'android', permission: PermissionName): string => permissionLabels[permission][platform]

export const toggleSettingSupportedOn = (platform: 'ios' | 'android', setting: ToggleSetting): boolean => toggleSettingPlatformSupport[setting][platform]

export const permissionSupportedOn = (platform: 'ios' | 'android', permission: PermissionName): boolean => permissionPlatformSupport[permission][platform]

export const actionSupportedOn = (platform: 'ios' | 'android', action: DeviceAction): boolean => {
  if (!deviceActionPlatformSupport[action._tag][platform]) {
    return false
  }
  if (action._tag === 'setToggle') {
    return toggleSettingSupportedOn(platform, action.setting)
  }
  if (action._tag === 'setPermission') {
    return permissionSupportedOn(platform, action.permission)
  }
  return true
}
