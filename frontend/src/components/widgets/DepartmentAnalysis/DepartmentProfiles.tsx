'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import {
  departmentAnalysis,
  isDepartmentJobId,
} from '@/services/department-analysis.service'
import { Loading, PanelError } from '../Dashboard/WorkspacePanels'
import {
  Competencies,
  departmentAnalysisHref,
  DepartmentFileInput,
  JobStatus,
  profileReviewHref,
  useDepartmentAction,
  useDepartmentJob,
  Warnings,
} from './department-analysis-ui'
import { DepartmentOriginal } from './DepartmentOriginal'
import styles from './DepartmentAnalysis.module.scss'

function ProfileUpload({
  departmentId,
  onCreated,
}: {
  departmentId: string
  onCreated: (id: string) => void
}) {
  const [file, setFile] = useState<File>()
  const upload = useDepartmentAction()
  return (
    <form
      className={styles.panel}
      onSubmit={(event) => {
        event.preventDefault()
        if (!file) return
        void upload.run(async (signal) => {
          const job = await departmentAnalysis.submitProfile(
            departmentId,
            file,
            signal
          )
          signal.throwIfAborted()
          if (!isDepartmentJobId(job.id))
            throw new Error('Сервер не вернул идентификатор задачи.')
          setFile(undefined)
          onCreated(job.id)
        })
      }}
    >
      <h2>Положение о полномочиях</h2>
      <DepartmentFileInput
        file={file}
        onChange={(value) => {
          setFile(value)
          upload.clearProblem()
        }}
        label="Официальное положение о полномочиях в PDF или DOCX"
        disabled={upload.busy}
      />
      <button
        type="submit"
        className={styles.primary}
        disabled={!file || upload.busy}
      >
        Подготовить профиль
      </button>
      {upload.busy && <Loading>Создаём черновик профиля…</Loading>}
      {upload.problem && (
        <PanelError
          message={upload.problem.message}
          status={upload.problem.status}
        />
      )}
    </form>
  )
}

function ReviewProfile({ id, onNew }: { id: string; onNew: () => void }) {
  const task = useDepartmentJob(id, 'DEPARTMENT_PROFILE')
  const approval = useDepartmentAction()
  const [showOriginal, setShowOriginal] = useState(false)
  if (task.job && task.job.kind !== 'DEPARTMENT_PROFILE')
    return <PanelError message="Эта задача не является черновиком профиля." />

  const job = task.job
  const result = job?.status === 'SUCCESS' ? job.result : null
  return (
    <>
      <section className={styles.panel}>
        <div className={styles.row}>
          <h2>
            {result?.approvedAt ? 'Профиль подтверждён' : 'Черновик профиля'}
          </h2>
          <button type="button" onClick={onNew}>
            Загрузить новое положение
          </button>
        </div>
        <JobStatus
          job={job}
          problem={task.problem}
          reload={task.reload}
          onRetry={onNew}
        />
        {job && result && (
          <>
            <Warnings warnings={result.warnings} />
            {result.competencies.length > 0 ? (
              <Competencies items={result.competencies} />
            ) : (
              <p>Компетенции из положения не извлечены.</p>
            )}
            {result.approvedAt && (
              <p>
                Дата подтверждения:{' '}
                {new Date(result.approvedAt).toLocaleString('ru-RU')}
              </p>
            )}
            <div className={styles.row}>
              <button type="button" onClick={() => setShowOriginal(true)}>
                Открыть оригинал положения
              </button>
              {!result.approvedAt && (
                <button
                  type="button"
                  className={styles.primary}
                  disabled={
                    approval.busy ||
                    !!task.problem ||
                    !result.competencies.length ||
                    !!result.warnings.length
                  }
                  onClick={() => {
                    void approval.run(async (signal) => {
                      const next = await departmentAnalysis.approveProfile(
                        id,
                        signal
                      )
                      signal.throwIfAborted()
                      task.update(next)
                    }, task.reload)
                  }}
                >
                  {approval.busy ? 'Подтверждаем…' : 'Подтвердить профиль'}
                </button>
              )}
            </div>
          </>
        )}
        {approval.problem && (
          <PanelError
            message={approval.problem.message}
            status={approval.problem.status}
          />
        )}
      </section>
      {showOriginal && job && (
        <DepartmentOriginal
          id={id}
          source={job.source}
          onClose={() => setShowOriginal(false)}
        />
      )}
    </>
  )
}

export default function DepartmentProfiles() {
  const params = useSearchParams()
  const departmentId = params.get('departmentId')
  const jobId = params.get('job')
  const department =
    departmentId && isDepartmentJobId(departmentId) ? departmentId : undefined
  function navigate(id?: string) {
    const query = new URLSearchParams()
    if (department) query.set('departmentId', department)
    if (id) query.set('job', id)
    window.history.pushState(
      null,
      '',
      profileReviewHref + (query.size ? '?' + query : '')
    )
  }
  return (
    <section className={styles.screen + ' ' + styles.profileScreen}>
      <Link
        className={styles.linkButton}
        prefetch={false}
        href={departmentAnalysisHref}
      >
        К анализу документов
      </Link>
      <h1>Подтверждение профилей подразделений</h1>
      {jobId ? (
        isDepartmentJobId(jobId) ? (
          <ReviewProfile key={jobId} id={jobId} onNew={() => navigate()} />
        ) : (
          <PanelError message="Ссылка на задачу недействительна." />
        )
      ) : department ? (
        <ProfileUpload
          key={department}
          departmentId={department}
          onCreated={navigate}
        />
      ) : (
        <p>
          Откройте экран из карточки подразделения оргструктуры, чтобы выбрать
          действующее подразделение.
        </p>
      )}
    </section>
  )
}
