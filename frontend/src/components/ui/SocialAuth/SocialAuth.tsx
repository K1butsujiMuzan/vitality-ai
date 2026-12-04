'use client'

import styles from './SocialAuth.module.scss'
import { useSocialAuth } from './useSocialAuth'
import AuthMessage from '@/components/ui/AuthMessage/AuthMessage'

const SocialAuth = () => {
  const { busy, error, signIn } = useSocialAuth()
  return (
    <div className={styles.social}>
      <p className={styles.divider}>или войти через</p>
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.button}
          onClick={() => signIn('google')}
          disabled={busy}
        >
          <svg width="28" height="28" viewBox="0 0 48 48" aria-hidden="true">
            <path
              style={{ color: '#FFC107' }}
              fill="currentColor"
              d="M43.6 20H42v-1H24v8h11.3A12 12 0 1 1 32.5 14l5.7-5.7A20 20 0 1 0 44 24c0-1.3-.1-2.7-.4-4Z"
            />
            <path
              style={{ color: '#FF3D00' }}
              fill="currentColor"
              d="m6.3 14.7 6.6 4.8A12 12 0 0 1 32.5 14l5.7-5.7A20 20 0 0 0 6.3 14.7Z"
            />
            <path
              style={{ color: '#4CAF50' }}
              fill="currentColor"
              d="M24 44c5.2 0 10-2 13.5-5.3l-6.2-5.2A12 12 0 0 1 12.7 29l-6.6 5.1A20 20 0 0 0 24 44Z"
            />
            <path
              style={{ color: '#1976D2' }}
              fill="currentColor"
              d="M43.6 20H42v-1H24v8h11.3a12 12 0 0 1-4 6.5l6.2 5.2A20 20 0 0 0 44 24c0-1.3-.1-2.7-.4-4Z"
            />
          </svg>
          Google
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={() => signIn('github')}
          disabled={busy}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.3c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6a4.7 4.7 0 0 1 1.2-3.2c-.1-.3-.5-1.6.1-3.3 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.9 18.3 5.2 18.3 5.2c.6 1.7.2 3 .1 3.3a4.7 4.7 0 0 1 1.2 3.2c0 4.7-2.8 5.7-5.5 6 .4.4.8 1.1.8 2.2v3.4c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" />
          </svg>
          GitHub
        </button>
      </div>
      <AuthMessage message={error} error />
    </div>
  )
}
export default SocialAuth
