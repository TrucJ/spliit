import { getGroup } from '@/lib/api'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'

export const getGroupProcedure = groupProcedure.query(
  async ({ ctx, input: { groupId } }) => {
    const group = await getGroup(groupId)
    return {
      group,
      viewerIsAdmin: ctx.participant.isAdmin,
      viewerParticipantId: ctx.participant.id,
    }
  },
)
