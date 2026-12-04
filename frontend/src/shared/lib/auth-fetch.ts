export const fetchAuth: typeof fetch = async (input, options) => {
  const timeout = AbortSignal.timeout(35000)
  const signal = options?.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout
  try {
    return await fetch(input, { ...options, signal })
  } catch {
    throw new Error(
      'Не удалось связаться с сервисом авторизации. Попробуйте ещё раз.'
    )
  }
}
