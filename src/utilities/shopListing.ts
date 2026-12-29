/**
 * The shop page address: which sort and category it asks for, and how links are built.
 * Pure: no database, never throws. Everything here comes from the URL, so nothing is trusted.
 */
import { type CardProduct, productCardInfo } from '@/utilities/productCard'

type Param = string | string[] | undefined

export const SHOP_SORTS = [
  { label: 'Alphabetical', value: '' },
  { label: 'Newest', value: '-createdAt' },
  { label: 'Price: low to high', value: 'priceInUSD' },
  { label: 'Price: high to low', value: '-priceInUSD' },
] as const

export type ShopSort = (typeof SHOP_SORTS)[number]['value']

const first = (value: Param): string => (Array.isArray(value) ? value[0] : value) ?? ''

/** Only the sorts we offer. Anything else falls back to alphabetical. */
export const parseSort = (value: Param): ShopSort =>
  SHOP_SORTS.find((sort) => sort.value === first(value))?.value ?? ''

/** Category ids are numbers in Postgres. Anything else is ignored, not sent to the database. */
export const parseCategoryID = (value: Param): string => {
  const id = first(value).trim()

  return /^[1-9]\d{0,8}$/.test(id) ? id : ''
}

export const shopHref = ({
  category,
  q,
  sort,
}: {
  category?: string
  q?: string
  sort?: string
}): string => {
  const params = new URLSearchParams()

  if (q) params.set('q', q)
  if (category) params.set('category', category)
  if (sort) params.set('sort', sort)

  const query = params.toString()

  return query ? `/shop?${query}` : '/shop'
}

/**
 * Sorts by the price the card shows. The database cannot: for a product with variants that is the
 * cheapest variant. Products without a price go last. The other sorts are done by the database.
 */
export const sortByCardPrice = <T extends CardProduct>(products: T[], sort: ShopSort): T[] => {
  if (sort !== 'priceInUSD' && sort !== '-priceInUSD') return products

  const direction = sort === 'priceInUSD' ? 1 : -1

  return products
    .map((product) => ({ price: productCardInfo(product).price, product }))
    .sort((a, b) => {
      if (a.price === null || b.price === null) {
        return Number(a.price === null) - Number(b.price === null)
      }

      return (a.price - b.price) * direction
    })
    .map(({ product }) => product)
}