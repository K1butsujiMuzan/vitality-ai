'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTheme } from 'next-themes'
import Logo, { LogoMark } from '@/components/ui/Logo/Logo'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import type { SessionUser } from '@/shared/lib/session-user'
import { PAGES } from '@/shared/configs/pages.config'
import {
  errorText,
  generationPending,
  poll,
  workspace,
  type EditMessage,
  type Generation,
  type Template,
} from '@/services/workspace.service'
import { actions, actionFor, type Mode } from './dashboard.data'
import {
  CandidateList,
  GenerationResult,
  Loading,
  PanelError,
  TemplateForm,
  TemplateList,
  useResource,
} from './WorkspacePanels'
import DocumentPanel, { EditPanel } from './DocumentPanel'
import styles from './Dashboard.module.scss'

type Turn = {
  id: string
  prompt: string
  mode?: Mode
  stage?: string
  answer?: string
  error?: string
  file?: string
  taskId?: string
  templates?: Template[]
  templateId?: string
  result?: Generation
  edit?: { documentId: string; dialogId: string; message: EditMessage }
  editResult?: Generation
}
type Chat = { id: string; createdAt: number; turns: Turn[] }
type SavedDocument = { id: string; title: string }

const navigation = [
  { title: 'Главная', icon: 'home', href: '/' },
  { title: 'Документы', icon: 'folder', href: '/?section=documents' },
  { title: 'База знаний', icon: 'layers', href: '/?section=templates' },
  { title: 'Архив', icon: 'archive', href: '/?section=archive' },
] as const

function TemplateEntry({
  id,
  onResult,
  onCancel,
  initialResult,
}: {
  id: string
  onResult: (result: Generation, title: string) => void
  onCancel?: () => void
  initialResult?: Generation
}) {
  const load = useCallback(
    (signal: AbortSignal) => workspace.fields(id, signal),
    [id]
  )
  const { data, error, reload } = useResource(load, id)
  if (error)
    return (
      <>
        <PanelError message={error} retry={reload} />
        {onCancel && (
          <button
            type="button"
            className={styles.textButton}
            onClick={onCancel}
          >
            Выбрать другой шаблон
          </button>
        )}
      </>
    )
  if (!data) return <Loading>Загружаем поля шаблона…</Loading>
  return (
    <TemplateForm
      key={data.templateVersionId}
      manifest={data}
      initialResult={initialResult}
      onCancel={onCancel}
      onResult={(result) => onResult(result, data.title)}
    />
  )
}

function GenerationPage({ id }: { id: string }) {
  const load = useCallback(
    (signal: AbortSignal) => workspace.generation(id, signal),
    [id]
  )
  const { data, error, reload } = useResource(load, id)
  if (error) return <PanelError message={error} retry={reload} />
  if (!data) return <Loading>Проверяем статус генерации…</Loading>
  return (
    <GenerationResult
      result={data}
      resume={generationPending(data) ? reload : undefined}
      standalone
    />
  )
}

function TemplateCatalog({
  query,
  archived,
}: {
  query: string
  archived?: boolean
}) {
  const [tab, setTab] = useState<'approved' | 'candidates'>('approved')
  return (
    <>
      {!archived && (
        <div className={styles.tabRow}>
          <button
            type="button"
            aria-pressed={tab === 'approved'}
            onClick={() => setTab('approved')}
          >
            Утверждённые шаблоны
          </button>
          <button
            type="button"
            aria-pressed={tab === 'candidates'}
            onClick={() => setTab('candidates')}
          >
            Кандидаты
          </button>
        </div>
      )}
      {archived || tab === 'candidates' ? (
        <Candidates archived={archived} />
      ) : (
        <CatalogEntries query={query} />
      )}
    </>
  )
}

function Candidates({ archived }: { archived?: boolean }) {
  const { data, error, reload } = useResource(
    workspace.candidates,
    'candidates'
  )
  if (error) return <PanelError message={error} retry={reload} />
  if (!data) return <Loading>Загружаем каталог…</Loading>
  return (
    <CandidateList
      items={
        archived
          ? data.items.filter((item) => item.status === 'ARCHIVED')
          : data.items
      }
    />
  )
}

function CatalogEntries({ query }: { query: string }) {
  const { data, error, reload } = useResource(workspace.templates, 'templates')
  if (error) return <PanelError message={error} retry={reload} />
  if (!data) return <Loading>Загружаем каталог…</Loading>
  return (
    <TemplateList
      items={filterTemplates(data.items, query)}
      choose={(id) =>
        window.history.pushState(
          null,
          '',
          '/?template=' + encodeURIComponent(id)
        )
      }
    />
  )
}

function filterTemplates(items: Template[], query: string) {
  const value = query.trim().toLocaleLowerCase('ru')
  return items.filter((item) =>
    [item.title, item.description, item.kind]
      .join(' ')
      .toLocaleLowerCase('ru')
      .includes(value)
  )
}

export default function Dashboard({ user }: { user: SessionUser }) {
  const params = useSearchParams()
  const templateId = params.get('template')
  const documentId = params.get('document')
  const generationId = params.get('generation')
  const section = params.get('section') || 'home'
  const { resolvedTheme, setTheme } = useTheme()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profile, setProfile] = useState(false)
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [chats, setChats] = useState<Chat[]>([])
  const [active, setActive] = useState<string>()
  const [mode, setMode] = useState<Mode>()
  const [draft, setDraft] = useState('')
  const [file, setFile] = useState<File>()
  const [fileError, setFileError] = useState('')
  const [query, setQuery] = useState('')
  const [documents, setDocuments] = useState<SavedDocument[]>([])

  const composer = useRef<HTMLTextAreaElement>(null)
  const attachment = useRef<HTMLInputElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const locks = useRef(new Set<string>())
  const activeChat = chats.find((chat) => chat.id === active)
  const home = section === 'home' && !documentId && !templateId && !generationId
  const showingChat = home && !!active
  const turns = activeChat?.turns || []
  const busy = turns.some((turn) => !!turn.stage)
  const waitingForFields = turns.some(
    (turn) =>
      turn.templateId && (!turn.result || generationPending(turn.result))
  )
  const waitingForEdit = turns.some(({ edit, editResult }) => {
    const message = edit?.message
    return (
      message &&
      (message.response.type === 'pending' ||
        (message.response.type === 'proposal' &&
          !message.confirmedAt &&
          !message.rejectedAt) ||
        (message.generationId &&
          (!editResult || generationPending(editResult))))
    )
  })
  const action = actionFor(mode)
  const name = user.name || 'Пользователь'
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  const lastDocument = [...turns]
    .reverse()
    .find((turn) => turn.result?.document)?.result?.document
  const maxPrompt = file ? 1000 : lastDocument && !mode ? 4000 : 2500

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfile(false)
        setMobileOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (showingChat && turns.length)
      bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [showingChat, turns.length, busy])

  function navigate(href: string) {
    window.history.pushState(null, '', href)
    setQuery('')
    setMobileOpen(false)
    setProfile(false)
    if (href === '/') {
      setActive(undefined)
      setDraft('')
      setMode(undefined)
      setFile(undefined)
      setFileError('')
    }
  }

  function newChat(nextMode?: Mode) {
    navigate('/')
    setActive(crypto.randomUUID())
    setMode(nextMode)
    requestAnimationFrame(() => composer.current?.focus())
  }

  function patchTurn(chatId: string, turnId: string, patch: Partial<Turn>) {
    setChats((previous) =>
      previous.map((chat) =>
        chat.id === chatId
          ? {
              ...chat,
              turns: chat.turns.map((turn) =>
                turn.id === turnId ? { ...turn, ...patch } : turn
              ),
            }
          : chat
      )
    )
  }

  function saveDocument(result: Generation, title: string) {
    const document = result.document
    if (document)
      setDocuments((current) =>
        current.some((item) => item.id === document.id)
          ? current
          : [{ id: document.id, title }, ...current]
      )
  }

  async function waitForAnalysis(
    chatId: string,
    turnId: string,
    taskId: string
  ) {
    const outcome = await poll(
      () => workspace.analysis(taskId),
      (item) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(item.status)
    )
    if (outcome.status === 'FAILED' || outcome.status === 'CANCELLED')
      throw new Error('Сервер не смог обработать документ.')
    if (!outcome.result) {
      patchTurn(chatId, turnId, { answer: 'Анализ продолжается на сервере.' })
      return
    }
    const { summary, overallAssessment, risks } = outcome.result
    patchTurn(chatId, turnId, {
      taskId: undefined,
      answer: [
        summary,
        overallAssessment,
        ...risks.map((risk) => risk.title + ' — ' + risk.description),
      ]
        .filter(Boolean)
        .join('\n\n'),
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const prompt = draft.trim()
    if (
      (!prompt && !file) ||
      prompt.length > maxPrompt ||
      busy ||
      waitingForFields ||
      waitingForEdit
    )
      return
    const id = active || crypto.randomUUID()
    if (locks.current.has(id)) return
    locks.current.add(id)
    const previousDocument = [...turns]
      .reverse()
      .find((turn) => turn.result?.document)?.result?.document
    const stage = file
      ? 'Анализируем документ…'
      : mode === 'search'
        ? 'Ищем в каталоге…'
        : previousDocument
          ? 'Открываем редактирование…'
          : 'Подбираем утверждённые шаблоны…'
    const turn: Turn = {
      id: crypto.randomUUID(),
      prompt,
      file: file?.name,
      mode,
      stage,
    }
    setChats((current) => {
      const match = current.find((chat) => chat.id === id)
      return [
        {
          id,
          turns: [...(match?.turns || []), turn],
          createdAt: match?.createdAt || Date.now(),
        },
        ...current.filter((chat) => chat.id !== id),
      ]
    })
    setActive(id)
    setDraft('')
    setFile(undefined)
    setFileError('')
    try {
      if (file) {
        const context =
          mode === 'actuality'
            ? (
                'Проверь актуальность дат и ссылки на документы: ' + prompt
              ).slice(0, 1000)
            : prompt
        const { taskId } = await workspace.analyze(file, context)
        patchTurn(id, turn.id, { taskId })
        await waitForAnalysis(id, turn.id, taskId)
      } else if (mode === 'check' || mode === 'actuality') {
        patchTurn(id, turn.id, {
          answer: 'Приложите PDF, DOCX или TXT для анализа.',
        })
      } else if (mode === 'search') {
        const { items } = await workspace.templates()
        const templates = filterTemplates(items, prompt)
        patchTurn(id, turn.id, {
          templates,
          answer: templates.length
            ? 'Нашли утверждённые шаблоны.'
            : 'В каталоге нет шаблонов по этому запросу.',
        })
      } else if (previousDocument && mode !== 'create') {
        const dialog = await workspace.openEdit(previousDocument.id)
        let message = await workspace.edit(dialog.id, prompt, turn.id)
        if (message.response.type === 'pending') {
          const messageId = message.id
          message = await poll(
            async () =>
              (await workspace.editDialog(dialog.id)).messages.find(
                (item) => item.id === messageId
              ) || message,
            (item) => item.response.type === 'pending'
          )
        }
        patchTurn(id, turn.id, {
          edit: {
            documentId: previousDocument.id,
            dialogId: dialog.id,
            message,
          },
        })
      } else {
        const last = [...turns]
          .reverse()
          .find((item) => item.answer && !item.error)
        const remaining = 2500 - prompt.length
        const context =
          last && remaining > 0
            ? (
                last.prompt +
                '\n' +
                last.answer +
                '\n' +
                (last.templates?.map((item) => item.title).join(', ') || '') +
                '\n'
              ).slice(-remaining)
            : ''
        const reply = await workspace.suggest((context + prompt).slice(-2500))
        if (reply.type === 'error')
          throw new Error(
            'ИИ не смог подобрать шаблон. Повторите запрос или откройте каталог.'
          )
        patchTurn(id, turn.id, {
          answer: reply.message,
          templates: reply.candidates,
        })
      }
    } catch (error) {
      patchTurn(id, turn.id, { error: errorText(error) })
    } finally {
      locks.current.delete(id)
      patchTurn(id, turn.id, { stage: undefined })
    }
  }

  async function logout() {
    if (logoutBusy) return
    setLogoutBusy(true)
    setLogoutError('')
    try {
      await workspace.logout()
      window.location.replace(PAGES.WELCOME)
    } catch (error) {
      setLogoutError(errorText(error))
      setLogoutBusy(false)
    }
  }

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
        <button
          className={styles.newChat}
          onClick={() => newChat()}
          title="Новый чат"
        >
          <AppIcon name="plus" />
          <span>Новый чат</span>
        </button>
        <div className={styles.sidebarScroll}>
          <nav className={styles.navigation}>
            {navigation.map((item, index) => (
              <button
                key={item.title}
                onClick={() => navigate(item.href)}
                aria-current={
                  index === 0
                    ? home
                      ? 'page'
                      : undefined
                    : item.href.endsWith('=' + section)
                      ? 'page'
                      : undefined
                }
                title={item.title}
              >
                <AppIcon name={item.icon} />
                <span>{item.title}</span>
              </button>
            ))}
          </nav>
          <div className={styles.recent}>
            <h2>Недавние чаты</h2>
            {!chats.length && (
              <p className={styles.noChats}>Пока нет сообщений</p>
            )}
            {chats.map((chat) => (
              <button
                key={chat.id}
                className={
                  active === chat.id && home ? styles.selectedChat : undefined
                }
                onClick={() => {
                  navigate('/')
                  setActive(chat.id)
                  setMode(
                    chat.turns.some((turn) => turn.result?.document)
                      ? undefined
                      : chat.turns[chat.turns.length - 1]?.mode
                  )
                }}
              >
                <AppIcon name="chat" />
                <span>
                  <b>{chat.turns[0].prompt || chat.turns[0].file}</b>
                  <small>
                    {new Date(chat.createdAt).toLocaleString('ru-RU', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <button
          className={styles.storage}
          onClick={() => navigate('/?section=templates')}
        >
          <AppIcon name="database" />
          <span>
            <b>База документов</b>
            <small>Каталог шаблонов</small>
          </span>
        </button>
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
              aria-label="Поиск по каталогу шаблонов"
              placeholder="Поиск по документам и шаблонам…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button aria-label="Очистить поиск" onClick={() => setQuery('')}>
                <AppIcon name="close" />
              </button>
            )}
          </label>
          <div className={styles.menuAnchor}>
            <button
              className={styles.profile}
              aria-label="Меню аккаунта"
              aria-expanded={profile}
              onClick={() => setProfile(!profile)}
            >
              <span className={styles.avatar}>{initials}</span>
              <span className={styles.profileName}>{name}</span>
              <AppIcon name="chevron" />
            </button>
            {profile && (
              <div className={styles.dropdown}>
                <b>{name}</b>
                <p>{user.email}</p>
                <Link prefetch={false} href={PAGES.ACCOUNT}>
                  Личный кабинет
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
                  }
                >
                  <AppIcon name="sun" />
                  Сменить тему
                </button>
                <button
                  type="button"
                  disabled={logoutBusy}
                  onClick={() => void logout()}
                >
                  {logoutBusy ? 'Выходим…' : 'Выйти'}
                </button>
                {logoutError && <p role="alert">{logoutError}</p>}
              </div>
            )}
          </div>
        </header>
        <div
          className={styles.content}
          data-chat={showingChat && !query.trim()}
        >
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
          {query.trim() ? (
            <>
              <div className={styles.greeting}>
                <h1>
                  Результаты поиска<span>.</span>
                </h1>
              </div>
              <TemplateCatalog query={query} />
            </>
          ) : generationId ? (
            <>
              <div className={styles.greeting}>
                <h1>
                  Статус генерации<span>.</span>
                </h1>
              </div>
              <GenerationPage key={generationId} id={generationId} />
            </>
          ) : templateId ? (
            <>
              <div className={styles.greeting}>
                <button onClick={() => navigate('/?section=templates')}>
                  К шаблонам
                </button>
                <h1>
                  Заполнение шаблона<span>.</span>
                </h1>
              </div>
              <TemplateEntry
                key={templateId}
                id={templateId}
                onResult={saveDocument}
              />
            </>
          ) : documentId ? (
            <>
              <div className={styles.greeting}>
                <button onClick={() => navigate('/?section=documents')}>
                  К документам
                </button>
                <h1>
                  Документ<span>.</span>
                </h1>
              </div>
              <DocumentPanel key={documentId} id={documentId} />
            </>
          ) : section === 'templates' || section === 'archive' ? (
            <>
              <div className={styles.greeting}>
                <h1>
                  {section === 'archive' ? 'Архив шаблонов' : 'Шаблоны'}
                  <span>.</span>
                </h1>
              </div>
              <TemplateCatalog
                key={section}
                query=""
                archived={section === 'archive'}
              />
            </>
          ) : section === 'documents' ? (
            <>
              <div className={styles.greeting}>
                <h1>
                  Документы<span>.</span>
                </h1>
              </div>
              {documents.length ? (
                <div className={styles.documentList}>
                  {documents.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => navigate('/?document=' + item.id)}
                    >
                      <AppIcon name="document" />
                      {item.title}
                      <AppIcon name="chevron" />
                    </button>
                  ))}
                </div>
              ) : (
                <p className={styles.empty}>
                  Здесь появятся документы, созданные в этой сессии.
                </p>
              )}
            </>
          ) : (
            <>
              {!showingChat && (
                <div className={styles.greeting}>
                  <p>Добрый день,</p>
                  <h1>
                    {name.trim().split(' ')[0]}
                    <span>.</span>
                  </h1>
                </div>
              )}
              {showingChat && (
                <section
                  className={styles.conversation}
                  aria-label="История чата"
                >
                  {turns.map((turn) => {
                    const source = actionFor(turn.mode)

                    return (
                      <div key={turn.id} className={styles.turn}>
                        <div className={styles.userMessage}>
                          <div className={styles.userContent}>
                            <span className={styles.modeTag}>
                              <AppIcon name={source?.icon || 'chat'} />
                              {source
                                ? 'Режим: ' + source.mode
                                : 'Общий запрос'}
                            </span>
                            <div className={styles.bubble}>
                              <p>{turn.prompt}</p>
                              {turn.file && (
                                <small>
                                  <AppIcon name="attach" />
                                  {turn.file}
                                </small>
                              )}
                            </div>
                          </div>
                          <span className={styles.avatar}>{initials}</span>
                        </div>
                        <div className={styles.assistantMessage}>
                          <span className={styles.avatar}>
                            <LogoMark className={styles.chatLogo} />
                          </span>
                          <div className={styles.bubble}>
                            {turn.stage && <Loading>{turn.stage}</Loading>}
                            {turn.error && <PanelError message={turn.error} />}
                            {turn.answer && (
                              <p className={styles.answerText}>{turn.answer}</p>
                            )}
                            {!!turn.templates?.length && !turn.templateId && (
                              <TemplateList
                                items={turn.templates}
                                choose={(id) =>
                                  patchTurn(active!, turn.id, {
                                    templateId: id,
                                  })
                                }
                              />
                            )}
                            {turn.result?.document ? (
                              <GenerationResult result={turn.result} />
                            ) : (
                              turn.templateId && (
                                <>
                                  <TemplateEntry
                                    key={turn.templateId}
                                    id={turn.templateId}
                                    initialResult={turn.result}
                                    onCancel={() =>
                                      patchTurn(active!, turn.id, {
                                        templateId: undefined,
                                      })
                                    }
                                    onResult={(result, title) => {
                                      patchTurn(active!, turn.id, { result })
                                      saveDocument(result, title)
                                      if (result.document && mode === 'create')
                                        setMode(undefined)
                                    }}
                                  />
                                </>
                              )
                            )}
                            {turn.taskId && !turn.stage && (
                              <button
                                type="button"
                                className={styles.textButton}
                                onClick={async () => {
                                  if (locks.current.has(active!)) return
                                  locks.current.add(active!)
                                  patchTurn(active!, turn.id, {
                                    stage: 'Проверяем статус анализа…',
                                    error: undefined,
                                  })
                                  try {
                                    await waitForAnalysis(
                                      active!,
                                      turn.id,
                                      turn.taskId!
                                    )
                                  } catch (error) {
                                    patchTurn(active!, turn.id, {
                                      error: errorText(error),
                                    })
                                  } finally {
                                    locks.current.delete(active!)
                                    patchTurn(active!, turn.id, {
                                      stage: undefined,
                                    })
                                  }
                                }}
                              >
                                Проверить статус
                              </button>
                            )}
                            {turn.edit && (
                              <EditPanel
                                documentId={turn.edit.documentId}
                                initialEdit={turn.edit}
                                initialResult={turn.editResult}
                                onResult={(result) =>
                                  patchTurn(active!, turn.id, {
                                    editResult: result,
                                  })
                                }
                                onMessage={(message) =>
                                  patchTurn(active!, turn.id, {
                                    edit: { ...turn.edit!, message },
                                  })
                                }
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                  <div ref={bottom} />
                </section>
              )}
              <form
                className={
                  styles.composer +
                  (showingChat ? ' ' + styles.chatComposer : '')
                }
                onSubmit={submit}
              >
                <textarea
                  ref={composer}
                  aria-label="Запрос или задача"
                  placeholder="Задайте запрос или опишите задачу…"
                  value={draft}
                  maxLength={maxPrompt}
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
                {file && (
                  <div className={styles.attachments}>
                    <button
                      type="button"
                      onClick={() => setFile(undefined)}
                      aria-label={'Убрать ' + file.name}
                    >
                      {file.name}
                      <AppIcon name="close" />
                    </button>
                  </div>
                )}
                {fileError && (
                  <p className={styles.noChats} role="alert">
                    {fileError}
                  </p>
                )}
                <div className={styles.composerControls}>
                  <input
                    ref={attachment}
                    type="file"
                    accept=".pdf,.docx,.txt"
                    hidden
                    onChange={(event) => {
                      const selected = event.target.files?.[0]
                      event.target.value = ''
                      if (!selected) return
                      if (
                        !/\.(pdf|docx|txt)$/i.test(selected.name) ||
                        selected.size < 1 ||
                        selected.size > 10 * 1024 * 1024
                      )
                        return setFileError(
                          'Выберите PDF, DOCX или TXT размером до 10 МБ.'
                        )
                      setFileError('')
                      setFile(selected)
                    }}
                  />
                  <div className={styles.composerTools}>
                    <button
                      type="button"
                      className={styles.attach}
                      aria-label="Прикрепить документ"
                      onClick={() => attachment.current?.click()}
                    >
                      <AppIcon name="attach" />
                    </button>
                    {action && (
                      <div className={styles.modeTag}>
                        <AppIcon name={action.icon} />
                        <span>Режим: {action.mode}</span>
                        <button
                          type="button"
                          aria-label="Сбросить режим"
                          onClick={() => setMode(undefined)}
                        >
                          <AppIcon name="close" />
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="submit"
                    className={styles.send}
                    disabled={
                      (!draft.trim() && !file) ||
                      draft.trim().length > maxPrompt ||
                      busy ||
                      waitingForFields ||
                      waitingForEdit
                    }
                    aria-label="Отправить сообщение"
                  >
                    <AppIcon name="send" />
                  </button>
                </div>
                {file && draft.trim().length > maxPrompt && (
                  <p role="status">
                    Для запроса с файлом доступно до 1000 символов.
                  </p>
                )}
              </form>
              {!showingChat && (
                <section
                  className={styles.actions}
                  aria-label="Быстрые действия"
                >
                  {actions.map((item) => (
                    <button
                      key={item.id}
                      onClick={() =>
                        item.id === 'history' || item.id === 'compare'
                          ? navigate('/?section=documents')
                          : newChat(item.id)
                      }
                    >
                      <span className={styles.actionIcon}>
                        <AppIcon name={item.icon} />
                      </span>
                      <span>
                        <b>{item.title}</b>
                        <small>{item.description}</small>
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
