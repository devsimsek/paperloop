// Copyright (C) 2026 devsimsek

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ask } from '../dist/index.js'

const sheet = { title: 'Practice', questions: [{ id: 'one', type: 'text', prompt: 'Hello?' }] }
const cli = (args, input) =>
  spawnSync(process.execPath, ['dist/cli.js', ...args], { input, encoding: 'utf8' })

test('stdin generates a document without mixing diagnostics into stdout', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'a.html')
  const run = cli(['--stdin', '-o', path], JSON.stringify(sheet))
  assert.equal(run.status, 0, run.stderr)
  assert.equal(run.stdout, '')
  assert.match(readFileSync(path, 'utf8'), /Practice/)
  assert.notEqual(cli(['--stdin', '-o', path], '{}').status, 0)
  assert.match(readFileSync(path, 'utf8'), /Practice/)
})
test('YAML and Markdown validation via stdin', () => {
  const yaml = 'title: Test\nquestions:\n  - id: a\n    type: text\n    prompt: Name'
  for (const input of [yaml, '# Example\n```yaml\n' + yaml + '\n```']) {
    const r = cli(['validate', '--stdin'], input)
    assert.equal(r.status, 0, r.stderr)
  }
})
test('wait returns one JSON payload and closes the listener', { timeout: 6000 }, async (t) => {
  const proc = spawn(process.execPath, ['dist/cli.js', '--stdin', '--wait', '--no-open'])
  t.after(() => proc.kill())
  const exit = once(proc, 'exit')
  let out = ''
  proc.stdout.on('data', (data) => (out += data))
  proc.stdin.end(JSON.stringify(sheet))
  const [message] = await once(proc.stderr, 'data')
  const url = message.toString().match(/http:\S+/)[0]
  const { origin } = new URL(url)
  assert.equal((await fetch(origin)).status, 404)
  assert.match(await (await fetch(url)).text(), /data-wait/)
  const post = (body, from = origin) =>
    fetch(url, {
      method: 'POST',
      headers: { origin: from, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  assert.equal((await post({}, 'https://example.com')).status, 403)
  assert.equal((await post({})).status, 400)
  const result = {
    version: 1,
    title: 'Practice',
    durationSeconds: 2,
    summary: { total: 1, answered: 1, skipped: 0 },
    questions: [{ ...sheet.questions[0], answer: 'Hi' }],
  }
  assert.equal(
    (await post({ ...result, summary: { total: 1, answered: 0, skipped: 1 } })).status,
    400,
  )
  assert.equal((await post(result)).status, 204)
  assert.equal((await exit)[0], 0)
  assert.deepEqual(JSON.parse(out), result)
  await assert.rejects(fetch(url))
})
test('CLI resources and examples work from the build', () => {
  assert.equal(JSON.parse(cli(['schema']).stdout).title, 'Paperloop worksheet v1')
  assert.match(cli(['skill']).stdout, /--stdin --wait/)
  for (const file of ['math.md', 'programming.yaml', 'language.json', 'interview.json']) {
    const r = cli(['validate', 'examples/' + file])
    assert.equal(r.status, 0, r.stderr)
  }
})
test('ask handles timeout and cancellation', async () => {
  await assert.rejects(ask(sheet, { open: false, timeoutMs: 20 }), /timeout/i)
  await assert.rejects(ask(sheet, { open: false, signal: AbortSignal.abort() }), /abort/i)
})
