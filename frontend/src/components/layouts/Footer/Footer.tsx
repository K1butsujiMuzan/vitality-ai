import Link from 'next/link'
import clsx from 'clsx'
import Logo from '@/components/ui/Logo/Logo'
import { PAGES } from '@/shared/configs/pages.config'
import { SOCIAL_LINKS } from '@/shared/configs/social.config'
import CurrentYear from './CurrentYear'
import styles from './Footer.module.scss'

const Footer = () => (
  <footer className={styles.footer}>
    <div className={clsx(styles.top, 'main-container')}>
      <Logo />
      <nav className={styles.navigation} aria-label="Навигация в подвале">
        <Link prefetch={false} href={PAGES.MAIN}>
          Главная
        </Link>
        <Link prefetch={false} href={PAGES.LOGIN}>
          Авторизация
        </Link>
      </nav>
    </div>
    <div className={styles.bottom}>
      <div className={clsx(styles.bottomContent, 'main-container')}>
        <a
          className={styles.repository}
          href={SOCIAL_LINKS.REPOSITORY}
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.3c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6a4.7 4.7 0 0 1 1.2-3.2c-.1-.3-.5-1.6.1-3.3 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.9 18.3 5.2 18.3 5.2c.6 1.7.2 3 .1 3.3a4.7 4.7 0 0 1 1.2 3.2c0 4.7-2.8 5.7-5.5 6 .4.4.8 1.1.8 2.2v3.4c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" />
          </svg>
          Ссылка на проект
        </a>
        <p className={styles.copyright}>
          КАНТКОД <CurrentYear />
        </p>
      </div>
    </div>
  </footer>
)

export default Footer
