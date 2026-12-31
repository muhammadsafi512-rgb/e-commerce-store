import type { Metadata } from 'next'

const defaultOpenGraph: Metadata['openGraph'] = {
  type: 'website',
  description: 'Quiet, useful stoneware for a calm table.',
  siteName: 'Cartwright Ceramics',
  title: 'Cartwright Ceramics',
}

export const mergeOpenGraph = (og?: Partial<Metadata['openGraph']>): Metadata['openGraph'] => {
  return {
    ...defaultOpenGraph,
    ...og,
  }
}