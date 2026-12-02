import Logo from '@/components/ui/Logo/Logo'
import styles from './GuestHeader.module.scss'
import clsx from 'clsx'
import ThemeSwitch from '@/components/ui/ThemeSwitch/ThemeSwitch'

const GuestHeader = () => {
  return (
    <header className={styles.header}>
      <div className={clsx(styles.headerWrapper, 'main-container')}>
        <Logo />
        <ThemeSwitch />
      </div>
    </header>
  )
}

export default GuestHeader
