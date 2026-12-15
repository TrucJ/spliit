import { deleteExpense, getGroupExpenses, updateExpense, updateGroup } from './api'
import { prisma } from './prisma'
import { ExpenseFormValues, GroupFormValues } from './schemas'

jest.mock('./prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    $executeRaw: jest.fn(),
    activity: { create: jest.fn() },
    expense: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    expensePaidFor: { count: jest.fn() },
    group: { findUnique: jest.fn(), update: jest.fn() },
    participant: { count: jest.fn() },
    recurringExpenseLink: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
  },
}))

let mockIdCount = 0
jest.mock('./random', () => ({
  randomId: () => `random-id-${++mockIdCount}`,
}))

describe('getGroupExpenses', () => {
  it('copies the documents of a recurring expense to the next occurrence instead of moving them', async () => {
    const document = {
      id: 'document-1',
      url: 'https://example.com/receipt.jpg',
      width: 800,
      height: 600,
      expenseId: 'expense-1',
    }
    const currentFrameExpense = {
      id: 'expense-1',
      groupId: 'group-1',
      title: 'Rent',
      amount: 1000,
      categoryId: 0,
      paidById: 'participant-1',
      recurrenceRule: 'DAILY',
      createdAt: new Date(),
      category: null,
      paidBy: { id: 'participant-1' },
      paidFor: [
        { expenseId: 'expense-1', participantId: 'participant-1', shares: 1 },
      ],
      documents: [document],
    }

    const createExpense = jest.fn(async ({ data }) => ({
      ...currentFrameExpense,
      id: data.id,
      createdAt: new Date(),
    }))
    const transaction = {
      expense: { create: createExpense },
      recurringExpenseLink: { update: jest.fn() },
    }

    jest.mocked(prisma.recurringExpenseLink.findMany).mockResolvedValue([
      {
        id: 'link-1',
        groupId: 'group-1',
        currentFrameExpenseId: 'expense-1',
        // An hour ago, so exactly one daily occurrence is due.
        nextExpenseDate: new Date(Date.now() - 60 * 60 * 1000),
        nextExpenseCreatedAt: null,
        currentFrameExpense,
      },
    ] as never)
    jest
      .mocked(prisma.$transaction)
      .mockImplementation((async (callback: (tx: unknown) => unknown) =>
        callback(transaction)) as never)
    jest.mocked(prisma.expense.findMany).mockResolvedValue([])

    await getGroupExpenses('group-1')

    expect(createExpense).toHaveBeenCalledTimes(1)
    const { documents } = createExpense.mock.calls[0][0].data
    expect(documents).toEqual({
      createMany: {
        data: [
          {
            id: expect.any(String),
            url: document.url,
            width: document.width,
            height: document.height,
          },
        ],
      },
    })
    // Reusing the id would point the existing document at the new expense
    // and take it away from the expense it was uploaded for.
    expect(documents.createMany.data[0].id).not.toBe(document.id)
  })
})

describe('createRecurringExpenses', () => {
  const day = (date: Date) => date.toISOString().slice(0, 10)

  function setUp({
    recurrenceRule,
    expenseDate,
    nextExpenseDate,
    anchorDay,
  }: {
    recurrenceRule: string | null
    expenseDate: Date
    nextExpenseDate: Date
    anchorDay: number | null
  }) {
    const currentFrameExpense = {
      id: 'expense-1',
      groupId: 'group-1',
      title: 'Rent',
      amount: 1000,
      categoryId: 0,
      paidById: 'participant-1',
      recurrenceRule,
      expenseDate,
      createdAt: new Date(),
      category: null,
      paidBy: { id: 'participant-1' },
      paidFor: [],
      documents: [],
    }
    const createExpense = jest.fn(async ({ data }) => ({
      ...currentFrameExpense,
      id: data.id,
      expenseDate: data.expenseDate,
      createdAt: new Date(),
    }))
    const updateLink = jest.fn()
    const transaction = {
      expense: { create: createExpense },
      recurringExpenseLink: { update: updateLink },
    }
    jest.mocked(prisma.recurringExpenseLink.findMany).mockResolvedValue([
      {
        id: 'link-1',
        groupId: 'group-1',
        currentFrameExpenseId: 'expense-1',
        nextExpenseDate,
        nextExpenseCreatedAt: null,
        anchorDay,
        currentFrameExpense,
      },
    ] as never)
    jest
      .mocked(prisma.$transaction)
      .mockImplementation((async (callback: (tx: unknown) => unknown) =>
        callback(transaction)) as never)
    jest.mocked(prisma.expense.findMany).mockResolvedValue([])
    return { createExpense, updateLink }
  }

  beforeEach(() => jest.clearAllMocks())

  it.each([null, 'NONE'])(
    'creates nothing and returns when the rule is %p',
    async (recurrenceRule) => {
      const { createExpense } = setUp({
        recurrenceRule,
        expenseDate: new Date(Date.UTC(2025, 0, 31)),
        nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
        anchorDay: null,
      })

      await getGroupExpenses('group-1')

      expect(createExpense).not.toHaveBeenCalled()
    },
  )

  it('keeps the stored anchor day across a short month', async () => {
    const { createExpense } = setUp({
      recurrenceRule: 'MONTHLY',
      expenseDate: new Date(Date.UTC(2025, 0, 31)),
      nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
      anchorDay: 31,
    })

    await getGroupExpenses('group-1')

    const created = createExpense.mock.calls.map(([{ data }]) => data)
    expect(day(created[0].expenseDate)).toBe('2025-02-28')
    expect(day(created[1].expenseDate)).toBe('2025-03-31')
    expect(created[0].recurringExpenseLink.create.anchorDay).toBe(31)
  })

  it('derives the anchor day of a link created before the column existed', async () => {
    const { createExpense, updateLink } = setUp({
      recurrenceRule: 'MONTHLY',
      expenseDate: new Date(Date.UTC(2025, 0, 31)),
      nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
      anchorDay: null,
    })

    await getGroupExpenses('group-1')

    const created = createExpense.mock.calls.map(([{ data }]) => data)
    expect(day(created[1].expenseDate)).toBe('2025-03-31')
    expect(created[0].recurringExpenseLink.create.anchorDay).toBe(31)
    expect(updateLink.mock.calls[0][0].data.anchorDay).toBe(31)
  })

  it('repeats a yearly expense on 29 February in common years', async () => {
    const { createExpense } = setUp({
      recurrenceRule: 'YEARLY',
      expenseDate: new Date(Date.UTC(2024, 1, 29)),
      nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
      anchorDay: null,
    })

    await getGroupExpenses('group-1')

    const created = createExpense.mock.calls.map(([{ data }]) => data)
    expect(day(created[0].expenseDate)).toBe('2025-02-28')
    expect(day(created[1].expenseDate)).toBe('2026-02-28')
    expect(created[0].recurringExpenseLink.create.anchorDay).toBe(29)
  })
})

describe('updateExpense', () => {
  const existingExpense = {
    id: 'expense-1',
    groupId: 'group-1',
    title: 'Rent',
    expenseDate: new Date(Date.UTC(2025, 0, 15)),
    recurrenceRule: 'MONTHLY',
    paidFor: [{ expenseId: 'expense-1', participantId: 'participant-1' }],
    documents: [],
    recurringExpenseLink: {
      id: 'link-1',
      nextExpenseCreatedAt: null,
      nextExpenseDate: new Date(Date.UTC(2025, 1, 15)),
      anchorDay: 15,
    },
  }

  const formValues = (
    overrides: Partial<ExpenseFormValues>,
  ): ExpenseFormValues =>
    ({
      expenseDate: existingExpense.expenseDate,
      title: 'Rent',
      category: 0,
      amount: 1000,
      paidBy: 'participant-1',
      paidFor: [{ participant: 'participant-1', shares: 1 }],
      splitMode: 'EVENLY',
      isReimbursement: false,
      documents: [],
      recurrenceRule: 'MONTHLY',
      ...overrides,
    }) as ExpenseFormValues

  async function linkUpdate(values: ExpenseFormValues) {
    jest.mocked(prisma.group.findUnique).mockResolvedValue({
      id: 'group-1',
      participants: [{ id: 'participant-1' }],
    } as never)
    jest
      .mocked(prisma.expense.findFirst)
      .mockResolvedValue(existingExpense as never)
    await updateExpense('group-1', 'expense-1', values)
    return jest.mocked(prisma.expense.update).mock.calls[0][0].data
      .recurringExpenseLink
  }

  beforeEach(() => jest.clearAllMocks())

  it('reschedules the next occurrence from the new expense date', async () => {
    const link = await linkUpdate(
      formValues({ expenseDate: new Date(Date.UTC(2025, 0, 31)) }),
    )

    expect(link).toEqual({
      update: {
        nextExpenseDate: new Date(Date.UTC(2025, 1, 28)),
        anchorDay: 31,
      },
      delete: false,
    })
  })

  it('leaves the link alone when neither the date nor the rule changes', async () => {
    const link = await linkUpdate(formValues({ title: 'New rent' }))

    expect(link).toEqual({ delete: false })
  })

  it('only deletes the link when the rule is switched to NONE', async () => {
    const link = await linkUpdate(
      formValues({
        recurrenceRule: 'NONE',
        expenseDate: new Date(Date.UTC(2025, 0, 31)),
      }),
    )

    expect(link).toEqual({ delete: true })
  })

  it('schedules the next occurrence a year later when switching to yearly', async () => {
    const link = await linkUpdate(formValues({ recurrenceRule: 'YEARLY' }))

    expect(link?.update).toEqual({
      nextExpenseDate: new Date(Date.UTC(2026, 0, 15)),
      anchorDay: 15,
    })
  })

  it('clears the anchor day when switching to weekly', async () => {
    const link = await linkUpdate(formValues({ recurrenceRule: 'WEEKLY' }))

    expect(link?.update).toEqual({
      nextExpenseDate: new Date(Date.UTC(2025, 0, 22)),
      anchorDay: null,
    })
  })
})

describe('updateGroup', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest
      .mocked(prisma.$transaction)
      .mockImplementation(
        ((callback: (tx: unknown) => unknown) => callback(prisma)) as never,
      )
  })

  it('deletes a removed participant by id only, not the full relation record', async () => {
    const existingGroup = {
      id: 'group-1',
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [
        {
          id: 'participant-1',
          name: null,
          email: 'kept@example.com',
          userId: null,
          groupId: 'group-1',
          isAdmin: true,
          user: null,
        },
        {
          id: 'participant-2',
          name: null,
          email: 'removed@example.com',
          userId: null,
          groupId: 'group-1',
          isAdmin: false,
          user: { name: 'Removed', image: null },
        },
      ],
    } as never

    const groupFormValues: GroupFormValues = {
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [{ id: 'participant-1', email: 'kept@example.com' }],
    }

    jest.mocked(prisma.user.findMany).mockResolvedValue([])

    await updateGroup('group-1', existingGroup, groupFormValues)

    expect(
      jest.mocked(prisma.group.update).mock.calls[0][0].data.participants!
        .deleteMany,
    ).toEqual([{ id: 'participant-2' }])
  })

  it('rescales stored expense amounts when the new currency has fewer decimal digits', async () => {
    const existingGroup = {
      id: 'group-1',
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [
        {
          id: 'participant-1',
          name: null,
          email: 'admin@example.com',
          userId: null,
          groupId: 'group-1',
          isAdmin: true,
          user: null,
        },
      ],
    } as never

    const groupFormValues: GroupFormValues = {
      name: 'Group',
      information: '',
      currency: '¥',
      currencyCode: 'JPY',
      participants: [{ id: 'participant-1', email: 'admin@example.com' }],
    }

    jest.mocked(prisma.user.findMany).mockResolvedValue([])

    await updateGroup('group-1', existingGroup, groupFormValues)

    // USD (2 decimal digits) -> JPY (0): a $30.00 expense (stored as 3000)
    // must become 30, not stay 3000 and be misread as ¥3,000. Both the
    // Expense.amount rescale and the BY_AMOUNT ExpensePaidFor.shares rescale
    // use the same divisor.
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2)
    for (const call of jest.mocked(prisma.$executeRaw).mock.calls) {
      const [sqlParts, divisor] = call
      expect((sqlParts as unknown as string[]).join('?')).toMatch(/ROUND/)
      expect(divisor).toBe(100)
    }
  })

  it('does not rescale expense amounts when the new currency has the same decimal digits', async () => {
    const existingGroup = {
      id: 'group-1',
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [
        {
          id: 'participant-1',
          name: null,
          email: 'admin@example.com',
          userId: null,
          groupId: 'group-1',
          isAdmin: true,
          user: null,
        },
      ],
    } as never

    const groupFormValues: GroupFormValues = {
      name: 'Group',
      information: '',
      currency: '€',
      currencyCode: 'EUR',
      participants: [{ id: 'participant-1', email: 'admin@example.com' }],
    }

    jest.mocked(prisma.user.findMany).mockResolvedValue([])

    await updateGroup('group-1', existingGroup, groupFormValues)

    expect(prisma.$executeRaw).not.toHaveBeenCalled()
  })

  it('rejects with CONFLICT when the diff removes the group\'s only Admin', async () => {
    const existingGroup = {
      id: 'group-1',
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [
        {
          id: 'participant-1',
          name: null,
          email: 'admin@example.com',
          userId: null,
          groupId: 'group-1',
          isAdmin: true,
          user: null,
        },
      ],
    } as never

    const groupFormValues: GroupFormValues = {
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [],
    }

    jest.mocked(prisma.user.findMany).mockResolvedValue([])
    jest.mocked(prisma.participant.count).mockResolvedValue(0)

    await expect(
      updateGroup('group-1', existingGroup, groupFormValues),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(prisma.group.update).not.toHaveBeenCalled()
  })

  it('rejects instead of deleting a removed participant who paid for or is owed on an expense', async () => {
    const existingGroup = {
      id: 'group-1',
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [
        {
          id: 'participant-1',
          name: null,
          email: 'kept@example.com',
          userId: null,
          groupId: 'group-1',
          isAdmin: true,
          user: null,
        },
        {
          id: 'participant-2',
          name: null,
          email: 'removed@example.com',
          userId: null,
          groupId: 'group-1',
          isAdmin: false,
          user: null,
        },
      ],
    } as never

    const groupFormValues: GroupFormValues = {
      name: 'Group',
      information: '',
      currency: '$',
      currencyCode: 'USD',
      participants: [{ id: 'participant-1', email: 'kept@example.com' }],
    }

    jest.mocked(prisma.user.findMany).mockResolvedValue([])
    jest.mocked(prisma.expense.count).mockResolvedValue(1)
    jest.mocked(prisma.expensePaidFor.count).mockResolvedValue(0)

    await expect(
      updateGroup('group-1', existingGroup, groupFormValues),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(prisma.group.update).not.toHaveBeenCalled()
  })
})

describe('deleteExpense', () => {
  beforeEach(() => jest.clearAllMocks())

  it('scopes its expense lookup to the given group, not just the expense id', async () => {
    jest.mocked(prisma.expense.findFirst).mockResolvedValue({
      id: 'expense-1',
      title: 'Dinner',
    } as never)

    await deleteExpense('group-1', 'expense-1')

    expect(jest.mocked(prisma.expense.findFirst).mock.calls[0][0]).toEqual(
      expect.objectContaining({ where: { id: 'expense-1', groupId: 'group-1' } }),
    )
    expect(prisma.expense.delete).toHaveBeenCalled()
  })

  it('rejects with NOT_FOUND instead of deleting when the expense belongs to a different group', async () => {
    jest.mocked(prisma.expense.findFirst).mockResolvedValue(null)

    await expect(deleteExpense('group-1', 'expense-from-other-group')).rejects.toMatchObject(
      { code: 'NOT_FOUND' },
    )
    expect(prisma.expense.delete).not.toHaveBeenCalled()
  })
})
