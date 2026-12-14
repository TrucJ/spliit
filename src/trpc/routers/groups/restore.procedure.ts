import { restoreGroup } from '@/lib/api'
import {
  groupProcedure,
  requireAdmin,
} from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const restoreGroupProcedure = groupProcedure
  .input(z.object({ participantId: z.string().optional() }))
  .mutation(async ({ ctx, input: { groupId, participantId } }) => {
    requireAdmin(ctx)
    await restoreGroup(groupId, participantId)
  })
