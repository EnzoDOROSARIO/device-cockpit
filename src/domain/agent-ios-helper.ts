export const agentIosHelperVersion = '0.22.0'
export const agentIosHelperArtifact = 'agent-device-ios-local-runner-0.22.0.tar.gz'
export const agentIosHelperUrlSuffix = `/agent-device-ios-local-runner-0.22.0.tar.gz`

/**
 * Recorded when the real agent-device 0.22.0 trial downloads its iOS simulator helper (slice 3). Until then a
 * download records its received checksum in the plugin data folder and is not refused.
 */
export const recordedAgentIosHelperSha256: string | null = null
