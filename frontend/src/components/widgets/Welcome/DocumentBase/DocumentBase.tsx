import AppIcon from '@/components/ui/AppIcon/AppIcon'
import styles from './DocumentBase.module.scss'

const documents = [
  {
    type: 'PDF',
    title: 'Постановления',
    text: 'Нормативные акты региона',
    number: '01',
  },
  {
    type: 'DOCX',
    title: 'Приложения',
    text: 'Детали, формы и регламенты',
    number: '02',
  },
  {
    type: 'PDF',
    title: 'Редакции',
    text: 'Изменения и связанные материалы',
    number: '03',
  },
]

export default function DocumentBase() {
  return (
    <section
      id="documents"
      className={styles.section}
      aria-labelledby="documents-title"
    >
      <div className={styles.copy} data-reveal>
        <p className={styles.eyebrow}>БАЗА ДОКУМЕНТОВ / Реальные источники</p>
        <h2 id="documents-title">
          Знания, на которые
          <br />
          можно <span>опереться.</span>
        </h2>
        <p className={styles.description}>
          В основе проекта — региональные нормативные акты. Постановления,
          приложения и редакции становятся контекстом для работы команды.
        </p>
        <div className={styles.stat}>
          <AppIcon name="layers" />
          <div>
            <strong>5 000+</strong>
            <span>документов в исходном массиве</span>
          </div>
        </div>
        <p className={styles.note}>
          Объём исходных материалов проекта. Наполнение рабочей базы и обработка
          документов подключаются отдельно.
        </p>
        <div className={styles.tags}>
          <span>PDF / DOCX / сканы</span>
          <span>Региональные акты</span>
        </div>
      </div>
      <div
        className={styles.collection}
        aria-label="Виды документов в базе"
        data-reveal
      >
        <span className={styles.connection} aria-hidden="true" />
        {documents.map((document) => (
          <article className={styles.document} key={document.title}>
            <div className={styles.documentTop}>
              <AppIcon name="document" />
              <span>{document.type}</span>
              <b>{document.number}</b>
            </div>
            <h3>{document.title}</h3>
            <p>{document.text}</p>
            <div className={styles.lines} aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <span className={styles.documentLabel}>
              <span /> Источник знаний
            </span>
          </article>
        ))}
      </div>
    </section>
  )
}
