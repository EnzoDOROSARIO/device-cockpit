import type { Exposure } from '@notrecode/runtime-contracts/exposure'

export const deviceAgentExposures: ReadonlyArray<Exposure> = [
  {
    _tag: 'Tool',
    operation: 'device.list',
    title: 'List devices',
    readOnly: true,
    audience: 'agents',
    omit: [
      { channel: 'cli', reason: 'Agent device tools are reached through the agent MCP server.' },
      { channel: 'palette', reason: 'Agent device tools are not palette actions for the person.' },
      { channel: 'tools', reason: 'Agent device tools are reached through the agent MCP server, not tools.call.' },
    ],
  },
  {
    _tag: 'Tool',
    operation: 'device.open',
    title: 'Open device',
    readOnly: false,
    destructive: false,
    audience: 'agents',
    omit: [
      { channel: 'cli', reason: 'Agent device tools are reached through the agent MCP server.' },
      { channel: 'palette', reason: 'Agent device tools are not palette actions for the person.' },
      { channel: 'tools', reason: 'Agent device tools are reached through the agent MCP server, not tools.call.' },
    ],
  },
  {
    _tag: 'Tool',
    operation: 'device.screenshot',
    title: 'Screenshot device',
    readOnly: true,
    audience: 'agents',
    omit: [
      { channel: 'cli', reason: 'Agent device tools are reached through the agent MCP server.' },
      { channel: 'palette', reason: 'Agent device tools are not palette actions for the person.' },
      { channel: 'tools', reason: 'Agent device tools are reached through the agent MCP server, not tools.call.' },
    ],
  },
  {
    _tag: 'Tool',
    operation: 'device.close',
    title: 'Close device',
    readOnly: false,
    destructive: true,
    audience: 'agents',
    omit: [
      { channel: 'cli', reason: 'Agent device tools are reached through the agent MCP server.' },
      { channel: 'palette', reason: 'Agent device tools are not palette actions for the person.' },
      { channel: 'tools', reason: 'Agent device tools are reached through the agent MCP server, not tools.call.' },
    ],
  },
]
