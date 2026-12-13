import { linkParticipantsToUser } from './auth-link-participant'

jest.mock('./prisma', () => ({
  prisma: { participant: { updateMany: jest.fn() } },
}))

import { prisma } from './prisma'

describe('linkParticipantsToUser', () => {
  it('links only unlinked participants, matched case-insensitively (SC-005)', async () => {
    await linkParticipantsToUser('Alice@Example.com', 'user-1')

    // An updateMany on already-existing rows can never create a duplicate
    // Participant, which is what guarantees SC-005 here.
    expect(prisma.participant.updateMany).toHaveBeenCalledWith({
      where: { email: 'alice@example.com', userId: null },
      data: { userId: 'user-1' },
    })
  })
})
