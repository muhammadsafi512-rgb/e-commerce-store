/**
 * Adds lines to an order's `attentionReason` without losing what is already there.
 *
 * Two hooks can flag the same order: the totals check at order creation (step 6b) and the
 * oversold check after settlement (step 6a). Each must keep the other's text, so an admin sees
 * every reason. One reason per line. A line that is already present is not added again, so
 * running a check twice never duplicates text. Pure, never throws.
 */

const toLines = (value: unknown): string[] =>
  typeof value === 'string'
    ? value
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '')
    : []

export const appendAttentionReason = (existing: unknown, additions: readonly string[]): string => {
  const lines = toLines(existing)

  for (const addition of additions) {
    for (const line of toLines(addition)) {
      if (!lines.includes(line)) lines.push(line)
    }
  }

  return lines.join('\n')
}
