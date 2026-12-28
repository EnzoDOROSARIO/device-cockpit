import { Schema } from 'effect'
import type { LiveInputEvent } from '../../domain/device-input.ts'
import type { DeviceOrientation } from '../../domain/device-values.ts'

const FunctionSchema = <A extends (...args: Array<never>) => void>() => Schema.declare((value: unknown): value is A => typeof value === 'function')
export interface DeviceInputControl {
  readonly sendTouch: (events: ReadonlyArray<LiveInputEvent>) => void
  readonly sendButton: (button: 'home' | 'back' | 'recents' | 'power') => void
  readonly rotate: () => void
  readonly reconnect: () => void
}

const InputControlSchema = Schema.declare(
  (value: unknown): value is DeviceInputControl | null =>
    value === null ||
    (typeof value === 'object' &&
      value !== null &&
      'sendTouch' in value &&
      typeof value.sendTouch === 'function' &&
      'sendButton' in value &&
      typeof value.sendButton === 'function' &&
      'rotate' in value &&
      typeof value.rotate === 'function' &&
      'reconnect' in value &&
      typeof value.reconnect === 'function'),
)
export interface PictureSource {
  readonly canvas: HTMLCanvasElement
  readonly stream: 'h264' | 'jpeg'
  readonly orientation: DeviceOrientation
}
export interface DeviceWorkspaceCallbacks {
  readonly onSendInput?: (event: LiveInputEvent) => void
  readonly onFloat?: () => void
  readonly onClosePanel?: () => void
  readonly onPictureSource?: (source: PictureSource | null) => void
}

export const DeviceWorkspacePropsSchema = Schema.Struct({
  threadId: Schema.String,
  deviceId: Schema.String,
  platform: Schema.Literals(['ios', 'android']),
  deviceName: Schema.String,
  visible: Schema.optionalKey(Schema.Boolean),
  streaming: Schema.optionalKey(Schema.Boolean),
  inputConnected: Schema.optionalKey(Schema.Boolean),
  streamH264: Schema.optionalKey(Schema.Boolean),
  webglAvailable: Schema.optionalKey(Schema.Boolean),
  accessibilityAvailable: Schema.optionalKey(Schema.Boolean),
  viewerId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  control: Schema.optionalKey(InputControlSchema),
  onSendInput: Schema.optionalKey(FunctionSchema<(event: LiveInputEvent) => void>()),
  onFloat: Schema.optionalKey(FunctionSchema<() => void>()),
  onClosePanel: Schema.optionalKey(FunctionSchema<() => void>()),
  onPictureSource: Schema.optionalKey(FunctionSchema<(source: PictureSource | null) => void>()),
  renderScreen: Schema.optionalKey(Schema.Unknown),
})
export type DeviceWorkspaceProps = typeof DeviceWorkspacePropsSchema.Type
