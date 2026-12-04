import { z } from 'zod'

const maxBodyBytes = 16 * 1024
const email = z.string().trim().email().max(254)
const password = z.string().min(1).max(128)
const newPassword = z.string().min(8).max(128).regex(/^\S+$/)
const schemas: Record<string, z.ZodType> = {
  'sign-in/email': z.object({
    email,
    password,
    rememberMe: z.boolean().optional(),
    callbackURL: z.string().max(2048).optional(),
  }),
  'sign-up/email': z.object({
    name: z.string().trim().min(1).max(100),
    email,
    password: newPassword,
    callbackURL: z.string().max(2048).optional(),
  }),
  'request-password-reset': z.object({
    email,
    redirectTo: z.string().max(2048).optional(),
  }),
  'reset-password': z.object({
    newPassword,
    token: z.string().min(1).max(2048),
  }),
}
const fields: Record<string, string[]> = {
  'sign-in/email': ['email', 'password', 'rememberMe', 'callbackURL'],
  'sign-up/email': ['name', 'email', 'password', 'callbackURL'],
  'request-password-reset': ['email', 'redirectTo'],
  'reset-password': ['newPassword', 'token'],
}

export async function readAuthBody(request: Request, path: string) {
  const allowedFields = fields[path]
  if (!allowedFields) return new Response(null, { status: 404 })
  if (
    request.headers.get('content-type')?.split(';')[0].trim() !==
    'application/json'
  )
    return Response.json(
      { message: 'Ожидается запрос в формате JSON.' },
      { status: 415 }
    )
  if (Number(request.headers.get('content-length')) > maxBodyBytes)
    return Response.json(
      { message: 'Слишком большой запрос.' },
      { status: 413 }
    )
  const reader = request.body?.getReader()
  if (!reader)
    return Response.json({ message: 'Пустой запрос.' }, { status: 400 })
  let timer: ReturnType<typeof setTimeout> | undefined
  let size = 0
  try {
    const body = await Promise.race([
      (async () => {
        const decoder = new TextDecoder()
        let text = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > maxBodyBytes) throw new Error('size')
          text += decoder.decode(value, { stream: true })
        }
        return JSON.parse(text + decoder.decode())
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 5000)
      }),
    ])
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new Error('body')
    const origin = new URL(request.url).origin
    for (const key of ['callbackURL', 'redirectTo', 'errorCallbackURL']) {
      if (body[key] === undefined) continue
      if (
        typeof body[key] !== 'string' ||
        new URL(body[key], origin).origin !== origin
      )
        return Response.json(
          { message: 'Недопустимый адрес перенаправления.' },
          { status: 400 }
        )
    }
    const parsed = schemas[path].safeParse(body)
    if (!parsed.success)
      return Response.json(
        {
          code: 'VALIDATION_ERROR',
          message: 'Проверьте правильность заполнения полей.',
        },
        { status: 400 }
      )
    return JSON.stringify(
      Object.fromEntries(
        allowedFields
          .filter((key) => Object.hasOwn(parsed.data as object, key))
          .map((key) => [key, (parsed.data as Record<string, unknown>)[key]])
      )
    )
  } catch (error) {
    const status =
      size > maxBodyBytes
        ? 413
        : error instanceof Error && error.message === 'timeout'
          ? 408
          : 400
    return Response.json(
      { message: 'Не удалось прочитать запрос. Проверьте данные.' },
      { status }
    )
  } finally {
    clearTimeout(timer)
    void reader.cancel().catch(() => {})
  }
}
