import { UiSchema } from '@effect/ui'
import { Schema } from 'effect'
import { DeviceServiceStatus } from '../../domain/device-service.ts'
import { DeviceStatusUnreadable } from '../queries/device-status.ts'

export const DevicePanelMessage = UiSchema.TaggedEnum({
  CompletedReadPanelParams: { params: Schema.Record(Schema.String, Schema.String) },
  SucceededReadDeviceStatus: { status: DeviceServiceStatus },
  FailedReadDeviceStatus: { failure: DeviceStatusUnreadable },
  ClickedRetry: {},
})
export type DevicePanelMessage = typeof DevicePanelMessage.Type
