import { requireAdmin } from './require-admin'

describe('requireAdmin', () => {
  it('rejects a non-Admin participant with FORBIDDEN', () => {
    expect(() =>
      requireAdmin({ participant: { id: 'p1', isAdmin: false } }),
    ).toThrow(expect.objectContaining({ code: 'FORBIDDEN' }))
  })

  it('allows an Admin participant', () => {
    expect(() =>
      requireAdmin({ participant: { id: 'p1', isAdmin: true } }),
    ).not.toThrow()
  })
})
