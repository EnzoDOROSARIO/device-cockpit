import { existsSync, globSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from '@effect/vitest'
import { Schema } from 'effect'
import { deviceAgentOperations } from '../src/contracts/device-agent-operations.ts'
import { deviceCockpitOperations } from '../src/contracts/device-cockpit-operations.ts'
import { deviceCockpitPluginId, deviceCockpitPluginName } from '../src/domain/device-cockpit-identity.ts'
import { deviceAgentExposures, deviceCockpitViewExposures } from '../src/exposures.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

const sourceFiles = (pattern: string): ReadonlyArray<string> =>
  globSync(pattern, { cwd: root, exclude: name => name === 'node_modules' || name === 'ui' }).map(file => file.split('\\').join('/'))

const isTest = (file: string): boolean => file.endsWith('.test.ts') || file.startsWith('src/testing/') || file.startsWith('src/views/testing/')

const IMPORT_SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/gu

const importsOf = (file: string): ReadonlyArray<string> =>
  [...readFileSync(`${root}${file}`, 'utf8').matchAll(IMPORT_SPECIFIER)].map(match => {
    const specifier = match[1] ?? ''
    return specifier.startsWith('.')
      ? relative(root, resolve(root, dirname(file), specifier))
          .split('\\')
          .join('/')
      : specifier
  })

const violations = (files: ReadonlyArray<string>, allowed: (imported: string) => boolean): ReadonlyArray<string> =>
  files.flatMap(file => importsOf(file).flatMap(imported => (allowed(imported) ? [] : [`${file} → ${imported}`])))

const isRelativeInto = (imported: string, ...folders: ReadonlyArray<string>): boolean => folders.some(folder => imported.startsWith(folder))
const isPackage = (imported: string): boolean =>
  !imported.startsWith('src/') && !imported.startsWith('test/') && !imported.startsWith('scripts/') && !imported.startsWith('..')

const plugin = sourceFiles('src/**/*.ts').filter(file => !isTest(file))

describe('layers', () => {
  it('keeps src/domain/ free of every other layer: it imports effect and itself only', () => {
    expect(
      violations(
        plugin.filter(file => file.startsWith('src/domain/')),
        imported => imported === 'effect' || isRelativeInto(imported, 'src/domain/'),
      ),
    ).toEqual([])
  })

  it('builds src/contracts/ on src/domain/ only, so the views can import both', () => {
    expect(
      violations(
        plugin.filter(file => file.startsWith('src/contracts/')),
        imported => imported === 'effect' || imported === '@notrecode/kernel/operation' || isRelativeInto(imported, 'src/domain/', 'src/contracts/'),
      ),
    ).toEqual([])
  })

  it('keeps the server out of the views and the test helpers', () => {
    expect(
      violations(
        plugin.filter(file => file.startsWith('src/server/')),
        imported => !isRelativeInto(imported, 'src/views/', 'src/testing/', 'test/'),
      ),
    ).toEqual([])
  })

  it('keeps the island code off the server: a view reaches it through operations only', () => {
    expect(
      violations(
        plugin.filter(file => file.startsWith('src/views/')),
        imported => !isRelativeInto(imported, 'src/server/', 'src/testing/', 'src/views/testing/', 'test/'),
      ),
    ).toEqual([])
  })

  it('imports nothing from outside src/ in plugin code: a file there would load a second copy of effect beside the host', () => {
    expect(violations(plugin, imported => isPackage(imported) || imported.startsWith('src/'))).toEqual([])
  })
})

describe('tests and references', () => {
  const everything = [...sourceFiles('fake-device-cockpit.plugin.ts'), ...sourceFiles('{src,scripts,test,types}/**/*.ts')]

  it('imports nothing from repos/: the vendored sources are reference only, the code imports the installed packages', () => {
    expect(violations(everything, imported => !imported.includes('repos/'))).toEqual([])
  })

  it('crosses real interfaces with faithful stand-ins, never module mocks', () => {
    expect(everything.filter(file => /\bvi(?:test)?\.(?:mock|doMock|hoisted)\(/u.test(readFileSync(`${root}${file}`, 'utf8')))).toEqual([])
  })
})

describe('operations', () => {
  it(`exposes every deviceCockpit.* operation to ${deviceCockpitPluginName}’s own views only, never as an agent or MCP tool`, () => {
    const exposed = deviceCockpitViewExposures.map(exposure => exposure.operation)
    expect(deviceCockpitViewExposures.every(exposure => exposure._tag === 'View')).toBe(true)
    expect(exposed.toSorted()).toEqual(deviceCockpitOperations.map(operation => operation.id).toSorted())
    expect(new Set(exposed).size).toBe(exposed.length)
  })
  it('lists exactly the exposed operations in the plugin manifest capabilities', () => {
    const Manifest = Schema.Struct({ capabilities: Schema.Struct({ operations: Schema.Array(Schema.String) }) })
    const manifest = Schema.decodeUnknownSync(Manifest)(JSON.parse(readFileSync(`${root}notrecode.plugin.json`, 'utf8')))
    expect(manifest.capabilities.operations.toSorted()).toEqual(
      [...deviceCockpitViewExposures, ...deviceAgentExposures].map(exposure => exposure.operation).toSorted(),
    )
  })

  it('exposes every device.* operation to agents only, never as a view or a person’s channel', () => {
    expect(deviceAgentExposures.every(exposure => exposure._tag === 'Tool')).toBe(true)
    const tools = deviceAgentExposures.filter(exposure => exposure._tag === 'Tool')
    expect(tools.every(exposure => exposure.audience === 'agents')).toBe(true)
    expect(tools.every(exposure => ['cli', 'palette'].every(channel => exposure.omit?.some(entry => entry.channel === channel) === true))).toBe(true)
    expect(tools.every(exposure => exposure.omit?.some(entry => entry.channel === 'tools') !== true)).toBe(true)
    expect(deviceAgentExposures.map(exposure => exposure.operation).toSorted()).toEqual(deviceAgentOperations.map(operation => operation.id).toSorted())
    expect(new Set(deviceAgentExposures.map(exposure => exposure.operation)).size).toBe(deviceAgentExposures.length)
  })
})

const Features = Schema.Struct({
  plugin: Schema.Literal(deviceCockpitPluginId),
  features: Schema.Array(
    Schema.Struct({
      id: Schema.NonEmptyString,
      title: Schema.NonEmptyString,
      summary: Schema.NonEmptyString,
      surfaces: Schema.Array(Schema.NonEmptyString),
      operations: Schema.Array(Schema.String),
      proof: Schema.NonEmptyArray(
        Schema.Struct({ kind: Schema.Literals(['unit', 'scene', 'story', 'e2e']), file: Schema.String, test: Schema.NonEmptyString }),
      ),
    }),
  ),
})

describe('features.json', () => {
  const features = Schema.decodeUnknownSync(Features)(JSON.parse(readFileSync(`${root}features.json`, 'utf8')))

  it('names only operations the plugin defines', () => {
    const defined = new Set([...deviceCockpitOperations, ...deviceAgentOperations].map(operation => operation.id))
    expect(features.features.flatMap(feature => feature.operations.filter(operation => !defined.has(operation)))).toEqual([])
  })

  it('proves each feature with a test that exists under that name', () => {
    const missing = features.features.flatMap(feature =>
      feature.proof.flatMap(proof => {
        if (!existsSync(`${root}${proof.file}`)) {
          return [`${feature.id}: ${proof.file} does not exist`]
        }
        const source = readFileSync(`${root}${proof.file}`, 'utf8')
        const written = [proof.test, proof.test.replaceAll("'", String.raw`\'`)]
        return written.some(title => source.includes(title)) ? [] : [`${feature.id}: no test "${proof.test}" in ${proof.file}`]
      }),
    )
    expect(missing).toEqual([])
  })
})
