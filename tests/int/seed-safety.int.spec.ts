import { describe, expect, it } from 'vitest'

import {
  describeDatabase,
  describeImageStorage,
  isConfirmed,
  parseCliOptions,
} from '@/seed/catalog/safety'

describe('describeDatabase', () => {
  it('reads host and database and never the password', () => {
    const target = describeDatabase('postgresql://owner:s3cret@ep-cool-123456-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require')

    expect(target).toEqual({
      confirmWord: 'ep-cool-123456',
      database: 'neondb',
      host: 'ep-cool-123456-pooler.us-east-2.aws.neon.tech',
    })
    expect(JSON.stringify(target)).not.toContain('s3cret')
    expect(JSON.stringify(target)).not.toContain('owner')
  })

  it('works for a local database', () => {
    expect(describeDatabase('postgres://u:p@localhost:5432/cart')).toEqual({
      confirmWord: 'localhost',
      database: 'cart',
      host: 'localhost',
    })
  })

  it('gives the same confirm word for the pooled and direct host of one branch', () => {
    const pooled = describeDatabase('postgres://u:p@ep-a-1-pooler.x.neon.tech/db')
    const direct = describeDatabase('postgres://u:p@ep-a-1.x.neon.tech/db')

    expect(pooled?.confirmWord).toBe(direct?.confirmWord)
  })

  it('is null for anything that is not a Postgres URL', () => {
    for (const value of [undefined, '', '   ', 'not a url', 'mysql://u:p@h/db', 'postgres:///db']) {
      expect(describeDatabase(value)).toBeNull()
    }
  })
})

describe('isConfirmed', () => {
  const target = { confirmWord: 'ep-cool-123456', database: 'neondb', host: 'h' }

  it('accepts exactly the confirm word, ignoring case and spaces', () => {
    expect(isConfirmed('ep-cool-123456', target)).toBe(true)
    expect(isConfirmed('  EP-Cool-123456 ', target)).toBe(true)
    expect(isConfirmed('"ep-cool-123456"', target)).toBe(true)
    expect(isConfirmed("'ep-cool-123456'", target)).toBe(true)
  })

  it('rejects anything else', () => {
    for (const typed of [undefined, '', 'y', 'yes', 'ep-cool', 'ep-cool-1234567', 'neondb']) {
      expect(isConfirmed(typed, target)).toBe(false)
    }
  })
})

describe('parseCliOptions', () => {
  it('reads the flags', () => {
    expect(parseCliOptions([])).toEqual({ errors: [], options: { dryRun: false } })
    expect(parseCliOptions(['dry-run']).options.dryRun).toBe(true)
    expect(parseCliOptions(['confirm=ep-x']).options.confirm).toBe('ep-x')
    expect(parseCliOptions(['--dry-run']).options.dryRun).toBe(true)
    expect(parseCliOptions(['--confirm=ep-x']).options.confirm).toBe('ep-x')
  })

  it('reports unknown flags instead of ignoring them', () => {
    expect(parseCliOptions(['--force', 'dry-run']).errors).toEqual(['Unknown option: --force'])
  })
})

describe('describeImageStorage', () => {
  it('warns when pictures would stay on this computer', () => {
    expect(describeImageStorage('vercel_blob_rw_x')).toContain('Vercel Blob')
    expect(describeImageStorage(undefined)).toContain('THIS computer')
    expect(describeImageStorage('  ')).toContain('THIS computer')
  })
})