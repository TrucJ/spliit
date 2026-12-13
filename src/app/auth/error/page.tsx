import { signInAction } from '@/components/auth/actions'
import { Button } from '@/components/ui/button'
import { getTranslations } from 'next-intl/server'

// Auth.js's own error page is unstyled and has no retry; this meets
// FR-009/FR-010's "clear message, with a way to retry" bar instead.
export default async function AuthErrorPage() {
  const t = await getTranslations('Auth')

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="text-muted-foreground max-w-md">{t('signInErrorMessage')}</p>
      <form action={signInAction}>
        <Button type="submit">{t('signIn')}</Button>
      </form>
    </div>
  )
}
