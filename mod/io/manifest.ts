import type { EngineInterface } from 'claude-code'

/** The fields of orchestra's own `plugin.json` that it reads. */
interface Manifest {
  readonly version: string
  /** The versions of what it runs in, as `>=2.1.0` by `claude-code`. */
  readonly engines?: Readonly<Record<string, string>>
}

export async function readManifest($: EngineInterface): Promise<Manifest> {
  return JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as Manifest
}
