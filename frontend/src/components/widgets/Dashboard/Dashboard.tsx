'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useTheme } from 'next-themes'
import Logo from '@/components/ui/Logo/Logo'
import AppIcon, { type AppIconName } from '@/components/ui/AppIcon/AppIcon'
import type { SessionUser } from '@/shared/lib/session-user'
import { PAGES } from '@/shared/configs/pages.config'
import { actions, documents, initialTasks } from './dashboard.data'
import styles from './Dashboard.module.scss'

type Conversation = {
  id: number
  prompt: string
  files: string[]
  action: number
  time: string
}
const navigation: { title: string; icon: AppIconName }[] = [
  { title: 'Главная', icon: 'home' },
  { title: 'Документы', icon: 'folder' },
  { title: 'Задачи', icon: 'tasks' },
  { title: 'База знаний', icon: 'layers' },
  { title: 'Архив', icon: 'archive' },
]
const initialChats: Conversation[] = [
  {
    id: 1,
    prompt: actions[0].prompt,
    files: [],
    action: 0,
    time: 'Сегодня, 14:27',
  },
  {
    id: 2,
    prompt: actions[1].prompt,
    files: [],
    action: 1,
    time: 'Сегодня, 12:03',
  },
  {
    id: 3,
    prompt: actions[4].prompt,
    files: [],
    action: 4,
    time: 'Вчера, 11:09',
  },
]

export default function Dashboard({ user }: { user: SessionUser }) {
  const { resolvedTheme, setTheme } = useTheme()
  const [section, setSection] = useState('Главная')
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menu, setMenu] = useState<'profile' | 'notifications' | null>(null)
  const [tasks, setTasks] = useState(initialTasks)
  const [chats, setChats] = useState(initialChats)
  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [completedSteps, setCompletedSteps] = useState(0)
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const [scenario, setScenario] = useState(0)
  const [query, setQuery] = useState('')
  const composer = useRef<HTMLTextAreaElement>(null)
  const attachment = useRef<HTMLInputElement>(null)
  const nextId = useRef(4)
  const name = user.name || 'Пользователь'
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  const pending = tasks.filter((task) => !task.done).length
  const steps = actions[conversation?.action ?? scenario].steps
  const search = query.trim().toLocaleLowerCase('ru')
  const visibleDocuments = documents.filter(
    (doc) =>
      (!search ? doc.area === section : true) &&
      doc.title.toLocaleLowerCase('ru').includes(search)
  )
  const visibleTasks = tasks.filter((task) =>
    task.title.toLocaleLowerCase('ru').includes(search)
  )

  useEffect(() => {
    if (!conversation) return
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
    const timer = window.setInterval(
      () => {
        setCompletedSteps((count) => {
          const next = reduced
            ? steps.length
            : Math.min(count + 1, steps.length)
          if (next === steps.length) window.clearInterval(timer)
          return next
        })
      },
      reduced ? 1 : 700
    )
    return () => window.clearInterval(timer)
  }, [conversation, steps.length])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(null)
        setMobileOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const navigate = (title: string) => {
    setSection(title)
    setQuery('')
    setConversation(null)
    setMobileOpen(false)
    setMenu(null)
  }
  const newChat = () => {
    navigate('Главная')
    setDraft('')
    setFiles([])
    setScenario(0)
    composer.current?.focus()
  }
  const openChat = (chat: Conversation) => {
    navigate('Главная')
    setConversation(chat)
    setScenario(chat.action)
    setCompletedSteps(actions[chat.action].steps.length)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!draft.trim()) return
    const chat = {
      id: nextId.current++,
      prompt: draft.trim(),
      files,
      action: scenario,
      time: 'Только что',
    }
    setChats((previous) => [chat, ...previous].slice(0, 12))
    setConversation(chat)
    setCompletedSteps(0)
    setDraft('')
    setFiles([])
    setQuery('')
    setSection('Главная')
  }
  const taskList = (
    <section className={styles.tasks} aria-label="Мои задачи">
      <div className={styles.sectionHeading}>
        <h2>
          <AppIcon name="tasks" />
          Мои задачи <span className={styles.badge}>{pending}</span>
        </h2>
        {section !== 'Задачи' && (
          <button onClick={() => navigate('Задачи')}>
            Все задачи <AppIcon name="chevron" />
          </button>
        )}
      </div>
      {visibleTasks.length === 0 && (
        <p className={styles.empty}>Задачи не найдены.</p>
      )}
      {visibleTasks.map((task) => (
        <label key={task.id} className={styles.task}>
          <input
            type="checkbox"
            checked={task.done}
            onChange={() =>
              setTasks((previous) =>
                previous.map((item) =>
                  item.id === task.id ? { ...item, done: !item.done } : item
                )
              )
            }
          />
          <span className={task.done ? styles.done : undefined}>
            {task.title}
          </span>
          <time>
            <AppIcon name="calendar" />
            {task.due}
          </time>
        </label>
      ))}
    </section>
  )

  return (
    <div className={styles.dashboard} data-collapsed={collapsed}>
      <button
        className={styles.scrim}
        data-open={mobileOpen}
        tabIndex={mobileOpen ? 0 : -1}
        aria-hidden={!mobileOpen}
        aria-label="Закрыть меню"
        onClick={() => setMobileOpen(false)}
      />
      <aside
        className={styles.sidebar}
        data-open={mobileOpen}
        aria-label="Главное меню"
      >
        <div className={styles.brand}>
          <Logo />
          <button
            className={styles.collapse}
            aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
            onClick={() => {
              if (window.matchMedia('(min-width: 801px)').matches)
                setCollapsed(!collapsed)
              setMobileOpen(false)
            }}
          >
            <AppIcon name="chevron" />
          </button>
        </div>
        <button className={styles.newChat} onClick={newChat} title="Новый чат">
          <AppIcon name="plus" />
          <span>Новый чат</span>
        </button>
        <div className={styles.sidebarScroll}>
          <nav className={styles.navigation}>
            {navigation.map((item) => (
              <button
                key={item.title}
                onClick={() => navigate(item.title)}
                aria-current={section === item.title ? 'page' : undefined}
                title={item.title}
              >
                <AppIcon name={item.icon} />
                <span>{item.title}</span>
                {item.title === 'Задачи' && (
                  <b className={styles.badge}>{pending}</b>
                )}
              </button>
            ))}
          </nav>
          <div className={styles.recent}>
            <h2>Недавние чаты</h2>
            {chats.map((chat) => (
              <button
                key={chat.id}
                className={
                  conversation?.id === chat.id ? styles.selectedChat : undefined
                }
                onClick={() => openChat(chat)}
              >
                <AppIcon name="chat" />
                <span>
                  <b>
                    {chat.id === 1
                      ? 'Черновик постановления'
                      : chat.id === 2
                        ? 'Проверка на противоречия'
                        : chat.id === 3
                          ? 'История согласований'
                          : chat.prompt}
                  </b>
                  <small>{chat.time}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className={styles.storage}>
          <AppIcon name="database" />
          <div>
            <b>База документов</b>
            <span>4 287 из 5 000 документов</span>
          </div>
          <progress
            value={4287}
            max={5000}
            aria-label="Наполнение демонстрационной базы документов"
          />
        </div>
        <span className={styles.demoLabel}>Демо-режим · локальные данные</span>
      </aside>
      <main className={styles.main}>
        <header className={styles.topbar}>
          <button
            className={styles.mobileToggle}
            aria-label="Открыть меню"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <AppIcon name="menu" />
          </button>
          <label className={styles.search}>
            <AppIcon name="search" />
            <input
              aria-label="Поиск по документам, решениям, задачам"
              placeholder="Поиск по документам, решениям, задачам..."
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setMenu(null)
              }}
            />
            {query && (
              <button aria-label="Очистить поиск" onClick={() => setQuery('')}>
                <AppIcon name="close" />
              </button>
            )}
          </label>
          <div className={styles.menuAnchor}>
            <button
              className={styles.notification}
              aria-label="Уведомления"
              aria-expanded={menu === 'notifications'}
              onClick={() =>
                setMenu(menu === 'notifications' ? null : 'notifications')
              }
            >
              <AppIcon name="bell" />
              {pending > 0 && <i />}
            </button>
            {menu === 'notifications' && (
              <div className={styles.dropdown}>
                <b>Уведомления</b>
                <p>Незавершённых задач: {pending}</p>
                <button onClick={() => navigate('Задачи')}>
                  Перейти к задачам
                </button>
              </div>
            )}
          </div>
          <div className={styles.menuAnchor}>
            <button
              className={styles.profile}
              aria-expanded={menu === 'profile'}
              onClick={() => setMenu(menu === 'profile' ? null : 'profile')}
            >
              <span className={styles.avatar}>{initials}</span>
              <span className={styles.profileName}>{name}</span>
              <AppIcon name="chevron" />
            </button>
            {menu === 'profile' && (
              <div className={styles.dropdown}>
                <b>{name}</b>
                <p>{user.email}</p>
                <Link prefetch={false} href={PAGES.ACCOUNT}>
                  Личный кабинет
                </Link>
                <button
                  onClick={() =>
                    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
                  }
                >
                  <AppIcon name="sun" />
                  Сменить тему
                </button>
              </div>
            )}
          </div>
        </header>
        <div className={styles.content}>
          <svg
            className={styles.waves}
            viewBox="0 0 600 200"
            fill="none"
            aria-hidden="true"
          >
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <path
                key={index}
                d={`M0 ${20 + index * 24} C350 ${-30 + index * 10} 380 ${60 + index * 15} 600 ${200 - index * 15}`}
              />
            ))}
          </svg>
          {search ? (
            <>
              <div className={styles.greeting}>
                <p>Поиск в демоданных</p>
                <h1>
                  Результаты поиска<span>.</span>
                </h1>
              </div>
              {visibleDocuments.length > 0 && (
                <section className={styles.documentList}>
                  {visibleDocuments.map((doc) => (
                    <button
                      key={doc.title}
                      onClick={() => {
                        setQuery('')
                        setSection('Главная')
                        setDraft(`Проверь документ «${doc.title}»`)
                        setScenario(1)
                      }}
                    >
                      <AppIcon name="document" />
                      <span>
                        <b>{doc.title}</b>
                        <small>
                          {doc.area} · {doc.type}
                        </small>
                      </span>
                      <AppIcon name="chevron" />
                    </button>
                  ))}
                </section>
              )}
              {taskList}
              {!visibleDocuments.length && !visibleTasks.length && (
                <p className={styles.empty}>
                  Попробуйте «парк» или «регламент».
                </p>
              )}
            </>
          ) : section === 'Главная' ? (
            <>
              {!conversation && (
                <div className={styles.greeting}>
                  <p>Добрый день,</p>
                  <h1>
                    {name.split(' ')[0]}
                    <span>.</span>
                  </h1>
                </div>
              )}
              {conversation && (
                <section
                  className={styles.conversation}
                  aria-label="Демонстрационный чат"
                >
                  <p className={styles.chatNotice}>
                    Демонстрация интерфейса · ИИ и обработка файлов пока не
                    подключены
                  </p>
                  <div className={styles.userMessage}>
                    <div className={styles.bubble}>
                      <p>{conversation.prompt}</p>
                      {conversation.files.map((file) => (
                        <small key={file}>
                          <AppIcon name="attach" />
                          {file}
                        </small>
                      ))}
                    </div>
                    <span className={styles.avatar}>{initials}</span>
                  </div>
                  <div className={styles.assistantMessage}>
                    <span className={styles.avatar}>
                      <AppIcon name="sparkle" />
                    </span>
                    <div className={styles.bubble}>
                      <p>
                        Пример сценария «{actions[conversation.action].title}».
                        Этапы работы:
                      </p>
                      <ol>
                        {steps.map((step, index) => (
                          <li key={step} data-complete={index < completedSteps}>
                            <span>
                              {index < completedSteps && (
                                <AppIcon name="check" />
                              )}
                            </span>
                            {step}
                          </li>
                        ))}
                      </ol>
                      <p role="status" className={styles.result}>
                        {completedSteps === steps.length
                          ? 'Демонстрация завершена. Реальный результат появится после подключения ИИ.'
                          : 'Показываем последовательность шагов…'}
                      </p>
                    </div>
                  </div>
                </section>
              )}
              <form
                className={`${styles.composer} ${conversation ? styles.chatComposer : ''}`}
                onSubmit={submit}
              >
                <textarea
                  ref={composer}
                  aria-label="Вопрос или задача"
                  placeholder="Задайте вопрос или опишите задачу..."
                  value={draft}
                  maxLength={4000}
                  rows={2}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault()
                      event.currentTarget.form?.requestSubmit()
                    }
                  }}
                />
                {files.length > 0 && (
                  <div className={styles.attachments}>
                    {files.map((file) => (
                      <button
                        type="button"
                        key={file}
                        title="Убрать файл"
                        onClick={() =>
                          setFiles((previous) =>
                            previous.filter((item) => item !== file)
                          )
                        }
                      >
                        {file}
                        <AppIcon name="close" />
                      </button>
                    ))}
                    <small>
                      Файлы выбраны локально, загрузка на сервер не выполняется.
                    </small>
                  </div>
                )}
                <div className={styles.composerControls}>
                  <input
                    ref={attachment}
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg"
                    hidden
                    onChange={(event) => {
                      setFiles((previous) =>
                        [
                          ...new Set([
                            ...previous,
                            ...Array.from(event.target.files || []).map(
                              (file) => file.name
                            ),
                          ]),
                        ].slice(0, 5)
                      )
                      event.target.value = ''
                    }}
                  />
                  <button
                    type="button"
                    className={styles.attach}
                    aria-label="Прикрепить до пяти файлов"
                    onClick={() => attachment.current?.click()}
                  >
                    <AppIcon name="attach" />
                  </button>
                  <button
                    type="submit"
                    className={styles.send}
                    disabled={!draft.trim()}
                    aria-label="Отправить сообщение"
                  >
                    <AppIcon name="send" />
                  </button>
                </div>
              </form>
              {!conversation && (
                <>
                  <section
                    className={styles.actions}
                    aria-label="Быстрые действия"
                  >
                    {actions.map((action, index) => (
                      <button
                        key={action.title}
                        onClick={() => {
                          setScenario(index)
                          setDraft(action.prompt)
                          composer.current?.focus()
                        }}
                      >
                        <span className={styles.actionIcon}>
                          <AppIcon name={action.icon} />
                        </span>
                        <span>
                          <b>{action.title}</b>
                          <small>{action.description}</small>
                        </span>
                        <AppIcon name="chevron" />
                      </button>
                    ))}
                  </section>
                  {taskList}
                </>
              )}
            </>
          ) : (
            <>
              <div className={styles.greeting}>
                <p>Рабочее пространство</p>
                <h1>
                  {section}
                  <span>.</span>
                </h1>
              </div>
              {section === 'Задачи' ? (
                taskList
              ) : (
                <section className={styles.documentList}>
                  <p className={styles.listNote}>
                    Примеры документов. Выберите документ, чтобы подготовить
                    запрос в чат.
                  </p>
                  {visibleDocuments.map((doc) => (
                    <button
                      key={doc.title}
                      onClick={() => {
                        setSection('Главная')
                        setScenario(1)
                        setDraft(`Проверь документ «${doc.title}»`)
                      }}
                    >
                      <AppIcon name="document" />
                      <span>
                        <b>{doc.title}</b>
                        <small>
                          {doc.type} · {doc.date}
                        </small>
                      </span>
                      <AppIcon name="chevron" />
                    </button>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
