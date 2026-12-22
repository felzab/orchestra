// The file that another program holds, as git names it.
import { expect, test } from 'claude-code/testing'
import { heldFileIn } from '../mod/io/held-file.ts'

test('the held file is named from the words of git add and of a merge, and no other failure names one', () => {
  // Each as git 2.52 on Windows printed it.
  for (const [stderr, path] of [
    [
      'error: open("it\'s ü/b c.txt"): Permission denied\n' +
        "error: unable to index file 'it's ü/b c.txt'\nfatal: adding files failed\n",
      "it's ü/b c.txt",
    ],
    ["error: unable to unlink old 'src/b c.txt': Invalid argument\nMerge with strategy ort failed.\n", 'src/b c.txt'],
    ['error: open("z.txt"): Permission denied\nfatal: Unable to process path z.txt', 'z.txt'],
    ["fatal: Unable to create '/shop/.git/index.lock': File exists.\n", null],
    ['error: gpg failed to sign the data:\nfatal: failed to write commit object\n', null],
    [
      "error: 'inner/' does not have a commit checked out\nerror: unable to index file 'inner/'\n" +
        'fatal: adding files failed\n',
      null,
    ],
  ] as const) {
    expect([stderr, heldFileIn(stderr)]).toEqual([stderr, path])
  }
})
