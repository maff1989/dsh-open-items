#!/usr/bin/env node
/**
 * Screenshot harness for the shared UI components, the Phase 4 page and the
 * Phase 5 in-session pointer/panel seats, plus the Phase 7 History tab, export
 * dialog and Settings section.
 *
 * Renders the REAL `src/client/ui/components` exports (not a modelled DOM) from
 * the deterministic fixture catalogue in a `file://` page, then screenshots the
 * Phase 0 state matrix in headless Chromium over CDP. The `page` scenario adds
 * the real Phase 4 page (`QueuePageV2`) over a fake injected face, in its
 * shipped flat default, the session-grouped view of the same list, one
 * `state=empty` variant, and the Phase 6 Review section (`state=review` with the
 * sibling set folded, `state=review-expanded` with it unfolded). The Phase 5
 * seats add the real raise banner (`RaiseBanner`) and the real session digest
 * (`OpenItemsPanel`). The Phase 7 seats add the real History tab
 * (`RegisterTab`) over a fake register store, the real `ExportDialog` over a
 * modelled backdrop, and the real `SettingsPage` over a fake
 * `SettingsTransport`.
 *
 *   scenarios × widths {1440, 1080, 880, 640, 390, 320} × themes {light, dark}
 *   + RTL (light and dark) for `queue` and `detail`
 *   + the Phase 8 release evidence set: one representative width per scenario
 *     family (page triage, page review, card, panel, history, export, settings)
 *     captured at 200 % zoom and in RTL, both themes.
 *
 * What is real:
 * - the component DOM/ARIA/class names (esbuild bundles `scripts/ui-shots/entry.tsx`,
 *   which imports the real barrel, fixtures and the English dictionary);
 * - the plugin component styles (`QUEUE_COMPONENT_STYLES` +
 *   `DETAIL_COMPONENT_STYLES`, injected by the entry), the Phase 5 sheets
 *   (`CARD_STYLES`, `PANEL_STYLES`, plus the shared `ROW_STYLES` units they
 *   compose with) and the Phase 7 sheets (`PAGE_STYLES` + `ROW_STYLES` +
 *   `REGISTER_STYLES` for History/export, `SETTINGS_STYLES` for Settings);
 * - the primitive component styles (esbuild bundles the primitives package's
 *   `.module.css` files into `preview.css`, so class names and values match);
 * - the host theme tokens (light + dark) and host base CSS, extracted from the
 *   installed DSH packages by `extract-css.mjs`;
 * - the DPR-aware `--dsh-hairline-width` the theme plugin sets from JS.
 *
 * What is modelled: the page frame around the components (padding, card chrome
 * and the small scenario label — all `pv-` classes in `entry.tsx`), the
 * conversation seat and prose line around the raise banner, the right-sidebar host
 * box around the panel, the History list backdrop behind the export modal, the
 * narrow panel-material Settings shell, the `BulkBar` copy slots the dictionary
 * does not own yet, the application data (fixtures), the seats' injected route
 * faces/stores/controllers, and any `Menu`/`Modal` overlay position measured
 * from a static page instead of a live session. See `scripts/ui-shots/README.md`.
 *
 * Chromium is driven over CDP only: one process, `Emulation.setDeviceMetricsOverride`
 * so the CSS viewport is exactly the requested width at devicePixelRatio 1, and
 * `Page.captureScreenshot`. The release set's 200 % zoom shots set the CSS
 * viewport to half the matrix width at dpr 2 — the same reflow a browser zoom
 * produces (media/container queries and clipping see the halved viewport) —
 * and their PNGs stay at the matrix width in device pixels. RTL shots load the
 * preview with `dir=rtl`, so the direction is set before React mounts. Reduced
 * motion is emulated so captures are stable and the components'
 * `prefers-reduced-motion` rules are the ones exercised.
 *
 * Usage:
 *   node scripts/ui-shots.mjs                 # full matrix + release set
 *   node scripts/ui-shots.mjs --list          # scenarios + widths + release set, no browser
 *   node scripts/ui-shots.mjs --only=queue,detail
 *   node scripts/ui-shots.mjs --widths=1440   # quick single-width smoke
 *   node scripts/ui-shots.mjs --force-css     # re-extract host CSS first
 *
 * Exit code is non-zero when a page raises a JS error, a console error is
 * logged, a screenshot is missing/zero-sized, or the browser/navigation fails.
 * Screenshots go to `.plans/ux-remediation/shots/` (gitignored).
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const CACHE = join(ROOT, '.plans', 'ux-remediation', 'shots', '.cache')
const SHOTS = join(ROOT, '.plans', 'ux-remediation', 'shots')
const CHROMIUM = process.env.CHROMIUM ?? '/usr/bin/chromium'
const HTML = join(CACHE, 'preview.html')
const INSTALL_DIR = process.env.DSH_INSTALL_DIR
  ?? '/home/matthew/.nvm/versions/node/v24.22.3/lib/node_modules/@deepseek-ai/dsh'
const HOST_ROOT = process.env.DSH_HOST_ROOT
  ?? join(INSTALL_DIR, 'node_modules', '@deepseek-ai')
const PRIMITIVES_SOURCE = join(
  dirname(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-client-ui-primitives/package.json')),
  'src', 'client', 'index.ts',
)

const WIDTHS = [1440, 1080, 880, 640, 390, 320]
const THEMES = ['light', 'dark']
const RTL_SCENARIOS = ['queue', 'detail']

/** Scenario catalogue: name → one-line description (kept in sync with entry.tsx). */
const SCENARIOS = [
  { name: 'queue', description: 'QueueHeader + FilterBar + section/Session group headers + QueueRow list' },
  { name: 'review', description: 'ReviewRow idle/selected/pending/refused/long-title variants' },
  { name: 'detail', description: 'ItemDetail with option/text/approval/wake answer forms, open snooze menu, outcome notices' },
  { name: 'states', description: 'StatePanel loading/empty/filtered-empty/offline/error/skew + read-failed guard' },
  { name: 'bulk', description: 'BulkBar selected/pending/undo states' },
  { name: 'shortcuts', description: 'ShortcutSheet open over a small queue' },
  { name: 'settled', description: 'ItemDetail read-only seat of a settled record' },
  { name: 'page', description: 'real QueuePageV2 over a fake injected face (flat default, grouped, empty, Review folded, Review unfolded)' },
  { name: 'card', description: 'real RaiseBanner in a conversation seat (counted pointer + Review)' },
  { name: 'panel', description: 'real OpenItemsPanel current-chat panel with cards, waiting line and actions (default, empty, cold offline)' },
  { name: 'history', description: 'real RegisterTab over a fake register store (default, archive period, all-time empty)' },
  { name: 'export', description: 'real ExportDialog open over a modelled History backdrop (default, archive, empty selection)' },
  { name: 'settings', description: 'real SettingsPage over a fake SettingsTransport (configured, unavailable, first read failed)' },
]

/**
 * Extra state variants of one scenario: the suffix names the screenshot family,
 * `state` is appended to the preview URL. The default state carries no suffix,
 * so the existing file names are unchanged.
 */
const VARIANTS = {
  page: [
    { suffix: '', state: undefined },
    { suffix: '-grouped', state: 'grouped' },
    { suffix: '-empty', state: 'empty' },
    { suffix: '-review', state: 'review' },
    { suffix: '-review-expanded', state: 'review-expanded' },
    { suffix: '-review-selected', state: 'review-selected' },
    { suffix: '-review-plan', state: 'review-plan' },
    { suffix: '-review-bulk', state: 'review-bulk' },
  ],
  panel: [
    { suffix: '', state: undefined },
    { suffix: '-empty', state: 'empty' },
    { suffix: '-offline', state: 'offline' },
  ],
  history: [
    { suffix: '', state: undefined },
    { suffix: '-archive', state: 'archive' },
    { suffix: '-empty', state: 'empty' },
  ],
  export: [
    { suffix: '', state: undefined },
    { suffix: '-archive', state: 'archive' },
    { suffix: '-empty', state: 'empty' },
  ],
  settings: [
    { suffix: '', state: undefined },
    { suffix: '-unavailable', state: 'unavailable' },
    { suffix: '-failed', state: 'failed' },
  ],
}

/**
 * Every rendered state of one scenario.
 * @param {string} name - scenario name.
 * @returns {{ suffix: string, state: string | undefined }[]} its variants.
 */
function variantsOf(name) {
  return VARIANTS[name] ?? [{ suffix: '', state: undefined }]
}

/**
 * The Phase 8 release evidence set: one representative width per scenario
 * family, layered on top of the unchanged matrix above. Each family is captured
 * in both themes at 200 % zoom (`-zoom200`) and in RTL (`-rtl`) in addition to
 * its ordinary matrix shots.
 *
 * `suffix` is the state suffix the family reuses, so `page`/`-review` is the
 * same `state=review` seat the matrix renders; `family` is the human name in
 * `--list`. Widths are one per family on purpose: the release set is evidence
 * for how each surface behaves when the reader zooms or mirrors it, not a
 * second full cross product.
 */
const RELEASE_FAMILIES = [
  { scenario: 'page', state: undefined, suffix: '', width: 1440, family: 'page triage' },
  { scenario: 'page', state: 'review', suffix: '-review', width: 880, family: 'page review' },
  { scenario: 'card', state: undefined, suffix: '', width: 1440, family: 'card' },
  { scenario: 'panel', state: undefined, suffix: '', width: 1440, family: 'panel' },
  { scenario: 'history', state: undefined, suffix: '', width: 1080, family: 'history' },
  { scenario: 'export', state: undefined, suffix: '', width: 1440, family: 'export' },
  { scenario: 'settings', state: undefined, suffix: '', width: 880, family: 'settings' },
]

/** Extra capture modes of the release set (each keeps both themes). */
const RELEASE_MODES = ['zoom200', 'rtl']

// Guard the catalogue: a release family must name a real state suffix and an
// even width, because the 200 % zoom capture halves the CSS viewport.
for (const family of RELEASE_FAMILIES) {
  const known = variantsOf(family.scenario).some(variant => (
    variant.suffix === family.suffix && variant.state === family.state
  ))
  if (!known) {
    throw new Error(`release family ${family.scenario}${family.suffix} is not a matrix variant`)
  }
  if (family.width % 2 !== 0) {
    throw new Error(`release family ${family.scenario}${family.suffix} needs an even width for 200 % zoom`)
  }
}

/**
 * Release families included by a run of these scenarios and widths.
 * @param {string[]} names - scenario names of the run.
 * @param {number[]} capturedWidths - widths of the run.
 * @returns {{ scenario: string, state: string | undefined, suffix: string, width: number, family: string }[]}
 *   the families the run captures.
 */
function releaseFamiliesOf(names, capturedWidths) {
  return RELEASE_FAMILIES.filter(family => (
    names.includes(family.scenario) && capturedWidths.includes(family.width)
  ))
}

/**
 * Number of captures for one scenario list at one set of widths: the unchanged
 * matrix (states × widths × themes, plus the legacy queue/detail RTL entries)
 * and the release evidence set (zoom + RTL at one representative width each).
 * @param {{ name: string }[]} entries - scenarios to measure.
 * @param {number[]} capturedWidths - widths of the run.
 * @returns {number} the matrix size (themes, RTL and release set included).
 */
function matrixSize(entries, capturedWidths) {
  const base = entries.reduce((total, entry) => {
    const rtl = RTL_SCENARIOS.includes(entry.name) ? 1 : 0
    return total + variantsOf(entry.name).length * capturedWidths.length * THEMES.length * (1 + rtl)
  }, 0)
  const release = releaseFamiliesOf(entries.map(entry => entry.name), capturedWidths)
  return base + release.length * RELEASE_MODES.length * THEMES.length
}

/** Minimum screenshot height per scenario (the content box may be taller). */
const MIN_HEIGHT = {
  queue: 700,
  review: 640,
  detail: 900,
  states: 720,
  bulk: 640,
  shortcuts: 800,
  settled: 640,
  page: 900,
  card: 480,
  panel: 700,
  history: 720,
  export: 900,
  settings: 640,
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2)
const listOnly = argv.includes('--list')
const forceCss = argv.includes('--force-css')
function values(flag) {
  return argv
    .filter(arg => arg.startsWith(`--${flag}=`))
    .flatMap(arg => arg.slice(flag.length + 3).split(','))
    .map(value => value.trim())
    .filter(value => value !== '')
}
const requestedScenarios = values('only')
const unknown = requestedScenarios.filter(name => !SCENARIOS.some(entry => entry.name === name))
if (unknown.length > 0) {
  console.error(`ui-shots: unknown scenario(s): ${unknown.join(', ')}`)
  console.error(`  known: ${SCENARIOS.map(entry => entry.name).join(', ')}`)
  process.exit(2)
}
const scenarios = requestedScenarios.length === 0
  ? SCENARIOS
  : SCENARIOS.filter(entry => requestedScenarios.includes(entry.name))
const widths = values('widths').length === 0
  ? WIDTHS
  : values('widths').map(Number).filter(value => Number.isFinite(value) && value > 0)
if (listOnly) {
  console.log('ui-shots scenarios:')
  for (const scenario of SCENARIOS) console.log(`  ${scenario.name.padEnd(10)} ${scenario.description}`)
  console.log(`\nwidths: ${WIDTHS.join(', ')}  themes: ${THEMES.join(', ')}  RTL: ${RTL_SCENARIOS.join(', ')}`)
  console.log(`variants: ${Object.entries(VARIANTS).map(([name, list]) => `${name}=${list.map(variant => variant.state ?? 'default').join(',')}`).join(' ')}`)
  console.log(`release set: ${RELEASE_FAMILIES.map(family => `${family.scenario}${family.suffix}@${family.width}`).join(', ')}`)
  console.log(`release modes: ${RELEASE_MODES.join(', ')} × themes ${THEMES.join(', ')} = ${RELEASE_FAMILIES.length * RELEASE_MODES.length * THEMES.length} release shots`)
  console.log(`screenshots: ${matrixSize(SCENARIOS, WIDTHS)}`)
  process.exit(0)
}

// ---------------------------------------------------------------------------
// esbuild stubs
//
// The installed DSH ships the client UI packages pre-bundled for the browser;
// the primitives package's browser-only transitive dependencies (shiki,
// simple-icons, markdown, katex, zustand, immer, used by code surfaces the
// preview never renders) are not installed in this repository. They are
// aliased to tiny virtual modules so the REAL components can still be bundled.
// None of these stubs is touched by the components in the preview matrix; the
// gitignored cache holds nothing but the generated page and host CSS.
// ---------------------------------------------------------------------------
const SIMPLE_ICON_NAMES = [
  'siAliexpress', 'siApple', 'siBaidu', 'siBilibili', 'siCsdn', 'siDuckduckgo', 'siEbay',
  'siFacebook', 'siGithub', 'siGitlab', 'siGoogle', 'siInstagram', 'siJuejin', 'siMdnwebdocs',
  'siNetflix', 'siNpm', 'siPypi', 'siQq', 'siQuora', 'siReddit', 'siSinaweibo', 'siSpotify',
  'siStackoverflow', 'siTaobao', 'siTelegram', 'siTiktok', 'siV2ex', 'siWechat', 'siWhatsapp',
  'siWikipedia', 'siX', 'siYcombinator', 'siYoutube', 'siZhihu',
]
const stub = contents => ({ loader: 'js', contents })
const STUBS = {
  clsx: stub(`
export default function clsx(...args) {
  const out = []
  for (const arg of args) {
    if (arg === 0 || arg === '' || arg === null || arg === undefined || arg === false) continue
    if (typeof arg === 'string' || typeof arg === 'number') out.push(String(arg))
    else if (Array.isArray(arg)) { const nested = clsx(...arg); if (nested !== '') out.push(nested) }
    else if (typeof arg === 'object') { for (const key of Object.keys(arg)) if (arg[key]) out.push(key) }
  }
  return out.join(' ')
}`),
  'simple-icons': stub(`
const icon = { title: 'stub', slug: 'stub', hex: '000000', path: '' }
${SIMPLE_ICON_NAMES.map(name => `export const ${name} = icon`).join('\n')}`),
  'shiki/core': stub(`
export function createCssVariablesTheme(options = {}) { return { name: options.name ?? 'css-variables', type: 'css' } }
export function createHighlighterCoreSync() {
  return { codeToTokens: () => ({ tokens: [] }), codeToHtml: () => '', loadLanguage: async () => {}, getLoadedLanguages: () => [] }
}`),
  'shiki/engine/javascript': stub(`
export function createJavaScriptRegexEngine() { return {} }
export function defaultJavaScriptRegexConstructor() { return null }`),
  '@shikijs/langs': stub('export default {}'),
  katex: stub(`const katex = { renderToString: () => '' }\nexport default katex`),
  'katex/dist/katex.min.css': { loader: 'css', contents: '/* katex css is not needed by the preview */' },
  diff: stub('export function structuredPatch() { return { hunks: [] } }'),
  anser: stub(`const Anser = {
  ansiToJson: () => [],
  ansiToHtml: value => String(value ?? ''),
  ansiToText: value => String(value ?? ''),
  escapeForHtml: value => String(value ?? ''),
}
export default Anser`),
  'mdast-util-from-markdown': stub('export function fromMarkdown() { return { type: \'root\', children: [] } }'),
  'mdast-util-gfm': stub('export function gfmFromMarkdown() { return {} }\nexport function gfmToMarkdown() { return {} }'),
  'mdast-util-to-markdown': stub('export function toMarkdown() { return \'\' }'),
  'mdast-util-math': stub('export function mathFromMarkdown() { return {} }'),
  'micromark-extension-gfm': stub('export function gfm() { return {} }'),
  'micromark-extension-math': stub('export function math() { return {} }'),
  'micromark-core-commonmark': stub('export const attention = {}'),
  'micromark-util-character': stub('export const markdownLineEnding = /\\r?\\n/\nexport const markdownLineEndingOrSpace = /[\\r\\n\\t ]/\nexport const unicodePunctuation = /[!-/:-@[-`{-~]/\nexport const unicodeWhitespace = /\\s/\nexport const asciiAlphanumeric = /[A-Za-z0-9]/'),
  'micromark-util-classify-character': stub('export function classifyCharacter() { return 0 }'),
  'micromark-util-symbol': stub('export const codes = {}\nexport const constants = {}\nexport const types = {}'),
  'micromark-factory-space': stub('export function factorySpace() { return undefined }'),
  'micromark-util-decode-string': stub('export function decodeString(value) { return String(value ?? \'\') }'),
  'micromark-util-sanitize-uri': stub('export function normalizeUri(value) { return String(value ?? \'\') }'),
  '@deepseek-ai/dsh-util-code-language': stub(`
export const CODE_HIGHLIGHT_EXTENSIONS = []
export function languageForPath() { return undefined }`),
  '@deepseek-ai/dsh-util-workspace-path': stub('export function pathPartsOf() { return { segments: [] } }'),
  'zustand/vanilla': stub(`
function makeStore(initial) {
  let state = typeof initial === 'function' ? initial(() => {}) : { ...initial }
  const listeners = new Set()
  return {
    getState: () => state,
    setState: (partial, replace) => {
      const next = typeof partial === 'function' ? partial(state) : partial
      state = replace === true ? next : { ...state, ...next }
      for (const listener of [...listeners]) listener(state)
    },
    subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
  }
}
export function createStore(initial) { return makeStore(initial) }
export function create(initial) { return makeStore(initial) }
export default createStore`),
  'zustand/middleware': stub(`
const identity = fn => fn
export const subscribeWithSelector = identity
export const devtools = identity
export const persist = identity
export const immer = identity
export const combine = init => init`),
  'zustand/shallow': stub(`
export function shallow(a, b) {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false
  const left = Object.keys(a)
  const right = Object.keys(b)
  if (left.length !== right.length) return false
  return left.every(key => Object.is(a[key], b[key]))
}
export default shallow`),
  immer: stub(`
export function produce(base, recipe) {
  if (typeof recipe !== 'function') return base
  const draft = base === null || typeof base !== 'object' ? base : (Array.isArray(base) ? [...base] : { ...base })
  const result = recipe(draft)
  return result === undefined ? draft : result
}
export const enablePatches = () => {}
export const produceWithPatches = (base, recipe) => [produce(base, recipe), [], []]`),
}

/** esbuild plugin resolving the browser-only deps above to virtual stubs. */
const stubPlugin = {
  name: 'ui-shots-stubs',
  setup(builder) {
    builder.onResolve({ filter: /^@deepseek-ai\/dsh-client-ui-primitives(\/client)?$/ }, () => ({ path: PRIMITIVES_SOURCE }))
    builder.onResolve({ filter: /^@shikijs\/langs(\/.*)?$/ }, args => ({ path: args.path, namespace: 'ui-shots-stub' }))
    builder.onResolve({ filter: /.*/ }, (args) => {
      if (Object.hasOwn(STUBS, args.path)) return { path: args.path, namespace: 'ui-shots-stub' }
      return undefined
    })
    builder.onLoad({ filter: /.*/, namespace: 'ui-shots-stub' }, (args) => {
      const entry = STUBS[args.path] ?? STUBS['@shikijs/langs']
      if (entry === undefined) throw new Error(`ui-shots: no stub for ${args.path}`)
      return entry
    })
  },
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/**
 * Run a child process with inherited stdio and fail on a non-zero exit.
 * @param {string} command - executable.
 * @param {string[]} args - arguments.
 * @param {string} label - error label.
 */
function runSync(command, args, label) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' })
  if (result.error !== undefined) throw new Error(`${label}: ${String(result.error)}`)
  if (result.status !== 0) throw new Error(`${label} exited ${String(result.status)}`)
}

/**
 * Read a PNG's IHDR dimensions.
 * @param {Buffer} buffer - the PNG bytes.
 * @returns {{ width: number, height: number }} pixel dimensions.
 */
function pngSize(buffer) {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') {
    return { width: 0, height: 0 }
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

/**
 * Launch Chromium with a private profile and resolve the DevTools websocket URL.
 * @returns {{ proc: import('node:child_process').ChildProcess, ready: Promise<string> }}
 */
function launchChromium() {
  const profile = join(CACHE, `chromium-profile-${String(process.pid)}`)
  const proc = spawn(CHROMIUM, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--force-device-scale-factor=1',
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] })
  let stderr = ''
  proc.stderr.on('data', (chunk) => { stderr += chunk.toString() })
  const ready = new Promise((resolveReady, rejectReady) => {
    const timer = setTimeout(() => {
      rejectReady(new Error(`chromium did not expose a DevTools endpoint within 30 s\n${stderr.slice(0, 2000)}`))
    }, 30_000)
    const check = () => {
      const match = /DevTools listening on (ws:\/\/\S+)/u.exec(stderr)
      if (match !== null) {
        clearTimeout(timer)
        resolveReady(match[1])
      }
    }
    proc.stderr.on('data', check)
    proc.on('exit', (code) => {
      clearTimeout(timer)
      rejectReady(new Error(`chromium exited (${String(code)})\n${stderr.slice(0, 2000)}`))
    })
  })
  return { proc, ready, profile }
}

/**
 * Connect one CDP websocket (Node's built-in WebSocket).
 * @param {string} url - the DevTools browser websocket URL.
 */
async function connect(url) {
  const socket = new WebSocket(url)
  await new Promise((resolveOpen, rejectOpen) => {
    socket.onopen = resolveOpen
    socket.onerror = () => { rejectOpen(new Error('CDP websocket failed to open')) }
  })
  let nextId = 0
  const pending = new Map()
  const listeners = new Set()
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.id !== undefined && pending.has(message.id)) {
      const { resolve: resolveCall, reject: rejectCall, timer } = pending.get(message.id)
      clearTimeout(timer)
      pending.delete(message.id)
      if (message.error !== undefined) rejectCall(new Error(JSON.stringify(message.error)))
      else resolveCall(message.result)
      return
    }
    if (message.method !== undefined) {
      for (const listener of listeners) listener(message)
    }
  }
  const send = (method, params = {}, sessionId) => new Promise((resolveCall, rejectCall) => {
    const id = ++nextId
    const timer = setTimeout(() => {
      pending.delete(id)
      rejectCall(new Error(`CDP timeout: ${method}`))
    }, 30_000)
    pending.set(id, { resolve: resolveCall, reject: rejectCall, timer })
    socket.send(JSON.stringify(sessionId === undefined
      ? { id, method, params }
      : { id, method, params, sessionId }))
  })
  const on = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
  return { socket, send, on }
}

/** Wait for one CDP event on the page session. */
function waitFor(connection, sessionId, method, timeoutMs = 20_000) {
  return new Promise((resolveWait, rejectWait) => {
    const timer = setTimeout(() => {
      off()
      rejectWait(new Error(`timeout waiting for ${method}`))
    }, timeoutMs)
    const off = connection.on((message) => {
      if (message.method === method && message.sessionId === sessionId) {
        clearTimeout(timer)
        off()
        resolveWait(message.params)
      }
    })
  })
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
process.chdir(ROOT)
await mkdir(CACHE, { recursive: true })
await mkdir(SHOTS, { recursive: true })

const manifestPath = join(CACHE, 'manifest.json')
const haveCache = statSync(manifestPath, { throwIfNoEntry: false })?.isFile() === true
if (forceCss || !haveCache) {
  console.log(`ui-shots: ${forceCss ? 're-extracting' : 'extracting'} host CSS from ${HOST_ROOT}`)
  runSync(process.execPath, [join(HERE, 'ui-shots', 'extract-css.mjs')], 'extract-css')
}

// Bundle the real components (and their CSS modules) plus React.
const buildResult = await build({
  entryPoints: [join(HERE, 'ui-shots', 'entry.tsx')],
  outfile: join(CACHE, 'preview.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
  jsx: 'automatic',
  loader: { '.module.css': 'local-css' },
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
  logLevel: 'silent',
  plugins: [stubPlugin],
  metafile: true,
})
const bundleOutputs = Object.entries(buildResult.metafile.outputs)
  .filter(([file]) => file.endsWith('.js') || file.endsWith('.css'))
const bundledCss = join(CACHE, 'preview.css')
try {
  await readFile(bundledCss)
} catch {
  throw new Error(`esbuild did not emit ${bundledCss}; primitive class styles would be missing`)
}
console.log(`ui-shots: bundled ${bundleOutputs.map(([file, info]) => `${file.split('/').pop()} (${(info.bytes / 1024).toFixed(0)} KiB)`).join(', ')}`)

const shell = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ui-shots</title>
<link rel="stylesheet" href="theme.css">
<link rel="stylesheet" href="host-index.css">
<link rel="stylesheet" href="host-vendor.css">
<link rel="stylesheet" href="preview.css">
</head>
<body data-ds-dark-theme-off>
<div id="root"></div>
<script src="preview.js"></script>
</body>
</html>
`
await writeFile(HTML, shell)
const PAGE_URL = pathToFileURL(HTML).href

const { proc, ready, profile } = launchChromium()
const errors = []
const warnings = []
const shots = []
let connection
let exitCode = 0

try {
  connection = await connect(await ready)
  const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true })
  await connection.send('Page.enable', {}, sessionId)
  await connection.send('Runtime.enable', {}, sessionId)
  await connection.send('Log.enable', {}, sessionId)
  // Deterministic captures: the components' reduced-motion rules are what a
  // still frame can honestly show (and the skeleton pulse / fade never races
  // the screenshot).
  await connection.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  }, sessionId)
  const pendingPageErrors = []
  connection.on((message) => {
    if (message.sessionId !== sessionId) return
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails
      pendingPageErrors.push(`page JS error: ${details.text} ${details.exception?.description ?? ''}`.trim())
      return
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const text = message.params.args.map(arg => arg.value ?? arg.description ?? '').join(' ')
      pendingPageErrors.push(`console error: ${text}`)
      return
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      // Fonts are copied into the cache; any other file:// miss is a real
      // harness defect (missing stylesheet/script), so it fails the run.
      pendingPageErrors.push(`log error: ${message.params.entry.text}`)
    }
  })
  const evaluate = async (expression) => {
    const result = await connection.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, userGesture: true,
    }, sessionId)
    if (result.exceptionDetails !== undefined) {
      throw new Error(`page evaluate failed: ${JSON.stringify(result.exceptionDetails).slice(0, 500)}`)
    }
    return result.result.value
  }
  const settle = () => evaluate(
    'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60))))',
  )
  /**
   * Apply one emulated viewport. The device pixel ratio is explicit because the
   * 200 % zoom evidence halves the CSS viewport and doubles the dpr — the way a
   * browser zoom reflows a page — instead of scaling an unzoomed layout.
   * @param {number} width - CSS viewport width.
   * @param {number} height - CSS viewport height.
   * @param {number} deviceScaleFactor - device pixels per CSS px (2 for the zoom shots).
   */
  const setViewport = (width, height, deviceScaleFactor = 1) => connection.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor, mobile: false,
  }, sessionId)
  // The theme plugin sets this token from JS, so it has to be re-applied after a
  // dpr change: at 200 % the hairline stays one device pixel, as in the GUI.
  const setHairline = () => evaluate(`(() => {
    const dpr = window.devicePixelRatio
    document.documentElement.style.setProperty('--dsh-hairline-width', Math.max(1, Math.floor(0.5 * dpr)) / dpr + 'px')
  })()`)
  /** Read the mounted root and the document geometry of the current state. */
  const measurePage = () => evaluate(`(() => {
    const root = document.getElementById('root')
    return {
      children: root === null ? 0 : root.children.length,
      width: window.innerWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      bodyScrollHeight: document.body.scrollHeight,
    }
  })()`)
  /**
   * Load one preview state from a cold document, so `dir` (and the theme) are
   * set before React mounts and every capture starts from the same state.
   * @param {string} scenarioName - scenario to render.
   * @param {number} width - CSS viewport width of the load.
   * @param {{ suffix: string, state: string | undefined }} variant - state variant (its `state` is appended to the URL).
   * @param {'ltr' | 'rtl'} dir - `rtl` renders the page right-to-left from first paint.
   */
  const loadPreview = async (scenarioName, width, variant, dir = 'ltr') => {
    await setViewport(width, 900, 1)
    await evaluate('window.__ready = false')
    const loaded = waitFor(connection, sessionId, 'Page.loadEventFired')
    const variantQuery = variant.state === undefined ? '' : `&state=${encodeURIComponent(variant.state)}`
    const dirQuery = dir === 'rtl' ? '&dir=rtl' : ''
    await connection.send('Page.navigate', {
      url: `${PAGE_URL}?scenario=${encodeURIComponent(scenarioName)}&width=${width}${variantQuery}${dirQuery}&t=${Date.now()}`,
    }, sessionId)
    await loaded
    // The prepaint app sets __ready from an effect; poll rather than assume.
    const readyDeadline = Date.now() + 10_000
    while (await evaluate('window.__ready === true') !== true) {
      if (Date.now() > readyDeadline) throw new Error('preview never signalled ready')
      await new Promise(resolveReady => setTimeout(resolveReady, 50))
    }
    await setHairline()
    await settle()
  }
  const setTheme = async (theme) => {
    await evaluate(theme === 'dark'
      ? "document.body.setAttribute('data-ds-dark-theme', '')"
      : "document.body.removeAttribute('data-ds-dark-theme')")
    await settle()
  }
  /**
   * Capture one PNG and assert its pixel size.
   * @param {string} file - output file name.
   * @param {number} expectedWidth - expected PNG width in pixels.
   * @param {number} expectedHeight - expected PNG height in pixels.
   * @param {{ scenario: string, width: number, scale: number, mode?: string, dir?: string }} shot - scenario/stem/scale metadata for the summary.
   * @returns {Promise<{ width: number, height: number }>} the PNG pixel size.
   */
  const capture = async (file, expectedWidth, expectedHeight, shot) => {
    const result = await connection.send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: false,
    }, sessionId)
    const buffer = Buffer.from(result.data, 'base64')
    const size = pngSize(buffer)
    if (size.width === 0 || size.height === 0) {
      throw new Error(`screenshot has zero dimensions: ${file}`)
    }
    if (size.width !== expectedWidth || size.height !== expectedHeight) {
      throw new Error(`screenshot ${file} is ${size.width}x${size.height}, expected ${expectedWidth}x${expectedHeight}`)
    }
    await writeFile(join(SHOTS, file), buffer)
    shots.push({ ...shot, file, ...size })
    return size
  }
  /**
   * Report horizontal overflow as a warning (never a failure), naming the
   * offending elements so the next reader does not need another debug session.
   * @param {string} label - capture label for the warning.
   * @param {{ clientWidth: number, scrollWidth: number }} measure - a `measurePage()` reading of the same state.
   */
  const checkOverflow = async (label, measure) => {
    if (measure.scrollWidth <= measure.clientWidth + 1) return
    const culprits = await evaluate(`(() => {
      const vw = document.documentElement.clientWidth
      const out = []
      for (const el of document.querySelectorAll('*')) {
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 || rect.right <= vw + 1) continue
        out.push({
          selector: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
          right: Math.round(rect.right),
          text: (el.textContent ?? '').replace(/\\s+/g, ' ').trim().slice(0, 40),
        })
      }
      return out.sort((a, b) => b.right - a.right).slice(0, 3)
    })()`)
    const named = culprits.map(entry => `${entry.selector} right=${entry.right}px "${entry.text}"`).join('; ')
    warnings.push(`${label}: horizontal overflow (scrollWidth ${measure.scrollWidth} > viewport ${measure.clientWidth}px)${named === '' ? '' : ` — ${named}`}`)
  }

  for (const scenario of scenarios) {
    for (const width of widths) {
      for (const variant of variantsOf(scenario.name)) {
        const fileStem = `${scenario.name}${variant.suffix}`
        const label = `${fileStem}-${width}`
        try {
          await loadPreview(scenario.name, width, variant)
          const measure = await measurePage()
          if (measure.children === 0) throw new Error('preview mounted nothing (#root is empty)')

          const contentHeight = Math.max(
            Number(measure.scrollHeight), Number(measure.bodyScrollHeight), MIN_HEIGHT[scenario.name] ?? 640,
          )
          const height = Math.min(Math.ceil(contentHeight), 3200)
          let expectedHeight = height
          if (contentHeight > height) warnings.push(`${label}: content is ${contentHeight}px tall; screenshot clipped to ${height}px`)
          await setViewport(width, height, 1)
          await settle()
          await checkOverflow(label, measure)

          for (const theme of THEMES) {
            await setTheme(theme)
            await capture(`${fileStem}-${width}-${theme}.png`, width, expectedHeight, {
              scenario: fileStem, width, scale: 1,
            })
          }
          if (RTL_SCENARIOS.includes(scenario.name)) {
            await evaluate("document.documentElement.dir = 'rtl'")
            await settle()
            const rtlHeight = Math.min(Math.ceil(await evaluate('document.documentElement.scrollHeight')), 3200)
            if (rtlHeight !== height) {
              await setViewport(width, rtlHeight, 1)
              await settle()
              expectedHeight = rtlHeight
            }
            for (const theme of THEMES) {
              await setTheme(theme)
              await capture(`${fileStem}-${width}-${theme}-rtl.png`, width, expectedHeight, {
                scenario: fileStem, width, scale: 1, dir: 'rtl',
              })
            }
            await evaluate("document.documentElement.dir = 'ltr'")
          }

          const pageErrors = pendingPageErrors.splice(0)
          for (const error of pageErrors) errors.push(`${label}: ${error}`)
          console.log(`  ${label.padEnd(16)} ${String(height).padStart(4)}px  ${pageErrors.length === 0 ? 'ok' : `${pageErrors.length} error(s)`}`)

          // Phase 8 release evidence: the representative family of this state is
          // captured at 200 % zoom and in RTL, in both themes, on top of the
          // unchanged matrix above.
          for (const family of releaseFamiliesOf([scenario.name], widths)) {
            if (family.width !== width || family.state !== variant.state) continue
            for (const mode of RELEASE_MODES) {
              const releaseStem = `${fileStem}-${mode}`
              const releaseLabel = `${releaseStem}-${width}`
              const zoomed = mode === 'zoom200'
              // 200 % browser zoom: the CSS viewport halves and the device pixel
              // ratio doubles, so layout, media queries, container queries and
              // clipping all behave as they do under a real browser zoom; the
              // window keeps the matrix width, so the PNG is `width` px wide.
              const cssWidth = zoomed ? Math.round(width / 2) : width
              const scale = zoomed ? 2 : 1
              if (zoomed) {
                await setViewport(cssWidth, 900, scale)
                await setHairline()
                await settle()
              } else {
                // RTL is rendered from first paint (dir is set before mount).
                await loadPreview(scenario.name, width, variant, 'rtl')
              }
              const releaseMeasure = await measurePage()
              if (releaseMeasure.children === 0) throw new Error('preview mounted nothing (#root is empty)')
              const releaseContentHeight = Math.max(
                Number(releaseMeasure.scrollHeight), Number(releaseMeasure.bodyScrollHeight),
                MIN_HEIGHT[scenario.name] ?? 640,
              )
              const releaseHeight = Math.min(Math.ceil(releaseContentHeight), 3200)
              if (releaseContentHeight > releaseHeight) {
                warnings.push(`${releaseLabel}: content is ${releaseContentHeight}px tall; screenshot clipped to ${releaseHeight}px`)
              }
              await setViewport(cssWidth, releaseHeight, scale)
              await settle()
              await checkOverflow(releaseLabel, releaseMeasure)
              for (const theme of THEMES) {
                await setTheme(theme)
                await capture(`${releaseStem}-${width}-${theme}.png`, width, releaseHeight * scale, {
                  scenario: releaseStem, width, scale, mode,
                })
              }
              const releaseErrors = pendingPageErrors.splice(0)
              for (const error of releaseErrors) errors.push(`${releaseLabel}: ${error}`)
              const modeLabel = zoomed ? `200 % zoom (${cssWidth} CSS px, dpr ${scale})` : 'RTL (dir=rtl)'
              console.log(`  ${releaseLabel.padEnd(24)} ${String(releaseHeight * scale).padStart(4)}px  ${modeLabel}  ${releaseErrors.length === 0 ? 'ok' : `${releaseErrors.length} error(s)`}`)
            }
          }
        } catch (error) {
          for (const pageError of pendingPageErrors.splice(0)) errors.push(`${label}: ${pageError}`)
          errors.push(`${label}: ${String(error?.message ?? error)}`)
          console.error(`  ${label.padEnd(16)} FAILED — ${String(error?.message ?? error)}`)
        }
      }
    }
  }
} catch (error) {
  errors.push(`harness: ${String(error?.message ?? error)}`)
} finally {
  connection?.socket.close()
  proc.kill('SIGKILL')
  await rm(profile, { recursive: true, force: true })
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
const expected = matrixSize(scenarios, widths)
console.log('')
console.log('ui-shots summary')
console.log(`  scenarios : ${scenarios.map(scenario => scenario.name).join(', ')}`)
console.log(`  widths    : ${widths.join(', ')} px (CSS px, dpr 1, scrollbars painted; 200 % zoom captures at half the CSS width and dpr 2)`)
console.log(`  themes    : ${THEMES.join(', ')}${RTL_SCENARIOS.length > 0 ? `; RTL: ${RTL_SCENARIOS.join(', ')}` : ''}`)
console.log(`  variants  : ${Object.entries(VARIANTS).map(([name, list]) => `${name}=${list.map(variant => variant.state ?? 'default').join(',')}`).join(' ')}`)
const releaseFamilies = releaseFamiliesOf(scenarios.map(scenario => scenario.name), widths)
console.log(`  release   : ${releaseFamilies.length} families × ${RELEASE_MODES.join(', ')} × ${THEMES.join(', ')}${releaseFamilies.length === 0 ? '' : ` (${releaseFamilies.map(family => `${family.scenario}${family.suffix}@${family.width}`).join(', ')})`}`)
console.log(`  screenshots: ${shots.length} / ${expected}`)
for (const shot of shots) {
  console.log(`    ${shot.file.padEnd(50)} ${shot.width}x${shot.height}${shot.scale === 2 ? ' (200 % zoom)' : ''}`)
}
if (warnings.length > 0) {
  console.log(`  warnings (${warnings.length}):`)
  for (const warning of warnings) console.log(`    ! ${warning}`)
}
if (errors.length > 0) {
  exitCode = 1
  console.log(`  errors (${errors.length}):`)
  for (const error of errors) console.log(`    ✗ ${error}`)
}
const missing = expected - shots.length
if (missing > 0) {
  exitCode = 1
  console.log(`  missing screenshots: ${missing}`)
}
console.log(`  output    : ${SHOTS}`)
process.exit(exitCode)
