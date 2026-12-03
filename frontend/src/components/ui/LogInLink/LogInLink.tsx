'use client'

import Link from 'next/link'
import { authClient } from '@/shared/lib/auth-client'
import { PAGES } from '@/shared/configs/pages.config'
import LogInIcon from '@/components/ui/LogInLink/LogInIcon'
import styles from './LogInLink.module.scss'

const LogInLink = () => {
  const { data: session } = authClient.useSession()
  const label = session ? 'Личный кабинет' : 'Войти'
  return (
    <Link
      href={session ? PAGES.ACCOUNT : PAGES.LOGIN}
      aria-label={label}
      title={label}
      className={styles.logInLink}
    >
      <LogInIcon />
    </Link>
  )
}

export default LogInLink
