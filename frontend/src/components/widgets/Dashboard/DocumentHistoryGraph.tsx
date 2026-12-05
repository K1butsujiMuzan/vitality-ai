'use client'

import { useId, useState } from 'react'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import type {
  HistoryEdge,
  HistoryNode,
  HistoryResult,
} from '@/services/document-history.service'
import { archiveDate, archiveTitle } from './DocumentHistoryCatalog'
import styles from './DocumentHistory.module.scss'

type Point = { x: number; y: number }
const roles = [
  'ROOT',
  'BASIS',
  'CHANGE',
  'IMPLEMENTATION',
  'RELATED',
  'UNRESOLVED',
]
const roleLabels = [
  'Исходный акт',
  'Основание',
  'Изменение',
  'Исполнение',
  'Связанный акт',
  'Неразрешённая ссылка',
]
const nodeWidth = 158
const nodeHeight = 54
const column = 174
const row = 120
const maxColumns = 3

function roleIndex(node: HistoryNode) {
  if (node.type === 'unresolved') return 5
  const index = roles.findIndex((role) => node.role.includes(role))
  return index < 0 ? 4 : index
}

function edgePath(from: Point, to: Point, bend: number) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (!dx && !dy)
    return `M ${from.x - 26} ${from.y - 24} C ${from.x - 65} ${from.y - 92}, ${from.x + 65} ${from.y - 92}, ${from.x + 26} ${from.y - 24}`
  const distance = Math.hypot(dx, dy)
  const fraction = Math.min(
    (nodeWidth / 2 + 3) / Math.abs(dx),
    (nodeHeight / 2 + 3) / Math.abs(dy),
    0.45
  )
  return `M ${from.x + dx * fraction} ${from.y + dy * fraction} Q ${(from.x + to.x) / 2 - (dy / distance) * bend} ${(from.y + to.y) / 2 + (dx / distance) * bend}, ${to.x - dx * fraction} ${to.y - dy * fraction}`
}

export default function DocumentHistoryGraph({
  result,
  selectedNodes,
  selectedEdges,
  onNode,
  onEdge,
}: {
  result: HistoryResult
  selectedNodes: string[]
  selectedEdges: string[]
  onNode: (node: HistoryNode) => void
  onEdge: (edge: HistoryEdge) => void
}) {
  const marker = useId()
  const [showAll, setShowAll] = useState(false)
  const { nodes, edges } = result.graph
  const root =
    nodes.find((node) => node.id === result.root.id) ??
    nodes.find((node) => node.documentId === result.rootDocumentId) ??
    result.root
  const others = nodes
    .filter((node) => node.id !== root.id)
    .sort((a, b) => roleIndex(a) - roleIndex(b))
  const bases = others.filter((node) => roleIndex(node) === 1)
  const related = others.filter(
    (node) => node.type !== 'unresolved' && roleIndex(node) !== 1
  )
  const unresolved = others.filter((node) => node.type === 'unresolved')
  const visibleUnresolved = showAll ? unresolved : unresolved.slice(0, 3)
  const knownWidth =
    Math.max(2, Math.min(maxColumns, Math.max(bases.length, related.length))) *
    column
  const width = knownWidth + (unresolved.length ? column : 0) + 24
  const rootY = Math.max(1, Math.ceil(bases.length / maxColumns)) * row + 44
  const unresolvedStart = Math.max(
    44,
    rootY - (visibleUnresolved.length - 1) * 35
  )
  const height = Math.max(
    rootY + Math.max(1, Math.ceil(related.length / maxColumns)) * row + 44,
    unresolvedStart + (visibleUnresolved.length - 1) * 70 + 44
  )
  const positions = new Map<string, Point>([
    [root.id, { x: knownWidth / 2 + 12, y: rootY }],
  ])
  function place(items: HistoryNode[], start: number, step: number) {
    items.forEach((node, index) => {
      const line = Math.floor(index / maxColumns)
      const size = Math.min(maxColumns, items.length - line * maxColumns)
      positions.set(node.id, {
        x:
          knownWidth / 2 +
          12 +
          ((index % maxColumns) - (size - 1) / 2) * column,
        y: start + line * step,
      })
    })
  }
  place(bases, rootY - row, -row)
  place(related, rootY + row, row)
  visibleUnresolved.forEach((node, index) => {
    positions.set(node.id, {
      x: knownWidth + column / 2 + 12,
      y: unresolvedStart + index * 70,
    })
  })
  const visibleEdges = edges.filter(
    ({ from, to }) => positions.has(from) && positions.has(to)
  )

  return (
    <section className={styles.graphPanel} aria-label="Граф нормативных связей">
      <h2>
        <AppIcon name="history" /> Связи документов
      </h2>
      <div
        className={styles.graph}
        tabIndex={0}
        role="region"
        aria-label="Область графа с прокруткой"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          aria-label="Документы по ролям и направленные связи"
        >
          <defs>
            <marker
              id={marker}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
            </marker>
          </defs>
          {visibleEdges.map((edge) => {
            const from = positions.get(edge.from)
            const to = positions.get(edge.to)
            if (!from || !to) return null
            const parallel = edges.filter(
              ({ from, to }) => from === edge.from && to === edge.to
            )
            const index = parallel.findIndex(({ id }) => id === edge.id)
            const reverse = edges.some(
              ({ from, to }) => from === edge.to && to === edge.from
            )
            const bend = reverse
              ? 22 + index * 14
              : (index - (parallel.length - 1) / 2) * 18
            const path = edgePath(from, to, bend)
            const distance = Math.hypot(to.x - from.x, to.y - from.y)
            const direction = distance || 1
            const labelX =
              (from.x + to.x) / 2 - ((to.y - from.y) / direction) * (bend / 2)
            const labelY =
              (from.y + to.y) / 2 + ((to.x - from.x) / direction) * (bend / 2)
            const label =
              edge.label.length > 17
                ? edge.label.slice(0, 16) + '…'
                : edge.label
            const labelWidth = Math.max(46, label.length * 6.4 + 16)
            return (
              <a
                key={edge.id}
                href="#history-evidence"
                aria-label={edge.label}
                className={styles.edge}
                data-selected={selectedEdges.includes(edge.id)}
                data-unresolved={!edge.confirmed}
                onClick={(event) => {
                  event.preventDefault()
                  onEdge(edge)
                }}
              >
                <title>{edge.label}</title>
                <path d={path} className={styles.edgeTarget} />
                <path d={path} markerEnd={`url(#${marker})`} />
                {distance > 110 && edge.confirmed && label && (
                  <g
                    className={styles.edgeLabel}
                    transform={`translate(${labelX} ${labelY})`}
                  >
                    <rect
                      x={-labelWidth / 2}
                      y="-10"
                      width={labelWidth}
                      height="20"
                      rx="10"
                    />
                    <text y="3.5">{label}</text>
                  </g>
                )}
              </a>
            )
          })}
          {[root, ...bases, ...related, ...visibleUnresolved].map((node) => {
            const point = positions.get(node.id)!
            const title = archiveTitle(node)
            const role = roleLabels[node.id === root.id ? 0 : roleIndex(node)]
            const info = [
              node.number && '№ ' + node.number,
              node.issuedOn && archiveDate(node.issuedOn),
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <a
                key={node.id}
                href="#history-evidence"
                aria-label={title + ', ' + role}
                className={styles.node}
                data-root={node.id === root.id}
                data-selected={selectedNodes.includes(node.id)}
                data-unresolved={node.type === 'unresolved'}
                onClick={(event) => {
                  event.preventDefault()
                  onNode(node)
                }}
              >
                <title>{title + ' · ' + role}</title>
                <rect
                  x={point.x - nodeWidth / 2}
                  y={point.y - nodeHeight / 2}
                  width={nodeWidth}
                  height={nodeHeight}
                  rx="10"
                />
                <text className={styles.role} x={point.x} y={point.y - 6}>
                  {info || role}
                </text>
                <text x={point.x} y={point.y + 12}>
                  {title.length > 21 ? title.slice(0, 20) + '…' : title}
                </text>
              </a>
            )
          })}
        </svg>
      </div>
      {unresolved.length > 3 && (
        <button
          type="button"
          className={styles.moreLinks}
          onClick={() => setShowAll(!showAll)}
          aria-expanded={showAll}
        >
          {showAll
            ? 'Свернуть неразрешённые ссылки'
            : 'Все неразрешённые ссылки в графе (' + unresolved.length + ')'}
        </button>
      )}
      {!!visibleEdges.length && (
        <ul className={styles.relations}>
          {visibleEdges.map((edge) => (
            <li key={edge.id}>
              <button
                type="button"
                aria-pressed={selectedEdges.includes(edge.id)}
                onClick={() => onEdge(edge)}
              >
                {edge.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
