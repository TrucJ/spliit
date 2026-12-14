import { CreateGroup } from '@/app/groups/create/create-group'
import { signInAction, signOutAction } from '@/components/auth/actions'
import { SignInButton } from '@/components/auth/sign-in-button'
import { auth } from '@/lib/auth'
import { env } from '@/lib/env'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('Groups')

  return {
    title: t('createGroup'),
  }
}

export default async function CreateGroupPage() {
  const defaultCurrencyCode =
    env.DEFAULT_CURRENCY_CODE ?? env.NEXT_PUBLIC_DEFAULT_CURRENCY_CODE ?? 'USD'

  // FR-002: the creator's email is needed to add them as the group's first
  // Admin (FR-003/FR-004), so creating a group now requires sign-in.
  const t = await getTranslations('GroupAccess')
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.AUTH_SECRET) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-muted-foreground max-w-md">{t('notConfigured')}</p>
      </div>
    )
  }
  const session = await auth()
  if (!session?.user?.email) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-muted-foreground max-w-md">{t('signInPrompt')}</p>
        <SignInButton user={null} signIn={signInAction} signOut={signOutAction} />
      </div>
    )
  }

  return <CreateGroup defaultCurrencyCode={defaultCurrencyCode} />
}
