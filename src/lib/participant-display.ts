export type ParticipantForDisplay = {
  id: string
  name?: string | null
  email: string
  user?: { name?: string | null; image?: string | null } | null
}

// FR-013: a participant's linked Google identity, once they've signed in,
// takes priority over the name/email they were invited under.
export function getParticipantDisplayName(participant: {
  name?: string | null
  email: string
  user?: { name?: string | null } | null
}): string {
  return participant.user?.name || participant.name || participant.email
}

export function getParticipantDisplayImage(participant: {
  user?: { image?: string | null } | null
}): string | null {
  return participant.user?.image ?? null
}
