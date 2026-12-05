export type Values = Record<string, unknown>
export type Rule = {
  min?: number
  max?: number
  choices?: string[]
  members?: Field[]
  format?: string
  description?: string
}
export type Field = Rule & {
  key: string
  label?: string
  description?: string
  type: 'STRING' | 'NUMBER' | 'DATE' | 'MONEY' | 'BOOLEAN' | 'ENUM' | 'GROUP'
  required: boolean
  defaultValue?: unknown
  validationRules?: Rule | null
}
export type Template = {
  id: string
  title: string
  kind: string
  description?: string
  reason?: string
}
export type Candidate = {
  id: string
  revision: number
  status: string
  template: Template
  provenance?: {
    formedAt?: string
    exampleCount?: number
    sources?: Record<string, unknown>[]
  }
}
export type Manifest = {
  templateId: string
  templateVersionId: string
  title: string
  description?: string
  revision: number
  manifestHash?: string
  requiredFields: Field[]
  optionalFields: Field[]
}
export type Files = { pdf?: string; docx?: string }
export type ArchiveSource = {
  fieldKey?: string
  documentId?: string
  versionId?: string
  chunkId?: string
  title?: string
  page?: number | null
  excerpt?: string
}
export type Generation = {
  generationId: string
  status: string
  error?: string | { code: string } | null
  retryable?: boolean
  document?: {
    id: string
    versionId: string
    revision: number
    status?: string
    files: Files
  } | null
}
export function generationError(state: Generation) {
  const code = typeof state.error === 'string' ? state.error : state.error?.code
  switch (code) {
    case 'TEMPLATE_UNAVAILABLE':
    case 'TEMPLATE_INTEGRITY_FAILED':
      return 'Шаблон недоступен. Выберите действующий шаблон в каталоге.'
    case 'DOCX_RENDER_FAILED':
      return 'Сервер не смог заполнить шаблон DOCX.'
    case 'PDF_CONVERSION_FAILED':
      return 'Сервер не смог преобразовать документ в PDF.'
    case 'STORAGE_READ_FAILED':
    case 'STORAGE_WRITE_FAILED':
      return 'Хранилище файлов временно недоступно.'
    case 'GENERATION_INTERRUPTED':
      return 'Генерация прервалась на сервере.'
    default:
      return 'Не удалось сформировать документ.'
  }
}
export type Change = {
  key: string
  before?: unknown
  after?: unknown
  reason?: string
}
export type Version = {
  id: string
  revision: number
  status: string
  createdAt: string
  createdById: string
  predecessorId?: string
  template?: { title: string; revision: number }
  files?: Files
}
export type DocumentRecord = {
  id: string
  title: string
  status: string
  editable: boolean
  workingVersionId?: string
  effectiveVersionId?: string
  versions: Version[]
}
export type EditMessage = {
  id: string
  text: string
  generationId?: string
  confirmedAt?: string
  rejectedAt?: string
  response: {
    type: 'pending' | 'proposal' | 'clarification' | 'failed' | 'rejected'
    message?: string
    changes?: Change[]
    code?: string
    sources?: ArchiveSource[]
  }
}
export type EditDialog = {
  id: string
  documentId: string
  baseVersionId: string
  messages: EditMessage[]
}

const root = '/api/workspace'
const segment = encodeURIComponent
export type Issue = { path: (string | number)[]; message: string }
export type TemplateFilters = { kind?: string; departmentId?: string }
export type Suggestion =
  | { type: 'proposal'; message: string; candidates: Template[] }
  | { type: 'clarification' | 'no_match'; message: string }
  | { type: 'error'; code: string }

export type GenerationRequest = {
  requestKey: string
  templateVersionId: string
  values: Values
  reviewed?: true
  previewToken?: string
}

export type CreationPreview = {
  type: 'ready_for_confirmation' | 'clarification'
  templateVersionId?: string
  validation?: { issues?: Issue[]; message?: string }
  values?: Values
  origins?: Record<string, 'AI' | 'USER'>
  sources?: ArchiveSource[]
  questions?: { path: Issue['path']; question: string }[]
  previewToken?: string
}

export class WorkspaceError extends Error {
  constructor(
    public status: number,
    message: string,
    public issues: Issue[] = [],
    public code?: string
  ) {
    super(message)
  }
}
export async function workspaceResponse(
  path: string,
  input?: unknown,
  signal?: AbortSignal,
  method = input === undefined ? 'GET' : 'POST'
): Promise<Response> {
  let response: Response
  try {
    const body =
      input instanceof FormData
        ? input
        : input !== undefined
          ? JSON.stringify(input)
          : undefined
    response = await fetch(root + path, {
      method,
      headers:
        input !== undefined && !(input instanceof FormData)
          ? { 'content-type': 'application/json' }
          : undefined,
      body,
      signal,
      cache: 'no-store',
      credentials: 'include',
    })
  } catch {
    if (signal?.aborted) throw signal.reason
    throw new WorkspaceError(503, 'Не удалось связаться с сервером.')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const code = typeof data?.code === 'string' ? data.code : undefined
    const messages: Record<number, string> = {
      401: 'Сессия истекла. Войдите снова.',
      403: 'У вашей учётной записи нет доступа к этой операции.',
      404: 'Ресурс не найден или недоступен.',
      409: 'Данные изменились или операция уже выполняется. Обновите состояние.',
      413: 'Превышен допустимый размер запроса.',
    }
    throw new WorkspaceError(
      response.status,
      (code === 'PROVIDER_UNAVAILABLE'
        ? 'Ассистент временно недоступен. Поля можно заполнить вручную.'
        : code === 'INVALID_MODEL_REPLY'
          ? 'Ассистент не вернул подходящий ответ. Поля можно заполнить вручную.'
          : messages[response.status]) ||
        (response.status >= 500
          ? 'Сервис временно недоступен.'
          : typeof data?.message === 'string'
            ? data.message
            : 'Проверьте данные запроса.'),
      Array.isArray(data?.issues) ? data.issues : [],
      code
    )
  }
  return response
}

export async function request<T>(
  path: string,
  input?: unknown,
  signal?: AbortSignal,
  method?: 'GET' | 'POST'
): Promise<T> {
  const response = await workspaceResponse(path, input, signal, method)
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!data) throw new WorkspaceError(502, 'Сервер вернул пустой ответ.')
  return data as T
}

export const workspace = {
  searchArchive: (text: string, signal?: AbortSignal) =>
    request<{ items: ArchiveSource[] }>(
      '/document-templates/archive-search',
      { text },
      signal
    ),
  templates: (signal?: AbortSignal, filters?: TemplateFilters) => {
    const query = new URLSearchParams()
    if (filters?.kind) query.set('kind', filters.kind)
    if (filters?.departmentId) query.set('departmentId', filters.departmentId)
    return request<{ items: Template[] }>(
      '/document-templates' + (query.size ? '?' + query.toString() : ''),
      undefined,
      signal
    )
  },
  candidates: (signal?: AbortSignal) =>
    request<{ items: Candidate[] }>(
      '/document-templates/candidates',
      undefined,
      signal
    ),
  suggest: (text: string, signal?: AbortSignal) =>
    request<Suggestion>('/document-templates/suggest', { text }, signal),
  fields: (id: string, signal?: AbortSignal) =>
    request<Manifest>(
      '/document-templates/' + segment(id) + '/generation-fields',
      undefined,
      signal
    ),
  preview: (
    manifest: Manifest,
    values: Values,
    signal?: AbortSignal,
    goal?: string
  ) =>
    request<CreationPreview>(
      '/document-templates/' +
        segment(manifest.templateId) +
        '/creation-preview',
      {
        templateVersionId: manifest.templateVersionId,
        values,
        ...(goal ? { goal } : {}),
      },
      signal
    ),
  generate: (
    templateId: string,
    input: GenerationRequest,
    signal?: AbortSignal
  ) =>
    request<Generation>(
      '/draft-generations/templates/' + segment(templateId),
      input,
      signal
    ),
  generation: (id: string, signal?: AbortSignal) =>
    request<Generation>('/draft-generations/' + segment(id), undefined, signal),
  document: (id: string, signal?: AbortSignal) =>
    request<DocumentRecord>('/documents/' + segment(id), undefined, signal),
  version: (id: string, versionId: string, signal?: AbortSignal) =>
    request<{
      values: Values | null
      change?: { request: string; dialogId?: string }
      files?: Files
    }>(
      '/documents/' + segment(id) + '/versions/' + segment(versionId),
      undefined,
      signal
    ),
  compare: (id: string, before: string, after: string) =>
    request<{ changes: Change[] }>(
      '/documents/' +
        segment(id) +
        '/compare/' +
        segment(before) +
        '/' +
        segment(after)
    ),
  openEdit: (id: string, signal?: AbortSignal) =>
    request<EditDialog>(
      '/documents/' + segment(id) + '/edit-dialogs',
      {},
      signal
    ),
  editDialog: (id: string, signal?: AbortSignal) =>
    request<EditDialog>(
      '/document-edit-dialogs/' + segment(id),
      undefined,
      signal
    ),
  edit: (id: string, text: string, requestKey: string, signal?: AbortSignal) =>
    request<EditMessage>(
      '/document-edit-dialogs/' + segment(id) + '/messages',
      { requestKey, text },
      signal
    ),
  decide: (
    id: string,
    message: string,
    confirm: boolean,
    signal?: AbortSignal
  ) =>
    request<EditMessage>(
      '/document-edit-dialogs/' +
        segment(id) +
        '/messages/' +
        segment(message) +
        (confirm ? '/confirm' : '/reject'),
      {},
      signal
    ),
  analyze: (file: File, context: string) => {
    const form = new FormData()
    form.set('document', file)
    form.set('context', context)
    return request<{ taskId: string; status: string }>(
      '/ai-tasks/documents',
      form
    )
  },
  analysis: (id: string) =>
    request<{
      status: string
      result: {
        summary: string
        overallAssessment: string
        risks: { title: string; description: string }[]
      } | null
    }>('/ai-tasks/documents/' + segment(id) + '/result'),
  logout: () => request('/auth/sign-out', {}),
}

export async function poll<T>(
  read: () => Promise<T>,
  pending: (value: T) => boolean,
  signal?: AbortSignal
) {
  const timeout = Date.now() + 120000
  while (true) {
    signal?.throwIfAborted()
    const value = await read()
    signal?.throwIfAborted()
    if (!pending(value) || Date.now() > timeout) return value
    await new Promise<void>((resolve, reject) => {
      const cancel = () => {
        clearTimeout(timer)
        reject(signal?.reason)
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', cancel)
        resolve()
      }, 2000)
      signal?.addEventListener('abort', cancel, { once: true })
    })
  }
}

export const generationPending = (state: Generation) =>
  !['SUCCESS', 'COMPLETED', 'FAILED', 'CANCELLED'].includes(state.status) &&
  !state.document

export function fileURL(path: string | undefined, format: 'pdf' | 'docx') {
  if (
    !path ||
    !new RegExp(
      '^/api/draft-generations/[a-f0-9-]{36}/files/' + format + '$',
      'i'
    ).test(path)
  )
    return null
  return root + path.slice(4)
}

export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Не удалось выполнить операцию.'
}

export function errorStatus(error: unknown) {
  return error instanceof WorkspaceError ? error.status : undefined
}

export async function fetchPDF(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    signal,
  })
  if (!response.ok)
    throw new WorkspaceError(
      response.status,
      response.status === 401
        ? 'Сессия истекла. Войдите снова.'
        : 'Не удалось открыть PDF.'
    )
  if (response.headers.get('content-type')?.split(';')[0] !== 'application/pdf')
    throw new WorkspaceError(502, 'Сервер вернул файл в неожиданном формате.')
  return response.blob()
}
