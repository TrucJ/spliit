import type { getGroup } from '@/lib/api'
import type { GroupFormValues } from '@/lib/schemas'

// FR-005/FR-006/FR-008: a non-Admin may only resubmit this form unchanged except for their
// own display name and email — every other difference is one of FR-005's Admin-only actions.
export function isGatedDiff(
  existingGroup: NonNullable<Awaited<ReturnType<typeof getGroup>>>,
  groupFormValues: GroupFormValues,
  callerParticipantId: string,
) {
  const settingsChanged =
    existingGroup.name !== groupFormValues.name ||
    (existingGroup.information ?? '') !== (groupFormValues.information ?? '') ||
    existingGroup.currency !== groupFormValues.currency ||
    (existingGroup.currencyCode ?? '') !== (groupFormValues.currencyCode ?? '')

  const removed = existingGroup.participants.some(
    (p) => !groupFormValues.participants.some((p2) => p2.id === p.id),
  )
  const added = groupFormValues.participants.some((p) => p.id === undefined)
  const editedSomeoneElse = groupFormValues.participants.some((p) => {
    if (p.id === undefined || p.id === callerParticipantId) return false
    const existing = existingGroup.participants.find((ep) => ep.id === p.id)
    const nameChanged = (existing?.name ?? '') !== (p.name ?? '')
    const emailChanged =
      (existing?.email ?? '').trim().toLowerCase() !==
      p.email.trim().toLowerCase()
    return nameChanged || emailChanged
  })

  return settingsChanged || removed || added || editedSomeoneElse
}
