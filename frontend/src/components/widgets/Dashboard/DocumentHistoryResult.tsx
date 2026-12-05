'use client'

import { useCallback, useState } from 'react'
import {
  archivePath,
  documentHistory,
  type HistoryEdge,
  type HistoryNode,
  type HistoryPassage,
  type HistoryResult,
  type HistorySource,
} from '@/services/document-history.service'
import {
  archiveDate,
  archiveTitle,
  archiveValidity,
} from './DocumentHistoryCatalog'
import DocumentHistoryGraph from './DocumentHistoryGraph'
import { Loading, PanelError, useResource } from './WorkspacePanels'
import styles from './DocumentHistory.module.scss'

type Selection = HistoryPassage & { node?: HistoryNode; edge?: HistoryEdge }
type ArchiveReference = Pick<
  HistoryNode,
  'documentId' | 'originalUrl' | 'pageUrl'
> & {
  sectionId?: string | null
}

function ExtractedPage({
  path,
  sectionId,
}: {
  path: string
  sectionId?: string | null
}) {
  const load = useCallback(
    (signal: AbortSignal) => documentHistory.page(path, signal),
    [path]
  )
  const { data, error, status, reload } = useResource(load, path)
  if (error)
    return (
      <PanelError
        message={error}
        status={status}
        retry={status === 401 ? undefined : reload}
      />
    )
  if (!data) return <Loading>Загружаем извлечённый текст…</Loading>

  const { page } = data
  const section = (data.sections ?? page.sections)?.find(
    ({ page, offset }) => `${page}:${offset}` === sectionId
  )
  const offset = section?.offset ?? 0
  const end = section?.endOffset ?? 0
  return (
    <figure className={styles.extractedPage}>
      <figcaption>
        Страница {page.page}
        {section?.label ? ' · ' + section.label : ''}
      </figcaption>
      <blockquote>
        {section && offset >= 0 && end > offset && end <= page.text.length ? (
          <>
            {page.text.slice(0, offset)}
            <mark>{page.text.slice(offset, end)}</mark>
            {page.text.slice(end)}
          </>
        ) : (
          page.text
        )}
      </blockquote>
    </figure>
  )
}

function ArchiveLinks({ reference }: { reference: ArchiveReference }) {
  const [open, setOpen] = useState(false)
  if (!reference.documentId) return null
  const original = archivePath(
    reference.originalUrl,
    reference.documentId,
    true
  )
  const page = archivePath(reference.pageUrl, reference.documentId)
  return (
    <>
      <div className={styles.row}>
        {original && (
          <a
            className={styles.button}
            href={'/api/workspace' + original}
            download
          >
            Открыть оригинал
          </a>
        )}
        {page && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Закрыть извлечённый текст' : 'Открыть извлечённый текст'}
          </button>
        )}
      </div>
      {open && page && (
        <ExtractedPage path={page} sectionId={reference.sectionId} />
      )}
    </>
  )
}

function NodeDetails({ node }: { node: HistoryNode }) {
  const fields = [
    ['Вид акта', node.kind],
    ['Номер', node.number],
    ['Орган', node.issuer],
    ['Дата акта', node.issuedOn && archiveDate(node.issuedOn)],
    [
      'Дата вступления в силу',
      node.effectiveOn && archiveDate(node.effectiveOn),
    ],
    [
      'Актуальность',
      node.type === 'document' && archiveValidity(node.validity),
    ],
    ['На дату', node.asOf && archiveDate(node.asOf)],
    ['Редакция', node.versionId],
    ['SHA-256', !node.versionId && node.sha256],
  ] as const
  return (
    <>
      <dl className={styles.metadata}>
        {fields.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            )
        )}
      </dl>
      {node.type === 'unresolved' && (
        <p>
          {node.unresolvedReason === 'AMBIGUOUS'
            ? 'Найдено несколько возможных актов.'
            : 'Ссылка не сопоставлена с актом в индексе.'}
        </p>
      )}
      <ArchiveLinks reference={node} />
    </>
  )
}

function Evidence({
  selection,
  sources,
  sourceId,
  chooseSource,
}: {
  selection?: Selection
  sources: HistorySource[]
  sourceId?: string
  chooseSource: (id: string) => void
}) {
  const visible = selection
    ? sources.filter(({ id }) => selection.sourceIds.includes(id))
    : sources
  const source = visible.find(({ id }) => id === sourceId) ?? visible[0]
  const edge = selection?.edge
  return (
    <section
      className={styles.panel}
      id="history-evidence"
      aria-label="Доказательства"
    >
      <h2>Доказательства</h2>
      {selection?.node && (
        <>
          <h3>{archiveTitle(selection.node)}</h3>
          <NodeDetails key={selection.node.id} node={selection.node} />
        </>
      )}
      {edge && (
        <>
          <h3>{edge.label}</h3>
          <p>
            {edge.confirmed
              ? 'Подтверждённая связь'
              : 'Связь требует подтверждения'}
            {edge.effectiveOn
              ? ' · Вступление в силу ' + archiveDate(edge.effectiveOn)
              : ''}
          </p>
          <p>{edge.explanation}</p>
          {(edge.change?.provision || edge.provisionHint) && (
            <p>Пункт {edge.change?.provision || edge.provisionHint}</p>
          )}
          {edge.change?.before && edge.change.after && (
            <dl className={styles.change}>
              <div>
                <dt>Было</dt>
                <dd>{edge.change.before}</dd>
              </div>
              <div>
                <dt>Стало</dt>
                <dd>{edge.change.after}</dd>
              </div>
            </dl>
          )}
        </>
      )}
      {visible.length > 1 && (
        <label>
          Выбрать источник
          <select
            value={source?.id ?? ''}
            onChange={(event) => chooseSource(event.target.value)}
          >
            {visible.map((item, index) => (
              <option key={item.id} value={item.id}>
                {index + 1}. {archiveTitle(item)}
                {item.page ? ' · Страница ' + item.page : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {source ? (
        <article className={styles.source} key={source.id}>
          <h3>{archiveTitle(source)}</h3>
          <p>
            {[
              source.number && '№ ' + source.number,
              source.issuedOn && archiveDate(source.issuedOn),
              source.page && 'Страница ' + source.page,
              source.sectionNumber && 'Пункт ' + source.sectionNumber,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {source.versionId && <small>Редакция {source.versionId}</small>}
          <blockquote>{source.quote}</blockquote>
          <ArchiveLinks reference={source} />
        </article>
      ) : (
        <p>Для выбранного элемента цитаты недоступны.</p>
      )}
    </section>
  )
}

export default function DocumentHistoryResult({
  result,
  analyzedAt,
}: {
  result: HistoryResult
  analyzedAt: string | null
}) {
  const [selection, setSelection] = useState<Selection>()
  const [sourceId, setSource] = useState<string>()
  const { coverage } = result
  const unknown = result.explanation.find(({ id }) => id === 'unknown')
  const warnings = [
    ...(result.explanationMode === 'sources'
      ? [
          'Объяснение составлено по подтверждённым источникам. ИИ был недоступен.',
        ]
      : []),
    ...(coverage.isTruncated
      ? ['В граф вошла ограниченная выборка связанных документов.']
      : []),
    ...(coverage.partiallyExtractedDocuments
      ? [
          'Документов с частично извлечённым текстом: ' +
            coverage.partiallyExtractedDocuments,
        ]
      : []),
    ...result.warnings,
  ]

  function choose(value: Selection, id = value.sourceIds[0]) {
    setSelection(value)
    setSource(id)
  }

  function passage(value: HistoryPassage) {
    return (
      <div className={styles.passage}>
        <button
          type="button"
          className={styles.passageText}
          aria-pressed={selection?.text === value.text}
          onClick={() => choose(value)}
        >
          {value.text}
        </button>
        <div className={styles.row}>
          {value.sourceIds.map((id) => {
            const index = result.sources.findIndex((source) => source.id === id)
            return index < 0 ? null : (
              <button type="button" key={id} onClick={() => choose(value, id)}>
                Источник {index + 1}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const stats = [
    ['Документы', coverage.documentsAnalyzed],
    ['Нормативные связи', coverage.confirmedRelations],
    ['Неразрешённые ссылки', coverage.unresolvedReferences],
  ] as const
  const selectedNodes = [
    ...(selection?.nodeIds ?? []),
    ...result.graph.nodes
      .filter(({ sourceIds }) => sourceId && sourceIds.includes(sourceId))
      .map(({ id }) => id),
  ]
  const selectedEdges = [
    ...(selection?.edgeIds ?? []),
    ...result.graph.edges
      .filter(({ sourceIds }) => sourceId && sourceIds.includes(sourceId))
      .map(({ id }) => id),
  ]

  return (
    <>
      <section className={styles.panel}>
        <h2>{archiveTitle(result.root)}</h2>
        {analyzedAt && <p>Анализ завершён {archiveDate(analyzedAt)}</p>}
        <NodeDetails node={result.root} />
      </section>
      <dl className={styles.stats}>
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <section className={styles.panel}>
        <h2>Объяснение простым языком</h2>
        {result.summary &&
          passage({
            text: result.summary,
            sourceIds: result.summarySourceIds,
            nodeIds: [],
            edgeIds: [],
          })}
        {result.explanation
          .filter(({ id, passages }) => id !== 'unknown' && passages.length)
          .map((block) => (
            <section key={block.id}>
              <h3>{block.title}</h3>
              {block.passages.map((line, index) => (
                <div key={index}>{passage(line)}</div>
              ))}
            </section>
          ))}
        {(!!unknown?.passages.length || !!warnings.length) && (
          <section>
            <h3>Что осталось неизвестным</h3>
            {unknown?.passages.map((line, index) => (
              <div key={index}>{passage(line)}</div>
            ))}
            {!!warnings.length && (
              <ul className={styles.warnings}>
                {warnings.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            )}
          </section>
        )}
      </section>
      <div className={styles.resultGrid}>
        <DocumentHistoryGraph
          result={result}
          selectedNodes={selectedNodes}
          selectedEdges={selectedEdges}
          onNode={(node) =>
            choose({
              node,
              text: '',
              sourceIds: node.sourceIds,
              nodeIds: [node.id],
              edgeIds: result.graph.edges
                .filter(({ from, to }) => from === node.id || to === node.id)
                .map(({ id }) => id),
            })
          }
          onEdge={(edge) =>
            choose({
              edge,
              text: '',
              sourceIds: [
                ...new Set([
                  ...edge.sourceIds,
                  ...(edge.change?.sourceIds ?? []),
                ]),
              ],
              nodeIds: [edge.from, edge.to],
              edgeIds: [edge.id],
            })
          }
        />
        <Evidence
          selection={selection}
          sources={result.sources}
          sourceId={sourceId}
          chooseSource={setSource}
        />
      </div>
    </>
  )
}
