import type { SessionUser } from '@/shared/lib/session-user'
import styles from './Account.module.scss'

const Account = ({ user }: { user: SessionUser }) => (
  <section className={styles.content}>
    <h1>Личный кабинет</h1>
    <div className={styles.section}>
      <p>Имя: {user.name}</p>
      <p>Почта: {user.email}</p>
    </div>
  </section>
)
export default Account
