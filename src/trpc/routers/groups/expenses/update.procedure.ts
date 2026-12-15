import { updateExpense } from '@/lib/api'
import { expenseFormSchema } from '@/lib/schemas'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const updateGroupExpenseProcedure = groupProcedure
  .input(
    z.object({
      expenseId: z.string().min(1),
      expenseFormValues: expenseFormSchema,
    }),
  )
  .mutation(
    async ({ ctx, input: { expenseId, groupId, expenseFormValues } }) => {
      const expense = await updateExpense(
        groupId,
        expenseId,
        expenseFormValues,
        ctx.participant.id,
      )
      return { expenseId: expense.id }
    },
  )
