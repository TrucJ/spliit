import { scheduleGroupDeletion } from '@/lib/api'
import { getRuntimeFeatureFlags } from '@/lib/featureFlags'
import {
  groupProcedure,
  requireAdmin,
} from '@/trpc/routers/groups/group-procedure'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'

export const deleteGroupProcedure = groupProcedure
  .input(
    z.object({
      groupName: z.string().min(1),
      participantId: z.string().optional(),
    }),
  )
  .mutation(async ({ ctx, input: { groupId, groupName, participantId } }) => {
    requireAdmin(ctx)
    // Restoring stays available while the feature is disabled, so that groups
    // scheduled before it was turned off can still be saved.
    const { enableGroupDeletion } = await getRuntimeFeatureFlags()
    if (!enableGroupDeletion) {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Group deletion is not enabled on this instance.',
      })
    }
    await scheduleGroupDeletion(groupId, groupName, participantId)
  })
