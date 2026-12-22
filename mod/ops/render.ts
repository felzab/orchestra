// Renders a page to pictures at given widths, so that whoever builds or judges it sees it as a person would.
import type { EngineInterface } from 'claude-code'
import { scratchFolder, sessionCacheFolder } from '../core/paths.ts'
import type { Call, JsonObject, Operation, Outcome } from '../core/types.ts'
import { findStarted, ownTypeOf } from '../io/agents.ts'
import { ruleFor } from '../io/deny-rules.ts'
import { findLiveSession } from '../io/holder.ts'
import { addressOf, findBrowser, isAddress, nameOf, type Picture, takePicture } from '../io/render.ts'
import { reach } from '../io/store.ts'
import { endUnreadable, refuse, step } from '../io/work.ts'
import { spellOrNull } from '../io/workspace.ts'
import { renderSteps, renderTexts } from '../text/render.ts'
import { noteByHand } from '../text/work.ts'
import { isAbsolute } from './plan.ts'

export function render($: EngineInterface): Operation {
  return {
    name: 'render',
    summary: 'Renders a page to one picture for each width, and gives the path of each',
    input: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          minLength: 1,
          description: 'The absolute path of a local file, or an http or https address that needs no sign-in.',
        },
        widths: {
          type: 'array',
          items: { type: 'integer', minimum: 320, maximum: 3840 },
          minItems: 1,
          description: 'The widths the page is laid out at, in pixels, such as [390, 1280].',
        },
        height: { type: 'integer', minimum: 1, default: 900, description: 'The height of the window, in pixels.' },
        scale: { enum: [1, 2], default: 1, description: 'How many pixels of the picture stand for one of the page.' },
      },
      required: ['view', 'widths'],
      additionalProperties: false,
    },
    findMisfit: (input) => (isView(givenOf(input).view) ? null : renderTexts.viewForm),
    callers: ['coordinator', 'agent'],
    changes: 'nothing',
    handler: (call) => runRender($, call),
    byHand: [
      "Take the first of these browsers that is there. On Windows: Edge, then the newest msedge.exe under Microsoft\\EdgeCore\\<version> in the program folders, then Chrome. On macOS and Linux: Chrome, then Chromium, then Edge. Where there is none, say that the page was not rendered. Never open the desktop app's own browser pane for this.",
      'Run it once for each width, with a time limit of 20 seconds, and end every process it started where it takes longer: <browser> --headless --user-data-dir=<a new folder> --no-first-run --no-default-browser-check --disable-extensions --hide-scrollbars "--screen-info={<width × scale>x<height × scale> devicePixelRatio=<scale>}" --start-fullscreen --force-device-scale-factor=<scale> --screenshot=<file> <address>. Add --disable-features=msImplicitSignin on Windows, and --password-store=basic --use-mock-keychain elsewhere. Take no --window-size: it cuts a narrow page off.',
      'Write each picture under a name that is still free, into your scratch folder, or as the coordinator into captures/ in the folder of the session under the cache root. Render no file that a permission rule keeps Claude from reading.',
      'Delete the new folder after each run, also after one that failed. Look at the width and height of each picture, delete one of another size than you asked for, and name the paths of the others.',
      noteByHand,
    ],
  }
}

interface Given {
  readonly view: string
  readonly widths: readonly number[]
  readonly height?: number
  readonly scale?: 1 | 2
}

/** The dispatch has held the fields to the schema, so each has its type here. */
const givenOf = (input: JsonObject): Given => input as unknown as Given

const isView = (view: string): boolean => (isAddress(view) ? URL.canParse(view) : isAbsolute(view))

async function runRender($: EngineInterface, call: Call): Promise<Outcome> {
  const { view, widths, height = 900, scale = 1 } = givenOf(call.input)
  const folder = await step(renderSteps.findFolder, () => findFolder($, call))
  if (typeof folder !== 'string') return folder
  const address = isAddress(view) ? view : await step(renderSteps.findView, () => findFile($, view))
  if (typeof address !== 'string') return address
  const found = await step(renderSteps.findBrowser, () => findBrowser($))
  if (found.kind === 'missing') return { kind: 'failed', text: renderTexts.noBrowser(found.names) }
  const { browser } = found
  const shot = { address, name: nameOf(view), folder, height, scale }
  // At once, so that a call whose pages never end takes no longer than one of them.
  const pictures = await step(renderSteps.render, () =>
    Promise.all([...new Set(widths)].map((width) => takePicture($, browser, { ...shot, width }))),
  )
  return {
    kind: pictures.every(({ kind }) => kind === 'taken') ? 'ran' : 'failed',
    text: [
      renderTexts.renderedWith(browser.name),
      ...pictures.map((picture) => tell(picture, browser.name)),
      ...pictures.flatMap(({ stayed }) => stayed.map(({ path, reason }) => renderTexts.stayed(path, reason))),
    ].join('\n'),
  }
}

/** The folder the caller's pictures go into, or the outcome that ends the call. */
async function findFolder($: EngineInterface, call: Call): Promise<string | Outcome> {
  const { roots } = call.place
  if (call.agentId === null) {
    const live = await findLiveSession($, call)
    if (live === null) return { kind: 'failed', text: renderTexts.noSession }
    return `${sessionCacheFolder(roots, live.work, live.session.name)}/captures`
  }
  const started = await findStarted($, call.agentId)
  if (started.kind === 'unreadable') return endUnreadable(started.file)
  const type = started.kind === 'found' ? ownTypeOf(started.value.type) : null
  // The rule on callers knows agents and not their types, and a reviewer changes no file.
  if (started.kind === 'missing' || (type !== 'writer' && type !== 'runner')) return refuse(renderTexts.notForAgent)
  const { work, session, name } = started.value
  return scratchFolder(sessionCacheFolder(roots, work, session), name)
}

/** The address of a local file, or the outcome that ends the call. The browser would open what Claude may not read. */
async function findFile($: EngineInterface, view: string): Promise<string | Outcome> {
  const path = await spellOrNull($, view)
  if (path !== null && (await ruleFor($, 'read', path)) === 'deny') return refuse(renderTexts.denied(view))
  const stat = path === null ? null : await reach($, path, $.fs.stat(path))
  if (stat?.kind === 'unreadable') return endUnreadable(stat.file)
  return path !== null && stat?.kind === 'found' && stat.value.kind === 'file'
    ? addressOf(path)
    : { kind: 'failed', text: renderTexts.noFile(view) }
}

function tell(picture: Picture, browser: string): string {
  switch (picture.kind) {
    case 'taken':
      return renderTexts.taken(picture.path, picture.size)
    case 'late':
    case 'none':
      return renderTexts[picture.kind](picture.width, browser)
    case 'misshapen':
      return renderTexts.misshapen(picture.width, browser, picture.size)
  }
}
