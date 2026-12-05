import { mock } from 'bun:test'

export function mockFetch<Input = Parameters<typeof fetch>[0]>(
  handler: (
    input: Input,
    init: RequestInit & { headers: Headers }
  ) => Response | Promise<Response> = () => {
    throw new Error('Unexpected request')
  }
) {
  const stub = mock(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
      handler(input as Input, { ...init, headers: new Headers(init?.headers) })
  )
  return Object.assign(stub, { preconnect: mock(() => {}) })
}
