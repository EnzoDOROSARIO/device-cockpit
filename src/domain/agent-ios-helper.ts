import { deviceCockpitPluginName } from './device-cockpit-identity.ts'

export const agentIosHelperVersion = '0.22.0'
export const agentIosHelperArtifact = 'agent-device-ios-local-runner-0.22.0.tar.gz'
export const agentIosHelperUrlSuffix = `/agent-device-ios-local-runner-0.22.0.tar.gz`

/**
 * Recorded when the real agent-device 0.22.0 trial downloads its iOS simulator helper (slice 3). Until then a
 * download records its received checksum in the plugin data folder and is not refused.
 */
export const recordedAgentIosHelperSha256: string | null = null

export const isSha256Hex = (value: string): boolean => /^[a-f0-9]{64}$/u.test(value)

export const agentIosHelperMismatchMessage = (recorded: string, received: string): string =>
  `${deviceCockpitPluginName} stopped the agent-device iOS helper download: its checksum changed (recorded ${recorded}, received ${received}). Nothing from the changed download was used. Check this computer's network connection; if the helper was deliberately updated, record the new checksum in the project.`

export type AgentIosHelperChecksumDecision = { readonly kind: 'record' } | { readonly kind: 'match' } | { readonly kind: 'changed'; readonly message: string }

export const decideAgentIosHelperChecksum = (received: string, recorded: string | null = recordedAgentIosHelperSha256): AgentIosHelperChecksumDecision => {
  const normalized = received.trim().toLowerCase()
  if (!isSha256Hex(normalized)) {
    return {
      kind: 'changed',
      message: `${deviceCockpitPluginName} stopped the agent-device iOS helper download because its checksum could not be read.`,
    }
  }
  if (recorded === null || recorded.trim() === '') {
    return { kind: 'record' }
  }
  const expected = recorded.trim().toLowerCase()
  return expected === normalized ? { kind: 'match' } : { kind: 'changed', message: agentIosHelperMismatchMessage(expected, normalized) }
}
