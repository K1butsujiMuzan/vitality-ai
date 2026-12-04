import Link from 'next/link'
import { PAGES } from '@/shared/configs/pages.config'
import { privacyPolicySections } from './privacyPolicyContent'
import styles from './PrivacyPolicy.module.scss'

const PrivacyPolicy = () => (
  <main className={styles.page}>
    <header className={styles.intro}>
      <span className={styles.eyebrow}>Vitality · Конфиденциальность</span>
      <h1 className={styles.title}>
        Ваши данные.
        <br />
        <span>Ваше доверие.</span>
      </h1>
      <p className={styles.subtitle}>Политика обработки персональных данных</p>
      <p className={styles.lead}>
        О том, какая информация нужна сервису, как она используется и какие
        возможности контроля остаются у вас. Простым языком, с вниманием к
        деталям.
      </p>
      <div className={styles.notice}>
        <strong>Проект документа</strong>
        <span>
          Реквизиты оператора, контакты и условия хранения будут уточнены до
          запуска обработки реальных данных.
        </span>
      </div>
    </header>
    <div className={styles.layout}>
      <nav className={styles.navigation} aria-label="Содержание политики">
        <p className={styles.navTitle}>На этой странице</p>
        {privacyPolicySections.map((section) => (
          <a key={section.id} href={`#${section.id}`}>
            {section.title}
          </a>
        ))}
      </nav>
      <article className={styles.document} aria-label="Текст политики">
        {privacyPolicySections.map((section) => (
          <section
            className={styles.section}
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-title`}
          >
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </section>
        ))}
        <footer className={styles.footer}>
          <p>Спасибо, что внимательно относитесь к своей конфиденциальности.</p>
          <Link href={PAGES.REGISTER}>К регистрации</Link>
        </footer>
      </article>
    </div>
  </main>
)

export default PrivacyPolicy
