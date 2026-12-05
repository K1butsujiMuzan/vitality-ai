'use client'

import { useState } from 'react'
import AppIcon from '@/components/ui/AppIcon/AppIcon'
import {
  departmentAnalysis,
  type AnalysisJob,
  type AnalysisResult,
  type AnalysisUnit,
  type Decision,
  type JobSource,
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
import review from './DepartmentResults.module.scss'

const tabs = [
  ['review', 'По профилю'],
  ['summary', 'Сводка'],
  ['document', 'Полный документ'],
  ['links', 'Связи'],
] as const
const filters = [
  ['suggested', 'Все предложенные'],
  ['confirmed', 'Подтверждённые'],
  ['rejected', 'Отклонённые'],
  ['added', 'Добавленные'],
] as const
const decisions = {
  confirmed: 'Подтверждён',
  rejected: 'Отклонён',
  added: 'Добавлен сотрудником',
}
const size = 20
const countFormat = new Intl.NumberFormat('ru-RU')

export default function DepartmentResults({
  id,
  source,
  result,
  update,
  reload,
  unavailable,
  onNew,
  title,
  sourceLabel,
}: {
  id: string
  source: JobSource
  result: AnalysisResult
  update: (job: AnalysisJob) => void
  reload: () => void
  unavailable: boolean
  onNew: () => void
  title: string
  sourceLabel: string
}) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('review')
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('suggested')
  const [visible, setVisible] = useState(size)
  const [selectedId, setSelectedId] = useState<string>()
  const [search, setSearch] = useState('')
  const [unitPage, setUnitPage] = useState(0)
  const [original, setOriginal] = useState<AnalysisUnit | true>()
  const [related, setRelated] = useState<{ id: string; title: string }>()
  const action = useDepartmentAction()
  const availableTabs = tabs.filter(([value]) => {
    if (value === 'summary') return Boolean(result.summary?.trim())
    if (value === 'links') return result.relatedDocuments.length > 0
    return true
  })
  const currentTab = availableTabs.some(([value]) => value === tab)
    ? tab
    : 'review'
  const unitsById = new Map(result.units.map((unit) => [unit.id, unit]))
  const selections = new Map(
    result.selections.map((selection) => [selection.unitId, selection])
  )
  const suggested = [...selections.keys()].flatMap((key) => {
    const unit = unitsById.get(key)
    return unit ? [unit] : []
  })
  const checked = suggested.filter(
    ({ id }) =>
      result.decisions[id] === 'confirmed' ||
      result.decisions[id] === 'rejected'
  ).length
  const pages = new Set(
    result.units.flatMap(({ page }) => (page === null ? [] : [page]))
  ).size
  const displayed =
    filter === 'added'
      ? result.units.filter((unit) => result.decisions[unit.id] === 'added')
      : suggested.filter(
          (unit) =>
            filter === 'suggested' || result.decisions[unit.id] === filter
        )
  const position = Math.max(
    0,
    displayed.findIndex(({ id }) => id === selectedId)
  )
  const selected = displayed[position]
  const selectedIndex = selected
    ? result.units.findIndex(({ id }) => id === selected.id)
    : -1
  const previousContext =
    selectedIndex > 0
      ? result.units.slice(Math.max(0, selectedIndex - 2), selectedIndex)
      : []
  const followingContext =
    selectedIndex >= 0
      ? result.units.slice(selectedIndex + 1, selectedIndex + 3)
      : []
  const selection = selected && selections.get(selected.id)
  const decision = selected && result.decisions[selected.id]
  const references = result.competencies.filter(({ id }) =>
    selection?.competenceIds.includes(id)
  )
  const query = search.trim().toLocaleLowerCase('ru')
  const originalUnits = result.units.filter((unit) =>
    [unit.text, unit.number, unit.page].some((value) =>
      String(value ?? '')
        .toLocaleLowerCase('ru')
        .includes(query)
    )
  )

  function choose(index: number) {
    const unit = displayed[index]
    if (!unit) return
    setSelectedId(unit.id)
    setVisible((previous) =>
      Math.max(previous, Math.ceil((index + 1) / size) * size)
    )
  }

  function decide(unit: string, value: Decision) {
    void action.run(async (signal) => {
      const next = await departmentAnalysis.decide(id, unit, value, signal)
      signal.throwIfAborted()
      update(next)
    }, reload)
  }

  function openOriginal(unit: AnalysisUnit | true) {
    setOriginal(unit)
    setTab('document')
  }

  return (
    <div className={review.results}>
      <header className={review.heading}>
        <h1>{title}</h1>
        <p>
          {sourceLabel}
          <Warnings warnings={result.warnings} compact />
        </p>
        <button type="button" onClick={onNew}>
          Новый анализ
        </button>
      </header>

      <dl className={review.metrics}>
        <div>
          <dt>Обработано</dt>
          <dd>{countFormat.format(pages || result.units.length)}</dd>
          <small>
            {pages
              ? 'страниц с извлечёнными пунктами'
              : 'извлечённых фрагментов'}
          </small>
        </div>
        <div>
          <dt>По профилю</dt>
          <dd>{countFormat.format(suggested.length)}</dd>
          <small>релевантные положения</small>
        </div>
        <div>
          <dt>Проверено</dt>
          <dd>
            {checked} / {suggested.length}
          </dd>
          <progress
            aria-label="Проверено предложенных пунктов"
            max={suggested.length || 1}
            value={checked}
          />
        </div>
      </dl>

      <nav className={review.tabs} aria-label="Разделы результата анализа">
        {availableTabs.map(([value, name]) => (
          <button
            type="button"
            key={value}
            aria-current={currentTab === value ? 'page' : undefined}
            onClick={() => {
              if (value === 'document' && !original) setOriginal(true)
              setTab(value)
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      {action.problem && (
        <PanelError
          message={action.problem.message}
          status={action.problem.status}
        />
      )}

      {currentTab === 'review' && (
        <div className={review.columns}>
          <section className={review.column} aria-label="Релевантные пункты">
            <header>
              <h2>Релевантные пункты</h2>
              <small>{displayed.length}</small>
            </header>
            <div className={review.points}>
              <select
                aria-label="Фильтр подборки"
                value={filter}
                onChange={(event) => {
                  const next = filters.find(
                    ([value]) => value === event.target.value
                  )
                  if (!next) return
                  setFilter(next[0])
                  setSelectedId(undefined)
                  setVisible(size)
                }}
              >
                {filters.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
              {displayed.length === 0 && (
                <p>
                  {filter === 'suggested'
                    ? 'Модель не выделила пункты в обработанном тексте.'
                    : 'По этому фильтру пунктов пока нет.'}
                </p>
              )}
              {displayed.slice(0, visible).map((unit) => {
                const status = result.decisions[unit.id]
                return (
                  <button
                    type="button"
                    key={unit.id}
                    className={review.point}
                    data-decision={status}
                    aria-pressed={selected?.id === unit.id}
                    onClick={() => setSelectedId(unit.id)}
                  >
                    <strong>
                      {unit.number ? unit.number + ' ' : ''}
                      {unit.text.trim().split('\n')[0]}
                    </strong>
                    <small>{decisions[status] || 'Ожидает проверки'}</small>
                  </button>
                )
              })}
              {visible < displayed.length && (
                <button
                  type="button"
                  onClick={() => setVisible((value) => value + size)}
                >
                  Показать ещё
                </button>
              )}
            </div>
          </section>

          <section className={review.column} aria-label="Оригинальный документ">
            <header>
              <h2>Оригинальный документ</h2>
              <small>
                {selected?.page ? 'Страница ' + selected.page : 'Фрагмент'}
              </small>
            </header>
            <div className={review.paperStage}>
              <article className={review.paper} key={selected?.id}>
                <h3>Фрагмент документа</h3>
                {selected ? (
                  <>
                    {previousContext.length > 0 && (
                      <p className={review.contextBefore} aria-hidden="true">
                        {previousContext.map(({ text }) => text).join('\n\n')}
                      </p>
                    )}
                    <div className={review.highlight}>
                      {unitLabel(selected) && (
                        <strong>{unitLabel(selected)}</strong>
                      )}
                      <p>{selected.text}</p>
                    </div>
                    {followingContext.length > 0 && (
                      <p className={review.contextAfter} aria-hidden="true">
                        {followingContext.map(({ text }) => text).join('\n\n')}
                      </p>
                    )}
                  </>
                ) : (
                  <p>Выберите пункт, чтобы увидеть цитату.</p>
                )}
                {selected?.page && <small>{selected.page}</small>}
              </article>
            </div>
            <footer className={review.pointFooter}>
              <button
                type="button"
                aria-label="Предыдущий пункт"
                disabled={position === 0}
                onClick={() => choose(position - 1)}
              >
                ‹
              </button>
              <span>
                {selected ? position + 1 : 0} из {displayed.length}
              </span>
              <button
                type="button"
                aria-label="Следующий пункт"
                disabled={position + 1 >= displayed.length}
                onClick={() => choose(position + 1)}
              >
                ›
              </button>
              <button
                type="button"
                onClick={() => openOriginal(selected || true)}
              >
                Показать в оригинале
              </button>
            </footer>
          </section>

          <section className={review.column} aria-label="AI-обоснование">
            <header className={review.reasonHeading}>
              <AppIcon name="sparkle" />
              <h2>AI-обоснование</h2>
            </header>
            <div className={review.reason}>
              {selection?.reason && (
                <p className={review.reasonLabel}>{selection.reason}</p>
              )}
              {selection?.explanation && <p>{selection.explanation}</p>}
              {!!references.length && (
                <div>
                  <h3>Компетенция</h3>
                  <Competencies items={references} />
                </div>
              )}
              {selection?.obligation && (
                <div>
                  <h3>Обязанность</h3>
                  <p>{selection.obligation}</p>
                </div>
              )}
              {selection?.deadline && (
                <div>
                  <h3>Срок</h3>
                  <p>{selection.deadline}</p>
                </div>
              )}
              {!selection && (
                <p>
                  {decision === 'added'
                    ? 'Пункт добавлен сотрудником.'
                    : 'Выберите предложенный пункт.'}
                </p>
              )}
              {selection &&
                !selection.reason &&
                !selection.explanation &&
                !references.length &&
                !selection.obligation &&
                !selection.deadline && (
                  <p>Обоснование для этого пункта отсутствует.</p>
                )}
            </div>
            {selected && selection && (
              <footer className={review.decide}>
                <button
                  className={review.confirm}
                  type="button"
                  disabled={
                    unavailable || action.busy || decision === 'confirmed'
                  }
                  onClick={() => decide(selected.id, 'confirmed')}
                >
                  ✓ Подтвердить
                </button>
                <button
                  type="button"
                  disabled={
                    unavailable || action.busy || decision === 'rejected'
                  }
                  onClick={() => decide(selected.id, 'rejected')}
                >
                  × Отклонить
                </button>
                <small aria-live="polite">
                  {decision ? decisions[decision] : 'Ожидает проверки'}
                </small>
              </footer>
            )}
          </section>
        </div>
      )}

      {currentTab === 'summary' && (
        <section className={styles.panel + ' ' + review.tabPanel}>
          <h2>Сводка</h2>
          <p>{result.summary}</p>
        </section>
      )}

      {currentTab === 'document' && (
        <div className={review.tabPanel}>
          {original && (
            <DepartmentOriginal
              id={id}
              source={source}
              unit={original === true ? undefined : original}
              onClose={() => setOriginal(undefined)}
            />
          )}
          <section className={styles.panel}>
            <div className={styles.row}>
              <h2>Пункты исходного документа</h2>
              {!original && (
                <button type="button" onClick={() => setOriginal(true)}>
                  Открыть исходный документ
                </button>
              )}
            </div>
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
                  <blockquote className={styles.longText}>
                    {unit.text}
                  </blockquote>
                  <div className={styles.row}>
                    <button type="button" onClick={() => setOriginal(unit)}>
                      Показать в оригинале
                    </button>
                    {!selections.has(unit.id) && (
                      <button
                        type="button"
                        disabled={
                          unavailable ||
                          action.busy ||
                          result.decisions[unit.id] === 'added'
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
        </div>
      )}

      {currentTab === 'links' && (
        <section className={styles.panel + ' ' + review.tabPanel}>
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
    </div>
  )
}
