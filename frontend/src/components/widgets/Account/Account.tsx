import type { SessionUser } from '@/shared/lib/session-user'
import AuthShell from '@/components/ui/AuthShell/AuthShell'
import styles from './Account.module.scss'

const Account = ({ user }: { user: SessionUser }) => (
  <AuthShell title="Личный кабинет">
    <div className={styles.content}>
      <section className={styles.section}>
        <p>Имя: {user.name}</p>
        <p>Почта: {user.email}</p>
      </section>
    </div>
  </AuthShell>
)
export default Account
