import type { Component } from '@effect/ui'
import { HtmlPlay } from '@effect/ui/html/testing'
import { TestHost } from '@effect/ui/testing'
import { describe, expect, it } from '@effect/vitest'
import { Effect, Layer, Stream } from 'effect'
import { IslandParams } from '@notrecode/web-plugin'
import type { KernelClient } from '@notrecode/web-plugin/client'
import { deviceCockpitSettingsRead, deviceCockpitStateWatch, deviceCockpitToolsPlan } from '../../contracts/operations/index.ts'
import { defaultDeviceCockpitSettings } from '../../domain/device-settings.ts'
import { answerOperation, makeFakeKernelClient, streamOperation } from '../testing/fake-kernel-client.ts'
import { iosPhone, readyState, sessionOf, targetParams } from '../testing/device-fixtures.ts'
import { DevicePanel } from './device-panel.ts'
import { DEVICE_FLOATING_REQUEST_EVENT, decodeDeviceFloatingRequest } from './device-floating-requests.ts'
import type { DeviceFloatingRequest } from './device-floating-requests.ts'

type ProvidedPanel =
  typeof DevicePanel extends Component.Component<infer Name, infer Props, infer Model, infer Msg, infer Events, infer _R, infer V, infer L, infer Sl>
    ? Component.Component<Name, Props, Model, Msg, Events, IslandParams | KernelClient, V, L, Sl>
    : never

const Panel: ProvidedPanel = DevicePanel

describe('DevicePanel play', () => {
  it('runs the docked request from the provided panel when it shows a device', async () => {
    const target = new EventTarget()
    const received: Array<DeviceFloatingRequest> = []
    target.addEventListener(DEVICE_FLOATING_REQUEST_EVENT, event => {
      if (!('detail' in event)) {
        return
      }
      const request = decodeDeviceFloatingRequest(event.detail)
      if (request !== null) {
        received.push(request)
      }
    })
    const holder = globalThis as { window?: unknown }
    const hadWindow = Object.hasOwn(globalThis, 'window')
    const previousWindow = holder.window
    holder.window = target
    const state = readyState({
      revision: 1,
      sessions: [sessionOf({ threadId: 'thread-1', deviceId: iosPhone, platform: 'ios' })],
    })
    const kernel = makeFakeKernelClient([
      streamOperation(deviceCockpitStateWatch, () => Stream.concat(Stream.make(state), Stream.never)),
      answerOperation(deviceCockpitSettingsRead, () => Effect.succeed(defaultDeviceCockpitSettings)),
      answerOperation(deviceCockpitToolsPlan, () => Effect.succeed({ tools: [] })),
    ])
    try {
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            yield* HtmlPlay.make(Panel, {})
            yield* TestHost.settle
            expect(received).toContainEqual({
              _tag: 'docked',
              threadId: 'thread-1',
              platform: 'ios',
              deviceId: iosPhone,
            })
          }),
        ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), Layer.succeed(IslandParams, targetParams('thread-1', 'ios', iosPhone)), kernel.layer))),
      )
    } finally {
      if (hadWindow) {
        holder.window = previousWindow
      } else {
        delete holder.window
      }
    }
  })
})
