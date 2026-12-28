import { describe, expect, it } from '@effect/vitest'
import { Duration, Effect, Fiber, Stream } from 'effect'
import { TestClock } from 'effect/testing'
import {
  deviceCockpitClose,
  deviceCockpitLiveInput,
  deviceCockpitLiveTicket,
  deviceCockpitLiveVideo,
  deviceCockpitOpen,
  deviceCockpitServiceStatus,
  deviceCockpitSettingsRead,
  deviceCockpitSettingsSave,
  deviceCockpitShutdown,
  deviceCockpitStateRefresh,
  deviceCockpitToolsInstall,
  deviceCockpitToolsPlan,
} from './contracts/operations/index.ts'
import { decodeLiveFrameChunk } from './domain/device-live.ts'
import { asDeviceId } from './domain/device-values.ts'
import { pageHandlerEntries } from './server/handlers/index.ts'
import { makeFakeDeviceService } from './testing/fake-device-service.ts'
import { FAKE_LIVE_FRAME_INTERVAL_MS } from './testing/fake-live-fixture.ts'
import { invokeAs, kernelForEntries, streamAs } from './testing/handler-kernel.ts'
import { personInvocation, serviceInvocation } from './testing/test-invocations.ts'

describe('device cockpit wiring through the kernel with the fake service', () => {
  it.effect('walks setup, open, live picture, input, close and shutdown through page operations', () =>
    Effect.gen(function* () {
      const service = yield* makeFakeDeviceService()
      const kernel = kernelForEntries(pageHandlerEntries(service))
      expect(yield* invokeAs(kernel, personInvocation, deviceCockpitServiceStatus, {})).toEqual({ state: 'off' })
      const defaults = yield* invokeAs(kernel, personInvocation, deviceCockpitSettingsRead, {})
      expect(defaults).toMatchObject({ useDevices: false, agentAccess: false, onboardingCompleted: false })

      const plan = yield* invokeAs(kernel, personInvocation, deviceCockpitToolsPlan, {})
      expect(plan.tools.map(tool => [tool.name, tool.version])).toEqual([
        ['hub', '0.26.1'],
        ['agent', '0.22.0'],
        ['androidPhoneHelper', '4.0'],
      ])
      yield* invokeAs(kernel, personInvocation, deviceCockpitToolsInstall, { tool: 'hub', confirm: true })
      const saved = yield* invokeAs(kernel, personInvocation, deviceCockpitSettingsSave, { useDevices: true })
      expect(saved).toMatchObject({ useDevices: true, onboardingCompleted: true })

      const listed = yield* invokeAs(kernel, personInvocation, deviceCockpitStateRefresh, {})
      expect(listed.service).toEqual({ state: 'ready', detail: null })
      expect(listed.devices.map(device => device.name)).toContain('Demo iPhone 1')
      const demo = asDeviceId('fake-ios-phone')
      const session = yield* invokeAs(kernel, personInvocation, deviceCockpitOpen, { threadId: 'thread-1', deviceId: demo, platform: 'ios' })
      expect(session).toMatchObject({ threadId: 'thread-1', deviceId: demo, platform: 'ios', openedBy: 'person' })

      const ticket = yield* invokeAs(kernel, personInvocation, deviceCockpitLiveTicket, { threadId: 'thread-1', deviceId: demo, media: 'h264' })
      expect(ticket.viewerId.length).toBeGreaterThan(0)
      expect(
        yield* invokeAs(kernel, personInvocation, deviceCockpitLiveInput, {
          viewerId: ticket.viewerId,
          batchSeq: 0,
          events: [{ _tag: 'pointer', action: 'begin', x: 0.5, y: 0.5 }],
        }),
      ).toEqual({ batchSeq: 0 })
      const fiber = yield* Effect.forkChild(
        Stream.runCollect(Stream.take(streamAs(kernel, serviceInvocation, deviceCockpitLiveVideo, { ticket: ticket.ticket }), 4)),
      )
      for (let index = 0; index < 4; index += 1) {
        yield* TestClock.adjust(Duration.millis(FAKE_LIVE_FRAME_INTERVAL_MS + 1))
      }
      const chunks = Array.from(yield* Fiber.join(fiber)) as ReadonlyArray<Uint8Array>
      let rest: Uint8Array = new Uint8Array(0)
      const frames = []
      for (const chunk of chunks) {
        const step = decodeLiveFrameChunk(rest, chunk)
        expect(step.error).toBeNull()
        frames.push(...step.frames)
        rest = step.rest
      }
      expect(frames.map(frame => frame._tag)).toEqual(['screen', 'decoder', 'key', 'delta'])

      expect(yield* invokeAs(kernel, personInvocation, deviceCockpitClose, { threadId: 'thread-1', deviceId: demo })).toEqual({
        closedSessions: 1,
        poweredOff: false,
      })
      expect(yield* invokeAs(kernel, personInvocation, deviceCockpitShutdown, { deviceId: demo, platform: 'ios' })).toEqual({ poweredOff: true })
      const stopped = yield* invokeAs(kernel, personInvocation, deviceCockpitStateRefresh, {})
      expect(stopped.devices.find(device => device.id === demo)?.booted).toBe(false)
    }),
  )
})
