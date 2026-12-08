import type { Where } from 'payload'

/**
 * The filter for the shop page: search text and category (decision #52).
 *
 * Search matches the product title and the SEO description (`meta.description`, plain text).
 * It must NOT match `description`: that field is rich text, stored as JSON, and Postgres has no
 * `ilike` for JSON, so the whole page fails with "operator does not exist: jsonb ~~* unknown".
 * Pure: no database, never throws.
 */

type Param = string | string[] | undefined

export const MAX_SEARCH_LENGTH = 100

/** The fields a search looks in. Plain text only. */
export const SEARCH_FIELDS = ['title', 'meta.description'] as const

const first = (value: Param): string | undefined => (Array.isArray(value) ? value[0] : value)

/** The search text from the address: first value, trimmed, cut to a sane length. */
export const searchTerm = (value: Param): string =>
  (first(value) ?? '').trim().slice(0, MAX_SEARCH_LENGTH)

/** The category id from the address, trimmed. Empty when there is none. */
export const categoryParam = (value: Param): string => (first(value) ?? '').trim()

/** The `where` for the shop page, or undefined when there is no search and no category. */
export const buildShopWhere = ({
  category,
  q,
}: {
  category?: Param
  q?: Param
}): Where | undefined => {
  const term = searchTerm(q)
  const categoryId = categoryParam(category)

  if (term.length === 0 && categoryId.length === 0) return undefined

  return {
    and: [
      { _status: { equals: 'published' } },
      ...(term.length > 0
        ? [{ or: SEARCH_FIELDS.map((field) => ({ [field]: { like: term } })) }]
        : []),
      ...(categoryId.length > 0 ? [{ categories: { contains: categoryId } }] : []),
    ],
  }
}