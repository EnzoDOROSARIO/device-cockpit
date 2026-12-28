import { contribute } from '@notrecode/kernel/contribution'
import { definePlugin } from '@notrecode/kernel/plugin'
import { whenLoaded } from '@notrecode/kernel/when-loaded'
import { exposeTools, toolsExposed } from '@notrecode/runtime-contracts/exposure'
import { contributeHttpStream } from '@notrecode/runtime-contracts/http-streams'
import { contributeUi } from '@notrecode/runtime-contracts/ui'
import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { serveUiFolder } from '@notrecode/runtime-contracts/ui-host'
import { Context, Effect, Layer } from 'effect'
import { deviceAgentOperations } from './contracts/device-agent-operations.ts'
import { deviceCockpitOperations } from './contracts/device-cockpit-operations.ts'
import { deviceCockpitLiveVideo } from './contracts/operations/live-video.ts'
import { deviceCockpitPluginId } from './domain/device-cockpit-identity.ts'
import { agentInstructionsContribution } from './server/agent-instructions-contribution.ts'
import { filterDeviceAgentExposuresForCaller } from './server/device-agent-exposure.ts'
import { deviceAgentExposures, deviceCockpitViewExposures } from './exposures.ts'
import { deviceAgentHandlerEntries, pageHandlerEntries } from './server/handlers/index.ts'
import { pageContributions } from './server/plugin-contributions.ts'
import { DeviceService } from './server/device-service.ts'
import { threadCleanupContributions } from './server/thread-observers.ts'
import { deviceCockpitUiContributions } from './ui-metadata.ts'

export interface DeviceCockpitPluginOptions<E = never, R = never> {
  readonly deviceServiceLayer: Layer.Layer<DeviceService, E, R>
  readonly extraUiContributions?: ReadonlyArray<UiContribution>
}

export const buildDeviceCockpitPlugin = <E = never, R = never>(options: DeviceCockpitPluginOptions<E, R>) =>
  definePlugin({
    id: deviceCockpitPluginId,
    version: '0.1.0',
    operations: [...deviceCockpitOperations, ...deviceAgentOperations],
    setup: Effect.gen(function* () {
      const services = yield* Layer.build(options.deviceServiceLayer)
      const deviceService = Context.get(services, DeviceService)
      yield* Effect.addFinalizer(() =>
        Effect.gen(function* () {
          if (deviceService.stop !== undefined) {
            yield* deviceService.stop.pipe(Effect.ignore)
          }
          yield* deviceService.agentCommands.endAll.pipe(Effect.ignore)
        }),
      )
      const agentEntries = yield* deviceAgentHandlerEntries(deviceService)
      return [
        ...pageContributions([...pageHandlerEntries(deviceService), ...agentEntries]),
        ...threadCleanupContributions(deviceService),
        whenLoaded(exposeTools({ name: deviceCockpitPluginId, entries: deviceCockpitViewExposures })),
        whenLoaded(agentInstructionsContribution(deviceService)),
        whenLoaded(exposeTools({ name: `${deviceCockpitPluginId}-agent`, entries: deviceAgentExposures })),
        whenLoaded(
          contribute(toolsExposed).finalize({
            name: 'device-agent-access',
            map: entries =>
              Effect.gen(function* () {
                const settings = yield* deviceService.readSettings
                return yield* filterDeviceAgentExposuresForCaller(entries, settings)
              }),
          }),
        ),
        contributeHttpStream({
          plugin: deviceCockpitPluginId,
          entries: [
            {
              plugin: deviceCockpitPluginId,
              path: 'live',
              operation: deviceCockpitLiveVideo.id,
              description: 'The framed live video stream of a device; the ticket in the URL is the credential.',
              authorization: 'plugin-link',
              query: ['ticket'],
              contentType: { default: 'application/octet-stream' },
              statuses: { LiveTicketRefused: 403, DevicesOff: 503 },
            },
          ],
        }),
        yield* serveUiFolder({ plugin: deviceCockpitPluginId, root: import.meta.dirname }),
        contributeUi({ plugin: deviceCockpitPluginId, entries: [...deviceCockpitUiContributions, ...(options.extraUiContributions ?? [])] }),
      ]
    }),
  })
