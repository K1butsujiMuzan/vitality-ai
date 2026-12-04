import Link from 'next/link'
import { PAGES } from '@/shared/configs/pages.config'
import styles from './Logo.module.scss'

const Logo = () => {
  return (
    <Link
      prefetch={false}
      href={PAGES.MAIN}
      title={'На главную'}
      aria-label={'На главную'}
      className={styles.logo}
    >
      <svg
        width="56"
        height="56"
        viewBox="0 0 56 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden={'true'}
        className={styles.logoIcon}
      >
        <path
          d="M50.0736 18.995L40.4518 36.0201L34.2259 25.3266L43.2817 0C43.2817 0 46.6778 2.39196 48.0927 4.0804C51.4887 8.13266 52.116 15.4774 50.0736 18.995Z"
          fill="#6C38CC"
        />
        <path
          d="M23.1891 25.608L28 33.0653L32.8109 25.608L28 18.1508L23.1891 25.608Z"
          fillRule="evenodd"
          clipRule="evenodd"
          fill="#6C38CC"
        />
        <path
          d="M5.92634 18.995L15.5482 36.0201L21.7741 25.3266L12.7183 0C12.7183 0 9.32223 2.39196 7.90725 4.0804C4.51132 8.13266 3.88399 15.4774 5.92634 18.995Z"
          fillRule="evenodd"
          clipRule="evenodd"
          fill="#6C38CC"
        />
        <path
          d="M17.2462 40.2412L28 41.6482L38.7538 40.2412L40.7348 41.0854L42.1499 48.402H43.8478L42.9988 39.6784L39.3198 37.1457L33.6599 27.5779L28 36.0201L22.3401 27.5779L16.6802 37.1457L13.0012 39.6784L12.1523 48.402H13.8502L15.2652 41.0854L17.2462 40.2412Z"
          fillRule="evenodd"
          clipRule="evenodd"
          fill="#6C38CC"
        />
        <path
          d="M6.77535 32.6432L14.1332 36.8643L11.8693 32.9246L9.3223 31.2362L7.90733 26.7337H6.49235L6.77535 32.6432Z"
          fillRule="evenodd"
          clipRule="evenodd"
          fill="#6C38CC"
        />
        <path
          d="M41.8669 36.8643L49.2247 32.6432L49.5077 26.7337H48.0928L46.6778 31.2362L44.1308 32.9246L41.8669 36.8643Z"
          fill="#6C38CC"
        />
        <path
          d="M19.7931 42.4925L28 56L36.2069 42.4925L28 43.6181L19.7931 42.4925Z"
          fillRule="evenodd"
          clipRule="evenodd"
          fill="#6C38CC"
        />
      </svg>
      <span className={styles.logoText}>VitalityDocs</span>
    </Link>
  )
}

export default Logo
