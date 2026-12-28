import { defineOperation } from '@notrecode/kernel/operation'
import { DeviceCockpitOperationError } from '../../domain/device-errors.ts'
import { LiveInputAck, LiveInputBatch } from '../../domain/device-input.ts'

export const deviceCockpitLiveInput = defineOperation({
  id: 'deviceCockpit.live.input',
  kind: 'mutation',
  description: 'Send one ordered batch of live input events for a viewer.',
  input: LiveInputBatch,
  output: LiveInputAck,
  error: DeviceCockpitOperationError,
})

export const deviceCockpitLiveInputOperations = [deviceCockpitLiveInput] as const
