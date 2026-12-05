'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  departmentAnalysis,
  type AnalysisUnit,
  type ArchiveOriginal,
  type ArchivePage,
  type JobSource,
  type KnowledgeItem,
} from '@/services/department-analysis.service'
import { Loading, PanelError, useResource } from '../Dashboard/WorkspacePanels'
import { unitLabel, Warnings } from './department-analysis-ui'
import styles from './DepartmentAnalysis.module.scss'

export function KnowledgeMetadata({ item }: { item: Partial<KnowledgeItem> }) {
  const details = [
    item.number && '№ ' + item.number,
    item.date,
    item.issuer,
  ].filter(Boolean)
  return details.length ? <small>{details.join(' · ')}</small> : null
}

function ArchivePages({
  pages,
  initialPage,
}: {
  pages: ArchivePage[]
  initialPage?: number | null
}) {
  const [selected, setSelected] = useState(initialPage)
  const page = pages.find((item) => item.page === selected) || pages[0]
  if (!page) return <p>Извлечённые страницы недоступны.</p>
  return (
    <>
      {pages.length > 1 && (
        <label>
          Страница оригинала
          <select
            value={page.page}
            onChange={(event) => setSelected(Number(event.target.value))}
          >
            {pages.map(({ page }) => (
              <option key={page} value={page}>
                Страница {page}
              </option>
            ))}
          </select>
        </label>
      )}
      <blockquote className={styles.longText}>{page.text}</blockquote>
    </>
  )
}

export function DepartmentOriginal({
  id,
  source,
  unit,
  onClose,
}: {
  id: string
  source: JobSource
  unit?: Pick<AnalysisUnit, 'page' | 'number'> & { text: string }
  onClose: () => void
}) {
  const section = useRef<HTMLElement>(null)
  useEffect(() => section.current?.focus(), [unit?.page, unit?.text])
  const sourceType = source.type
  const filename = source.type === 'file' ? source.name : ''
  const load = useCallback(
    async (signal: AbortSignal) => {
      const response = await departmentAnalysis.original(id, signal)
      if (sourceType === 'archive')
        return {
          type: 'archive' as const,
          original: (await response.json()) as ArchiveOriginal,
        }
      let blob = await response.blob()
      if (
        /\.pdf$/i.test(filename) &&
        blob.type !== 'application/pdf' &&
        (await blob.slice(0, 5).text()) === '%PDF-'
      )
        blob = blob.slice(0, blob.size, 'application/pdf')
      signal.throwIfAborted()
      const url = URL.createObjectURL(blob)
      signal.addEventListener('abort', () => URL.revokeObjectURL(url), {
        once: true,
      })
      return {
        type: 'file' as const,
        url,
        pdf: blob.type === 'application/pdf',
      }
    },
    [id, sourceType, filename]
  )
  const resource = useResource(load, id)
  return (
    <section
      ref={section}
      tabIndex={-1}
      className={styles.panel}
      aria-label="Исходный документ"
    >
      <div className={styles.row}>
        <h2>Исходный документ</h2>
        <button type="button" onClick={onClose}>
          Закрыть оригинал
        </button>
      </div>
      {unit && (
        <>
          {unitLabel(unit) && <small>{unitLabel(unit)}</small>}
          <blockquote>{unit.text}</blockquote>
        </>
      )}
      {resource.error && (
        <PanelError
          message={resource.error}
          status={resource.status}
          retry={resource.reload}
        />
      )}
      {!resource.data && !resource.error && (
        <Loading>Открываем оригинал…</Loading>
      )}
      {resource.data?.type === 'archive' && (
        <>
          <Warnings warnings={resource.data.original.warnings} compact />
          <ArchivePages
            key={unit?.page ?? 'first'}
            pages={resource.data.original.pages}
            initialPage={unit?.page}
          />
        </>
      )}
      {resource.data?.type === 'file' && source.type === 'file' && (
        <>
          <a
            className={styles.linkButton}
            href={resource.data.url}
            download={source.name}
          >
            Скачать {source.name}
          </a>
          {resource.data.pdf && (
            <iframe
              className={styles.viewer}
              title="PDF оригинала"
              src={resource.data.url + (unit?.page ? '#page=' + unit.page : '')}
            />
          )}
        </>
      )}
    </section>
  )
}

export function RelatedKnowledge({
  id,
  title,
  onClose,
}: {
  id: string
  title: string
  onClose: () => void
}) {
  const [page, setPage] = useState(1)
  const load = useCallback(
    (signal: AbortSignal) =>
      departmentAnalysis.knowledgeDocument(id, page, signal),
    [id, page]
  )
  const resource = useResource(load, id + '/' + page)
  const data = resource.data
  const pages =
    data?.pages ??
    (typeof data?.page === 'object' && data.page
      ? [data.page]
      : data?.text
        ? [{ page, text: data.text }]
        : [])
  const next =
    data?.nextPage ??
    (data?.totalPages && page < data.totalPages ? page + 1 : undefined)
  return (
    <div className={styles.entry}>
      <div className={styles.row}>
        <h3>{data?.document?.title || data?.title || title}</h3>
        <button type="button" onClick={onClose}>
          Закрыть документ
        </button>
      </div>
      {resource.error && (
        <PanelError
          message={resource.error}
          status={resource.status}
          retry={resource.reload}
        />
      )}
      {!resource.data && !resource.error && (
        <Loading>Загружаем архивный документ…</Loading>
      )}
      {data && (
        <>
          <KnowledgeMetadata item={data.document || data} />
          <Warnings warnings={data.warnings || []} compact />
          <ArchivePages key={page} pages={pages} initialPage={page} />
          {(page > 1 || next) && (
            <div className={styles.row}>
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Предыдущая страница
              </button>
              <button
                type="button"
                disabled={!next}
                onClick={() => next && setPage(next)}
              >
                Следующая страница
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
