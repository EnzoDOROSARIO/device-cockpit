import { deviceCockpitPluginName } from './device-cockpit-identity.ts'
import type { DevicePlatform } from './device-values.ts'

export const agentDeviceVersion = '0.22.0'
export const agentDeviceNoUpdateNotifier = '1'

export const agentManagedCommands: ReadonlySet<string> = new Set(['connect', 'disconnect', 'auth', 'daemon'])

export const agentValueFlags: ReadonlySet<string> = new Set([
  '--activity',
  '--android-device-allowlist',
  '--app',
  '--app-url',
  '--appium-version',
  '--artifact',
  '--artifacts-dir',
  '--aws-app-arn',
  '--aws-device-arn',
  '--aws-interaction-mode',
  '--aws-project-arn',
  '--aws-region',
  '--baseline',
  '--bearer-token',
  '--bundle-url',
  '--button',
  '--capture-backend',
  '--config',
  '--count',
  '--crop-on',
  '--custom-network',
  '--daemon-auth-token',
  '--daemon-base-url',
  '--daemon-server-mode',
  '--daemon-transport',
  '--delay-ms',
  '--depth',
  '--device',
  '--device-baseline',
  '--device-mode',
  '--device-needs',
  '--device-orientation',
  '--dsym',
  '--duration-ms',
  '--env',
  '--form',
  '--fps',
  `--from`,
  '--geo-location',
  '--header',
  '--hold-ms',
  '--host',
  '--image-tag',
  '--include',
  '--interval-ms',
  '--ios-simulator-device-set',
  '--ios-xctest-derived-data-path',
  '--ios-xctest-env-dir',
  '--ios-xctestrun-file',
  '--jitter-px',
  '--keyframes',
  '--kind',
  '--language',
  '--launch-args',
  '--launch-console',
  '--launch-url',
  '--lease-backend',
  '--lease-id',
  '--level',
  '--listen-host',
  '--locale',
  '--max-minutes',
  '--max-passes',
  '--max-steps',
  '--max-usd',
  '--metro-host',
  '--metro-kind',
  '--metro-port',
  '--needs',
  '--network-profile',
  '--on-error',
  '--os',
  '--os-version',
  '--out',
  '--pattern',
  '--pause-ms',
  '--pick',
  '--pixel-density',
  '--pixels',
  '--plan-digest',
  '--platform',
  '--pointer-count',
  '--port',
  '--probe-timeout-ms',
  '--project-root',
  '--provider',
  '--provider-app',
  '--provider-appium-version',
  '--provider-build',
  '--provider-custom-network',
  '--provider-device-orientation',
  '--provider-device-type',
  '--provider-geo-location',
  '--provider-language',
  '--provider-locale',
  '--provider-network-hosts',
  '--provider-network-profile',
  '--provider-os-version',
  '--provider-project',
  '--provider-session',
  '--provider-session-name',
  '--provider-timezone',
  '--proxy-base-url',
  '--public-base-url',
  '--public-origin',
  '--quality',
  '--reason',
  '--record-as',
  '--remote-config',
  '--report-junit',
  '--reporter',
  '--retention-ms',
  '--retries',
  '--run-id',
  '--runtime-file',
  '--scale',
  '--scope',
  '--screen-mask',
  '--search-path',
  '--serial',
  '--session',
  '--session-isolation',
  '--session-lock',
  '--settle-quiet',
  '--shard-all',
  '--shard-split',
  '--startup-timeout-ms',
  '--state-dir',
  '--status-host',
  '--steps',
  '--steps-file',
  '--surface',
  '--target',
  '--target-app',
  '--template',
  '--tenant',
  '--threshold',
  '--timeout',
  '--timezone',
  '--ttl-ms',
  '--udid',
  '--until',
  '--vendor',
  '--wait',
  '-b',
  '-d',
  '-e',
  '-s',
])

export interface AgentBoundArgument {
  readonly flag: string
  readonly value: string
}

export interface AgentCommandBindingSpec {
  readonly threadId: string
  readonly deviceId: string
  readonly platform: DevicePlatform
}

export const agentBoundArguments = (input: {
  readonly deviceId: string
  readonly platform: DevicePlatform
  readonly configPath: string
  readonly session: string
}): ReadonlyArray<AgentBoundArgument> => [
  { flag: '--platform', value: input.platform },
  input.platform === 'ios' ? { flag: '--udid', value: input.deviceId } : { flag: '--serial', value: input.deviceId },
  { flag: '--config', value: input.configPath },
  { flag: '--session', value: input.session },
]

export const agentSessionName = async (threadId: string, deviceId: string): Promise<string> => {
  const encoded = new TextEncoder().encode(JSON.stringify([threadId, deviceId]))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded)
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  return `cockpit-${hex.slice(0, 24)}`
}

export const agentSha256Hex = async (text: string): Promise<string> => {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export const agentCallDeviceOpenMessage = 'Call device_open first and run the agent-device command it returns.'

export const agentStaleRuntimeMessage = `This agent-device command is out of date because ${deviceCockpitPluginName} moved or updated its runtime. Call device_open again for a fresh one.`

export const agentSessionOverMessage = `This agent-device command has ended because its device session is over. Call device_open again if you still need the device.`

export const agentSandboxBlockedMessage = `${deviceCockpitPluginName} could not reach the local device daemon because the network sandbox is blocking localhost. Run this command outside the sandbox.`

export const agentDaemonUnreachableMessage = `${deviceCockpitPluginName} could not reach the local device daemon. It may have stopped; call device_open again for a fresh command. If this command runs in a sandbox, run it outside the sandbox.`

export const agentManagedCommandMessage = (name: string): string =>
  `${deviceCockpitPluginName} manages this command's connection to the device, so \`${name}\` is not available through it.`

export const agentDeviceCommandMessage = (): string =>
  `${deviceCockpitPluginName} manages device claims for this agent session: the local claims belong to ${deviceCockpitPluginName}, not to the host, so \`device\` is not available through this command. If a command fails with DEVICE_IN_USE, quote that error instead of changing claims.`

export interface ParsedAgentCommand {
  readonly command: string | null
  readonly informational: boolean
}

export const parseAgentCommand = (args: ReadonlyArray<string>): ParsedAgentCommand => {
  let command: string | null = null
  let informational = args.length === 0
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]
    if (token === undefined || token === '--') {
      break
    }
    if (token === '--help' || token === '-h' || token === '--version' || token === '-V') {
      informational = true
      continue
    }
    if (token.startsWith('-')) {
      if (token.startsWith('--')) {
        if (!token.includes('=') && agentValueFlags.has(token)) {
          index += 1
        }
      } else if (agentValueFlags.has(token)) {
        index += 1
      }
      continue
    }
    if (command === null) {
      command = token
      if (token === 'help' || token === 'version') {
        informational = true
      }
    }
  }
  return { command, informational }
}

export const agentFlagValueBeforeSeparator = (args: ReadonlyArray<string>, flag: string): string | null => {
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]
    if (token === undefined || token === '--') {
      return null
    }
    if (token === flag) {
      const next = args[index + 1]
      return next === undefined || next === '--' ? null : next
    }
    if (token.startsWith(`${flag}=`)) {
      return token.slice(flag.length + 1)
    }
  }
  return null
}

export const agentHasFlagBeforeSeparator = (args: ReadonlyArray<string>, flag: string): boolean => {
  for (const token of args) {
    if (token === '--') {
      return false
    }
    if (token === flag || token.startsWith(`${flag}=`)) {
      return true
    }
  }
  return false
}

export type AgentInvocationDecision =
  | { readonly kind: 'pass-through'; readonly args: ReadonlyArray<string> }
  | { readonly kind: 'run'; readonly args: ReadonlyArray<string>; readonly command: string | null }
  | { readonly kind: 'refuse'; readonly message: string }

const skipFlagsForCommand = (command: string | null): ReadonlySet<string> => {
  if (command === 'cdp') {
    return new Set(['platform', 'udid', 'config', 'session'])
  }
  if (command === 'connection') {
    return new Set(['platform', 'udid'])
  }
  return new Set()
}

const suppliedFlagNames = (args: ReadonlyArray<string>): ReadonlySet<string> => {
  const supplied = new Set<string>()
  for (const token of args) {
    if (token === '--') {
      break
    }
    if (!token.startsWith('--') || token.length <= 2) {
      continue
    }
    const equal = token.indexOf('=')
    supplied.add(token.slice(2, equal === -1 ? undefined : equal))
  }
  return supplied
}

export const decideAgentInvocation = (args: ReadonlyArray<string>, bound: ReadonlyArray<AgentBoundArgument>): AgentInvocationDecision => {
  const parsed = parseAgentCommand(args)
  if (parsed.informational) {
    return { kind: 'pass-through', args: [...args] }
  }
  if (parsed.command !== null && agentManagedCommands.has(parsed.command)) {
    return { kind: 'refuse', message: agentManagedCommandMessage(parsed.command) }
  }
  if (parsed.command === 'device') {
    return { kind: 'refuse', message: agentDeviceCommandMessage() }
  }
  const skip = skipFlagsForCommand(parsed.command)
  const supplied = suppliedFlagNames(args)
  const injected: Array<string> = []
  for (const pair of bound) {
    const name = pair.flag.slice(2)
    if (skip.has(name) || supplied.has(name)) {
      continue
    }
    injected.push(pair.flag, pair.value)
  }
  const separator = args.indexOf('--')
  const rewritten = separator === -1 ? [...args, ...injected] : [...args.slice(0, separator), ...injected, ...args.slice(separator)]
  if (!agentHasFlagBeforeSeparator(rewritten, '--config') || !agentHasFlagBeforeSeparator(rewritten, '--session')) {
    return { kind: 'refuse', message: agentCallDeviceOpenMessage }
  }
  return { kind: 'run', args: rewritten, command: parsed.command }
}
