// Copyright (C) 2026 devsimsek

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { render } from './render.js'
import { validAnswer, type Worksheet, type Result } from './model.js'

export interface AskOptions {
  open?: boolean
  timeoutMs?: number
  signal?: AbortSignal
  onReady?: (url: string) => void
}

export function openBrowser(url: string) {
  const [command, ...args] =
    process.platform === 'darwin'
      ? ['open']
      : process.platform === 'win32'
        ? ['rundll32.exe', 'url.dll,FileProtocolHandler']
        : ['xdg-open']
  const child = spawn(command, [...args, url], { stdio: 'ignore', detached: true })
  const warn = () => console.error('Could not launch the browser. Open the URL above.')
  child.on('error', warn)
  child.on('exit', (code) => {
    if (code) warn()
  })
  child.unref()
}

function isResult(data: Result, sheet: Worksheet) {
  if (
    data?.version !== 1 ||
    data.title !== sheet.title ||
    !Number.isSafeInteger(data.durationSeconds) ||
    data.durationSeconds < 0 ||
    !Array.isArray(data.questions) ||
    data.questions.length !== sheet.questions.length ||
    data.summary?.total !== sheet.questions.length
  )
    return false
  const remaining = new Map(sheet.questions.map((q) => [q.id, q]))
  let answered = 0
  for (const row of data.questions) {
    const q = remaining.get(row?.id)
    if (!q || row.type !== q.type || row.prompt !== q.prompt) return false
    remaining.delete(row.id)
    const a = row.answer
    if (a === null) continue
    if (!validAnswer(q, a, true)) return false
    if (!Array.isArray(a) || a.every((v) => v.trim())) answered++
  }
  return (
    data.summary.answered === answered && data.summary.skipped === sheet.questions.length - answered
  )
}

export async function ask(input: Worksheet, options: AskOptions = {}): Promise<Result> {
  const { signal, timeoutMs = Math.max(3600000, ((input?.settings?.timer ?? 0) + 300) * 1000) } =
    options
  signal?.throwIfAborted()
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647)
    throw Error('Invalid timeout')
  const html = render(input).replace('<body>', '<body data-wait>')
  const path = '/' + randomUUID()
  return new Promise((resolve, reject) => {
    let origin = ''
    let done = false
    const server = createServer(async (req, res) => {
      const end = (status: number) => res.writeHead(status).end()
      if (done || req.url !== path || `http://${req.headers.host}` !== origin) return end(404)
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Frame-Options', 'DENY')
      if (req.method === 'GET')
        return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
      if (req.method !== 'POST') return end(405)
      if (req.headers.origin !== origin) return end(403)
      if (req.headers['content-type'] !== 'application/json') return end(415)
      try {
        const chunks: Buffer[] = []
        let length = 0
        for await (const part of req) {
          length += part.length
          if (length > 8 * 1024 * 1024) return end(413)
          chunks.push(part)
        }
        const result = JSON.parse(Buffer.concat(chunks).toString())
        if (!isResult(result, input)) return end(400)
        if (done) return end(409)
        done = true
        res.once('finish', () => {
          cleanup()
          resolve(result)
        })
        end(204)
      } catch {
        end(400)
      }
    })
    const abort = () => fail(signal?.reason)
    const timer = setTimeout(() => fail(Error('Paperloop timeout')), timeoutMs)
    function cleanup() {
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      server.close()
      server.closeAllConnections()
    }
    function fail(error: unknown) {
      cleanup()
      reject(error)
    }
    signal?.addEventListener('abort', abort, { once: true })
    server.on('error', fail)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') return fail(Error('No listening address'))
      origin = `http://127.0.0.1:${address.port}`
      try {
        options.onReady?.(origin + path)
        if (options.open !== false) openBrowser(origin + path)
      } catch (error) {
        fail(error)
      }
    })
  })
}
