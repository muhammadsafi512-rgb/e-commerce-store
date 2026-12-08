import type { Payload } from 'payload'

/** Shortest time between two emails for the same order. */
export const RESEND_COOLDOWN_MS = 60_000

const MAX_EMAIL_LENGTH = 254
// At most 9 digits, so the value always fits a Postgres integer id.
const ORDER_ID = /^\d{1,9}$/

// Kept in memory: best effort only. Each server instance has its own copy.
const lastSent = new Map<number, number>()

export const resetOrderEmailCooldown = (): void => lastSent.clear()

type Args = {
  payload: Pick<Payload, 'find' | 'logger' | 'sendEmail'>
  email: unknown
  orderID: unknown
  serverURL: string
  /** Only for local development without an email provider. */
  logLink?: boolean
  now?: number
}

export type OrderAccessEmailOutcome =
  'invalid_input' | 'not_found' | 'cooldown' | 'sent' | 'failed'

export const buildOrderURL = (
  serverURL: string,
  order: { id: number | string; accessToken: string },
  email: string,
): string =>
  `${serverURL.replace(/\/+$/, '')}/orders/${order.id}` +
  `?email=${encodeURIComponent(email)}&accessToken=${encodeURIComponent(order.accessToken)}`

const escapeHTML = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Emails the private order link to the address saved on the order.
 * Never throws. The outcome is for logs and tests, never for the browser.
 */
export const sendOrderAccessLink = async ({
  payload,
  email,
  orderID,
  serverURL,
  logLink = false,
  now = Date.now(),
}: Args): Promise<OrderAccessEmailOutcome> => {
  const address = typeof email === 'string' ? email.trim() : ''
  const idText = typeof orderID === 'string' ? orderID.trim().replace(/^#/, '') : ''

  if (!address || address.length > MAX_EMAIL_LENGTH || !ORDER_ID.test(idText)) {
    return 'invalid_input'
  }

  const id = Number(idText)

  try {
    const { docs } = await payload.find({
      collection: 'orders',
      where: { and: [{ id: { equals: id } }, { customerEmail: { equals: address } }] },
      limit: 1,
      depth: 0,
    })

    const order = docs[0]

    if (!order?.accessToken || !order.customerEmail) return 'not_found'

    const previous = lastSent.get(id)
    if (previous !== undefined && now - previous < RESEND_COOLDOWN_MS) return 'cooldown'

    // Reserve before sending, so two requests at once send one email.
    lastSent.set(id, now)

    const url = buildOrderURL(
      serverURL,
      { id: order.id, accessToken: order.accessToken },
      order.customerEmail,
    )
    const href = escapeHTML(url)

    if (logLink) {
      payload.logger.info(`[dev only] Order #${order.id} link: ${url}`)
    }

    await payload.sendEmail({
      to: order.customerEmail,
      subject: `Access your order #${order.id}`,
      html: [
        '<h1>View your order</h1>',
        `<p><a href="${href}">View order #${order.id}</a></p>`,
        `<p>Or copy this address into your browser:<br>${href}</p>`,
        '<p>Anyone with this link can see the order, so do not forward it.</p>',
      ].join('\n'),
      text: `View order #${order.id}: ${url}\n\nAnyone with this link can see the order, so do not forward it.`,
    })

    return 'sent'
  } catch (err) {
    lastSent.delete(id)
    payload.logger.error({ msg: `Failed to send the access email for order #${id}`, err })
    return 'failed'
  }
}