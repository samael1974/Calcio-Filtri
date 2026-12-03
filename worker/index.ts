interface Environment {
  ASSETS: { fetch(request: Request): Promise<Response> }
  SYNC_CSV_URL?: string
}

const MAX_CSV_BYTES = 20 * 1024 * 1024
const statusHeader = 'X-Calcio-Sync'

export default {
  async fetch(request: Request, env: Environment): Promise<Response> {
    if (new URL(request.url).pathname !== '/api/sync') return env.ASSETS.fetch(request)
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
    const source = env.SYNC_CSV_URL ? URL.parse(env.SYNC_CSV_URL) : null
    if (!source || source.protocol !== 'https:' || source.username || source.password) return new Response(null, { status: 204 })
    const headers = { [statusHeader]: 'ready', 'Cache-Control': 'private, no-store' }
    if (request.method === 'HEAD') return new Response(null, { headers })
    try {
      const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(12_000) })
      if (!response.ok || response.headers.get('Content-Type')?.toLowerCase().includes('text/html') || !response.body) {
        return new Response('Fonte CSV non disponibile.', { status: 502 })
      }
      if (Number(response.headers.get('Content-Length')) > MAX_CSV_BYTES) {
        return new Response('CSV superiore a 20 MB.', { status: 413 })
      }
      const reader = response.body.getReader()
      let size = 0
      const decoder = new TextDecoder()
      const chunks = []
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_CSV_BYTES) {
          await reader.cancel()
          return new Response('CSV superiore a 20 MB.', { status: 413 })
        }
        chunks.push(decoder.decode(value, { stream: true }))
      }
      chunks.push(decoder.decode())
      return new Response(chunks.join(''), {
        headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
      })
    } catch { return new Response('Fonte CSV non raggiungibile.', { status: 502 }) }
  },
}
