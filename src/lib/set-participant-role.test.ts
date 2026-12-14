import { setParticipantRole } from './api'

const mockCount = jest.fn()
const mockUpdate = jest.fn()

jest.mock('./prisma', () => ({
  prisma: {
    participant: {
      count: (...args: unknown[]) => mockCount(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
    },
  },
}))
jest.mock('./random', () => ({ randomId: () => 'random-id' }))

describe('setParticipantRole', () => {
  beforeEach(() => {
    mockCount.mockReset()
    mockUpdate.mockReset()
  })

  it('rejects with CONFLICT when demoting the group\'s sole Admin', async () => {
    mockCount.mockResolvedValue(0)
    await expect(
      setParticipantRole('group1', 'p1', false),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it('succeeds when demoting an Admin with a co-Admin present', async () => {
    mockCount.mockResolvedValue(1)
    await setParticipantRole('group1', 'p1', false)
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { isAdmin: false },
    })
  })

  it('succeeds when promoting anyone, without checking the Admin count', async () => {
    await setParticipantRole('group1', 'p2', true)
    expect(mockCount).not.toHaveBeenCalled()
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'p2' },
      data: { isAdmin: true },
    })
  })
})
