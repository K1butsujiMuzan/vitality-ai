import styles from './DashboardSkeleton.module.scss'

export default function DashboardSkeleton() {
  return (
    <div
      className={styles.shell}
      role="status"
      aria-busy="true"
      aria-label="Загружаем рабочее пространство"
    >
      <div className={styles.sidebar} aria-hidden="true">
        <div className={styles.brand} />
        <div className={styles.navigation}>
          {[0, 1, 2, 3, 4].map((item) => (
            <div key={item} />
          ))}
        </div>
      </div>
      <div className={styles.main} aria-hidden="true">
        <div className={styles.topbar}>
          <div />
          <div />
        </div>
        <div className={styles.greeting}>
          <div />
          <div />
        </div>
        <div className={styles.composer} />
        <div className={styles.cards}>
          {[0, 1, 2, 3].map((item) => (
            <div key={item} />
          ))}
        </div>
      </div>
    </div>
  )
}
