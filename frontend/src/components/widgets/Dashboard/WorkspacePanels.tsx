'use client'

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import {
  errorText,
  errorStatus,
  fetchPDF,
  fileURL,
  generationError,
  generationPending,
  poll,
  workspace,
  WorkspaceError,
  type ArchiveSource,
  type Candidate,
  type Change,
  type Field,
  type Files,
  type Generation,
  type Manifest,
  type Issue,
  type GenerationRequest,
  type CreationPreview,
  type Template,
  type Values,
} from '@/services/workspace.service'
import { PAGES } from '@/shared/configs/pages.config'
import { prepareTemplateValues, rules } from './template-values'
import { rememberGeneration } from './generation-history'
import styles from './WorkspacePanels.module.scss'

export function useResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string
) {
  const [result, setResult] = useState<{
    key: string
    data?: T
    error?: string
    status?: number
  }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, data })
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            error: errorText(error),
            status: errorStatus(error),
          })
      }
    )
    return () => controller.abort()
  }, [load, key, attempt])
  return {
    data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    status: result?.key === key ? result.status : undefined,
    refresh: () => setAttempt((value) => value + 1),
    reload: () => {
      setResult(undefined)
      setAttempt((value) => value + 1)
    },
  }
}

export function Loading({ children }: { children: string }) {
  return (
    <p className={styles.loading} role="status">
      <span aria-hidden="true" />
      {children}
    </p>
  )
}

export function CatalogSkeleton({
  label = 'Загружаем шаблоны',
}: {
  label?: string
}) {
  return (
    <div
      className={styles.list}
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      {Array.from({ length: 4 }, (_, index) => (
        <div className={styles.catalogSkeleton} aria-hidden="true" key={index}>
          <span />
          <div>
            <i />
            <i />
          </div>
        </div>
      ))}
    </div>
  )
}

export function PanelError({
  message,
  retry,
  status,
}: {
  message: string
  retry?: () => void
  status?: number
}) {
  return (
    <div className={styles.error} role="alert">
      <p>{message}</p>
      {status === 401 && (
        <a href={PAGES.LOGIN} target="_blank" rel="noopener noreferrer">
          Войти снова
        </a>
      )}
      {retry && (
        <button type="button" onClick={retry}>
          Повторить
        </button>
      )}
    </div>
  )
}

export function TemplateList({
  items,
  choose,
}: {
  items: Template[]
  choose: (id: string) => void
}) {
  if (!items.length)
    return <p className={styles.muted}>Доступных утверждённых шаблонов нет.</p>
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <button
          type="button"
          key={item.id}
          className={styles.item}
          onClick={() => choose(item.id)}
        >
          <AppIcon name="document" />
          <span>
            <strong>{item.title}</strong>
            <small>{item.description || item.kind}</small>
            {item.reason && <small>{item.reason}</small>}
          </span>
          <AppIcon name="chevron" />
        </button>
      ))}
    </div>
  )
}

const candidateStatuses: Record<string, string> = {
  CANDIDATE: 'Кандидат',
  REVIEW_REQUIRED: 'На проверке',
  APPROVED: 'Утверждён',
  REJECTED: 'Отклонён',
  ARCHIVED: 'В архиве',
}

export function CandidateList({ items }: { items: Candidate[] }) {
  if (!items.length)
    return <p className={styles.muted}>Нет доступных кандидатов.</p>
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <details className={styles.panel} key={item.id}>
          <summary>
            {item.template.title} ·{' '}
            {candidateStatuses[item.status] || item.status}
          </summary>
          <p>
            {item.template.kind} · Версия {item.revision}
          </p>
          {item.provenance?.formedAt && (
            <p>
              Дата формирования:{' '}
              {new Date(item.provenance.formedAt).toLocaleDateString('ru-RU')}
            </p>
          )}
          {typeof item.provenance?.exampleCount === 'number' && (
            <p>Исходных документов: {item.provenance.exampleCount}</p>
          )}
          {item.provenance?.sources?.length ? (
            <ul>
              {item.provenance.sources.map((source, index) => (
                <li key={index}>{String(source.id || '')}</li>
              ))}
            </ul>
          ) : null}
          {item.status !== 'APPROVED' && (
            <p className={styles.muted}>
              Эта версия требует проверки перед использованием.
            </p>
          )}
        </details>
      ))}
    </div>
  )
}

function Scalar({
  field,
  value,
  onChange,
  disabled,
  path,
  issues,
  suggested,
}: {
  field: Field
  value: unknown
  onChange: (value: unknown) => void
  disabled: boolean
  path: Issue['path']
  issues: Issue[]
  suggested?: boolean
}) {
  const limit = rules(field)
  const numeric = field.type === 'NUMBER' || field.type === 'MONEY'
  const stringValue =
    typeof value === 'string' || typeof value === 'number' ? value : ''
  const errors = issues.filter(
    (issue) => JSON.stringify(issue.path) === JSON.stringify(path)
  )
  const common = {
    required: field.required,
    disabled,
    'aria-invalid': errors.length ? true : undefined,
  }
  const description = limit.description || field.description
  return (
    <label className={styles.field}>
      <span>
        {field.label || field.key}
        {field.required && ' *'}
      </span>
      {description && <small>{description}</small>}
      {suggested && <small>Предложение ИИ · проверьте значение</small>}
      {field.type === 'BOOLEAN' ? (
        <select
          {...common}
          value={typeof value === 'boolean' ? String(value) : ''}
          onChange={(event) =>
            onChange(
              event.target.value === ''
                ? undefined
                : event.target.value === 'true'
            )
          }
        >
          <option value="">Не выбрано</option>
          <option value="true">Да</option>
          <option value="false">Нет</option>
        </select>
      ) : field.type === 'ENUM' ? (
        <select
          {...common}
          value={stringValue}
          onChange={(event) => onChange(event.target.value || undefined)}
        >
          <option value="">Выберите значение</option>
          {limit.choices?.map((choice) => (
            <option key={choice}>{choice}</option>
          ))}
        </select>
      ) : field.type === 'STRING' ? (
        <textarea
          {...common}
          rows={2}
          minLength={Math.max(1, limit.min ?? 1)}
          maxLength={Math.min(8000, limit.max ?? 8000)}
          value={stringValue}
          onChange={(event) => onChange(event.target.value || undefined)}
        />
      ) : (
        <input
          {...common}
          type={numeric ? 'number' : 'date'}
          min={numeric ? (limit.min ?? -1e12) : undefined}
          max={numeric ? (limit.max ?? 1e12) : undefined}
          step={field.type === 'MONEY' ? '0.01' : 'any'}
          value={stringValue}
          onChange={(event) =>
            onChange(
              event.target.value === ''
                ? undefined
                : numeric
                  ? event.target.valueAsNumber
                  : event.target.value
            )
          }
        />
      )}
      {errors.map((error, index) => (
        <small className={styles.fieldError} key={index}>
          {error.message}
        </small>
      ))}
    </label>
  )
}

function update(values: Values, key: string, value: unknown) {
  const next = { ...values }
  if (value === undefined) delete next[key]
  else
    Object.defineProperty(next, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    })
  return next
}

function defaults(fields: Field[]) {
  return Object.fromEntries(
    fields
      .filter(
        (field) =>
          field.defaultValue !== undefined &&
          field.defaultValue !== null &&
          (typeof field.defaultValue !== 'string' ||
            !!field.defaultValue.trim())
      )
      .map((field) => [field.key, field.defaultValue])
  )
}

function Group({
  field,
  value,
  onChange,
  disabled,
  path,
  issues,
  suggested,
}: Parameters<typeof Scalar>[0]) {
  const limit = rules(field)
  const members = limit.members || []
  const rows = Array.isArray(value) ? (value as Values[]) : []
  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend>
        {field.label || field.key}
        {field.required && ' *'}
      </legend>
      {suggested && <small>Предложение ИИ · проверьте строки</small>}
      {(limit.description || field.description) && (
        <small>{limit.description || field.description}</small>
      )}
      {issues
        .filter((issue) => JSON.stringify(issue.path) === JSON.stringify(path))
        .map((issue, index) => (
          <small key={index} className={styles.fieldError}>
            {issue.message}
          </small>
        ))}
      {rows.map((row, index) => (
        <div className={styles.panel} key={index}>
          {members.map((member) => (
            <Scalar
              key={member.key}
              field={member}
              value={row[member.key]}
              disabled={disabled}
              path={[...path, index, member.key]}
              issues={issues}
              onChange={(next) =>
                onChange(
                  rows.map((item, current) =>
                    current === index ? update(item, member.key, next) : item
                  )
                )
              }
            />
          ))}
          <button
            type="button"
            onClick={() =>
              onChange(rows.filter((_, current) => current !== index))
            }
          >
            Удалить строку {index + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={
          !members.length || rows.length >= Math.min(100, limit.max ?? 100)
        }
        onClick={() => onChange([...rows, defaults(members)])}
      >
        Добавить строку
      </button>
    </fieldset>
  )
}

export function ArchiveSources({
  sources,
  labels,
  heading = 'Архивные источники предложений',
}: {
  sources?: ArchiveSource[]
  labels?: Record<string, string>
  heading?: string
}) {
  const entries = Array.isArray(sources)
    ? sources.filter((source) => source?.title || source?.excerpt)
    : []
  if (!entries.length) return null
  return (
    <details className={styles.panel}>
      <summary>{heading}</summary>
      <ul className={styles.sourceList}>
        {entries.map((source, index) => (
          <li key={source.chunkId + ':' + source.fieldKey + ':' + index}>
            {source.fieldKey && labels?.[source.fieldKey] && (
              <span className={styles.muted}>{labels[source.fieldKey]}</span>
            )}
            {source.title && <strong>{source.title}</strong>}
            {typeof source.page === 'number' && (
              <span>Страница {source.page}</span>
            )}
            {source.excerpt && <blockquote>{source.excerpt}</blockquote>}
          </li>
        ))}
      </ul>
    </details>
  )
}

export function TemplateForm({
  manifest,
  onResult,
  onCancel,
  initialResult,
  onReload,
  initialGoal,
}: {
  manifest: Manifest
  onResult?: (value: Generation) => void
  onCancel?: () => void
  initialResult?: Generation
  onReload: () => void
  initialGoal?: string
}) {
  const fields = [
    ...manifest.requiredFields,
    ...manifest.optionalFields.filter(
      ({ key }) => !['document_date', 'document_number'].includes(key)
    ),
  ]
  const [values, setValues] = useState<Values>(() => defaults(fields))
  const [goal, setGoal] = useState(initialGoal || '')
  const [proposal, setProposal] = useState<CreationPreview>()
  const edited = useRef(new Set<string>())
  const [issues, setIssues] = useState<Issue[]>([])
  const [error, setError] = useState<{ message: string; status?: number }>()
  const [stage, setStage] = useState('')
  const [confirmation, setConfirmation] = useState<Values>()
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState<Generation | undefined>(initialResult)
  const operation = useRef<GenerationRequest | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const proposedFields = new Set(
    fields
      .filter(
        ({ key }) =>
          proposal?.origins?.[key] === 'AI' &&
          Object.hasOwn(proposal.values || {}, key) &&
          JSON.stringify(proposal.values?.[key]) === JSON.stringify(values[key])
      )
      .map(({ key }) => key)
  )
  const sources = Array.isArray(proposal?.sources)
    ? proposal.sources.filter(
        (source) => !source?.fieldKey || proposedFields.has(source.fieldKey)
      )
    : []
  const questions = Array.isArray(proposal?.questions)
    ? proposal.questions.filter(({ path }) =>
        issues.some(
          (issue) => JSON.stringify(issue.path) === JSON.stringify(path)
        )
      )
    : []

  async function run(
    label: string,
    action: (signal: AbortSignal) => Promise<void>
  ) {
    if (abort.current) return
    const controller = new AbortController()
    abort.current = controller
    setError(undefined)
    setStage(label)
    try {
      await action(controller.signal)
    } catch (issue) {
      if (!controller.signal.aborted) {
        const status = errorStatus(issue)
        if (
          issue instanceof WorkspaceError &&
          issue.code === 'PREVIEW_EXPIRED'
        ) {
          setProposal(undefined)
          setConfirmation(undefined)
          setSubmitted(false)
          operation.current = null
          setError({
            message:
              'Предпросмотр устарел. Запросите новые предложения или проверьте текущие значения вручную.',
          })
          return
        }
        const fieldIssues =
          issue instanceof WorkspaceError && status === 400 ? issue.issues : []
        if (status === 400) {
          setIssues(fieldIssues)
          setConfirmation(undefined)
          setSubmitted(false)
          operation.current = null
        }
        setError({
          status,
          message:
            status === 409
              ? 'Версия шаблона или состояние запроса изменились. Загрузите актуальную схему перед новым подтверждением.'
              : errorText(issue),
        })
      }
    } finally {
      abort.current = null
      if (!controller.signal.aborted) setStage('')
    }
  }

  function publish(state: Generation) {
    rememberGeneration(state.generationId)
    setResult(state)
    onResult?.(state)
  }

  async function track(state: Generation, signal: AbortSignal) {
    if (!generationPending(state)) return
    setStage('Ожидаем PDF и DOCX…')
    const next = await poll(
      () => workspace.generation(state.generationId, signal),
      generationPending,
      signal
    )
    publish(next)
  }

  function suggestValues() {
    const text = goal.trim()
    if (!text || abort.current || confirmation) return
    const entered = Object.fromEntries(
      Object.entries(values).filter(([key]) => edited.current.has(key))
    )
    void run('Подбираем значения по цели документа…', async (signal) => {
      const current = prepareTemplateValues(fields, entered).values
      const reply = await workspace.preview(manifest, current, signal, text)
      signal.throwIfAborted()
      if (
        reply.templateVersionId &&
        reply.templateVersionId !== manifest.templateVersionId
      )
        throw new WorkspaceError(409, 'Версия шаблона изменилась.')
      if (
        reply.type !== 'ready_for_confirmation' &&
        reply.type !== 'clarification'
      )
        throw new Error(
          'Не удалось подобрать значения. Поля можно заполнить вручную.'
        )
      const suggested = prepareTemplateValues(fields, reply.values || {}).values
      const next = { ...defaults(fields), ...suggested, ...entered }
      for (const key of edited.current) {
        if (!Object.hasOwn(entered, key)) delete next[key]
      }
      setValues(next)
      setProposal({ ...reply, values: suggested })
      setIssues(reply.validation?.issues || [])
    })
  }

  const suggestFromChat = useEffectEvent(suggestValues)
  useEffect(() => {
    if (!initialGoal?.trim() || initialResult) return
    const timer = setTimeout(() => suggestFromChat(), 0)
    return () => clearTimeout(timer)
  }, [initialGoal, initialResult])

  function preview(event: FormEvent) {
    event.preventDefault()
    if (abort.current || confirmation) return
    const checked = prepareTemplateValues(fields, values)
    setIssues(checked.issues)
    setError(undefined)
    if (checked.issues.length) return
    void run('Проверяем данные шаблона…', async (signal) => {
      const reply = await workspace.preview(manifest, checked.values, signal)
      signal.throwIfAborted()
      if (reply.type !== 'ready_for_confirmation') {
        setIssues(reply.validation?.issues || [])
        setError({
          message: reply.validation?.message || 'Проверьте значения полей.',
        })
        return
      }
      if (reply.templateVersionId !== manifest.templateVersionId) {
        throw new WorkspaceError(409, 'Версия шаблона изменилась.')
      }
      setConfirmation(checked.values)
    })
  }

  function generate() {
    if (abort.current) return
    if (!operation.current && confirmation) {
      operation.current = {
        requestKey: crypto.randomUUID(),
        templateVersionId: manifest.templateVersionId,
        values: confirmation,
        ...(proposal && {
          reviewed: true as const,
          ...(proposal.previewToken && { previewToken: proposal.previewToken }),
        }),
      }
    }
    const input = operation.current
    if (!input) return
    setSubmitted(true)
    void run('Отправляем запрос на генерацию…', async (signal) => {
      const next = await workspace.generate(manifest.templateId, input, signal)
      signal.throwIfAborted()
      publish(next)
      await track(next, signal)
    })
  }

  function resume() {
    if (!result) return
    if (result.status === 'FAILED' && result.retryable) generate()
    else
      void run('Проверяем статус генерации…', (signal) => track(result, signal))
  }

  return (
    <div className={styles.panel}>
      <h3>{manifest.title}</h3>
      <p className={styles.muted}>
        Утверждённый шаблон · Версия {manifest.revision}
      </p>
      {manifest.description && <p>{manifest.description}</p>}
      {!result && (
        <form className={styles.form} noValidate onSubmit={preview}>
          {!confirmation && (
            <div className={styles.field}>
              <label className={styles.field}>
                Цель документа
                <textarea
                  rows={2}
                  maxLength={2500}
                  value={goal}
                  onChange={(event) => setGoal(event.target.value)}
                  disabled={!!stage}
                  placeholder="Например, выделить средства на ремонт учреждений"
                />
              </label>
              <button
                type="button"
                disabled={!!stage || !goal.trim()}
                onClick={suggestValues}
              >
                Предложить значения
              </button>
            </div>
          )}
          {!confirmation && questions.length > 0 && (
            <div className={styles.panel}>
              <p>Уточните данные в полях формы.</p>
              <ul>
                {questions.map(({ path, question }) => (
                  <li key={JSON.stringify(path)}>{question}</li>
                ))}
              </ul>
            </div>
          )}
          <ArchiveSources
            sources={sources}
            labels={Object.fromEntries(
              fields.map(({ key, label }) => [key, label || key])
            )}
          />
          {fields.map((field) => {
            const Input = field.type === 'GROUP' ? Group : Scalar
            return (
              <Input
                key={field.key}
                field={field}
                value={values[field.key]}
                disabled={!!stage || !!confirmation}
                path={[field.key]}
                issues={issues}
                suggested={proposedFields.has(field.key)}
                onChange={(value) => {
                  edited.current.add(field.key)
                  setValues((current) => update(current, field.key, value))
                  setIssues((current) =>
                    current.filter((issue) => issue.path[0] !== field.key)
                  )
                }}
              />
            )
          })}
          {!confirmation && (
            <button type="submit" className={styles.primary} disabled={!!stage}>
              Проверить поля
            </button>
          )}
          {confirmation && !result && (
            <div className={styles.fileActions}>
              {!submitted && (
                <button
                  type="button"
                  disabled={!!stage}
                  onClick={() => setConfirmation(undefined)}
                >
                  Изменить данные
                </button>
              )}
              <button
                type="button"
                className={styles.primary}
                disabled={!!stage || error?.status === 409}
                onClick={generate}
              >
                {submitted
                  ? 'Повторить отправку'
                  : 'Подтвердить и сформировать документ'}
              </button>
            </div>
          )}
        </form>
      )}
      {onCancel &&
        !stage &&
        (!submitted ||
          (result && !generationPending(result) && !result.document)) && (
          <button type="button" onClick={onCancel}>
            Выбрать другой шаблон
          </button>
        )}
      {stage && <Loading>{stage}</Loading>}
      {error && <PanelError message={error.message} status={error.status} />}
      {error?.status === 409 && (
        <button type="button" onClick={onReload}>
          Загрузить актуальный шаблон
        </button>
      )}
      {result && !stage && (
        <GenerationResult
          result={result}
          resume={result.retryable && !submitted ? undefined : resume}
        />
      )}
    </div>
  )
}

export function GenerationResult({
  result,
  resume,
  standalone,
}: {
  result: Generation
  resume?: () => void
  standalone?: boolean
}) {
  if (result.document)
    return (
      <div className={styles.result}>
        <p>Документ готов · Версия {result.document.revision}</p>
        <FileActions files={result.document.files} />
        <button
          type="button"
          onClick={() =>
            window.history.pushState(
              null,
              '',
              '/?document=' +
                encodeURIComponent(result.document!.id) +
                '&version=' +
                encodeURIComponent(result.document!.versionId)
            )
          }
        >
          Открыть документ
        </button>
      </div>
    )
  if (!generationPending(result))
    return (
      <PanelError
        message={generationError(result)}
        retry={result.retryable ? resume : undefined}
      />
    )
  return (
    <div className={styles.result}>
      <p>
        {result.status === 'PROCESSING'
          ? 'Сервер формирует документ.'
          : 'Документ ожидает обработки.'}
      </p>
      {!standalone && (
        <a
          href={'/?generation=' + encodeURIComponent(result.generationId)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Открыть статус в отдельной вкладке
        </a>
      )}
      {resume && (
        <button type="button" onClick={resume}>
          Проверить статус
        </button>
      )}
    </div>
  )
}

function PDFPreview({ url }: { url: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef<AbortController | null>(null)
  const objectURL = useRef<string | null>(null)
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; status?: number }>()

  useEffect(
    () => () => {
      active.current?.abort()
      if (objectURL.current) URL.revokeObjectURL(objectURL.current)
    },
    []
  )

  async function open() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError(undefined)
    try {
      const file = await fetchPDF(url, controller.signal)
      controller.signal.throwIfAborted()
      objectURL.current = URL.createObjectURL(file)
      setSource(objectURL.current)
      dialog.current?.showModal()
    } catch (issue) {
      if (!controller.signal.aborted)
        setError({ message: errorText(issue), status: errorStatus(issue) })
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={() => void open()}>
        {busy ? 'Загружаем PDF…' : 'Открыть PDF'}
      </button>
      {error && <PanelError message={error.message} status={error.status} />}
      <dialog
        className={styles.pdfPreview}
        ref={dialog}
        aria-label="Предпросмотр PDF"
        onClose={() => {
          if (objectURL.current) URL.revokeObjectURL(objectURL.current)
          objectURL.current = null
          setSource('')
        }}
      >
        <div>
          <button type="button" onClick={() => dialog.current?.close()}>
            Закрыть
          </button>
          {source && <iframe src={source} title="Документ PDF" />}
        </div>
      </dialog>
    </>
  )
}

export function FileActions({ files }: { files?: Files }) {
  const pdf = fileURL(files?.pdf, 'pdf')
  const docx = fileURL(files?.docx, 'docx')
  return (
    <div className={styles.fileActions}>
      {pdf && <PDFPreview key={pdf} url={pdf} />}
      {pdf && <a href={pdf}>Скачать PDF</a>}
      {docx && <a href={docx}>Скачать DOCX</a>}
    </div>
  )
}

const display = (value: unknown) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : typeof value === 'boolean'
        ? value
          ? 'Да'
          : 'Нет'
        : String(value)

export function Diff({ changes }: { changes: Change[] }) {
  return (
    <div className={styles.diff}>
      {changes.map((change, index) => (
        <div key={index}>
          <strong>{change.key}</strong>
          <del>{display(change.before)}</del>
          <ins>{display(change.after)}</ins>
          {change.reason && <small>{change.reason}</small>}
        </div>
      ))}
    </div>
  )
}
