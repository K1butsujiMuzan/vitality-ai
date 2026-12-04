import type { CSSProperties } from 'react'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import { DEMO_PROMPT, DEMO_STEPS } from '@/shared/constants/demo-chat'
import styles from './ChatPreview.module.scss'

export default function ChatPreview() {
  return (
    <div
      className={styles.preview}
      aria-label="Пример работы чата: подготовка черновика постановления"
    >
      <div className={styles.topbar} aria-hidden="true">
        <div className={styles.search}>
          <AppIcon name="search" />
          <span>Поиск по документам, решениям, задачам...</span>
        </div>
        <AppIcon name="bell" />
        <span className={styles.avatar}>ИВ</span>
      </div>
      <div className={styles.stage}>
        <span className={styles.demo}>ДЕМОНСТРАЦИЯ ВОЗМОЖНОСТЕЙ</span>
        <div className={styles.user}>
          <p>{DEMO_PROMPT}</p>
          <span className={styles.avatar}>ИВ</span>
        </div>
        <div className={styles.assistant}>
          <span className={styles.avatar}>
            <AppIcon name="sparkle" />
          </span>
          <div className={styles.answer}>
            <p>
              Начинаю подготовку черновика постановления. Выполню следующие
              шаги:
            </p>
            <ol>
              {DEMO_STEPS.map((step, index) => (
                <li key={step} style={{ '--step': index } as CSSProperties}>
                  <span>
                    <AppIcon name="check" />
                  </span>
                  {step}
                </li>
              ))}
            </ol>
            <div className={styles.ready}>
              <AppIcon name="document" />
              Черновик постановления.docx
              <AppIcon name="check" />
            </div>
          </div>
        </div>
      </div>
      <div className={styles.composer} aria-hidden="true">
        <span>Задайте вопрос или опишите задачу...</span>
        <div>
          <AppIcon name="attach" />
          <span>
            <AppIcon name="send" />
          </span>
        </div>
      </div>
    </div>
  )
}
