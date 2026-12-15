import { restoreGroup } from '@/lib/api'
import {
  groupProcedure,
  requireAdmin,
} from '@/trpc/routers/groups/group-procedure'

export const restoreGroupProcedure = groupProcedure.mutation(
  async ({ ctx, input: { groupId } }) => {
    requireAdmin(ctx)
    await restoreGroup(groupId, ctx.participant.id)
  },
)
