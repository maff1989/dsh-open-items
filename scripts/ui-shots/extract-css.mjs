#!/usr/bin/env node
/**
 * Regenerate the host stylesheets the component preview needs.
 *
 * The preview renders the REAL Phase 3 React components (see `entry.tsx`), so
 * it must be styled by the same token/theme CSS the GUI ships. This script
 * extracts that CSS from the installed DeepSeek Harness packages — nothing in
 * the output is hand-written:
 *
 *   1. `.plans/ux-remediation/shots/.cache/theme.css`
 *        the eight CSS strings the theme package embeds in `lib/client.js`
 *        (base / corner-shape / design-platform / focus / onboarding /
 *        scrollbar / gradient-shadow-text / shiki), concatenated in the order
 *        the package installs them. Contains every `--dsw-*` design token for
 *        both themes: light on `:root`/`body`, dark under
 *        `body[data-ds-dark-theme]`.
 *   2. `.plans/ux-remediation/shots/.cache/host-index.css`
 *        verbatim copy of `dsh-web-frontend/dist/assets/index-*.css` (host
 *        global/base CSS and the host build of the primitive components).
 *   3. `.plans/ux-remediation/shots/.cache/host-vendor.css`
 *        verbatim copy of `dsh-web-frontend/dist/assets/vendor-*.css`.
 *   4. `.plans/ux-remediation/shots/.cache/fonts/`
 *        the font files both host sheets reference (`url(./fonts/...)`); copied
 *        so `file://` screenshots load the real fonts instead of logging 404s.
 *   5. `.plans/ux-remediation/shots/.cache/manifest.json`
 *        provenance for every input/output (paths, byte sizes, sha256 prefix).
 *
 * The primitive components' CSS modules are NOT copied here: `entry.tsx`
 * imports the primitives package, so esbuild bundles those `.module.css` files
 * and emits matching local class names in `preview.css` (the host app's copies
 * are hashed at host-build time and would not match). The host sheets above
 * still supply the host globals, resets and base tokens the modules sit on.
 *
 * Output is gitignored (`.plans/`). Re-running is idempotent.
 *
 * Usage: node scripts/ui-shots/extract-css.mjs
 * Fail behaviour: a missing theme sheet, host bundle or dark-token block throws
 * with the searched path and exits 1 — the harness must not render unstyled.
 */
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const CACHE = join(ROOT, '.plans', 'ux-remediation', 'shots', '.cache')

/**
 * The installed DSH package root. Overridable for a different install layout
 * (e.g. a CI image): `DSH_HOST_ROOT=… node scripts/ui-shots/extract-css.mjs`.
 */
const HOST_ROOT = process.env.DSH_HOST_ROOT
  ?? '/home/matthew/.nvm/versions/node/v24.22.2/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai'
const THEME_CLIENT = join(HOST_ROOT, 'dsh-client-ui-theme', 'lib', 'client.js')
const FRONTEND_ASSETS = join(HOST_ROOT, 'dsh-web-frontend', 'dist', 'assets')

/** CSS the theme package embeds, in its own install order. */
const THEME_SHEETS = [
  ['base.css', 'base_css_default'],
  ['corner-shape.css', 'corner_shape_css_default'],
  ['design-platform.css', 'design_platform_css_default'],
  ['focus.css', 'focus_css_default'],
  ['onboarding.css', 'onboarding_css_default'],
  ['scrollbar.css', 'scrollbar_css_default'],
  ['gradient-shadow-text.css', 'gradient_shadow_text_css_default'],
  ['shiki.css', 'shiki_css_default'],
]

const sha = buffer => createHash('sha256').update(buffer).digest('hex').slice(0, 16)

/**
 * Read one required source file, failing with the searched path.
 * @param {string} path - absolute path.
 * @param {string} what - human name for the error message.
 * @returns {Promise<Buffer>} the file contents.
 */
async function required(path, what) {
  try {
    return await readFile(path)
  } catch (error) {
    throw new Error(
      `missing ${what}: ${path}\n`
      + `  (looked under the installed DSH package root: ${HOST_ROOT})\n`
      + `  ${String(error?.message ?? error)}`,
    )
  }
}

/**
 * Extract one embedded CSS string from the theme's bundled JS.
 * @param {string} source - `lib/client.js` text.
 * @param {string} variable - the bundled `var <name> = "<json string>"` name.
 * @returns {string} the decoded stylesheet.
 */
function embeddedCss(source, variable) {
  const pattern = new RegExp(String.raw`var ${variable} = ("(?:[^"\\]|\\.)*");`)
  const match = source.match(pattern)
  if (match === null) throw new Error(`theme CSS string not found: ${variable}`)
  return JSON.parse(match[1])
}

await mkdir(CACHE, { recursive: true })

const manifest = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  hostRoot: HOST_ROOT,
  inputs: {},
  outputs: {},
}

async function writeOutput(name, buffer, extra = {}) {
  const path = join(CACHE, name)
  await writeFile(path, buffer)
  manifest.outputs[name] = { bytes: buffer.byteLength, sha256_16: sha(buffer), ...extra }
  return path
}

// ---------------------------------------------------------------------------
// 1) Theme + token CSS (light on :root/body, dark under body[data-ds-dark-theme])
// ---------------------------------------------------------------------------
const themeSource = (await required(THEME_CLIENT, 'theme package client.js')).toString('utf8')
manifest.inputs['dsh-client-ui-theme/lib/client.js'] = { bytes: Buffer.byteLength(themeSource) }

const themeParts = []
for (const [file, variable] of THEME_SHEETS) {
  const css = embeddedCss(themeSource, variable)
  if (css.trim() === '') throw new Error(`theme CSS string is empty: ${variable} (${file})`)
  themeParts.push(`/* ---- ${file} (verbatim from dsh-client-ui-theme/lib/client.js) ---- */\n${css}`)
}
const themeCss = themeParts.join('\n\n')
// Fail loudly when the file is a stylesheet without tokens: every component
// rule reads --dsw-*, so an empty theme would silently render an unstyled page.
for (const marker of ['--dsw-alias-bg-base', 'body[data-ds-dark-theme]', '--dsw-font-xs-13']) {
  if (!themeCss.includes(marker)) {
    throw new Error(`extracted theme.css is missing "${marker}"; refusing to write an unusable token sheet`)
  }
}
await writeOutput('theme.css', Buffer.from(themeCss), { sheets: THEME_SHEETS.map(([file]) => file) })

// The theme plugin also sets the DPR-aware hairline width from JS, not CSS;
// the preview shell replicates the same formula at runtime. Recorded here so
// the manifest states the one token that is not in the extracted stylesheets.
manifest.hairline = 'max(1, floor(0.5*dpr))/dpr px set on documentElement by dsh-client-ui-theme'

// ---------------------------------------------------------------------------
// 2) Host bundle CSS (verbatim; supplies host globals and base tokens)
// ---------------------------------------------------------------------------
const assets = (await readdir(FRONTEND_ASSETS, { withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => entry.name)
const pick = pattern => {
  const match = assets.filter(name => pattern.test(name)).sort()
  if (match.length === 0) throw new Error(`no host stylesheet matching ${pattern} under ${FRONTEND_ASSETS}`)
  return match[0]
}
const hostFiles = [
  ['host-index.css', pick(/^index-.*\.css$/u)],
  ['host-vendor.css', pick(/^vendor-.*\.css$/u)],
]
for (const [output, source] of hostFiles) {
  const absolute = join(FRONTEND_ASSETS, source)
  const buffer = await required(absolute, `host stylesheet ${source}`)
  if (buffer.byteLength < 1024) throw new Error(`host stylesheet is implausibly small: ${absolute}`)
  manifest.inputs[`dsh-web-frontend/dist/assets/${source}`] = {
    bytes: buffer.byteLength,
    sha256_16: sha(buffer),
  }
  await writeOutput(output, buffer, { copiedFrom: absolute })
}

// ---------------------------------------------------------------------------
// 3) Fonts referenced by the host sheets (`url(./fonts/...)`)
// ---------------------------------------------------------------------------
const fontDir = join(FRONTEND_ASSETS, 'fonts')
let fontFiles = []
try {
  fontFiles = (await readdir(fontDir)).sort()
  await cp(fontDir, join(CACHE, 'fonts'), { recursive: true })
} catch (error) {
  throw new Error(`host font directory is required for file:// screenshots: ${fontDir}\n  ${String(error?.message ?? error)}`)
}
if (fontFiles.length === 0) throw new Error(`host font directory is empty: ${fontDir}`)
manifest.outputs['fonts/'] = { files: fontFiles.length }

await writeFile(join(CACHE, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)

const totalBytes = Object.values(manifest.outputs)
  .reduce((sum, entry) => sum + (entry.bytes ?? 0), 0)
console.log(`ui-shots: extracted ${Object.keys(manifest.outputs).length} artifacts into ${CACHE}`)
for (const [name, info] of Object.entries(manifest.outputs)) {
  const size = info.files === undefined ? `${info.bytes} bytes` : `${info.files} files`
  console.log(`  ${name.padEnd(18)} ${size}`)
}
console.log(`  ${'total'.padEnd(18)} ${(totalBytes / 1024).toFixed(1)} KiB of CSS`)
