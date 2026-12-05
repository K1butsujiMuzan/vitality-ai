'use client'

import { useCallback, useRef, useState } from 'react'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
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

export function ExtractedPage({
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
            <AppIcon name="document" />
            Открыть оригинал
          </a>
        )}
        {page && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <AppIcon name="document" />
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
  edgeLabel,
}: {
  selection?: Selection
  sources: HistorySource[]
  sourceId?: string
  chooseSource: (id: string) => void
  edgeLabel: string
}) {
  const visible = selection
    ? sources.filter(({ id }) => selection.sourceIds.includes(id))
    : sources
  const source = visible.find(({ id }) => id === sourceId) ?? visible[0]
  const edge = selection?.edge
  return (
    <section
      className={styles.evidence}
      id="history-evidence"
      aria-label="Доказательства"
    >
      {!selection && (
        <p>
          Выберите стрелку в графе или источник в объяснении, чтобы открыть
          доказательство.
        </p>
      )}
      {selection?.node && (
        <>
          <h3>{archiveTitle(selection.node)}</h3>
          <NodeDetails key={selection.node.id} node={selection.node} />
        </>
      )}
      {edge && (
        <>
          <h3>
            <AppIcon name="history" /> {edgeLabel || edge.label}
          </h3>
          <p>
            <span className={styles.badge}>{edge.label || edge.kind}</span>{' '}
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
          <h3>Оригинальная цитата</h3>
          <blockquote>{source.quote}</blockquote>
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
          <small>{archiveTitle(source)}</small>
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
  const [detail, setDetail] = useState<'explanation' | 'evidence'>(
    'explanation'
  )
  const details = useRef<HTMLElement>(null)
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
    setDetail('evidence')
    if (
      details.current &&
      details.current.getBoundingClientRect().top > window.innerHeight
    )
      details.current.scrollIntoView({ block: 'nearest' })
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
        <div className={styles.sourceLinks}>
          {value.sourceIds.map((id) => {
            const index = result.sources.findIndex((source) => source.id === id)
            return index < 0 ? null : (
              <button type="button" key={id} onClick={() => choose(value, id)}>
                <AppIcon name="document" />
                Источник [{index + 1}]
                {result.sources[index].number
                  ? ' · № ' + result.sources[index].number
                  : ''}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const stats = [
    ['Документов', coverage.documentsAnalyzed],
    ['Подтверждённые связи', coverage.confirmedRelations],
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
  const { root } = result
  const rootMetadata = [
    root.kind,
    root.number && '№ ' + root.number,
    root.issuedOn && 'от ' + archiveDate(root.issuedOn),
  ]
    .filter(Boolean)
    .join(' ')
  const relatedNodes = new Map(
    result.graph.nodes.map((node) => [node.id, node])
  )
  function nodeLabel(id: string) {
    const node = relatedNodes.get(id)
    return node && (node.number ? '№ ' + node.number : archiveTitle(node))
  }
  const edgeLabel = selection?.edge
    ? [nodeLabel(selection.edge.from), nodeLabel(selection.edge.to)]
        .filter(Boolean)
        .join(' → ')
    : ''

  return (
    <>
      <section className={styles.overview} aria-label="Исходный документ">
        <div className={styles.headline}>
          <span className={styles.headingIcon}>
            <AppIcon name="document" />
          </span>
          <div className={styles.rootHeading}>
            <h2>{archiveTitle(root)}</h2>
            {rootMetadata && <p>{rootMetadata}</p>}
            <div className={styles.statusLine}>
              <span
                className={styles.complete}
                title={analyzedAt ? archiveDate(analyzedAt) : undefined}
              >
                <AppIcon name="check" /> Анализ завершён
              </span>
              <span
                className={
                  root.validity === 'UNKNOWN' ? styles.caution : undefined
                }
              >
                {archiveValidity(root.validity)}
              </span>
            </div>
          </div>
        </div>
        <dl className={styles.stats}>
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <ArchiveLinks reference={root} />
      </section>
      {result.summary && (
        <section className={styles.summary} aria-label="Краткий вывод">
          <AppIcon name="sparkle" />
          <h2>
            {result.explanationMode === 'ai'
              ? 'Краткий вывод AI'
              : 'Краткий вывод по источникам'}
          </h2>
          {passage({
            text: result.summary,
            sourceIds: result.summarySourceIds,
            nodeIds: [],
            edgeIds: [],
          })}
        </section>
      )}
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
        <section className={styles.detailPanel} ref={details}>
          <div
            className={styles.detailTabs}
            role="group"
            aria-label="Описание результата"
          >
            <button
              type="button"
              aria-pressed={detail === 'explanation'}
              onClick={() => setDetail('explanation')}
            >
              {result.explanationMode === 'ai'
                ? 'Объяснение AI'
                : 'По источникам'}
            </button>
            <button
              type="button"
              aria-pressed={detail === 'evidence'}
              onClick={() => setDetail('evidence')}
            >
              Доказательство
            </button>
          </div>
          {detail === 'explanation' ? (
            <section className={styles.explanation}>
              <h2>История решения простым языком</h2>
              {result.explanationMode === 'sources' && (
                <p>
                  AI-объяснение не сформировалось. Доступны граф и
                  подтверждённые цитаты.
                </p>
              )}
              {result.explanation
                .filter(
                  ({ id, passages }) => id !== 'unknown' && passages.length
                )
                .map((block) => (
                  <section key={block.id}>
                    <h3>{block.title}</h3>
                    {block.passages.map((line, index) => (
                      <div key={index}>{passage(line)}</div>
                    ))}
                  </section>
                ))}
              {result.explanationMode === 'sources' &&
                result.sources.length > 0 && (
                  <div className={styles.sourceLinks}>
                    {result.sources.map((source, index) => (
                      <button
                        key={source.id}
                        type="button"
                        onClick={() =>
                          choose(
                            {
                              text: '',
                              sourceIds: result.sources.map(({ id }) => id),
                              nodeIds: [],
                              edgeIds: [],
                            },
                            source.id
                          )
                        }
                      >
                        <AppIcon name="document" /> Источник [{index + 1}]
                        {source.number ? ' · № ' + source.number : ''}
                      </button>
                    ))}
                  </div>
                )}
            </section>
          ) : (
            <Evidence
              selection={selection}
              sources={result.sources}
              sourceId={sourceId}
              chooseSource={setSource}
              edgeLabel={edgeLabel}
            />
          )}
          {(!!unknown?.passages.length ||
            !!warnings.length ||
            coverage.unresolvedReferences > 0) && (
            <section className={styles.unknown}>
              <h3>Что осталось неизвестным</h3>
              {coverage.unresolvedReferences > 0 && (
                <p>
                  Неразрешённые ссылки в результате —{' '}
                  {coverage.unresolvedReferences}.
                </p>
              )}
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
      </div>
    </>
  )
}
