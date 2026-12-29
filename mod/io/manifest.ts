import type { EngineInterface } from 'claude-code'

/** The one field of orchestra's own `plugin.json` that it reads. */
interface Manifest {
  readonly version: string
}

export async function readManifest($: EngineInterface): Promise<Manifest> {
  return JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as Manifest
}
