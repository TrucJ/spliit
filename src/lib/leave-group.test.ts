import { leaveGroup } from './api'

const mockCount = jest.fn()
const mockDelete = jest.fn()

const tx = {
  participant: {
    count: (...args: unknown[]) => mockCount(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}

jest.mock('./prisma', () => ({
  prisma: {
    $transaction: (callback: (tx: unknown) => unknown, _opts?: unknown) =>
      callback(tx),
  },
}))
jest.mock('./random', () => ({ randomId: () => 'random-id' }))

describe('leaveGroup', () => {
  beforeEach(() => {
    mockCount.mockReset()
    mockDelete.mockReset()
  })

  it('rejects with CONFLICT when the caller is the group\'s sole Admin', async () => {
    mockCount.mockResolvedValue(0)
    await expect(leaveGroup('group1', 'p1')).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    expect(mockDelete).not.toHaveBeenCalled()
  })

  it('succeeds when the caller is not the sole Admin', async () => {
    mockCount.mockResolvedValue(1)
    await leaveGroup('group1', 'p1')
    expect(mockDelete).toHaveBeenCalledWith({ where: { id: 'p1' } })
  })
})
