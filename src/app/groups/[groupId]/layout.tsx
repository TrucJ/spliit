import { cached } from '@/app/cached-functions'
import { signInAction, signOutAction } from '@/components/auth/actions'
import { SignInButton } from '@/components/auth/sign-in-button'
import { checkGroupAccess } from '@/trpc/routers/groups/group-procedure'
import { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { PropsWithChildren } from 'react'
import { GroupLayoutClient } from './layout.client'

type Props = {
  params: Promise<{
    groupId: string
  }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { groupId } = await params
  const access = await checkGroupAccess(groupId)
  if (access.status !== 'ok') {
    // FR-008: never leak the real group name via the tab title or a
    // link-preview card to a visitor who hasn't been shown it has access.
    return { title: { default: 'Spliit', template: '%s · Spliit' } }
  }
  const group = await cached.getGroup(groupId)

  return {
    title: {
      default: group?.name ?? '',
      template: `%s · ${group?.name} · Spliit`,
    },
  }
}

export default async function GroupLayout({
  children,
  params,
}: PropsWithChildren<Props>) {
  const { groupId } = await params
  const access = await checkGroupAccess(groupId)
  const t = await getTranslations('GroupAccess')

  if (access.status !== 'ok') {
    const message =
      access.status === 'not-configured'
        ? t('notConfigured')
        : access.status === 'signed-out'
          ? t('signInPrompt')
          : t('notAParticipant')
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-muted-foreground max-w-md">{message}</p>
        {access.status === 'signed-out' && (
          <SignInButton
            user={null}
            signIn={signInAction}
            signOut={signOutAction}
          />
        )}
      </div>
    )
  }

  return <GroupLayoutClient groupId={groupId}>{children}</GroupLayoutClient>
}
