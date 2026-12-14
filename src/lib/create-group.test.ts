import { createGroup } from './api'

jest.mock('./prisma', () => ({
  prisma: {
    user: { findMany: jest.fn().mockResolvedValue([]) },
    // Mirrors the one shape `createGroup` relies on from `include: { participants: true }`:
    // the nested `createMany.data` rows come back as a flat `participants` array.
    group: {
      create: jest.fn(({ data }) => ({
        ...data,
        participants: data.participants.createMany.data,
      })),
    },
  },
}))

let mockIdCount = 0
jest.mock('./random', () => ({
  randomId: () => `random-id-${++mockIdCount}`,
}))

describe('createGroup', () => {
  it("adds the creator as an Admin participant when they didn't type their own email", async () => {
    const group = await createGroup(
      {
        name: 'Trip',
        currency: '$',
        currencyCode: '',
        participants: [{ email: 'friend@example.com' }],
      },
      'Creator@Example.com',
    )

    expect(group.participants).toEqual([
      { id: expect.any(String), email: 'friend@example.com', name: undefined, userId: null, isAdmin: false },
      { id: expect.any(String), email: 'creator@example.com', name: undefined, userId: null, isAdmin: true },
    ])
  })

  it('marks the creator Admin, without duplicating the row, when they did type their own email', async () => {
    const group = await createGroup(
      {
        name: 'Trip',
        currency: '$',
        currencyCode: '',
        participants: [
          { email: 'creator@example.com', name: 'Me' },
          { email: 'friend@example.com' },
        ],
      },
      'creator@example.com',
    )

    expect(group.participants).toHaveLength(2)
    expect(group.participants).toEqual([
      { id: expect.any(String), email: 'creator@example.com', name: 'Me', userId: null, isAdmin: true },
      { id: expect.any(String), email: 'friend@example.com', name: undefined, userId: null, isAdmin: false },
    ])
  })
})
