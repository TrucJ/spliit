import { leaveGroup } from './api'

const mockCount = jest.fn()
const mockDelete = jest.fn()
const mockExpenseCount = jest.fn()
const mockPaidForCount = jest.fn()

const tx = {
  participant: {
    count: (...args: unknown[]) => mockCount(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
  expense: {
    count: (...args: unknown[]) => mockExpenseCount(...args),
  },
  expensePaidFor: {
    count: (...args: unknown[]) => mockPaidForCount(...args),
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
    mockExpenseCount.mockReset().mockResolvedValue(0)
    mockPaidForCount.mockReset().mockResolvedValue(0)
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

  // Participant has onDelete: Cascade on Expense.paidBy/ExpensePaidFor.participant
  // (schema.prisma): leaving must not silently wipe the group's expense history.
  it('rejects instead of deleting when the caller paid for or is owed on an expense', async () => {
    mockCount.mockResolvedValue(1)
    mockExpenseCount.mockResolvedValue(1)
    await expect(leaveGroup('group1', 'p1')).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    expect(mockDelete).not.toHaveBeenCalled()
  })
})
