import { setParticipantRole } from './api'

const mockCount = jest.fn()
const mockUpdateMany = jest.fn()

const tx = {
  participant: {
    count: (...args: unknown[]) => mockCount(...args),
    updateMany: (...args: unknown[]) => mockUpdateMany(...args),
  },
}

jest.mock('./prisma', () => ({
  prisma: {
    participant: {
      updateMany: (...args: unknown[]) => mockUpdateMany(...args),
    },
    $transaction: (callback: (tx: unknown) => unknown, _opts?: unknown) =>
      callback(tx),
  },
}))
jest.mock('./random', () => ({ randomId: () => 'random-id' }))

describe('setParticipantRole', () => {
  beforeEach(() => {
    mockCount.mockReset()
    mockUpdateMany.mockReset()
    mockUpdateMany.mockResolvedValue({ count: 1 })
  })

  it('rejects with CONFLICT when demoting the group\'s sole Admin', async () => {
    mockCount.mockResolvedValue(0)
    await expect(
      setParticipantRole('group1', 'p1', false),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(mockUpdateMany).not.toHaveBeenCalled()
  })

  it('succeeds when demoting an Admin with a co-Admin present', async () => {
    mockCount.mockResolvedValue(1)
    await setParticipantRole('group1', 'p1', false)
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 'p1', groupId: 'group1' },
      data: { isAdmin: false },
    })
  })

  it('succeeds when promoting anyone, without checking the Admin count', async () => {
    await setParticipantRole('group1', 'p2', true)
    expect(mockCount).not.toHaveBeenCalled()
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 'p2', groupId: 'group1' },
      data: { isAdmin: true },
    })
  })

  it('rejects with NOT_FOUND when participantId belongs to a different group', async () => {
    mockUpdateMany.mockResolvedValue({ count: 0 })
    await expect(
      setParticipantRole('group1', 'participant-in-other-group', true),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
