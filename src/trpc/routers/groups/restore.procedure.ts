import { restoreGroup } from '@/lib/api'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const restoreGroupProcedure = groupProcedure
  .input(z.object({ participantId: z.string().optional() }))
  .mutation(async ({ input: { groupId, participantId } }) => {
    await restoreGroup(groupId, participantId)
  })
