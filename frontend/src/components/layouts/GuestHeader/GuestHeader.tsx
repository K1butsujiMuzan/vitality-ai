import Logo from '@/components/ui/Logo/Logo'
import styles from './GuestHeader.module.scss'
import clsx from 'clsx'
import ThemeSwitch from '@/components/ui/ThemeSwitch/ThemeSwitch'
import LogInLink from '@/components/ui/LogInLink/LogInLink'

const GuestHeader = () => {
  return (
    <header className={styles.header}>
      <div className={clsx(styles.headerWrapper, 'main-container')}>
        <Logo />
        <div className={styles.headerRight}>
          <ThemeSwitch />
          <LogInLink />
        </div>
      </div>
    </header>
  )
}

export default GuestHeader
