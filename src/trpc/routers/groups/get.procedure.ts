import { getGroup } from '@/lib/api'
import { groupProcedure } from '@/trpc/routers/groups/group-procedure'

export const getGroupProcedure = groupProcedure.query(
  async ({ input: { groupId } }) => {
    const group = await getGroup(groupId)
    return { group }
  },
)
