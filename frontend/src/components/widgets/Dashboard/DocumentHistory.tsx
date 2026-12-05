'use client'

import { useEffect, useRef, useState } from 'react'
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
      <header className={styles.row}>
        <div>
          <p>База знаний</p>
          <h1>История нормативных решений</h1>
        </div>
        <div className={styles.row}>
          <button type="button" onClick={() => navigate('/?section=templates')}>
            Каталог шаблонов
          </button>
          <button type="button" onClick={reset}>
            Новый анализ
          </button>
        </div>
      </header>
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
      {id ? (
        isHistoryId(id) ? (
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
        )
      ) : (
        <section className={styles.panel}>
          <h2>Выберите документ или задайте вопрос</h2>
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
            <label>
              Вопрос об истории документа
              <textarea
                value={question}
                maxLength={2500}
                rows={3}
                placeholder="Какие акты меняли постановление № 705?"
                onChange={(event) => {
                  setQuestion(event.target.value)
                  setCandidates(undefined)
                  setProblem(undefined)
                }}
                disabled={busy}
              />
            </label>
            {document && (
              <div className={styles.row}>
                <strong>{archiveTitle(document)}</strong>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDocument(undefined)
                    setProblem(undefined)
                  }}
                >
                  Снять выбор
                </button>
              </div>
            )}
            <div className={styles.row}>
              <label>
                Глубина связей
                <select
                  value={depth}
                  disabled={busy}
                  onChange={(event) => {
                    const value = event.target.value
                    setDepth(value === '1' ? 1 : value === '3' ? 3 : 2)
                    setProblem(undefined)
                  }}
                >
                  <option value="1">1 уровень</option>
                  <option value="2">2 уровня</option>
                  <option value="3">3 уровня</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => setShowCatalog(!showCatalog)}
                aria-expanded={showCatalog}
                disabled={busy}
              >
                Выбрать из базы
              </button>
              <button
                className={styles.primary}
                disabled={busy || (!document && !questionText)}
              >
                Найти и проанализировать
              </button>
            </div>
          </form>
        </section>
      )}
      {!id && candidates && (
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
      {!id && showCatalog && (
        <DocumentHistoryCatalog
          onChoose={choose}
          onClose={() => setShowCatalog(false)}
          busy={busy}
        />
      )}
    </section>
  )
}
