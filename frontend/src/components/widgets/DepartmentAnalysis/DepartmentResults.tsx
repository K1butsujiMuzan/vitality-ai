'use client'

import { useState } from 'react'
import {
  departmentAnalysis,
  type AnalysisJob,
  type AnalysisResult,
  type AnalysisUnit,
  type Decision,
  type JobSource,
  type Selection,
  type Competency,
} from '@/services/department-analysis.service'
import { PanelError } from '../Dashboard/WorkspacePanels'
import {
  Competencies,
  unitLabel,
  useDepartmentAction,
  Warnings,
} from './department-analysis-ui'
import { DepartmentOriginal, RelatedKnowledge } from './DepartmentOriginal'
import styles from './DepartmentAnalysis.module.scss'

const filters = [
  ['all', 'Все предложенные'],
  ['confirmed', 'Подтверждённые'],
  ['rejected', 'Отклонённые'],
  ['added', 'Добавленные'],
] as const
type Filter = (typeof filters)[number][0]
const decisions = {
  confirmed: 'Подтверждён',
  rejected: 'Отклонён',
  added: 'Добавлен сотрудником',
}
const size = 20

function ResultPoint({
  unit,
  selection,
  competency,
  decision,
  busy,
  showOriginal,
  decide,
}: {
  unit: AnalysisUnit
  selection?: Selection
  competency: Map<string, Competency>
  decision?: Decision
  busy: boolean
  showOriginal: (unit: AnalysisUnit) => void
  decide: (unit: string, value: Decision) => void
}) {
  const references = (selection?.competenceIds || []).flatMap((key) => {
    const item = competency.get(key)
    return item ? [item] : []
  })
  return (
    <article className={styles.entry}>
      {(unitLabel(unit) || decision) && (
        <div className={styles.row}>
          {unitLabel(unit) && <strong>{unitLabel(unit)}</strong>}
          {decision && <small>{decisions[decision]}</small>}
        </div>
      )}
      <blockquote>{unit.text}</blockquote>
      {selection?.reason && (
        <p>
          <strong>Обоснование</strong> {selection.reason}
        </p>
      )}
      {selection?.explanation && <p>{selection.explanation}</p>}
      {selection?.obligation && (
        <p>
          <strong>Обязанность</strong> {selection.obligation}
        </p>
      )}
      {selection?.deadline && (
        <p>
          <strong>Срок</strong> {selection.deadline}
        </p>
      )}
      {!!references.length && (
        <>
          <strong>Компетенции из профиля</strong>
          <Competencies items={references} />
        </>
      )}
      <div className={styles.row}>
        <button type="button" onClick={() => showOriginal(unit)}>
          Показать в оригинале
        </button>
        {selection && (
          <>
            <button
              type="button"
              disabled={busy || decision === 'confirmed'}
              onClick={() => decide(unit.id, 'confirmed')}
            >
              Подтвердить
            </button>
            <button
              type="button"
              disabled={busy || decision === 'rejected'}
              onClick={() => decide(unit.id, 'rejected')}
            >
              Отклонить
            </button>
          </>
        )}
      </div>
    </article>
  )
}

export default function DepartmentResults({
  id,
  source,
  result,
  update,
  reload,
}: {
  id: string
  source: JobSource
  result: AnalysisResult
  update: (job: AnalysisJob) => void
  reload: () => void
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [visible, setVisible] = useState(size)
  const [search, setSearch] = useState('')
  const [unitPage, setUnitPage] = useState(0)
  const [original, setOriginal] = useState<AnalysisUnit | true>()
  const [related, setRelated] = useState<{ id: string; title: string }>()
  const action = useDepartmentAction()
  const byId = new Map(result.units.map((unit) => [unit.id, unit]))
  const selections = new Map(
    result.selections.map((selection) => [selection.unitId, selection])
  )
  const competency = new Map(result.competencies.map((item) => [item.id, item]))
  const displayed =
    filter === 'added'
      ? result.units.filter((unit) => result.decisions[unit.id] === 'added')
      : result.selections.flatMap(({ unitId }) => {
          const unit = byId.get(unitId)
          return unit &&
            (filter === 'all' || result.decisions[unitId] === filter)
            ? [unit]
            : []
        })
  const query = search.trim().toLocaleLowerCase('ru')
  const originalUnits = result.units.filter((unit) =>
    [unit.text, unit.number, unit.page].some((value) =>
      String(value ?? '')
        .toLocaleLowerCase('ru')
        .includes(query)
    )
  )

  function decide(unit: string, value: Decision) {
    void action.run(async (signal) => {
      const next = await departmentAnalysis.decide(id, unit, value, signal)
      signal.throwIfAborted()
      update(next)
    }, reload)
  }

  return (
    <>
      <section className={styles.panel}>
        <div className={styles.row}>
          <h2>Результат сохранён</h2>
          <button type="button" onClick={() => setOriginal(true)}>
            Открыть исходный документ
          </button>
        </div>
        {result.summary && <p>{result.summary}</p>}
        <Warnings warnings={result.warnings} />
      </section>
      {original && (
        <DepartmentOriginal
          id={id}
          source={source}
          unit={original === true ? undefined : original}
          onClose={() => setOriginal(undefined)}
        />
      )}
      <section className={styles.panel}>
        <h2>Подборка пунктов</h2>
        <div className={styles.filter} aria-label="Фильтр подборки">
          {filters.map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value)
                setVisible(size)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {action.problem && (
          <PanelError
            message={action.problem.message}
            status={action.problem.status}
          />
        )}
        {displayed.length === 0 && (
          <p>
            {filter === 'all' && result.selections.length === 0
              ? 'Модель не выделила пункты в обработанном тексте.'
              : 'По этому фильтру пунктов пока нет.'}
          </p>
        )}
        {displayed.slice(0, visible).map((unit) => (
          <ResultPoint
            key={unit.id}
            unit={unit}
            selection={selections.get(unit.id)}
            competency={competency}
            decision={result.decisions[unit.id]}
            busy={action.busy}
            decide={decide}
            showOriginal={setOriginal}
          />
        ))}
        {visible < displayed.length && (
          <button
            type="button"
            onClick={() => setVisible((current) => current + size)}
          >
            Показать ещё пункты
          </button>
        )}
      </section>
      <section className={styles.panel}>
        <h2>Найти пункт в оригинале</h2>
        <label>
          Текст, номер пункта или страницы
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setUnitPage(0)
            }}
          />
        </label>
        {!originalUnits.length && <p>Пункты не найдены.</p>}
        {originalUnits
          .slice(unitPage * size, (unitPage + 1) * size)
          .map((unit) => (
            <article className={styles.entry} key={unit.id}>
              {unitLabel(unit) && <small>{unitLabel(unit)}</small>}
              <blockquote className={styles.longText}>{unit.text}</blockquote>
              <div className={styles.row}>
                <button type="button" onClick={() => setOriginal(unit)}>
                  Показать в оригинале
                </button>
                {!selections.has(unit.id) && (
                  <button
                    type="button"
                    disabled={
                      action.busy || result.decisions[unit.id] === 'added'
                    }
                    onClick={() => decide(unit.id, 'added')}
                  >
                    {result.decisions[unit.id] === 'added'
                      ? 'Добавлен в подборку'
                      : 'Добавить в подборку'}
                  </button>
                )}
              </div>
            </article>
          ))}
        {originalUnits.length > size && (
          <div className={styles.row}>
            <button
              type="button"
              disabled={unitPage === 0}
              onClick={() => setUnitPage(unitPage - 1)}
            >
              Назад к пунктам
            </button>
            <span>
              {unitPage + 1} из {Math.ceil(originalUnits.length / size)}
            </span>
            <button
              type="button"
              disabled={(unitPage + 1) * size >= originalUnits.length}
              onClick={() => setUnitPage(unitPage + 1)}
            >
              Следующие пункты
            </button>
          </div>
        )}
      </section>
      {!!result.relatedDocuments.length && (
        <section className={styles.panel}>
          <h2>Связанные документы</h2>
          {result.relatedDocuments.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRelated(item)}
            >
              {item.title}
            </button>
          ))}
          {related && (
            <RelatedKnowledge
              key={related.id}
              id={related.id}
              title={related.title}
              onClose={() => setRelated(undefined)}
            />
          )}
        </section>
      )}
    </>
  )
}
