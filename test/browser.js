// Copyright (C) 2026 devsimsek

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { render, ask } from '../dist/index.js'

// Firefox ships a WebDriver BiDi endpoint. Use a disposable profile.
async function browser(t) {
  const dir = await mkdtemp(join(tmpdir(), 'paperloop-'))
  const executable =
    process.env.FIREFOX ||
    (process.platform === 'darwin' ? '/Applications/Firefox.app/Contents/MacOS/firefox' : 'firefox')
  const child = spawn(executable, [
    '-headless',
    '-no-remote',
    '-profile',
    dir,
    '--remote-debugging-port',
    '0',
    'about:blank',
  ])
  let socket
  t.after(async () => {
    socket?.close()
    if (child.exitCode === null && child.kill()) await once(child, 'exit')
    await rm(dir, { recursive: true, force: true })
  })
  const url = await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('exit', () => reject(Error('Firefox exited')))
    createInterface({ input: child.stderr }).on('line', (line) => {
      const match = /WebDriver BiDi listening on (ws:\/\/\S+)/.exec(line)
      if (match) resolve(match[1])
    })
  })
  socket = new WebSocket(url + '/session')
  await once(socket, 'open')
  let id = 0
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const request = ++id
      socket.onmessage = ({ data }) => {
        const reply = JSON.parse(data)
        if (reply.id === request) reply.error ? reject(Error(reply.message)) : resolve(reply.result)
      }
      socket.send(JSON.stringify({ id: request, method, params }))
    })
  }
  await call('session.new', { capabilities: {} })
  const { context } = await call('browsingContext.create', { type: 'tab' })
  await call('browsingContext.setViewport', { context, viewport: { width: 375, height: 820 } })
  async function evaluate(expression) {
    const r = await call('script.evaluate', { target: { context }, expression, awaitPromise: true })
    if (r.exceptionDetails) throw Error(r.exceptionDetails.text)
    return r.result.value
  }
  async function open(sheet) {
    const file = join(dir, 'test.html')
    await writeFile(file, render(sheet))
    await call('browsingContext.navigate', {
      context,
      url: pathToFileURL(file).href,
      wait: 'complete',
    })
  }
  return {
    open,
    evaluate,
    visit: (url) => call('browsingContext.navigate', { context, url, wait: 'complete' }),
  }
}

test('browser submits to ask and the agent receives answers', { timeout: 45000 }, async (t) => {
  const { visit, evaluate } = await browser(t)
  t.diagnostic('Firefox ready for the submission test')
  const ready = Promise.withResolvers()
  const result = ask(
    { title: 'Logic', questions: [{ id: 'yn', type: 'boolean', prompt: 'Two is odd.' }] },
    { open: false, onReady: ready.resolve, timeoutMs: 8000 },
  )
  await visit(await ready.promise)
  await evaluate(
    `document.querySelectorAll('input')[1].click();document.querySelector('button[type=submit]').click()`,
  )
  assert.equal((await result).questions[0].answer, false)
})

test('countdown submits a mixed worksheet with exact grading', { timeout: 15000 }, async (t) => {
  const { open, evaluate } = await browser(t)
  await open({
    title: 'Mixed',
    settings: { timer: 2, theme: 'minimal', confidence: true },
    questions: [
      {
        id: '1',
        prompt: 'Pick both',
        type: 'multiple',
        options: ['A', 'B'],
        answerKey: ['B', 'A'],
      },
      {
        id: '2',
        prompt: 'Match',
        type: 'matching',
        items: ['First'],
        options: ['A', 'B'],
        answerKey: ['A'],
      },
      { id: '3', prompt: 'Fill', type: 'blanks', items: ['Second'], answerKey: ['B'] },
      { id: '4', prompt: 'Order', type: 'ordering', options: ['B', 'A'], answerKey: ['A', 'B'] },
      { id: '5', prompt: 'Print', type: 'code', answerKey: 'print(1)' },
      { id: '6', prompt: 'Describe', type: 'textarea' },
    ],
  })
  const json = await evaluate(`(async()=>{
    document.querySelectorAll('input[type=checkbox]').forEach(n=>n.click())
    const fields=document.querySelectorAll('fieldset')
    fields[0].querySelector('select').value='4'
    fields[1].querySelector('select').value='A'
    fields[2].querySelector('input').value='B'
    fields[3].querySelectorAll('select')[0].value='A'
    fields[3].querySelectorAll('select')[1].value='B'
    fields[4].querySelector('textarea').value='print(1)'
    await new Promise(resolve=>setTimeout(resolve,2700))
    return document.querySelector('[readonly]').value
  })()`)
  const result = JSON.parse(json)
  assert.deepEqual(result.summary, { total: 6, answered: 5, skipped: 1 })
  assert.equal(result.questions[0].confidence, 4)
  assert.equal(result.questions.filter((row) => row.correct).length, 5)
})

test(
  'mobile offline form, math, diagram, draft and clipboard fallback',
  { timeout: 20000 },
  async (t) => {
    const { open, evaluate } = await browser(t)
    const sheet = {
      title: 'Practice',
      settings: { requireExplanation: true },
      questions: [
        { id: 'x', type: 'text', prompt: 'Solve $x^2=4$ <img src=x>', answerKey: '2' },
        {
          id: 'y',
          type: 'choice',
          prompt: '```mermaid\nflowchart LR\n A --> B\n```',
          options: ['A', 'B'],
        },
      ],
    }
    await open(sheet)
    assert.equal(await evaluate('document.querySelectorAll(".katex").length'), 1)
    assert.equal(await evaluate('document.images.length'), 0)
    for (
      let i = 0;
      i < 40 && !(await evaluate('!!document.querySelector("iframe[data-ready]")'));
      i++
    )
      await delay(100)
    assert.equal(await evaluate('document.querySelector("iframe").dataset.ready'), 'true')
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
    await evaluate(
      `document.querySelector('input').value='2';document.querySelector('input').dispatchEvent(new Event('input',{bubbles:true}))`,
    )
    await open(sheet)
    assert.equal(await evaluate('document.querySelector("input").value'), '2')
    await evaluate(
      `document.querySelector('input[type=radio]').click();document.querySelector('button[type=submit]').click()`,
    )
    assert.equal(await evaluate('!!document.querySelector("textarea[readonly]")'), false)
    await evaluate(
      `document.querySelectorAll('textarea').forEach(el=>el.value='because');Object.defineProperty(navigator,'clipboard',{value:undefined});document.querySelector('button[type=submit]').click();document.querySelector('#copy').click()`,
    )
    const result = JSON.parse(await evaluate('document.querySelector("textarea[readonly]").value'))
    assert.equal(result.questions[0].correct, true)
    assert.equal(result.questions[1].answer, 'A')
    assert.equal(result.questions[1].explanation, 'because')
    assert.equal(
      await evaluate('document.activeElement.selectionEnd'),
      await evaluate('document.activeElement.value.length'),
    )
  },
)
