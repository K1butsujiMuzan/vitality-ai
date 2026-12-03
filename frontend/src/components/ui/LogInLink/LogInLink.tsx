import Link from 'next/link'
import { PAGES } from '@/shared/configs/pages.config'
import LogInIcon from '@/components/ui/LogInLink/LogInIcon'
import styles from './LogInLink.module.scss'

const LogInLink = () => {
  return (
    <Link
      href={PAGES.LOGIN}
      aria-label={'Войти'}
      title={'Войти'}
      className={styles.logInLink}
    >
      <LogInIcon />
    </Link>
  )
}

export default LogInLink
