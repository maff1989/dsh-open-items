/**
 * Shared test translator for the shared-UI component specs.
 *
 * The real English dictionary is the source of truth (so copy tests exercise
 * the words that ship), but the component props type is the locale runtime's
 * key union, which can carry keys this dictionary does not (for example the
 * `none` sentinel). Indexing through a string map keeps the helper honest for
 * every ordinary key and lets an unexpected key fall back to itself so a test
 * fails on the rendered text rather than on a type error.
 *
 * @module tests/client/components/test-translate
 */
import type { PageTranslate } from '../../../src/client/format'
import { en } from '../../../src/client/locales'

/** Substitute `{name}` placeholders the way the locale runtime does. */
export function fill(template: string, params?: Record<string, unknown>): string {
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/gu, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

/** English translator over the real dictionary. */
export const t: PageTranslate = (key, params) =>
  fill((en as Readonly<Record<string, string>>)[String(key)] ?? String(key), params)
