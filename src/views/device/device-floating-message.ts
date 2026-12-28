import { UiSchema } from '@effect/ui'
import { Schema } from 'effect'
import { DeviceCockpitState, DeviceSession } from '../../domain/device-state.ts'

export const FloatingRectSchema = Schema.Struct({
  left: Schema.Finite,
  top: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
})

export const FloatingBoundsSchema = Schema.Struct({
  left: Schema.Finite,
  top: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
})

const nonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const DeviceFloatingMessage = UiSchema.TaggedEnum({
  Configured: { threadId: Schema.String },
  ReceivedState: { state: DeviceCockpitState },
  StateStreamFailed: {},
  ReconnectWatch: {},
  SettingsRead: {
    requestId: nonNegativeInt,
    sessions: Schema.Array(DeviceSession),
    autoShowFloating: Schema.Boolean,
  },
  SettingsFailed: { requestId: nonNegativeInt },
  WindowBounds: { bounds: FloatingBoundsSchema },
  Moved: { left: Schema.Finite, top: Schema.Finite },
  Resized: { rect: FloatingRectSchema },
  PillOpenChanged: { open: Schema.Boolean },
  ClickedOpenInPanel: {},
  ClickedClose: {},
})
export type DeviceFloatingMessage = typeof DeviceFloatingMessage.Type
