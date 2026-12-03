'use client'

import Link from 'next/link'
import { useRef, type PointerEvent } from 'react'
import { PAGES } from '@/shared/configs/pages.config'
import styles from './Welcome.module.scss'

const features = [
  'Поиск',
  'Сравнение версий',
  'OCR',
  'Проверка регламентов',
  'Черновики',
]
const stats = [
  ['layers', '5 000+', 'документов'],
  ['document', 'PDF / DOCX / сканы', 'Все нужные форматы'],
  ['scales', '44-ФЗ / 223-ФЗ', 'Проверка требований'],
  ['building', 'Региональные акты', 'В одном пространстве'],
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
  const hero = useRef<HTMLElement>(null)
  const follow = (event: PointerEvent<HTMLElement>) => {
    if (
      event.pointerType !== 'mouse' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return
    const bounds = event.currentTarget.getBoundingClientRect()
    hero.current?.style.setProperty(
      '--beam-x',
      ((event.clientX - bounds.left) / bounds.width - 0.5) * 18 + 'px'
    )
    hero.current?.style.setProperty(
      '--beam-y',
      ((event.clientY - bounds.top) / bounds.height - 0.5) * 10 + 'px'
    )
  }
  return (
    <main className={styles.page}>
      <section
        ref={hero}
        className={styles.hero}
        onPointerMove={follow}
        onPointerLeave={() => {
          hero.current?.style.setProperty('--beam-x', '0px')
          hero.current?.style.setProperty('--beam-y', '0px')
        }}
      >
        <div className={styles.beams} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>
            <span>КАНТКОД 2026</span>
            <b>/</b> ВНУТРЕННИЙ ДОКУМЕНТООБОРОТ
          </p>
          <h1>
            Всё для работы с документами <span>в одном ИИ-чате.</span>
          </h1>
          <p className={styles.subtitle}>
            ИИ-эксперт для внутренней проверки документации правительства
            региона.
          </p>
          <div className={styles.actions}>
            <Link href={PAGES.REGISTER} className={styles.primary}>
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
                  ИИ-чат помогает быстро находить информацию, сравнивать версии
                  документов, проверять соответствие регламентам и готовить
                  черновики ответов — в одном рабочем пространстве.
                </p>
              </div>
            </div>
          </div>
          <div className={styles.visual} id="demo">
            <div className={styles.video}>
              <div className={styles.videoTop}>
                <span>VITALITY AI</span>
                <span aria-hidden="true">•••</span>
              </div>
              <div className={styles.videoCenter}>
                <div className={styles.play} aria-hidden="true">
                  ▷
                </div>
                <h3>Ваши документы. Один ИИ-чат.</h3>
                <p>Скоро здесь появится видео о работе сервиса</p>
                <span className={styles.soon}>Демонстрация готовится</span>
              </div>
              <div className={styles.videoBottom}>
                <span />
                <span />
              </div>
            </div>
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
        <div className={styles.stats}>
          {stats.map(([icon, title, description]) => (
            <div key={title} className={styles.stat}>
              <Icon kind={icon} />
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
