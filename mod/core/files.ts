// Every file and folder orchestra has under its two roots, as the page docs/state.md lists them. This file imports
// nothing, so that a check can read it.

/** The folders beside the works. No work may bear one of these names. */
export const ownFolders: readonly string[] = [
  'policies',
  'accounts',
  'written',
  'waiting',
  'held',
  'issues',
  'trash',
  'results',
  'doctor',
]

/** Under the data root. What stands in angle brackets differs from one file to the next. */
export const dataFiles: readonly string[] = [
  'my-settings.json',
  'goals.md',
  'private.txt',
  'policies/<id>.json',
  'accounts/<digest>.json',
  'accounts/at-<key>.json',
  'written/<id>.json',
  'waiting/<workspace>/<work>-<id>.json',
  'held/<workspace>.json',
  'issues/<signature>.json',
  'issues/<id>.json',
  'doctor/',
  '<work>/work.json',
  '<work>/plan.json',
  '<work>/plan.md',
  '<work>/request.md',
  '<work>/now.md',
  '<work>/byhand.md',
  '<work>/rulings.jsonl',
  '<work>/amendments.jsonl',
  '<work>/log/<k>.jsonl',
  '<work>/ledger/<k>.jsonl',
  '<work>/agents/<NAME>.json',
  '<work>/briefs/<NAME>.md',
  '<work>/messages/<NAME>.md',
  '<work>/reports/<NAME>.<round>.json',
  '<work>/reports/<NAME>.<round>.md',
  '<work>/asked/<page>.json',
  '<work>/design/',
  '<work>/specs/<session>.md',
  '<work>/notes/<session>.md',
  '<work>/handbacks/<session>.md',
  // Beside any file here while it is written. One left by a crash goes a day later.
  '<file>.tmp-<id>',
]

/** Under the cache root. */
export const cacheFiles: readonly string[] = [
  'results/<operation>-<time>.txt',
  'doctor/',
  'trash/',
  '<work>/<session>/scratch/<NAME>/',
  '<work>/<session>/scratch/agent-<id>/set-up.txt',
  '<work>/<session>/captures/',
  '<work>/<session>/pages/',
  '<work>/<session>/gate/',
]
