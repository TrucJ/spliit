'use client'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTranslations } from 'next-intl'
import Image from 'next/image'

type Props = {
  user: { name?: string | null; email?: string | null; image?: string | null } | null
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

// Official Google "G" mark, used so the sign-in control reads as OAuth and
// not just another ghost-styled toggle like the locale/theme switchers.
function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.5 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.6 15.1 18.9 12 24 12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.5 6.1 29.6 4 24 4 16.3 4 9.6 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.5 0 10.3-1.9 14.1-5.1l-6.5-5.5c-2 1.4-4.6 2.2-7.6 2.2-5.2 0-9.6-3.3-11.3-8l-6.6 5.1C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.2 4.2-4.1 5.5l6.5 5.5C41.6 35.6 44 30.1 44 24c0-1.3-.1-2.7-.4-3.5z"
      />
    </svg>
  )
}

export function SignInButton({ user, signIn, signOut }: Props) {
  const t = useTranslations('Auth')

  if (user) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-2">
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
            <span className="sr-only">{t('accountMenu')}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {user.email && (
            <>
              <DropdownMenuLabel className="font-normal text-muted-foreground">
                {t('signedInAs', { email: user.email })}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          )}
          <form action={signOut} className="contents">
            <DropdownMenuItem asChild>
              <button type="submit" className="w-full cursor-pointer">
                {t('signOut')}
              </button>
            </DropdownMenuItem>
          </form>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  return (
    <form action={signIn}>
      <Button variant="default" size="sm" type="submit" className="gap-2">
        <GoogleIcon />
        {t('signIn')}
      </Button>
    </form>
  )
}
