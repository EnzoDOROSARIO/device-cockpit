import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from '@effect/vitest'
import { Effect, FileSystem, Layer, Path, Schema } from 'effect'
import { ChildProcessSpawner } from 'effect/process'
import { PluginControl } from '@notrecode/runtime-contracts/services'
import { makeNodeSpawner, nodeFileSystem } from '../test/node-platform.ts'
import fakePlugin from '../fake-device-cockpit.plugin.ts'
import realPlugin from '../src/device-cockpit.plugin.ts'
import { deviceAgentOperations } from '../src/contracts/device-agent-operations.ts'
import { deviceCockpitOperations } from '../src/contracts/device-cockpit-operations.ts'
import { deviceCockpitPluginId } from '../src/domain/device-cockpit-identity.ts'
import { deviceCockpitUiContributions } from '../src/ui-metadata.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

const PluginManifest = Schema.Struct({ description: Schema.String })

interface DeclaredDescription {
  readonly owner: string
  readonly text: string
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value)

const collectDescriptions = (rootValue: unknown, rootOwner: string): ReadonlyArray<DeclaredDescription> => {
  const found: Array<DeclaredDescription> = []
  const seen = new Set<object>()
  const walk = (value: unknown, owner: string): void => {
    if (Array.isArray(value)) {
      if (seen.has(value)) {
        return
      }
      seen.add(value)
      value.forEach((item, index) => {
        walk(item, `${owner}[${index}]`)
      })
      return
    }
    if (!isObject(value)) {
      return
    }
    if (seen.has(value)) {
      return
    }
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) {
      return
    }
    seen.add(value)
    const label =
      'id' in value && typeof value.id === 'string'
        ? `${owner}(${value.id})`
        : 'name' in value && typeof value.name === 'string'
          ? `${owner}(${value.name})`
          : owner
    if ('description' in value && typeof value.description === 'string') {
      found.push({ owner: `${label}.description`, text: value.description })
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === 'description' || key === 'setup') {
        continue
      }
      walk(child, `${label}.${key}`)
    }
  }
  walk(rootValue, rootOwner)
  return found
}

const collectPluginSetupDescriptions = async (
  label: string,
  run: (
    env: Layer.Layer<PluginControl | FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner>,
  ) => Effect.Effect<unknown, unknown, never>,
): Promise<ReadonlyArray<DeclaredDescription>> => {
  const home = mkdtempSync(join(tmpdir(), `${deviceCockpitPluginId}-descriptions-`))
  try {
    const env = Layer.mergeAll(
      Layer.succeed(PluginControl, { home, project: null }),
      Layer.succeed(FileSystem.FileSystem, nodeFileSystem),
      Path.layer,
      Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, makeNodeSpawner()),
    )
    const contributions = await Effect.runPromise(run(env))
    return collectDescriptions(contributions, `${label}.setupContributions`)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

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

  it('loads the real and fake plugin definitions and keeps every declared description at most 160 characters', async () => {
    const manifest = Schema.decodeUnknownSync(PluginManifest)(JSON.parse(readFileSync(`${root}notrecode.plugin.json`, 'utf8')))
    const realContributions = await collectPluginSetupDescriptions('realPlugin', env => Effect.scoped(realPlugin.setup).pipe(Effect.provide(env)))
    const fakeContributions = await collectPluginSetupDescriptions('fakePlugin', env => Effect.scoped(fakePlugin.setup).pipe(Effect.provide(env)))
    const declared: ReadonlyArray<DeclaredDescription> = [
      { owner: 'notrecode.plugin.json', text: manifest.description },
      ...collectDescriptions(realPlugin, 'realPlugin'),
      ...realContributions,
      ...collectDescriptions(fakePlugin, 'fakePlugin'),
      ...fakeContributions,
    ]
    expect(declared.flatMap(entry => (entry.text.length > 160 ? [`${entry.owner}: ${entry.text.length} characters: ${entry.text}`] : []))).toEqual([])
  })
})
