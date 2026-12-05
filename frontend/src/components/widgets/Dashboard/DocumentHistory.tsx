'use client'

import { useEffect, useRef, useState } from 'react'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import { useJobStatus } from '@/hooks/useJobStatus'
import {
  documentHistory,
  documentHistoryHref,
  isHistoryId,
  type ArchiveCard,
  type Depth,
  type HistoryInput,
  type HistoryJob,
  type StartHistory,
} from '@/services/document-history.service'
import { errorStatus, errorText } from '@/services/workspace.service'
import DocumentHistoryCatalog, {
  ArchiveCardList,
  archiveTitle,
} from './DocumentHistoryCatalog'
import DocumentHistoryResult from './DocumentHistoryResult'
import { Loading, PanelError } from './WorkspacePanels'
import styles from './DocumentHistory.module.scss'

const isPending = ({ status }: HistoryJob) =>
  status === 'CREATED' || status === 'SENT' || status === 'PROCESSING'

function HistoryTask({
  id,
  restart,
}: {
  id: string
  restart: (documentId: string) => void
}) {
  const { job, problem, reload } = useJobStatus({
    id,
    read: documentHistory.job,
    isPending,
  })
  if (problem)
    return (
      <PanelError
        message={problem.message}
        status={problem.status}
        retry={problem.status === 401 ? undefined : reload}
      />
    )
  if (!job || isPending(job))
    return (
      <Loading>
        {job?.status === 'PROCESSING'
          ? 'Анализируем нормативные связи…'
          : job
            ? 'Анализ в очереди…'
            : 'Проверяем статус анализа…'}
      </Loading>
    )
  if (job.status === 'FAILED')
    return (
      <div className={styles.panel}>
        <PanelError
          message={
            job.error === 'PROCESSING_INTERRUPTED'
              ? 'Обработка прервалась. Можно запустить новый анализ.'
              : 'История решения недоступна. Проверьте исходные данные или запустите анализ снова.'
          }
        />
        {job.rootDocumentId && (
          <button type="button" onClick={() => restart(job.rootDocumentId)}>
            Повторить анализ
          </button>
        )}
      </div>
    )
  if (job.status === 'SUCCESS' && job.result)
    return (
      <DocumentHistoryResult result={job.result} analyzedAt={job.analyzedAt} />
    )
  return <PanelError message="Результат анализа недоступен." retry={reload} />
}

export default function DocumentHistory({
  id,
  navigate,
}: {
  id: string | null
  navigate: (href: string) => void
}) {
  const [question, setQuestion] = useState('')
  const [document, setDocument] = useState<ArchiveCard>()
  const [depth, setDepth] = useState<Depth>(2)
  const [showCatalog, setShowCatalog] = useState(false)
  const [candidates, setCandidates] = useState<ArchiveCard[]>()
  const [busy, setBusy] = useState(false)
  const [copyMessage, setCopyMessage] = useState('')
  const [problem, setProblem] = useState<{
    message: string
    status?: number
    retry?: StartHistory
  }>()
  const pending = useRef<AbortController | null>(null)
  const lastStarted = useRef<{ id: string; input: HistoryInput } | null>(null)
  const questionText = question.trim()

  useEffect(() => () => pending.current?.abort(), [id])

  async function submit(input: HistoryInput, retry?: StartHistory) {
    if (pending.current) return
    const previous = problem?.retry
    const sameInput =
      previous &&
      previous.question === input.question &&
      previous.documentId === input.documentId &&
      previous.depth === input.depth
    const body =
      retry ??
      (sameInput ? previous : { ...input, requestId: crypto.randomUUID() })
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setProblem(undefined)
    try {
      const response = await documentHistory.start(body, controller.signal)
      controller.signal.throwIfAborted()
      if (response.state === 'SELECT_DOCUMENT') {
        setCandidates(response.candidates)
        setShowCatalog(!response.candidates.length)
      } else if (
        response.state === 'QUEUED' &&
        isHistoryId(response.analysisId)
      ) {
        lastStarted.current = { id: response.analysisId, input }
        navigate(documentHistoryHref + '&analysisId=' + response.analysisId)
      } else {
        throw new Error('Сервер не вернул идентификатор анализа.')
      }
    } catch (issue) {
      if (!controller.signal.aborted) {
        const status = errorStatus(issue)
        setProblem({
          message: errorText(issue),
          status,
          retry: status && status >= 500 ? body : undefined,
        })
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  function reset() {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
    setProblem(undefined)
    setDocument(undefined)
    setQuestion('')
    setDepth(2)
    setCandidates(undefined)
    setShowCatalog(false)
    setCopyMessage('')
    navigate(documentHistoryHref)
  }

  function choose(item: ArchiveCard) {
    setDocument(item)
    setProblem(undefined)
    setShowCatalog(false)
    if (candidates) {
      setCandidates(undefined)
      void submit({
        documentId: item.id,
        question: questionText || undefined,
        depth,
      })
    }
  }

  return (
    <section className={styles.screen}>
      <header className={styles.header}>
        <div className={styles.headline}>
          <span className={styles.headingIcon}>
            <AppIcon name="database" />
          </span>
          <div>
            <p>База знаний / Нормативные документы</p>
            <h1>История нормативных решений</h1>
          </div>
        </div>
        <div className={styles.row}>
          {id && isHistoryId(id) && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    window.location.origin +
                      documentHistoryHref +
                      '&analysisId=' +
                      id
                  )
                  setCopyMessage('Ссылка скопирована')
                } catch {
                  setCopyMessage('Скопируйте ссылку из адресной строки')
                }
              }}
            >
              Скопировать ссылку
            </button>
          )}
          <button type="button" onClick={reset}>
            <AppIcon name="plus" />
            Новый анализ
          </button>
        </div>
      </header>
      {copyMessage && (
        <p className={styles.copyStatus} role="status">
          {copyMessage}
        </p>
      )}
      {problem && (
        <PanelError
          key={id ?? 'new'}
          message={problem.message}
          status={problem.status}
          retry={
            problem.retry
              ? () => {
                  const retry = problem.retry!
                  const { documentId, question, depth } = retry
                  void submit({ documentId, question, depth }, retry)
                }
              : undefined
          }
        />
      )}
      {busy && <Loading>Создаём задачу анализа…</Loading>}
      <section className={styles.toolbar} aria-label="Поиск и запуск анализа">
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault()
            if (!document && !questionText) return
            setCandidates(undefined)
            void submit({
              documentId: document?.id,
              question: questionText || undefined,
              depth,
            })
          }}
        >
          <div className={styles.searchField}>
            <AppIcon name="search" />
            <input
              type="search"
              aria-label="Вопрос об истории документа"
              value={question}
              maxLength={2500}
              placeholder="Какие постановления вносили изменения в постановление № 705?"
              onChange={(event) => {
                setQuestion(event.target.value)
                setCandidates(undefined)
                setProblem(undefined)
              }}
              disabled={busy}
            />
          </div>
          <div className={styles.toolbarActions}>
            <button
              type="button"
              onClick={() => setShowCatalog(!showCatalog)}
              aria-expanded={showCatalog}
              disabled={busy}
            >
              <AppIcon name="database" />
              Выбрать из базы
            </button>
            <select
              aria-label="Глубина связей"
              value={depth}
              disabled={busy}
              onChange={(event) => {
                const value = event.target.value
                setDepth(value === '1' ? 1 : value === '3' ? 3 : 2)
                setProblem(undefined)
              }}
            >
              <option value="1">Глубина: 1</option>
              <option value="2">Глубина: 2</option>
              <option value="3">Глубина: 3</option>
            </select>
            <button
              className={styles.primary}
              disabled={busy || (!document && !questionText)}
            >
              <AppIcon name="sparkle" />
              Анализировать
            </button>
          </div>
          {document && (
            <div className={styles.selectedDocument}>
              <AppIcon name="document" />
              <strong>{archiveTitle(document)}</strong>
              <button
                type="button"
                disabled={busy}
                aria-label="Снять выбор документа"
                onClick={() => {
                  setDocument(undefined)
                  setProblem(undefined)
                }}
              >
                <AppIcon name="close" />
              </button>
            </div>
          )}
        </form>
      </section>
      {candidates && (
        <section className={styles.panel}>
          <h2>
            {candidates.length
              ? 'Уточните исходный документ'
              : 'Исходный документ не определён'}
          </h2>
          {candidates.length > 0 && (
            <ArchiveCardList items={candidates} onChoose={choose} busy={busy} />
          )}
          {!candidates.length && (
            <p>Выберите документ в базе или уточните вопрос.</p>
          )}
        </section>
      )}
      {showCatalog && (
        <DocumentHistoryCatalog
          onChoose={choose}
          onClose={() => setShowCatalog(false)}
          busy={busy}
        />
      )}
      {!id && (
        <button
          className={styles.catalogLink}
          type="button"
          onClick={() => navigate('/?section=templates')}
        >
          Каталог шаблонов
        </button>
      )}
      {id &&
        (isHistoryId(id) ? (
          <HistoryTask
            key={id}
            id={id}
            restart={(documentId) => {
              void submit(
                lastStarted.current?.id === id
                  ? lastStarted.current.input
                  : { documentId, depth }
              )
            }}
          />
        ) : (
          <PanelError message="Ссылка на анализ недействительна." />
        ))}
    </section>
  )
}
