import type { GlobalAfterChangeHook } from 'payload'

import { revalidateTag } from 'next/cache'

/**
 * Clears the cached copy of a global (see `getCachedGlobal`) when an admin saves it, so menu
 * changes show at once. Never fails the save: scripts run outside Next.js, where there is no
 * cache to clear.
 */
export const revalidateGlobal: GlobalAfterChangeHook = ({ doc, global, req }) => {
  if (!req.context.disableRevalidate) {
    try {
      revalidateTag(`global_${global.slug}`, { expire: 0 })
    } catch (error) {
      req.payload.logger.warn({ err: error, msg: `Could not revalidate global ${global.slug}` })
    }
  }

  return doc
}