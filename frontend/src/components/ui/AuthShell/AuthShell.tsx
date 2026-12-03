import type { ReactNode } from 'react'
import styles from './AuthShell.module.scss'
import AuthBackground from './AuthBackground/AuthBackground'

const AuthShell = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) => (
  <main className={styles.page}>
    <AuthBackground />
    <section className={styles.content} aria-labelledby="auth-title">
      <h1 id="auth-title" className={styles.title}>
        {title}
      </h1>
      {children}
    </section>
  </main>
)

export default AuthShell
