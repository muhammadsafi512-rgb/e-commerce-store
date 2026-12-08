import { describe, expect, it } from 'vitest'

import {
    MAX_SEARCH_LENGTH,
    SEARCH_FIELDS,
    buildShopWhere,
    categoryParam,
    searchTerm,
} from '@/utilities/buildShopWhere'

describe('buildShopWhere', () => {
    it('has no filter without a search or a category', () => {
        expect(buildShopWhere({})).toBeUndefined()
        expect(buildShopWhere({ category: '', q: '' })).toBeUndefined()
        expect(buildShopWhere({ category:  '    ', q: '    ' })).toBeUndefined()
    })

    it('searches the title and the SEO description, among published products', () => {
        expect(buildShopWhere({ q: 'bowl' })).toEqual({
            and: [
                { _status: { equals: 'published' } },
                { or: [{ title: {like: 'bowl' } }, { 'meta.description': { like: 'bowl' } }] },
            ],
        })
    })

    it('never searches the rich text description (Postgres cannot ilike JSON)', () => {
        const text = JSON.stringify(buildShopWhere({ q: 'bowl' }))

        expect(SEARCH_FIELDS).not.toContain('description')
        expect(text).not.toContain('"description"')
        expect(text).toContain('"meta.description"')
    })

    it('filters by category alone', () => {
        expect(buildShopWhere({ category: '7' })).toEqual({
            and: [{ _status: { equals: 'published' } }, { categories: { contains: '7' } }],
        })
    })

    it('combines a search and a category', () => {
        const where = buildShopWhere({ category: '7', q: 'mug' }) as { and: unknown[] }
        
        expect(where.and).toHaveLength(3)
    })

    it('takes the first value when a parameter is repeated, and trims it', () => {
        expect(searchTerm([' mug ', 'bowl'])).toBe('mug')
        expect(categoryParam([' 3 ', '4'])).toBe('3')
        expect(searchTerm(undefined)).toBe('')
        expect(searchTerm([])).toBe('')
    })

    it('cuts a very long search', () => {
        expect(searchTerm('x'.repeat(500))).toHaveLength(MAX_SEARCH_LENGTH)
    })
})