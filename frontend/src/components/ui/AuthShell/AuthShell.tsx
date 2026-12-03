import type { ReactNode } from 'react'
import styles from './AuthShell.module.scss'

const AuthShell = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) => (
  <main className={styles.page}>
    <section className={styles.content} aria-labelledby="auth-title">
      <h1 id="auth-title" className={styles.title}>
        {title}
      </h1>
      {children}
    </section>
  </main>
)

export default AuthShell
