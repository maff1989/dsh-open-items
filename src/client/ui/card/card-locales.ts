/**
 * Copy owned by the in-session pointer seats.
 *
 * A second locale namespace (`openItemsCard`) rather than more keys on the
 * inbox namespace: the transcript surfaces carry their own small vocabulary,
 * and the inbox namespace is already at a stable size. The dictionary follows
 * the same rules as `../locales.ts`: flat keys, `{name}` placeholders, explicit
 * `.one`/`.other` counted pairs (the locale runtime has no plural engine), and
 * sentence-case English labels. The one product name is `Open items` here
 * exactly as on the page, the panel and the nav row.
 *
 * @module dsh-open-items/client/ui/card/card-locales
 */

/** Locale namespace of the in-session pointer seats. */
export const CARD_LOCALE_NAMESPACE = 'openItemsCard' as const

/** English dictionary (key source). */
export const cardEn = {
  'card.toolTitle': 'Open items',
  'card.raised.one': '{count} item raised',
  'card.raised.other': '{count} items raised',
  'card.review': 'Review',
  'card.raise.aria': 'Items raised in this turn',
  'card.legacy': 'This build of Open items cannot show this card.',
  'card.errorDetail': 'The tool result recorded the failure; nothing here is answerable.',
} satisfies Record<string, string>

/** Supported card copy keys. */
export type OpenItemsCardKey = keyof typeof cardEn

/** Literal namespace of the card dictionary. */
export type OpenItemsCardNamespace = typeof CARD_LOCALE_NAMESPACE

/** Simplified Chinese dictionary, checked key-for-key against {@link cardEn}. */
export const cardZh = {
  'card.toolTitle': '待处理事项',
  'card.raised.one': '提出了 {count} 项',
  'card.raised.other': '提出了 {count} 项',
  'card.review': '查看',
  'card.raise.aria': '本轮提出的事项',
  'card.legacy': '当前版本的待处理事项无法显示此卡片。',
  'card.errorDetail': '工具结果已记录失败，此处没有任何可回答的内容。',
} satisfies Record<OpenItemsCardKey, string>

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Copy of the in-session open-items pointer seats. */
    openItemsCard: OpenItemsCardKey
  }
}
