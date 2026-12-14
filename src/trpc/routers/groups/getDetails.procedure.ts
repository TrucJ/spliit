import { getGroup, getGroupExpensesParticipants } from '@/lib/api'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'
import { TRPCError } from '@trpc/server'

export const getGroupDetailsProcedure = groupProcedure.query(
  async ({ ctx, input: { groupId } }) => {
    const group = await getGroup(groupId)
    if (!group) {
      throw new TRPCError({
        code: 'NOT_FOUND',
        message: 'Group not found.',
      })
    }

    const participantsWithExpenses = await getGroupExpensesParticipants(groupId)
    return {
      group,
      participantsWithExpenses,
      viewerIsAdmin: ctx.participant.isAdmin,
      viewerParticipantId: ctx.participant.id,
    }
  },
)
