import { leaveGroup } from '@/lib/api'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'

export const leaveGroupProcedure = groupProcedure.mutation(
  async ({ ctx, input: { groupId } }) => {
    await leaveGroup(groupId, ctx.participant.id)
  },
)
