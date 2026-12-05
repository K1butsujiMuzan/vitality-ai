'use client'

import { useId } from 'react'
import type {
  HistoryEdge,
  HistoryNode,
  HistoryResult,
} from '@/services/document-history.service'
import { archiveTitle } from './DocumentHistoryCatalog'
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
const nodeWidth = 154
const nodeHeight = 48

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
  const { nodes, edges } = result.graph
  const root =
    nodes.find((node) => node.id === result.root.id) ??
    nodes.find((node) => node.documentId === result.rootDocumentId) ??
    result.root
  const others = nodes
    .filter((node) => node.id !== root.id)
    .sort((a, b) => roleIndex(a) - roleIndex(b))
  const width = Math.max(660, others.length * 64)
  const height = Math.max(260, others.length * 34)
  const center = { x: width / 2, y: height / 2 }
  const positions = new Map<string, Point>([[root.id, center]])
  others.forEach((node, index) => {
    const angle = (2 * Math.PI * index) / others.length - Math.PI / 2
    positions.set(node.id, {
      x: center.x + Math.cos(angle) * (center.x - 90),
      y: center.y + Math.sin(angle) * (center.y - 50),
    })
  })

  return (
    <section className={styles.panel} aria-label="Граф нормативных связей">
      <h2>Граф нормативных связей</h2>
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
          {edges.map((edge) => {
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
            const path = edgePath(
              from,
              to,
              reverse
                ? 22 + index * 14
                : (index - (parallel.length - 1) / 2) * 18
            )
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
              </a>
            )
          })}
          {[root, ...others].map((node) => {
            const point = positions.get(node.id)!
            const title = archiveTitle(node)
            const role = roleLabels[node.id === root.id ? 0 : roleIndex(node)]
            return (
              <a
                key={node.id}
                href="#history-evidence"
                aria-label={title + ', ' + role}
                className={styles.node}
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
                <text x={point.x} y={point.y - 2}>
                  {title.length > 19 ? title.slice(0, 18) + '…' : title}
                </text>
                <text className={styles.role} x={point.x} y={point.y + 14}>
                  {role}
                </text>
              </a>
            )
          })}
        </svg>
      </div>
      {!!edges.length && (
        <ul className={styles.relations}>
          {edges.map((edge) => (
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
