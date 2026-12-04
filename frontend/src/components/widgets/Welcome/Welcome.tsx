'use client'

import Link from 'next/link'
import { useWelcomeMotion } from './useWelcomeMotion'
import { PAGES } from '@/shared/configs/pages.config'
import styles from './Welcome.module.scss'
import ChatPreview from './ChatPreview/ChatPreview'
import WelcomeSections from './WelcomeSections/WelcomeSections'
import HeroScene from './HeroScene/HeroScene'

const features = [
  'Поиск',
  'Сравнение версий',
  'OCR',
  'Проверка регламентов',
  'Черновики',
]
function Icon({ kind }: { kind: string }) {
  const paths: Record<string, string> = {
    layers: 'm3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5',
    document: 'M6 2h8l5 5v15H6V2Zm8 0v6h5M9 13h7M9 17h7',
    scales: 'M12 2v20M7 22h10M3 6h18M5 6l-4 9h8L5 6Zm14 0-4 9h8l-4-9Z',
    building: 'm2 7 10-5 10 5H2Zm2 14h16M2 23h20M6 10v8M12 10v8M18 10v8',
    search: 'm16 16 6 6M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    sparkle: 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10C11 16 8 13 2 12c6-1 9-4 10-10Z',
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={paths[kind] || paths.document} />
    </svg>
  )
}
export default function Welcome() {
  const { heroRef, pageRef } = useWelcomeMotion()
  return (
    <main ref={pageRef} className={styles.page}>
      <section ref={heroRef} className={styles.hero}>
        <HeroScene />
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>
            <span>КАНТКОД 2026</span>
            <b>/</b> ВНУТРЕННИЙ ДОКУМЕНТООБОРОТ
          </p>
          <h1>
            Всё для работы с документами <span>в одном пространстве.</span>
          </h1>
          <p className={styles.subtitle}>
            ИИ-эксперт для внутренней проверки документации правительства
            региона.
          </p>
          <div className={styles.actions}>
            <Link
              prefetch={false}
              href={PAGES.REGISTER}
              className={styles.primary}
            >
              Начать работу <span aria-hidden="true">↗</span>
            </Link>
            <a href="#demo" className={styles.secondary}>
              Смотреть демо <span aria-hidden="true">↓</span>
            </a>
          </div>
        </div>
        <a className={styles.explore} href="#about">
          Меньше рутины. Больше возможностей. <span aria-hidden="true">↓</span>
        </a>
      </section>
      <nav className={styles.navigation} aria-label="Разделы страницы">
        <a href="#about">О проекте</a>
        <a href="#capabilities">Возможности</a>
        <a href="#workflow">Как это работает</a>
        <a href="#documents">База документов</a>
        <a href="#team">Команда</a>
        <a href="#faq">FAQ</a>
      </nav>
      <section className={styles.about} id="about">
        <p className={styles.eyebrow}>
          <span>ПОЧЕМУ ЭТО ВАЖНО</span>
          <b>/</b> О проекте
        </p>
        <div className={styles.columns}>
          <div className={styles.copy}>
            <h2>
              Документы не должны тормозить <span>работу.</span>
            </h2>
            <p className={styles.intro}>
              Региональные команды ежедневно работают с большим объёмом
              нормативных актов: постановления, регламенты, приложения, сканы и
              многочисленные редакции.
            </p>
            <div className={styles.reason}>
              <div className={styles.problem} aria-hidden="true">
                !
              </div>
              <div>
                <h3>Проблема</h3>
                <p>
                  Поиск нужной информации занимает много времени, сравнение
                  версий и проверка соответствия требованиям требуют ручной и
                  рутинной работы.
                </p>
              </div>
            </div>
            <div className={styles.reason}>
              <div className={styles.solution}>
                <Icon kind="sparkle" />
              </div>
              <div>
                <h3>Решение</h3>
                <p>
                  ИИ-эксперт помогает быстро находить информацию, сравнивать версии
                  документов, проверять соответствие регламентам и готовить
                  черновики ответов — в одном рабочем пространстве.
                </p>
              </div>
            </div>
          </div>
          <div className={styles.visual} id="demo">
            <ChatPreview />
            {features.map((feature, index) => (
              <div key={feature} className={styles.floating}>
                <Icon
                  kind={
                    index === 0
                      ? 'search'
                      : index === 3
                        ? 'sparkle'
                        : 'document'
                  }
                />
                <span>{feature}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <WelcomeSections />
    </main>
  )
}
