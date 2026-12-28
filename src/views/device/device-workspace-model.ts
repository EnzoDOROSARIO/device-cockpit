import { Schema } from 'effect'
import { DeviceDetail } from '../../domain/device-detail.ts'
import { AccessibilitySnapshot, DeviceEventLogEntry } from '../../domain/device-info.ts'
import { PermissionName } from '../../domain/device-values.ts'
import { DeviceWorkspaceMenu } from './device-workspace-message.ts'
import { initialLiveScreenState, LiveScreenState as LiveScreenStateSchema } from './live-screen-state.ts'
import type { DeviceWorkspaceProps } from './device-workspace-types.ts'

const ScreenshotModel = Schema.Struct({
  bytes: Schema.Uint8Array,
  fileName: Schema.String,
})

export const DeviceWorkspaceModel = Schema.Struct({
  detail: Schema.NullOr(DeviceDetail),
  detailReading: Schema.Boolean,
  detailFailed: Schema.NullOr(Schema.String),
  wasVisible: Schema.Boolean,
  retryRequested: Schema.Boolean,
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
  viewMode: Schema.Literals(['flat', '3d']),
  restoreSeq: Schema.Finite,
  webglLost: Schema.Boolean,
  live: LiveScreenStateSchema,
})
export type DeviceWorkspaceModel = typeof DeviceWorkspaceModel.Type

export const initialDeviceWorkspaceModel = (viewMode: 'flat' | '3d' = 'flat', wasVisible = true): DeviceWorkspaceModel => ({
  detail: null,
  detailReading: true,
  detailFailed: null,
  wasVisible,
  retryRequested: false,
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
  viewMode,
  restoreSeq: 0,
  webglLost: false,
  live: initialLiveScreenState,
})

export const visibleOf = (props: DeviceWorkspaceProps): boolean => props.visible !== false
export const streamingOf = (props: DeviceWorkspaceProps): boolean => props.streaming !== false

export const canAct = (model: DeviceWorkspaceModel, props: DeviceWorkspaceProps): boolean =>
  model.detail !== null && model.pendingAction === null && visibleOf(props)
