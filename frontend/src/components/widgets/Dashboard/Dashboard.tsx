'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTheme } from 'next-themes'
import Logo, { LogoMark } from '@/components/ui/Logo/Logo'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import type { SessionUser } from '@/shared/lib/session-user'
import { PAGES } from '@/shared/configs/pages.config'
import {
  isConversationId,
  isKnowledgeTurn,
  knowledgeChat,
  knowledgeError,
  type KnowledgeRequest,
  type KnowledgeTurn,
} from '@/services/knowledge-chat.service'
import {
  documentHistory,
  documentHistoryHref,
} from '@/services/document-history.service'
import {
  errorText,
  errorStatus,
  generationPending,
  poll,
  workspace,
  type ArchiveSource,
  type EditMessage,
  type Generation,
  type Template,
  type Suggestion,
} from '@/services/workspace.service'
import {
  actionFor,
  actions,
  chatModes,
  type ChatMode as Mode,
} from './dashboard.data'
import {
  ArchiveSources,
  CandidateList,
  CatalogSkeleton,
  GenerationResult,
  Loading,
  PanelError,
  TemplateForm,
  TemplateList,
  useResource,
} from './WorkspacePanels'
import DocumentPanel, { EditPanel } from './DocumentPanel'
import DocumentHistory from './DocumentHistory'
import ChatTextarea from './ChatTextarea'
import DepartmentAnalysis from '../DepartmentAnalysis/DepartmentAnalysis'
import { departmentAnalysisHref } from '../DepartmentAnalysis/department-analysis-ui'
import { useChatHistory } from './useChatHistory'
import { useKnowledgeHistory } from './useKnowledgeHistory'
import KnowledgeReply from './KnowledgeReply'
import {
  clearGenerations,
  generationHistory,
  rememberDialog,
  subscribeToGenerations,
} from './generation-history'
import styles from './Dashboard.module.scss'
import panelStyles from './WorkspacePanels.module.scss'
import homeStyles from './DashboardHome.module.scss'

type Turn = {
  id: string
  prompt: string
  createdAt?: number
  knowledge?: KnowledgeRequest
  mode?: Mode
  stage?: string
  answer?: string
  error?: string
  status?: number
  suggestionText?: string
  suggestionType?: Suggestion['type']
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

function mergeChatTurns(chat: Chat | undefined, remote: KnowledgeTurn[]) {
  const replies = new Map(remote.map((item) => [item.messageId, item]))
  const local = (chat?.turns ?? []).map((turn, index) => {
    const messageId = turn.knowledge?.messageId
    const reply = messageId ? replies.get(messageId) : undefined
    if (reply) replies.delete(reply.messageId)
    return {
      ...turn,
      reply,
      time:
        Date.parse(reply?.createdAt ?? '') ||
        turn.createdAt ||
        (chat?.createdAt ?? 0) + index,
    }
  })
  const server: typeof local = [...replies.values()].map((reply) => ({
    id: reply.messageId,
    prompt: reply.text,
    reply,
    time: Date.parse(reply.createdAt) || 0,
  }))
  return [...local, ...server].sort((a, b) => a.time - b.time)
}

const navigation = [
  { title: 'Главная', icon: 'home', href: '/' },
  { title: 'База знаний', icon: 'layers', href: documentHistoryHref },
  { title: 'Архив', icon: 'archive', href: '/?section=archive' },
  {
    title: 'Профильный анализ',
    icon: 'search',
    href: departmentAnalysisHref,
  },
] as const

function TemplateEntry({
  id,
  onResult,
  onCancel,
  initialResult,
  initialGoal,
}: {
  id: string
  onResult: (result: Generation, title: string) => void
  onCancel?: () => void
  initialResult?: Generation
  initialGoal?: string
}) {
  const load = useCallback(
    (signal: AbortSignal) => workspace.fields(id, signal),
    [id]
  )
  const { data, error, reload, status } = useResource(load, id)
  if (error)
    return (
      <>
        <PanelError message={error} status={status} retry={reload} />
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
      initialGoal={initialGoal}
      onCancel={onCancel}
      onReload={reload}
      onResult={(result) => onResult(result, data.title)}
    />
  )
}

function GenerationPage({ id }: { id: string }) {
  const load = useCallback(
    (signal: AbortSignal) =>
      poll(() => workspace.generation(id, signal), generationPending, signal),
    [id]
  )
  const { data, error, reload, status } = useResource(load, id)
  if (error)
    return <PanelError message={error} status={status} retry={reload} />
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
  choose,
}: {
  query: string
  archived?: boolean
  choose: (id: string) => void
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
        <CatalogEntries query={query} choose={choose} />
      )}
    </>
  )
}

function Candidates({ archived }: { archived?: boolean }) {
  const { data, error, reload, status } = useResource(
    workspace.candidates,
    'candidates'
  )
  if (error)
    return <PanelError message={error} status={status} retry={reload} />
  if (!data) return <CatalogSkeleton label="Загружаем кандидатов" />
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

function CatalogEntries({
  query,
  choose,
}: {
  query: string
  choose: (id: string) => void
}) {
  const [kind, setKind] = useState('')
  const catalog = useResource(workspace.templates, 'templates')
  const loadFiltered = useCallback(
    (signal: AbortSignal) =>
      kind ? workspace.templates(signal, { kind }) : Promise.resolve(undefined),
    [kind]
  )
  const filtered = useResource(loadFiltered, kind)
  const { data, error, reload, status } = kind ? filtered : catalog
  const kinds = [
    ...new Set(catalog.data?.items.map((item) => item.kind).filter(Boolean)),
  ]
  return (
    <>
      {!!kinds.length && (
        <label className={panelStyles.catalogFilter}>
          Категория
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="">Все категории</option>
            {kinds.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      )}
      {error ? (
        <PanelError message={error} status={status} retry={reload} />
      ) : !data ? (
        <CatalogSkeleton />
      ) : (
        <TemplateList
          items={filterTemplates(data.items, query)}
          choose={choose}
        />
      )}
    </>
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

export default function Dashboard({
  user,
  children,
  activeSection,
}: {
  user: SessionUser
  children?: ReactNode
  activeSection?: 'department-analysis'
}) {
  const params = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const templateId = params.get('template')
  const documentId = params.get('document')
  const versionId = params.get('version')
  const generationId = params.get('generation')
  const recentGenerations = useSyncExternalStore(
    subscribeToGenerations,
    generationHistory,
    () => ''
  )
    .split(',')
    .filter(Boolean)
  const section = params.get('section') || 'home'
  const { data: archiveCoverage } = useResource(
    documentHistory.coverage,
    'archive-coverage'
  )
  const analysisView = section === 'department-analysis'
  const historyView = section === 'document-history'
  const { resolvedTheme, setTheme } = useTheme()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profile, setProfile] = useState(false)
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [chats, setChats] = useChatHistory<Chat>(user.email)
  const [stages, setStages] = useState<Record<string, string>>({})
  const [archiveSources, setArchiveSources] = useState<
    Record<string, ArchiveSource[]>
  >({})
  const chatParam = params.get('chat')
  const active =
    chatParam && isConversationId(chatParam) ? chatParam : undefined
  const [mode, setMode] = useState<Mode>()
  const [draft, setDraft] = useState('')
  const [file, setFile] = useState<File>()
  const [fileError, setFileError] = useState('')
  const [query, setQuery] = useState('')
  const [documents, setDocuments] = useState<SavedDocument[]>([])

  const composer = useRef<HTMLTextAreaElement>(null)
  const profileMenu = useRef<HTMLDivElement>(null)
  const attachment = useRef<HTMLInputElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const locks = useRef(new Set<string>())
  const activeChat = chats.find((chat) => chat.id === active)
  const home =
    pathname === '/' &&
    section === 'home' &&
    !documentId &&
    !templateId &&
    !generationId
  const activeHref = home
    ? '/'
    : '/?section=' + (activeSection ?? (pathname === '/' ? section : ''))
  const showingChat = home && !!active
  const history = useKnowledgeHistory(showingChat ? active : undefined)
  const turns = mergeChatTurns(activeChat, history.items).map((turn) => ({
    ...turn,
    stage: stages[turn.id],
  }))
  const busy = turns.some(
    (turn) =>
      !!turn.stage ||
      (turn.reply?.type === 'knowledge_pending' && !history.problem)
  )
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
    if (!profile) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !profileMenu.current?.contains(event.target)
      )
        setProfile(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () =>
      document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [profile])

  useEffect(() => {
    if (showingChat && turns.length)
      bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [showingChat, turns.length, busy])

  function navigate(href: string) {
    if (pathname === '/') window.history.pushState(null, '', href)
    else router.push(href)
    setQuery('')
    setMobileOpen(false)
    setProfile(false)
    if (href === '/' || href.startsWith('/?chat=')) {
      setDraft('')
      setMode(undefined)
      setFile(undefined)
      setFileError('')
    }
  }

  function newChat(nextMode?: Mode) {
    const id = crypto.randomUUID()
    navigate('/?chat=' + id)
    setMode(nextMode)
    requestAnimationFrame(() => composer.current?.focus())
  }

  function deleteChat(chatId: string) {
    if (!window.confirm('Удалить чат из истории?')) return
    setChats((current) => current.filter((chat) => chat.id !== chatId))
    if (active !== chatId) return
    if (home) navigate('/')
  }

  function patchTurn(chatId: string, turnId: string, patch: Partial<Turn>) {
    const { stage, ...data } = patch
    if (Object.hasOwn(patch, 'stage')) {
      setStages((current) => {
        const next = { ...current }
        if (stage) next[turnId] = stage
        else delete next[turnId]
        return next
      })
    }
    if (!Object.keys(data).length) return
    setChats((previous) =>
      previous.map((chat) =>
        chat.id === chatId
          ? {
              ...chat,
              turns: chat.turns.map((turn) =>
                turn.id === turnId ? { ...turn, ...data } : turn
              ),
            }
          : chat
      )
    )
  }

  async function suggest(chatId: string, turnId: string, text: string) {
    patchTurn(chatId, turnId, {
      suggestionText: text,
      error: undefined,
      status: undefined,
    })
    const reply = await workspace.suggest(text)
    applySuggestion(chatId, turnId, text, reply)
  }

  function applySuggestion(
    chatId: string,
    turnId: string,
    text: string,
    reply: Suggestion
  ) {
    if (reply.type === 'error') {
      patchTurn(chatId, turnId, {
        knowledge: undefined,
        suggestionText: text,
        suggestionType: 'error',
        error:
          reply.code === 'PROVIDER_UNAVAILABLE'
            ? 'Ассистент временно недоступен. Повторите подбор или откройте каталог.'
            : 'Ассистент не вернул подходящий ответ. Можно повторить подбор или выбрать шаблон вручную.',
      })
    } else {
      patchTurn(chatId, turnId, {
        knowledge: undefined,
        suggestionText: text,
        suggestionType: reply.type,
        answer: reply.message,
        templates: reply.type === 'proposal' ? reply.candidates : undefined,
      })
    }
  }

  async function sendKnowledge(
    chatId: string,
    turn: Turn,
    input: KnowledgeRequest
  ) {
    try {
      const reply = await knowledgeChat.send(chatId, input)
      if (isKnowledgeTurn(reply)) {
        if (reply.conversationId !== chatId)
          throw new Error('Сервер вернул ответ для другого чата.')
        patchTurn(chatId, turn.id, {
          knowledge: { ...input, messageId: reply.messageId },
          error: undefined,
          status: undefined,
        })
        history.seeReply(reply)
      } else {
        applySuggestion(chatId, turn.id, input.text, reply)
      }
    } catch (issue) {
      const status = errorStatus(issue)
      if (status === undefined || status === 408 || status >= 500)
        history.refresh()
      throw issue
    }
  }

  function appendTurn(chatId: string, turn: Turn) {
    setChats((current) => {
      const match = current.find((chat) => chat.id === chatId)
      return [
        {
          id: chatId,
          turns: [...(match?.turns || []), turn],
          createdAt: match?.createdAt ?? turn.createdAt ?? 0,
        },
        ...current.filter((chat) => chat.id !== chatId),
      ]
    })
  }

  async function retryKnowledge(
    chatId: string,
    failed: Turn & { reply?: KnowledgeTurn },
    submittedAt: number
  ) {
    if (locks.current.has(chatId)) return
    locks.current.add(chatId)
    const reuse =
      failed.knowledge &&
      !failed.knowledge.messageId &&
      (failed.status === undefined ||
        failed.status === 408 ||
        failed.status === 429 ||
        failed.status >= 500)
    const turn = reuse
      ? failed
      : {
          id: crypto.randomUUID(),
          prompt: failed.prompt,
          createdAt: submittedAt,
        }
    const input = reuse
      ? failed.knowledge!
      : { requestId: turn.id, text: failed.knowledge?.text ?? failed.prompt }
    if (!reuse) appendTurn(chatId, { ...turn, knowledge: input })
    patchTurn(chatId, turn.id, {
      stage: 'Отправляем запрос…',
      error: undefined,
      status: undefined,
    })
    try {
      await sendKnowledge(chatId, turn, input)
    } catch (issue) {
      patchTurn(chatId, turn.id, {
        error: errorText(issue),
        status: errorStatus(issue),
      })
    } finally {
      locks.current.delete(chatId)
      patchTurn(chatId, turn.id, { stage: undefined })
    }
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

  async function submit(event: FormEvent, submittedAt: number) {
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
    const useKnowledge = !file && !mode && !previousDocument
    const stage = file
      ? 'Анализируем документ…'
      : mode === 'search'
        ? 'Ищем в каталоге…'
        : previousDocument
          ? 'Открываем редактирование…'
          : useKnowledge
            ? 'Отправляем запрос…'
            : 'Подбираем утверждённые шаблоны…'
    const turn: Turn = {
      id: crypto.randomUUID(),
      prompt,
      createdAt: submittedAt,
      file: file?.name,
      mode,
    }
    const previous = turns.findLast((item) => item.suggestionText)
    const separator = '\nУточнение: '
    const budget = 2500 - prompt.length - separator.length
    const context =
      previous?.suggestionType === 'clarification' && budget > 0
        ? (previous.suggestionText + '\n' + previous.answer).slice(0, budget)
        : ''
    const text = context ? context + separator + prompt : prompt
    if (useKnowledge) turn.knowledge = { requestId: turn.id, text }
    setStages((current) => ({ ...current, [turn.id]: stage }))
    appendTurn(id, turn)
    if (active !== id) {
      navigate('/?chat=' + id)
      setMode(mode)
    }
    setDraft('')
    setFile(undefined)
    setFileError('')
    try {
      if (file) {
        const context =
          mode === 'actuality'
            ? (
                'Выдели ссылки и реквизиты актов, которые нужно сверить с официальными источниками. По одному файлу нельзя подтверждать действие нормы. Запрос: ' +
                prompt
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
        const { items } = await workspace.searchArchive(prompt)
        if (items.length)
          setArchiveSources((current) => ({ ...current, [turn.id]: items }))
        patchTurn(id, turn.id, {
          answer: items.length
            ? 'Нашли фрагменты в доступных архивных документах.'
            : 'В доступных архивных документах нет совпадений.',
        })
      } else if (previousDocument && mode !== 'create') {
        const document = await workspace.document(previousDocument.id)
        if (!document.editable) {
          patchTurn(id, turn.id, {
            answer: 'Этот документ доступен только для просмотра.',
          })
          return
        }
        const dialog = await workspace.openEdit(previousDocument.id)
        rememberDialog(previousDocument.id, dialog.id)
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
      } else if (turn.knowledge) {
        await sendKnowledge(id, turn, turn.knowledge)
      } else {
        await suggest(id, turn.id, text)
      }
    } catch (error) {
      patchTurn(id, turn.id, {
        error: errorText(error),
        status: errorStatus(error),
      })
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
      clearGenerations()
      window.location.replace(PAGES.WELCOME)
    } catch (error) {
      setLogoutError(errorText(error))
      setLogoutBusy(false)
    }
  }

  return (
    <div
      className={styles.dashboard}
      data-collapsed={collapsed}
      data-analysis={analysisView}
    >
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
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onNavigate={(event) => {
                  event.preventDefault()
                  navigate(item.href)
                }}
                aria-current={activeHref === item.href ? 'page' : undefined}
                title={item.title}
              >
                <AppIcon name={item.icon} />
                <span>{item.title}</span>
              </Link>
            ))}
          </nav>
          <div className={styles.recent}>
            <h2>Недавние чаты</h2>
            {!chats.length && (
              <p className={styles.noChats}>Пока нет сообщений</p>
            )}
            {chats.map((chat) => {
              const title = chat.turns[0].prompt || chat.turns[0].file
              return (
                <div className={styles.chatRow} key={chat.id}>
                  <button
                    type="button"
                    className={styles.chatLink}
                    aria-current={
                      active === chat.id && home ? 'true' : undefined
                    }
                    onClick={() => {
                      navigate('/?chat=' + encodeURIComponent(chat.id))
                      setMode(
                        chat.turns.some((turn) => turn.result?.document)
                          ? undefined
                          : chat.turns[chat.turns.length - 1]?.mode
                      )
                    }}
                  >
                    <AppIcon name="chat" />
                    <span>
                      <b>{title}</b>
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
                  <button
                    type="button"
                    className={styles.deleteChat}
                    aria-label={'Удалить чат «' + title + '»'}
                    title="Удалить чат"
                    onClick={() => deleteChat(chat.id)}
                  >
                    <AppIcon name="trash" />
                  </button>
                </div>
              )
            })}
          </div>
        </div>
        <button
          className={styles.storage}
          onClick={() => navigate(documentHistoryHref)}
        >
          <AppIcon name="database" />
          <span>
            <b>База документов</b>
            <small>
              {archiveCoverage
                ? new Intl.NumberFormat('ru-RU').format(
                    archiveCoverage.available
                  ) + ' доступных записей'
                : 'Архив нормативных документов'}
            </small>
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
          {analysisView && (
            <p className={styles.analysisBreadcrumb}>
              Документы / Профильный анализ
            </p>
          )}
          {section === 'templates' && (
            <label className={styles.search}>
              <AppIcon name="search" />
              <input
                aria-label="Поиск по каталогу шаблонов"
                placeholder="Поиск по документам и шаблонам…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button
                  aria-label="Очистить поиск"
                  onClick={() => setQuery('')}
                >
                  <AppIcon name="close" />
                </button>
              )}
            </label>
          )}
          <div
            ref={profileMenu}
            className={styles.menuAnchor + ' ' + homeStyles.account}
          >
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
          className={
            styles.content + (home && !showingChat ? ' ' + homeStyles.home : '')
          }
          data-chat={showingChat}
        >
          {!analysisView && !historyView && (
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
          )}
          {children ? (
            children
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
              <DocumentPanel
                key={documentId + '/' + versionId}
                id={documentId}
                initialVersionId={versionId || undefined}
              />
            </>
          ) : section === 'department-analysis' ? (
            <DepartmentAnalysis
              id={params.get('job')}
              initialSource={
                params.get('source') === 'archive' ? 'archive' : 'file'
              }
              navigate={navigate}
            />
          ) : section === 'document-history' ? (
            <DocumentHistory
              id={params.get('analysisId')}
              navigate={navigate}
            />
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
                query={section === 'templates' ? query : ''}
                archived={section === 'archive'}
                choose={(id) =>
                  navigate('/?template=' + encodeURIComponent(id))
                }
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
                !recentGenerations.length && (
                  <p className={styles.empty}>
                    Здесь появятся документы, созданные в этой сессии.
                  </p>
                )
              )}
              {!!recentGenerations.length && (
                <section
                  className={styles.documentList}
                  aria-label="Последние операции"
                >
                  <p>Последние операции</p>
                  {recentGenerations.map((id, index) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        navigate('/?generation=' + encodeURIComponent(id))
                      }
                    >
                      <AppIcon name="document" />
                      {index === 0
                        ? 'Последняя генерация'
                        : 'Генерация ' + id.slice(0, 8)}
                      <AppIcon name="chevron" />
                    </button>
                  ))}
                </section>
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
                  <h2 className={homeStyles.question}>Чем займёмся сегодня?</h2>
                </div>
              )}
              {showingChat && (
                <section
                  className={styles.conversation}
                  aria-label="История чата"
                >
                  {history.hasMore && (
                    <button
                      type="button"
                      className={styles.textButton}
                      onClick={history.loadMore}
                    >
                      Показать предыдущие сообщения
                    </button>
                  )}
                  {history.problem && (
                    <PanelError
                      message={history.problem.message}
                      status={history.problem.status}
                      retry={
                        history.problem.status === 401 ||
                        history.problem.status === 403
                          ? undefined
                          : history.refresh
                      }
                    />
                  )}
                  {turns.map((turn) => {
                    const source = actionFor(turn.mode)

                    return (
                      <div
                        key={turn.id}
                        className={styles.turn + ' ' + homeStyles.messageEntry}
                      >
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
                            {turn.reply?.type === 'knowledge_answer' && (
                              <KnowledgeReply reply={turn.reply} />
                            )}
                            {turn.reply?.type === 'knowledge_pending' &&
                              !history.problem && (
                                <Loading>Готовим ответ…</Loading>
                              )}
                            {turn.reply?.type === 'error' && (
                              <PanelError
                                message={knowledgeError(turn.reply.code)}
                                retry={
                                  !busy && active
                                    ? () =>
                                        void retryKnowledge(
                                          active,
                                          turn,
                                          Date.now()
                                        )
                                    : undefined
                                }
                              />
                            )}
                            {turn.knowledge &&
                              !turn.reply &&
                              !turn.stage &&
                              !history.loaded &&
                              !turn.error && (
                                <Loading>Загружаем ответ…</Loading>
                              )}
                            {turn.knowledge &&
                              !turn.reply &&
                              !turn.stage &&
                              turn.error && (
                                <PanelError
                                  message={turn.error}
                                  status={turn.status}
                                  retry={
                                    turn.status !== 401 &&
                                    turn.status !== 403 &&
                                    active &&
                                    !busy
                                      ? () =>
                                          void retryKnowledge(
                                            active,
                                            turn,
                                            Date.now()
                                          )
                                      : undefined
                                  }
                                />
                              )}
                            {turn.knowledge &&
                              !turn.reply &&
                              !turn.stage &&
                              !turn.error &&
                              history.loaded &&
                              !history.problem &&
                              !turn.knowledge.messageId && (
                                <PanelError
                                  message="Ответ на отправку не получен."
                                  retry={
                                    !busy && active
                                      ? () =>
                                          void retryKnowledge(
                                            active,
                                            turn,
                                            Date.now()
                                          )
                                      : undefined
                                  }
                                />
                              )}
                            {!turn.knowledge &&
                              !turn.reply &&
                              (turn.error ||
                                (!turn.stage &&
                                  !turn.answer &&
                                  !turn.taskId &&
                                  !turn.result &&
                                  !turn.edit)) && (
                                <PanelError
                                  message={
                                    turn.error ||
                                    'Запрос прервался до получения ответа.'
                                  }
                                  status={turn.status}
                                  retry={
                                    turn.suggestionText && !turn.stage
                                      ? async () => {
                                          const id = active!
                                          if (locks.current.has(id)) return
                                          locks.current.add(id)
                                          patchTurn(id, turn.id, {
                                            stage:
                                              'Подбираем утверждённые шаблоны…',
                                          })
                                          try {
                                            await suggest(
                                              id,
                                              turn.id,
                                              turn.suggestionText!
                                            )
                                          } catch (error) {
                                            patchTurn(id, turn.id, {
                                              error: errorText(error),
                                              status: errorStatus(error),
                                            })
                                          } finally {
                                            locks.current.delete(id)
                                            patchTurn(id, turn.id, {
                                              stage: undefined,
                                            })
                                          }
                                        }
                                      : undefined
                                  }
                                />
                              )}
                            {turn.answer && (
                              <p className={styles.answerText}>{turn.answer}</p>
                            )}
                            <ArchiveSources
                              sources={archiveSources[turn.id]}
                              heading="Найденные фрагменты"
                            />
                            {(turn.suggestionType === 'error' ||
                              turn.suggestionType === 'no_match') && (
                              <button
                                type="button"
                                className={styles.textButton}
                                onClick={() => navigate('/?section=templates')}
                              >
                                Открыть каталог
                              </button>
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
                                    initialGoal={
                                      turn.suggestionText || turn.prompt
                                    }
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
                                onMessage={(message, dialogId) =>
                                  patchTurn(active!, turn.id, {
                                    edit: { ...turn.edit!, message, dialogId },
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
                onSubmit={(event) => void submit(event, Date.now())}
              >
                <ChatTextarea
                  ref={composer}
                  animatePlaceholder={turns.length === 0}
                  aria-label="Запрос или задача"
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
                      disabled={mode === 'search'}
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
                    {!action && (
                      <select
                        className={styles.modePicker}
                        aria-label="Режим чата"
                        value=""
                        onChange={(event) => {
                          const option = chatModes.find(
                            ({ id }) => id === event.target.value
                          )
                          if (!option) return
                          if (option.id === 'search') {
                            setFile(undefined)
                            setFileError('')
                          }
                          setMode(option.id)
                        }}
                      >
                        <option value="">Режим чата</option>
                        {chatModes.map(({ id, title }) => (
                          <option key={id} value={id}>
                            {title}
                          </option>
                        ))}
                      </select>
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
                  className={styles.actions + ' ' + homeStyles.actions}
                  aria-label="Быстрые действия"
                >
                  {actions.map((item) => (
                    <button
                      key={item.id}
                      onClick={() =>
                        item.id === 'regulations'
                          ? navigate(departmentAnalysisHref)
                          : item.id === 'history'
                            ? navigate(documentHistoryHref)
                            : item.id === 'compare'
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
