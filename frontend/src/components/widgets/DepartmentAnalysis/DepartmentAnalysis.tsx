'use client'

import { useCallback, useState } from 'react'
import {
  departmentAnalysis,
  isDepartmentJobId,
  type KnowledgeItem,
  type JobSource,
  type AnalysisResult,
} from '@/services/department-analysis.service'
import { Loading, PanelError, useResource } from '../Dashboard/WorkspacePanels'
import {
  departmentAnalysisHref,
  DepartmentFileInput,
  JobStatus,
  useDepartmentAction,
  useDepartmentJob,
} from './department-analysis-ui'
import { KnowledgeMetadata } from './DepartmentOriginal'
import DepartmentResults from './DepartmentResults'
import styles from './DepartmentAnalysis.module.scss'

function KnowledgeSearch({
  locked,
  choose,
}: {
  locked: boolean
  choose: (item: KnowledgeItem) => void
}) {
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [extra, setExtra] = useState<{
    items: KnowledgeItem[]
    nextOffset: number | null
  }>()
  const more = useDepartmentAction()
  const load = useCallback(
    (signal: AbortSignal) => departmentAnalysis.knowledge(search, 0, signal),
    [search]
  )
  const catalog = useResource(load, search)
  const entries = [...(catalog.data?.items || []), ...(extra?.items || [])]
  const next = extra ? extra.nextOffset : catalog.data?.nextOffset
  return (
    <div className={styles.stack}>
      <form
        className={styles.row}
        onSubmit={(event) => {
          event.preventDefault()
          if (more.busy) return
          setExtra(undefined)
          more.clearProblem()
          if (search === query.trim()) catalog.reload()
          else setSearch(query.trim())
        }}
      >
        <label>
          Поиск по названию или содержанию
          <input
            type="search"
            value={query}
            maxLength={250}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button type="submit" disabled={more.busy}>
          Найти
        </button>
      </form>
      {catalog.error && (
        <PanelError
          message={catalog.error}
          status={catalog.status}
          retry={catalog.status === 401 ? undefined : catalog.reload}
        />
      )}
      {!catalog.data && !catalog.error && (
        <Loading>Загружаем базу знаний…</Loading>
      )}
      {catalog.data && !entries.length && <p>Документы не найдены.</p>}
      {entries.map((item) => (
        <article className={styles.entry} key={item.id}>
          <strong>{item.title}</strong>
          <KnowledgeMetadata item={item} />
          <button type="button" disabled={locked} onClick={() => choose(item)}>
            Анализировать
          </button>
        </article>
      ))}
      {more.problem && (
        <PanelError
          message={more.problem.message}
          status={more.problem.status}
        />
      )}
      {typeof next === 'number' && (
        <button
          type="button"
          disabled={more.busy}
          onClick={() => {
            void more.run(async (signal) => {
              const page = await departmentAnalysis.knowledge(
                search,
                next,
                signal
              )
              signal.throwIfAborted()
              setExtra((previous) => ({
                items: [...(previous?.items || []), ...page.items],
                nextOffset: page.nextOffset,
              }))
            })
          }}
        >
          {more.busy ? 'Загружаем…' : 'Показать ещё документы'}
        </button>
      )}
    </div>
  )
}

function StartAnalysis({
  openJob,
  initialSource,
}: {
  openJob: (id: string) => void
  initialSource: 'file' | 'archive'
}) {
  const [file, setFile] = useState<File>()
  const [source, setSource] = useState<'file' | 'archive'>(initialSource)
  const [startedFrom, setStartedFrom] = useState('')
  const profile = useResource(departmentAnalysis.profile, 'department-profile')
  const launch = useDepartmentAction()
  const ready = !!profile.data?.profile?.id && !profile.error

  function start(input: File | { archiveId: string }, label: string) {
    if (!ready) return
    setStartedFrom(label)
    void launch.run(async (signal) => {
      const task = await departmentAnalysis.start(input, signal)
      signal.throwIfAborted()
      if (!isDepartmentJobId(task.id))
        throw new Error('Сервер не вернул идентификатор задачи.')
      setFile(undefined)
      openJob(task.id)
    }, profile.reload)
  }

  return (
    <>
      <section className={styles.panel} aria-label="Готовность профиля">
        <h2>Профиль полномочий</h2>
        {profile.error && (
          <PanelError
            message={profile.error}
            status={profile.status}
            retry={profile.status === 401 ? undefined : profile.reload}
          />
        )}
        {!profile.data && !profile.error && (
          <Loading>Проверяем профиль вашего подразделения…</Loading>
        )}
        {profile.data?.profile === null && (
          <>
            <p>
              Для вашего подразделения ещё не подтверждён профиль полномочий.
            </p>
            <button type="button" onClick={profile.reload}>
              Проверить снова
            </button>
          </>
        )}
        {ready && (
          <p>Профиль вашего подразделения подтверждён. Можно начать анализ.</p>
        )}
      </section>
      <section className={styles.panel} aria-label="Источник для анализа">
        <h2>Выберите нормативный документ</h2>
        <div className={styles.filter}>
          <button
            type="button"
            aria-pressed={source === 'file'}
            disabled={launch.busy}
            onClick={() => {
              launch.clearProblem()
              setSource('file')
            }}
          >
            Загрузить файл
          </button>
          <button
            type="button"
            aria-pressed={source === 'archive'}
            disabled={launch.busy}
            onClick={() => {
              launch.clearProblem()
              setSource('archive')
            }}
          >
            Из базы знаний
          </button>
        </div>
        {source === 'file' ? (
          <form
            className={styles.stack}
            onSubmit={(event) => {
              event.preventDefault()
              if (file) start(file, file.name)
            }}
          >
            <p className={styles.muted}>
              PDF или DOCX до 10 МиБ. Для PDF поддерживается до 250 страниц.
            </p>
            <DepartmentFileInput
              file={file}
              onChange={(value) => {
                setFile(value)
                launch.clearProblem()
              }}
              disabled={launch.busy}
            />
            <button
              className={styles.primary}
              type="submit"
              disabled={!ready || !file || launch.busy}
            >
              Начать анализ
            </button>
          </form>
        ) : (
          <KnowledgeSearch
            locked={!ready || launch.busy}
            choose={(item) => start({ archiveId: item.id }, item.title)}
          />
        )}
        {launch.busy && (
          <Loading>{'Запускаем анализ · ' + startedFrom}</Loading>
        )}
        {launch.problem && (
          <PanelError
            message={launch.problem.message}
            status={launch.problem.status}
          />
        )}
      </section>
    </>
  )
}

function AnalysisTask({ id, onNew }: { id: string; onNew: () => void }) {
  const task = useDepartmentJob(id, 'DEPARTMENT_DOCUMENT_REVIEW')
  const { job } = task
  if (job && job.kind !== 'DEPARTMENT_DOCUMENT_REVIEW')
    return (
      <PanelError message="Эта задача не относится к профильному анализу документа." />
    )
  if (job?.status === 'SUCCESS' && job.result) {
    return (
      <>
        {task.problem && (
          <JobStatus
            job={job}
            problem={task.problem}
            reload={task.reload}
            onRetry={onNew}
          />
        )}
        <AnalysisReview
          key={id}
          job={job}
          result={job.result}
          task={task}
          onNew={onNew}
        />
      </>
    )
  }
  return (
    <>
      <section className={styles.panel}>
        <div className={styles.row}>
          <strong>
            {job?.source.type === 'file'
              ? job.source.name
              : 'Профильный анализ'}
          </strong>
          <button type="button" onClick={onNew}>
            Новый анализ
          </button>
        </div>
        <JobStatus
          job={job}
          problem={task.problem}
          reload={task.reload}
          onRetry={onNew}
        />
      </section>
    </>
  )
}

function AnalysisReview({
  job,
  result,
  task,
  onNew,
}: {
  job: { id: string; source: JobSource }
  result: AnalysisResult
  task: ReturnType<typeof useDepartmentJob>
  onNew: () => void
}) {
  const archiveId = job.source.type === 'archive' ? job.source.id : null
  const load = useCallback(
    (signal: AbortSignal) =>
      archiveId
        ? departmentAnalysis.knowledgeDocument(archiveId, 1, signal)
        : Promise.resolve(null),
    [archiveId]
  )
  const archive = useResource(load, archiveId || '')
  const title =
    job.source.type === 'file'
      ? job.source.name.replace(/\.(pdf|docx)$/i, '')
      : archive.data?.document?.title ||
        archive.data?.title ||
        'Документ из базы знаний'
  const sourceLabel =
    job.source.type === 'archive'
      ? 'База знаний'
      : /\.pdf$/i.test(job.source.name)
        ? 'PDF'
        : 'DOCX'
  return (
    <DepartmentResults
      id={job.id}
      source={job.source}
      result={result}
      title={title}
      sourceLabel={sourceLabel}
      unavailable={!!task.problem}
      onNew={onNew}
      update={task.update}
      reload={task.reload}
    />
  )
}

export default function DepartmentAnalysis({
  id,
  navigate,
  initialSource = 'file',
}: {
  id: string | null
  navigate: (href: string) => void
  initialSource?: 'file' | 'archive'
}) {
  return (
    <section
      className={styles.screen + ' ' + styles.workspace}
      aria-label="Профильный анализ"
    >
      {!id && <h1>Профильный анализ нормативных документов</h1>}
      {id ? (
        isDepartmentJobId(id) ? (
          <AnalysisTask
            key={id}
            id={id}
            onNew={() => navigate(departmentAnalysisHref)}
          />
        ) : (
          <PanelError
            message="Ссылка на задачу недействительна."
            retry={() => navigate(departmentAnalysisHref)}
          />
        )
      ) : (
        <StartAnalysis
          key={initialSource}
          initialSource={initialSource}
          openJob={(id) =>
            navigate(departmentAnalysisHref + '&job=' + encodeURIComponent(id))
          }
        />
      )}
    </section>
  )
}
