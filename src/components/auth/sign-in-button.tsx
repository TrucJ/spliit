'use client'

import { Button } from '@/components/ui/button'
import { useTranslations } from 'next-intl'
import Image from 'next/image'

type Props = {
  user: { name?: string | null; image?: string | null } | null
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

export function SignInButton({ user, signIn, signOut }: Props) {
  const t = useTranslations('Auth')

  if (user) {
    return (
      <form action={signOut}>
        <Button variant="ghost" size="sm" type="submit" className="gap-2">
          {user.image && (
            <Image
              src={user.image}
              alt=""
              width={20}
              height={20}
              className="rounded-full"
            />
          )}
          <span className="hidden sm:inline">{user.name}</span>
          <span className="sr-only sm:not-sr-only sm:hidden">
            {t('signOut')}
          </span>
        </Button>
      </form>
    )
  }

  return (
    <form action={signIn}>
      <Button variant="ghost" size="sm" type="submit">
        {t('signIn')}
      </Button>
    </form>
  )
}
