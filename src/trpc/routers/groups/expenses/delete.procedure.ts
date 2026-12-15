import { deleteExpense } from '@/lib/api'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const deleteGroupExpenseProcedure = groupProcedure
  .input(
    z.object({
      expenseId: z.string().min(1),
    }),
  )
  .mutation(async ({ ctx, input: { expenseId, groupId } }) => {
    await deleteExpense(groupId, expenseId, ctx.participant.id)
    return {}
  })
