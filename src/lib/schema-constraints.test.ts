import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// This repo's jest convention mocks Prisma (see api.test.ts), so this only
// guards the schema text behind FR-004's no-duplicate-Account guarantee.
describe('Account schema constraint', () => {
  it('enforces one Account per (provider, providerAccountId)', () => {
    const schema = readFileSync(
      join(process.cwd(), 'prisma/schema.prisma'),
      'utf-8',
    )
    const accountModel = schema.match(/model Account \{[\s\S]*?\n\}/)?.[0]
    expect(accountModel).toContain(
      '@@unique([provider, providerAccountId])',
    )
  })
})
