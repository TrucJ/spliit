'use client'

import { trpc } from '@/trpc/client'
import { useEffect } from 'react'

// Used to be a "Who are you?" picker shown once per group: before Google
// sign-in, there was no server-side identity to default this from. Now that
// groupProcedure resolves the caller's own participant on every request, a
// participant's own row is the only sensible default — no prompt needed.
// Settings' "Active user" field still lets anyone pick someone else, or
// "nobody", as the default expense payer.
export function ActiveUserModal({ groupId }: { groupId: string }) {
  const { data } = trpc.groups.get.useQuery({ groupId })

  useEffect(() => {
    if (!data?.group) return

    const tempUser = localStorage.getItem('newGroup-activeUser')
    const activeUser = localStorage.getItem(`${data.group.id}-activeUser`)
    if (!tempUser && !activeUser) {
      localStorage.setItem(
        `${data.group.id}-activeUser`,
        data.viewerParticipantId,
      )
    }
  }, [data])

  return null
}
