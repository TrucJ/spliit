import { setParticipantRole } from '@/lib/api'
import {
  groupProcedure,
  requireAdmin,
} from '@/trpc/routers/groups/group-procedure'
import { z } from 'zod'

export const setParticipantRoleProcedure = groupProcedure
  .input(z.object({ participantId: z.string(), isAdmin: z.boolean() }))
  .mutation(async ({ ctx, input: { groupId, participantId, isAdmin } }) => {
    requireAdmin(ctx)
    await setParticipantRole(groupId, participantId, isAdmin)
  })
