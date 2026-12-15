import { createExpense } from '@/lib/api'
import { expenseFormSchema } from '@/lib/schemas'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const createGroupExpenseProcedure = groupProcedure
  .input(
    z.object({
      expenseFormValues: expenseFormSchema,
      // Minted by the form with `randomId()` (a 21-character nanoid) so the
      // split it previews is the one the saved expense gets. Optional so
      // other callers keep getting a server-minted id.
      expenseId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{21}$/)
        .optional(),
    }),
  )
  .mutation(
    async ({ ctx, input: { groupId, expenseFormValues, expenseId } }) => {
      const expense = await createExpense(
        expenseFormValues,
        groupId,
        ctx.participant.id,
        expenseId,
      )
      return { expenseId: expense.id }
    },
  )
