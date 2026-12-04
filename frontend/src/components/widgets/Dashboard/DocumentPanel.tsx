'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  errorText,
  errorStatus,
  generationPending,
  poll,
  workspace,
  WorkspaceError,
  type Change,
  type EditMessage,
  type Generation,
} from '@/services/workspace.service'
import {
  ArchiveSources,
  Diff,
  FileActions,
  GenerationResult,
  Loading,
  PanelError,
  useResource,
} from './WorkspacePanels'
import styles from './WorkspacePanels.module.scss'
import {
  rememberDialog,
  rememberedDialog,
  rememberGeneration,
} from './generation-history'

export default function DocumentPanel({
  id,
  initialVersionId,
}: {
  id: string
  initialVersionId?: string
}) {
  const load = useCallback(
    (signal: AbortSignal) => workspace.document(id, signal),
    [id]
  )
  const document = useResource(load, id)
  const [selected, setSelected] = useState(initialVersionId || '')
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
  const [comparisonError, setComparisonError] = useState<{
    message: string
    status?: number
  }>()
  const [comparing, setComparing] = useState(false)
  const loadVersion = useCallback(
    (signal: AbortSignal) =>
      version
        ? workspace.version(id, version.id, signal)
        : Promise.resolve(null),
    [id, version]
  )
  const detail = useResource(loadVersion, version?.id || '')
  const [dialogId, setDialogId] = useState('')
  const [dialogNotice, setDialogNotice] = useState('')
  const loadDialog = useCallback(
    (signal: AbortSignal) =>
      dialogId ? workspace.editDialog(dialogId, signal) : Promise.resolve(null),
    [dialogId]
  )
  const savedDialog = useResource(loadDialog, dialogId)
  if (document.error)
    return (
      <PanelError
        message={document.error}
        status={document.status}
        retry={document.reload}
      />
    )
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
                setComparisonError(undefined)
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
            <PanelError
              message={detail.error}
              status={detail.status}
              retry={detail.reload}
            />
          )}
          {detail.data?.change && (
            <p>Запрос на изменение: {detail.data.change.request}</p>
          )}
          {detail.data?.change?.dialogId && (
            <button
              type="button"
              onClick={() => setDialogId(detail.data!.change!.dialogId!)}
            >
              Показать диалог версии
            </button>
          )}
          {version.predecessorId &&
            data.versions.some((item) => item.id === version.predecessorId) && (
              <button
                type="button"
                disabled={comparing}
                onClick={async () => {
                  setComparing(true)
                  setComparisonError(undefined)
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
                    setComparisonError({
                      message:
                        errorStatus(error) === 409
                          ? 'Снимки этих версий нельзя сопоставить.'
                          : errorText(error),
                      status: errorStatus(error),
                    })
                  } finally {
                    setComparing(false)
                  }
                }}
              >
                Сравнить с предыдущей версией
              </button>
            )}
          {comparisonError && (
            <PanelError
              message={comparisonError.message}
              status={comparisonError.status}
            />
          )}
          {comparison?.version === version.id &&
            (comparison.changes.length ? (
              <Diff changes={comparison.changes} />
            ) : (
              <p>Поля этих версий совпадают.</p>
            ))}
        </>
      )}
      {data.editable && (
        <>
          <button
            type="button"
            onClick={() => {
              const previous = rememberedDialog(id)
              setDialogNotice(
                previous
                  ? ''
                  : 'В этой вкладке нет сохранённого диалога по документу.'
              )
              if (previous) setDialogId(previous)
            }}
          >
            Восстановить последний диалог
          </button>
          {dialogNotice && <p role="status">{dialogNotice}</p>}
        </>
      )}
      {dialogId && savedDialog.error && (
        <PanelError
          message={savedDialog.error}
          status={savedDialog.status}
          retry={savedDialog.reload}
        />
      )}
      {dialogId && !savedDialog.error && !savedDialog.data && (
        <Loading>Загружаем диалог…</Loading>
      )}
      {savedDialog.data?.documentId === id &&
        !!savedDialog.data.messages.length && (
          <details className={styles.panel}>
            <summary>История диалога</summary>
            {savedDialog.data.messages.map((item) => (
              <div key={item.id}>
                <p>{item.text}</p>
                <p className={styles.muted}>{item.response.message}</p>
              </div>
            ))}
          </details>
        )}
      {data.editable && !dialogId && (
        <EditPanel
          documentId={id}
          onChanged={(newVersion) => {
            setSelected(newVersion)
            document.refresh()
          }}
        />
      )}
      {data.editable &&
        savedDialog.data?.documentId === id &&
        savedDialog.data.baseVersionId === data.workingVersionId && (
          <EditPanel
            key={savedDialog.data.id}
            documentId={id}
            initialDialogId={savedDialog.data.id}
            initialMessage={savedDialog.data.messages.at(-1)}
            onChanged={(newVersion) => {
              setSelected(newVersion)
              document.refresh()
            }}
          />
        )}
      {dialogId && (
        <button
          type="button"
          onClick={() => {
            setDialogId('')
            setDialogNotice('')
          }}
        >
          {data.editable
            ? 'Закрыть диалог и начать новое редактирование'
            : 'Закрыть диалог'}
        </button>
      )}
    </section>
  )
}

export function EditPanel({
  documentId,
  onChanged,
  initialEdit,
  initialDialogId,
  initialMessage,
  onMessage,
  initialResult,
  onResult,
}: {
  documentId: string
  onChanged?: (versionId: string) => void
  initialEdit?: { dialogId: string; message: EditMessage }
  initialDialogId?: string
  initialMessage?: EditMessage
  onMessage?: (message: EditMessage, dialogId: string) => void
  initialResult?: Generation
  onResult?: (result: Generation) => void
}) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState(initialEdit?.message || initialMessage)
  const [result, setResult] = useState<Generation | undefined>(initialResult)
  const [stage, setStage] = useState('')
  const [error, setError] = useState<{ message: string; status?: number }>()
  const dialog = useRef<string | null>(
    initialEdit?.dialogId || initialDialogId || null
  )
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
    setError(undefined)
    setStage(label)
    try {
      await action(controller.signal)
    } catch (issue) {
      if (!controller.signal.aborted)
        setError({ message: errorText(issue), status: errorStatus(issue) })
    } finally {
      abort.current = null
      if (!controller.signal.aborted) setStage('')
    }
  }

  async function track(id: string, signal: AbortSignal) {
    rememberGeneration(id)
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
      onChanged?.(next.document.versionId)
    }
  }

  async function send(prompt: string, signal: AbortSignal) {
    if (!dialog.current) {
      dialog.current = (await workspace.openEdit(documentId, signal)).id
      rememberDialog(documentId, dialog.current)
    }
    signal.throwIfAborted()
    if (request.current?.text !== prompt)
      request.current = { text: prompt, key: crypto.randomUUID() }
    const id = dialog.current
    let next = await workspace.edit(id, prompt, request.current.key, signal)
    signal.throwIfAborted()
    setMessage(next)
    onMessage?.(next, id)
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
      onMessage?.(next, id)
    }
    request.current = null
    setText('')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const prompt = text.trim()
    if (prompt)
      void run(
        (signal) => send(prompt, signal),
        'Готовим предложение изменений…'
      )
  }

  function refreshDraft() {
    const prompt = text.trim() || message?.text
    void run(async (signal) => {
      const current = await workspace.document(documentId, signal)
      if (!current.editable)
        throw new WorkspaceError(
          403,
          'Рабочая версия теперь доступна только для просмотра.'
        )
      dialog.current = null
      request.current = null
      if (prompt) await send(prompt, signal)
    }, 'Загружаем рабочую версию и обновляем предложение…')
  }

  function decide(confirm: boolean) {
    if (!dialog.current || !message) return
    const id = dialog.current
    void run(
      async (signal) => {
        const next = await workspace.decide(id, message.id, confirm, signal)
        signal.throwIfAborted()
        setMessage(next)
        onMessage?.(next, id)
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
  const canSend =
    !proposal &&
    !working &&
    message?.response.type !== 'pending' &&
    (!initialEdit || message?.response.type === 'clarification')
  return (
    <section className={styles.panel}>
      <h3>Редактирование с ИИ</h3>
      {canSend && error?.status !== 409 && (
        <form className={styles.form} onSubmit={submit}>
          <textarea
            required
            maxLength={4000}
            rows={2}
            placeholder={
              message?.response.type === 'clarification'
                ? 'Ответьте на уточнение…'
                : 'Опишите изменение документа…'
            }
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
      <ArchiveSources sources={message?.response.sources} />
      {message?.response.type === 'pending' && !stage && (
        <button
          type="button"
          onClick={() =>
            void run(async (signal) => {
              const id = dialog.current
              if (!id || !message) return
              const next = (
                await workspace.editDialog(id, signal)
              ).messages.find((item) => item.id === message.id)
              if (next) {
                setMessage(next)
                onMessage?.(next, id)
              }
            }, 'Проверяем статус…')
          }
        >
          Проверить предложение
        </button>
      )}
      {message?.response.type === 'failed' && (
        <PanelError
          message={
            message.response.code === 'PROVIDER_UNAVAILABLE'
              ? 'Сервис ИИ временно недоступен.'
              : message.response.code === 'INTERRUPTED'
                ? 'Подготовка предложения прервалась.'
                : 'ИИ не смог подготовить изменение.'
          }
          retry={
            !stage && !error
              ? () =>
                  void run(
                    (signal) => send(message.text, signal),
                    'Готовим новое предложение…'
                  )
              : undefined
          }
        />
      )}
      {message?.response.type === 'rejected' && <p>Предложение отклонено.</p>}
      {proposal && error?.status !== 409 && error?.status !== 403 && (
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
      {error && <PanelError message={error.message} status={error.status} />}
      {error?.status === 409 && (
        <button type="button" onClick={refreshDraft}>
          Обновить рабочую версию
        </button>
      )}
      {!stage && result && (
        <GenerationResult
          result={result}
          resume={
            generationPending(result)
              ? () =>
                  void run(
                    (signal) => track(result.generationId, signal),
                    'Проверяем статус…'
                  )
              : undefined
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
