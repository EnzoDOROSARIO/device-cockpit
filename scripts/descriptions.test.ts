import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from '@effect/vitest'
import { Schema } from 'effect'
import { deviceAgentOperations } from '../src/contracts/device-agent-operations.ts'
import { deviceCockpitOperations } from '../src/contracts/device-cockpit-operations.ts'
import { deviceCockpitUiContributions } from '../src/ui-metadata.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

const PluginManifest = Schema.Struct({ description: Schema.String })

describe('descriptions declared to NOTREcode', () => {
  it('keeps every description and keyword at most 160 characters', () => {
    const manifest = Schema.decodeUnknownSync(PluginManifest)(JSON.parse(readFileSync(`${root}notrecode.plugin.json`, 'utf8')))
    const declared: ReadonlyArray<readonly [label: string, text: string]> = [
      ['notrecode.plugin.json description', manifest.description],
      ...[...deviceCockpitOperations, ...deviceAgentOperations].flatMap(operation =>
        operation.description === undefined ? [] : [[`${operation.id} description`, operation.description] as const],
      ),
      ...deviceCockpitUiContributions.flatMap(entry => {
        const description = 'description' in entry && typeof entry.description === 'string' ? entry.description : undefined
        const keywords = 'keywords' in entry && typeof entry.keywords === 'string' ? entry.keywords : undefined
        return [
          ...(description === undefined ? [] : [[`${entry.id} description`, description] as const]),
          ...(keywords === undefined ? [] : [[`${entry.id} keywords`, keywords] as const]),
        ]
      }),
    ]
    expect(declared.filter(([, text]) => text.length > 160)).toEqual([])
  })
})
