'use client'

import Link from 'next/link'
import { authClient } from '@/shared/lib/auth-client'
import { PAGES } from '@/shared/configs/pages.config'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import AuthMessage from '@/components/ui/AuthMessage/AuthMessage'
import styles from './Account.module.scss'

const Account = () => {
  const {
    data: session,
    isPending,
    error: sessionError,
    refetch,
  } = authClient.useSession()
  if (isPending)
    return (
      <AuthShell title="Личный кабинет">
        <AuthMessage message="Загрузка аккаунта…" />
      </AuthShell>
    )
  if (sessionError)
    return (
      <AuthShell title="Личный кабинет">
        <AuthMessage message="Не удалось загрузить аккаунт." error />
        <button className={styles.button} onClick={() => refetch()}>
          Повторить
        </button>
      </AuthShell>
    )
  if (!session)
    return (
      <AuthShell title="Личный кабинет">
        <p>Для доступа к аккаунту необходимо войти.</p>
        <Link className={styles.link} href={PAGES.LOGIN}>
          Авторизоваться
        </Link>
      </AuthShell>
    )

  return (
    <AuthShell title="Личный кабинет">
      <div className={styles.content}>
        <section className={styles.section}>
          <p>Имя: {session.user.name}</p>
          <p>Почта: {session.user.email}</p>
        </section>
      </div>
    </AuthShell>
  )
}
export default Account
