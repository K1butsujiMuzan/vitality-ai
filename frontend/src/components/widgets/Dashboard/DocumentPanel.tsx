'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  errorText,
  generationPending,
  poll,
  workspace,
  type Change,
  type EditMessage,
  type Generation,
} from '@/services/workspace.service'
import {
  Diff,
  FileActions,
  GenerationResult,
  Loading,
  PanelError,
  useResource,
} from './WorkspacePanels'
import styles from './WorkspacePanels.module.scss'

export default function DocumentPanel({ id }: { id: string }) {
  const load = useCallback(
    (signal: AbortSignal) => workspace.document(id, signal),
    [id]
  )
  const document = useResource(load, id)
  const [selected, setSelected] = useState('')
  const version =
    document.data?.versions.find(
      (item) =>
        item.id ===
        (selected ||
          document.data?.workingVersionId ||
          document.data?.effectiveVersionId)
    ) || document.data?.versions[0]
  const [comparison, setComparison] = useState<{
    version: string
    changes: Change[]
  }>()
  const [comparisonError, setComparisonError] = useState('')
  const [comparing, setComparing] = useState(false)
  const loadVersion = useCallback(
    (signal: AbortSignal) =>
      version
        ? workspace.version(id, version.id, signal)
        : Promise.resolve(null),
    [id, version]
  )
  const detail = useResource(loadVersion, version?.id || '')
  if (document.error)
    return <PanelError message={document.error} retry={document.reload} />
  if (!document.data) return <Loading>Загружаем документ…</Loading>
  const data = document.data
  return (
    <section className={styles.panel}>
      <h2>{data.title}</h2>
      <p>Статус: {data.status}</p>
      {version && (
        <>
          <label className={styles.field}>
            Версия документа
            <select
              value={version.id}
              onChange={(event) => {
                setSelected(event.target.value)
                setComparisonError('')
              }}
            >
              {data.versions.map((item) => (
                <option key={item.id} value={item.id}>
                  Версия {item.revision}
                  {item.id === data.workingVersionId ? ' · текущая' : ''}
                </option>
              ))}
            </select>
          </label>
          <p>
            {new Date(version.createdAt).toLocaleDateString('ru-RU')} · Автор:{' '}
            {version.createdById}
          </p>
          {version.template && (
            <p>
              Шаблон: {version.template.title} · Версия{' '}
              {version.template.revision}
            </p>
          )}
          <FileActions files={detail.data?.files || version.files} />
          {detail.error && (
            <PanelError message={detail.error} retry={detail.reload} />
          )}
          {detail.data?.change && (
            <p>Запрос на изменение: {detail.data.change.request}</p>
          )}
          {version.predecessorId &&
            data.versions.some((item) => item.id === version.predecessorId) && (
              <button
                type="button"
                disabled={comparing}
                onClick={async () => {
                  setComparing(true)
                  setComparisonError('')
                  try {
                    const result = await workspace.compare(
                      id,
                      version.predecessorId!,
                      version.id
                    )
                    setComparison({
                      version: version.id,
                      changes: result.changes,
                    })
                  } catch (error) {
                    setComparisonError(errorText(error))
                  } finally {
                    setComparing(false)
                  }
                }}
              >
                Сравнить с предыдущей версией
              </button>
            )}
          {comparisonError && <PanelError message={comparisonError} />}
          {comparison?.version === version.id &&
            (comparison.changes.length ? (
              <Diff changes={comparison.changes} />
            ) : (
              <p>Поля этих версий совпадают.</p>
            ))}
        </>
      )}
      {data.editable && (
        <EditPanel
          documentId={id}
          onChanged={() => {
            setSelected('')
            document.reload()
          }}
        />
      )}
    </section>
  )
}

export function EditPanel({
  documentId,
  onChanged,
  initialEdit,
  onMessage,
  initialResult,
  onResult,
}: {
  documentId: string
  onChanged?: () => void
  initialEdit?: { dialogId: string; message: EditMessage }
  onMessage?: (message: EditMessage) => void
  initialResult?: Generation
  onResult?: (result: Generation) => void
}) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState(initialEdit?.message)
  const [result, setResult] = useState<Generation | undefined>(initialResult)
  const [stage, setStage] = useState('')
  const [error, setError] = useState('')
  const dialog = useRef<string | null>(initialEdit?.dialogId || null)
  const request = useRef<{ text: string; key: string }>(null)
  const abort = useRef<AbortController>(null)
  useEffect(() => () => abort.current?.abort(), [])

  async function run(
    action: (signal: AbortSignal) => Promise<void>,
    label: string
  ) {
    if (abort.current) return
    const controller = new AbortController()
    abort.current = controller
    setError('')
    setStage(label)
    try {
      await action(controller.signal)
    } catch (issue) {
      if (!controller.signal.aborted) setError(errorText(issue))
    } finally {
      abort.current = null
      if (!controller.signal.aborted) setStage('')
    }
  }

  async function track(id: string, signal: AbortSignal) {
    const next = await poll(
      () => workspace.generation(id, signal),
      generationPending,
      signal
    )
    signal.throwIfAborted()
    setResult(next)
    onResult?.(next)
    if (next.document) {
      dialog.current = null
      request.current = null
      onChanged?.()
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const prompt = text.trim()
    if (!prompt) return
    void run(async (signal) => {
      if (!dialog.current)
        dialog.current = (await workspace.openEdit(documentId)).id
      signal.throwIfAborted()
      if (request.current?.text !== prompt)
        request.current = { text: prompt, key: crypto.randomUUID() }
      const id = dialog.current
      let next = await workspace.edit(id, prompt, request.current.key)
      signal.throwIfAborted()
      setMessage(next)
      setResult(undefined)
      if (next.response.type === 'pending') {
        const messageId = next.id
        next = await poll(
          async () =>
            (await workspace.editDialog(id, signal)).messages.find(
              (item) => item.id === messageId
            ) || next,
          (item) => item.response.type === 'pending',
          signal
        )
        signal.throwIfAborted()
        setMessage(next)
      }
      request.current = null
      setText('')
    }, 'Готовим предложение изменений…')
  }

  function decide(confirm: boolean) {
    if (!dialog.current || !message) return
    const id = dialog.current
    void run(
      async (signal) => {
        const next = await workspace.decide(id, message.id, confirm)
        signal.throwIfAborted()
        setMessage(next)
        onMessage?.(next)
        if (next.generationId) await track(next.generationId, signal)
      },
      confirm ? 'Формируем новую версию…' : 'Отклоняем предложение…'
    )
  }

  const proposal =
    message?.response.type === 'proposal' &&
    !message.confirmedAt &&
    !message.rejectedAt
  const working =
    !!message?.generationId && (!result || generationPending(result))
  return (
    <section className={styles.panel}>
      <h3>Редактирование с ИИ</h3>
      {!initialEdit && !proposal && !working && (
        <form className={styles.form} onSubmit={submit}>
          <textarea
            required
            maxLength={4000}
            rows={2}
            placeholder="Опишите изменение документа…"
            aria-label="Изменение документа"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" disabled={!!stage || !text.trim()}>
            Предложить изменение
          </button>
        </form>
      )}
      {message && !initialEdit && <p>{message.text}</p>}
      {message?.response.message && <p>{message.response.message}</p>}
      {message?.response.changes && <Diff changes={message.response.changes} />}
      {message?.response.type === 'pending' && !stage && (
        <button
          type="button"
          onClick={() =>
            void run(async (signal) => {
              if (!dialog.current || !message) return
              const next = (
                await workspace.editDialog(dialog.current, signal)
              ).messages.find((item) => item.id === message.id)
              if (next) {
                setMessage(next)
                onMessage?.(next)
              }
            }, 'Проверяем статус…')
          }
        >
          Проверить предложение
        </button>
      )}
      {message?.response.type === 'failed' && (
        <PanelError message="ИИ не смог подготовить изменение. Попробуйте снова." />
      )}
      {message?.response.type === 'rejected' && <p>Предложение отклонено.</p>}
      {proposal && (
        <div className={styles.fileActions}>
          <button type="button" disabled={!!stage} onClick={() => decide(true)}>
            Подтвердить изменение
          </button>
          <button
            type="button"
            disabled={!!stage}
            onClick={() => decide(false)}
          >
            Отклонить
          </button>
        </div>
      )}
      {stage && <Loading>{stage}</Loading>}
      {error && <PanelError message={error} />}
      {!stage && result && (
        <GenerationResult
          result={result}
          resume={() =>
            void run(
              (signal) => track(result.generationId, signal),
              'Проверяем статус…'
            )
          }
        />
      )}
      {!stage && working && !result && (
        <button
          type="button"
          onClick={() =>
            void run(
              (signal) => track(message.generationId!, signal),
              'Проверяем статус…'
            )
          }
        >
          Проверить статус
        </button>
      )}
    </section>
  )
}
