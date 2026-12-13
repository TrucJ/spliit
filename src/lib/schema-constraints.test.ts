import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// This repo's jest convention mocks Prisma rather than hitting a real
// database (see src/lib/api.test.ts), so the DB-level `@@unique` constraint
// that guarantees FR-004 (never duplicate an Account on repeat sign-in, even
// under concurrent first-time sign-ins) can't be exercised by inserting twice
// against a live database here. This guards the schema declaration itself
// against regressing instead.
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
