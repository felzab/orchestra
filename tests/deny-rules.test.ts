// Which files a rule of the person's can mean, so that Claude Code is asked about those alone.
import { expect, test } from 'claude-code/testing'
import { makeRuleSieve } from '../mod/io/deny-rules.ts'
import { makeCaller } from './caller.ts'

test('of many files those are asked about that a rule can mean, also where a link leads from the rule or to the file', async () => {
  const links = { '/shop/data': '/shop/storage/2024', '/shop/odd': '/shop/[b]', '/shop/outward': '/home/ada/private' }
  const paths = ['.env', 'storage/2024/a.csv', 'outward/deep.txt', 'plain/b.txt']
  const all = [0, 1, 2, 3]
  for (const [rule, asked] of [
    ['Read(./.env)', [0]],
    ['Read(**/.ENV)', [0]],
    ['Edit(.e*)', [0]],
    ['Read(/data/**)', [1]],
    ['Read(~/private/**)', [2]],
    ['Read(//home/ada/priv*/**)', [2]],
    ['Read(./plain/*)', [3]],
    ['Read(./secrets/keys.txt)', []],
    ['Bash(cat *)', []],
    // Claude Code alone knows what each of these means, or where it leads.
    ...['~/**', '/**', '../**', '[.]env', '\\.env', '.env ', 'für.txt', './shut/**'].map((one) => [`Read(${one})`, all]),
    ['Read(/odd/**)', all],
    ['Read', all],
    [undefined, all],
  ] as readonly (readonly [string | undefined, readonly number[]])[]) {
    const files = Object.fromEntries(['.env', 'storage/2024/a.csv', 'plain/b.txt'].map((path) => [`/shop/${path}`, '']))
    const engine = makeCaller({ files: { ...files, '/home/ada/private/deep.txt': '', '/shop/[b]/c.txt': '' }, links })
    if (rule !== undefined) engine.state.set('rules', { rules: [{ behavior: 'deny', rule }], directories: [] })
    const { stat } = engine.$.fs
    engine.$.fs.stat = (path, options) =>
      path === '/shop/shut' ? Promise.reject(new Error('EACCES: planted')) : stat(path, options)
    const mayMean = await makeRuleSieve(engine.$, '/shop')
    const found = await Promise.all(paths.map((path) => mayMean(`/shop/${path}`)))
    expect([rule, found]).toEqual([rule, all.map((at) => asked.includes(at))])
  }
})
