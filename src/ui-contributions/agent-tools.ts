import type { UiContribution } from '@notrecode/runtime-contracts/ui'
import { deviceAgentToolActivity, deviceAgentToolRowLabels } from '../domain/device-agent-presentation.ts'
import { deviceCockpitPluginId } from '../domain/device-cockpit-identity.ts'

const row = (tool: keyof typeof deviceAgentToolRowLabels): UiContribution => ({
  _tag: 'ToolView',
  plugin: deviceCockpitPluginId,
  id: `${deviceCockpitPluginId}.tool.${tool}`,
  tool,
  label: deviceAgentToolRowLabels[tool],
  icon: 'panel',
  activity: deviceAgentToolActivity,
})

export const deviceAgentToolViews: ReadonlyArray<UiContribution> = [row('device.list'), row('device.open'), row('device.screenshot'), row('device.close')]
