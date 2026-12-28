import { Schema } from 'effect'
import { DeviceDetail } from '../../domain/device-detail.ts'
import { AccessibilitySnapshot, DeviceEventLogEntry } from '../../domain/device-info.ts'
import { LiveInputEvent } from '../../domain/device-input.ts'
import { PermissionName } from '../../domain/device-values.ts'
import { DeviceWorkspaceMenu } from './device-workspace-message.ts'
import type { DeviceWorkspaceProps } from './device-workspace-types.ts'

export const ScreenshotModel = Schema.Struct({
  bytes: Schema.Uint8Array,
  fileName: Schema.String,
})
export type ScreenshotModel = typeof ScreenshotModel.Type

export const DeviceWorkspaceModel = Schema.Struct({
  detail: Schema.NullOr(DeviceDetail),
  detailReading: Schema.Boolean,
  detailFailed: Schema.NullOr(Schema.String),
  pendingAction: Schema.NullOr(Schema.String),
  actionError: Schema.NullOr(Schema.String),
  workspaceError: Schema.NullOr(Schema.String),
  foldError: Schema.NullOr(Schema.String),
  screenshotPending: Schema.Boolean,
  screenshot: Schema.NullOr(ScreenshotModel),
  screenshotSeq: Schema.Finite,
  powerOffPending: Schema.Boolean,
  toolsOpen: Schema.Boolean,
  overlayOn: Schema.Boolean,
  overlayReading: Schema.Boolean,
  accessibility: Schema.NullOr(AccessibilitySnapshot),
  eventLogOpen: Schema.Boolean,
  eventLogEntries: Schema.Array(DeviceEventLogEntry),
  eventLogLoading: Schema.Boolean,
  eventLogError: Schema.NullOr(Schema.String),
  foregroundApp: Schema.NullOr(Schema.String),
  openMenu: DeviceWorkspaceMenu,
  openUrl: Schema.String,
  launchApp: Schema.String,
  latitude: Schema.String,
  longitude: Schema.String,
  permissionAppId: Schema.String,
  permission: PermissionName,
  pushText: Schema.String,
  inputQueue: Schema.Array(LiveInputEvent),
  inputSending: Schema.Boolean,
  inputBatchSeq: Schema.Finite,
  viewMode: Schema.Literals(['flat', '3d']),
  restoreSeq: Schema.Finite,
  webglLost: Schema.Boolean,
})
export type DeviceWorkspaceModel = typeof DeviceWorkspaceModel.Type

export const initialDeviceWorkspaceModel = (viewMode: 'flat' | '3d' = 'flat'): DeviceWorkspaceModel => ({
  detail: null,
  detailReading: true,
  detailFailed: null,
  pendingAction: null,
  actionError: null,
  workspaceError: null,
  foldError: null,
  screenshotPending: false,
  screenshot: null,
  screenshotSeq: 0,
  powerOffPending: false,
  toolsOpen: false,
  overlayOn: false,
  overlayReading: false,
  accessibility: null,
  eventLogOpen: false,
  eventLogEntries: [],
  eventLogLoading: false,
  eventLogError: null,
  foregroundApp: null,
  openMenu: 'none',
  openUrl: '',
  launchApp: '',
  latitude: '',
  longitude: '',
  permissionAppId: '',
  permission: 'camera',
  pushText: '',
  inputQueue: [],
  inputSending: false,
  inputBatchSeq: 0,
  viewMode,
  restoreSeq: 0,
  webglLost: false,
})

export const visibleOf = (props: DeviceWorkspaceProps): boolean => props.visible !== false
export const streamingOf = (props: DeviceWorkspaceProps): boolean => props.streaming !== false
export const inputConnectedOf = (props: DeviceWorkspaceProps): boolean => props.inputConnected !== false
export const streamH264Of = (props: DeviceWorkspaceProps): boolean => props.streamH264 !== false
export const webglAvailableOf = (props: DeviceWorkspaceProps): boolean => props.webglAvailable !== false

export const canAct = (model: DeviceWorkspaceModel, props: DeviceWorkspaceProps): boolean =>
  model.detail !== null && model.pendingAction === null && visibleOf(props)
