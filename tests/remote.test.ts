// The project's remote.
import { expect, test } from 'claude-code/testing'
import { remoteOf } from '../mod/io/remote.ts'
import { makeCaller, withGit } from './caller.ts'
import { makeGit } from './git.ts'

test('the address is that of origin, else of the only remote, and no name or password stands in it', async () => {
  const kept = 'https://example.com/a.git'
  const cases: readonly (readonly [Readonly<Record<string, string>>, string | null])[] = [
    [{ backup: 'https://example.com/b.git', origin: kept }, kept],
    [{ upstream: kept }, kept],
    [{ backup: 'https://example.com/b.git', upstream: kept }, null],
    [{}, null],
    [{ origin: 'https://user:planted@example.com/a.git' }, kept],
    [{ origin: 'https://planted@example.com/a.git' }, kept],
    [{ origin: 'https://user:pl@nted@example.com/a.git' }, kept],
    [{ origin: 'https://example.com/@scope/a.git' }, 'https://example.com/@scope/a.git'],
    [{ origin: 'ssh://git@example.com/a.git' }, 'ssh://example.com/a.git'],
    [{ origin: 'git@example.com:a.git' }, 'git@example.com:a.git'],
    [{ origin: '/srv/a@b.git' }, '/srv/a@b.git'],
  ]
  for (const [remotes, address] of cases) {
    const engine = makeCaller()
    const git = makeGit(engine.files)
    git.run('/shop', ['init', '-b', 'main'])
    for (const [name, url] of Object.entries(remotes)) git.run('/shop', ['remote', 'add', name, url])
    expect(await remoteOf(withGit(engine, git).$, '/shop')).toBe(address)
  }
  // Without git.
  expect(await remoteOf(makeCaller().$, '/shop')).toBeNull()
})
