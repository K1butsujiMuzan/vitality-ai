'use client'

import Link from 'next/link'
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon/AppIcon'
import { PAGES } from '@/shared/configs/pages.config'
import styles from './WelcomeSections.module.scss'
import { useWelcomeReveal } from './useWelcomeReveal'
import DocumentBase from '../DocumentBase/DocumentBase'
import Team from '../Team/Team'

const capabilities: { icon: AppIconName; title: string; text: string }[] = [
  {
    icon: 'search',
    title: 'Умный поиск',
    text: 'Задавайте вопрос своими словами. Находите нужные положения и связанные материалы в одном рабочем пространстве.',
  },
  {
    icon: 'compare',
    title: 'Сравнение редакций',
    text: 'Сопоставляйте редакции, разбирайте расхождения и сохраняйте контекст работы над документом.',
  },
  {
    icon: 'shield',
    title: 'Проверка документов',
    text: 'Используйте сценарий проверки, чтобы последовательно пройти по требованиям и собрать замечания.',
  },
  {
    icon: 'document',
    title: 'Создание документов',
    text: 'Опишите задачу, выберите сценарий и подготовьте основу документа для дальнейшей работы.',
  },
  {
    icon: 'history',
    title: 'Цифровая память',
    text: 'История решений, связанные материалы и причины изменений — контекст, к которому можно вернуться.',
  },
  {
    icon: 'archive',
    title: 'Контроль архива',
    text: 'Работа со сроками хранения и связями документов, чтобы важные материалы оставались под рукой.',
  },
  {
    icon: 'tasks',
    title: 'Мониторинг задач',
    text: 'Следите за этапами работы и сроками. От первого вопроса до согласования — вся последовательность в одном пространстве.',
  },
]
const steps = [
  {
    title: 'Добавьте контекст',
    text: 'Выберите документы и опишите, с чем нужно помочь: подготовить проект, сравнить редакции или найти информацию.',
  },
  {
    title: 'Выберите направление',
    text: 'Начните с готового сценария или сформулируйте собственный вопрос в чате.',
  },
  {
    title: 'Проверьте результат',
    text: 'Пройдите по этапам, уточните детали и оставьте окончательное решение за вашей командой.',
  },
]
const questions = [
  {
    title: 'Что можно попробовать сейчас?',
    text: 'В демоверсии доступны рабочее пространство, примеры документов, поиск по демоданным, задачи и сценарии чата. Ответы показывают будущий процесс работы: реальная обработка документов и ИИ будут подключены позже.',
  },
  {
    title: 'Какие файлы можно выбрать?',
    text: 'Интерфейс поддерживает выбор PDF, DOC, DOCX, TXT и изображений PNG и JPEG — до пяти файлов. В текущей демоверсии файлы остаются на вашем устройстве и не отправляются на сервер.',
  },
  {
    title: 'Заменяет ли помощник проверку специалиста?',
    text: 'Нет. Помощник предназначен для работы с рутинными задачами. Юридическую оценку, проверку источников и утверждение итогового документа выполняет специалист.',
  },
  {
    title: 'Сохраняются ли изменения в демоверсии?',
    text: 'Пока чаты и отметки задач хранятся только в открытой странице. После обновления демоданные возвращаются в исходное состояние.',
  },
]

export default function WelcomeSections() {
  const ref = useWelcomeReveal()
  return (
    <div ref={ref} className={styles.sections}>
      <section
        id="capabilities"
        className={styles.section}
        aria-labelledby="capabilities-title"
      >
        <p className={styles.eyebrow}>ВОЗМОЖНОСТИ / Меньше переключений</p>
        <div className={styles.heading} data-reveal>
          <h2 id="capabilities-title">
            Больше, чем
            <br />
            <span>просто чат.</span>
          </h2>
          <p>
            Семь сценариев для работы с документами. От поиска нужного пункта до
            подготовки нового проекта.
          </p>
        </div>
        <div className={styles.capabilities}>
          {capabilities.map((item) => (
            <article key={item.title} data-reveal>
              <span className={styles.icon}>
                <AppIcon name={item.icon} />
              </span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section
        id="workflow"
        className={`${styles.section} ${styles.workflow}`}
        aria-labelledby="workflow-title"
      >
        <p className={styles.eyebrow}>КАК ЭТО РАБОТАЕТ / Три простых шага</p>
        <h2 id="workflow-title" data-reveal>
          Вы задаёте направление.
          <br />
          <span>Чат помогает с рутиной.</span>
        </h2>
        <div className={styles.steps}>
          {steps.map((step, index) => (
            <article key={step.title} data-reveal>
              <span className={styles.number}>0{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>
      <DocumentBase />
      <Team />
      <section
        id="faq"
        className={`${styles.section} ${styles.faq}`}
        aria-labelledby="faq-title"
      >
        <div data-reveal>
          <p className={styles.eyebrow}>ПЕРЕД НАЧАЛОМ</p>
          <h2 id="faq-title">
            Остались
            <br />
            <span>вопросы?</span>
          </h2>
          <p className={styles.faqIntro}>
            Несколько деталей о возможностях и текущей демоверсии.
          </p>
        </div>
        <div className={styles.questions}>
          {questions.map((item) => (
            <details key={item.title} data-reveal>
              <summary>
                {item.title}
                <AppIcon name="plus" />
              </summary>
              <p>{item.text}</p>
            </details>
          ))}
        </div>
      </section>
      <section className={styles.cta} aria-labelledby="start-title" data-reveal>
        <span className={styles.icon}>
          <AppIcon name="sparkle" />
        </span>
        <h2 id="start-title">
          Освободите время
          <br />
          для <span>важных решений.</span>
        </h2>
        <p>Познакомьтесь с VitalityDocs и попробуйте рабочее пространство.</p>
        <Link prefetch={false} href={PAGES.REGISTER}>
          Начать работу
          <AppIcon name="chevron" />
        </Link>
      </section>
    </div>
  )
}
