/**
 * Swatch colour for each finish, keyed by the variant option's `value`. A copy of the glaze
 * colours in `seed/catalog/catalog.ts`, so the seed catalog is not shipped to the browser (a test
 * keeps the two in step). An option that is not listed shows as a text button.
 */
export const GLAZE_COLORS: Record<string, string> = {
  charcoal: '#3B3B3E',
  cobalt: '#3E5C8A',
  cream: '#EDE6D6',
  oat: '#D9C9AE',
  sage: '#9DAF9A',
  terracotta: '#B8654A',
}