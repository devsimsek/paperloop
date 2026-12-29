#!/usr/bin/env node
// Copyright (C) 2026 devsimsek

import { parseArgs } from 'node:util'
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { text } from 'node:stream/consumers'
import { extname, resolve, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ask, parse, render, validate, type Worksheet } from './index.js'
import { openBrowser } from './wait.js'

const resource = (file: string) => readFile(new URL('../' + file, import.meta.url), 'utf8')
function seconds(value: string) {
  const match = /^(\d+)([smh]?)$/.exec(value)
  if (!match) throw Error('Expected seconds, 30m or 1h')
  return Number(match[1]) * (match[2] === 'h' ? 3600 : match[2] === 'm' ? 60 : 1)
}

async function main() {
  const { values: v, positionals: args } = parseArgs({
    allowPositionals: true,
    options: {
      stdin: { type: 'boolean' },
      open: { type: 'boolean' },
      'no-open': { type: 'boolean' },
      wait: { type: 'boolean' },
      output: { type: 'string', short: 'o' },
      compact: { type: 'boolean' },
      theme: { type: 'string' },
      timer: { type: 'string' },
      timeout: { type: 'string' },
      exam: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  })
  if (v.version) return console.log(JSON.parse(await resource('package.json')).version)
  if (v.help || (!args.length && !v.stdin && process.stdin.isTTY))
    return console.log(`paperloop <file.json|yaml|md> | --stdin
  -o, --output FILE   Save a standalone worksheet
  --open              Launch the browser
  --wait              Open a local session and print submitted JSON
  --no-open           Show the URL without launching a browser
  --compact           Return answers by ID with --wait
  --timeout 1h        Listener lifetime (seconds, m, h)
  --theme NAME        academic, minimal, terminal
  --timer 30m         Submit when time expires
  --exam              Omit hints and answer keys
  init | demo | validate [file] | schema | skill | --version

Copyright (C) 2026 devsimsek`)
  const command = args[0]
  if (command === 'schema' || command === 'skill')
    return process.stdout.write(
      await resource(command === 'schema' ? 'schema.json' : 'skills/paperloop/SKILL.md'),
    )
  if (command === 'init') {
    await writeFile(v.output ?? 'questions.json', await resource('examples/language.json'), {
      flag: 'wx',
    })
    return
  }
  const demo = command === 'demo'
  if (command === 'validate' || demo) args.shift()
  const file = args[0]
  if (args.length > 1 || (v.stdin && file) || (demo && (file || v.stdin)))
    throw Error('Choose a single worksheet source')
  if (v.wait && v.output) throw Error('Use --wait or --output separately')
  if (!v.wait && (v.compact || v.timeout)) throw Error('--compact and --timeout require --wait')
  if (!file && !demo && process.stdin.isTTY) throw Error('Pipe a worksheet to stdin')
  const source = demo
    ? await resource('examples/language.json')
    : file
      ? await readFile(file, 'utf8')
      : await text(process.stdin)
  const sheet = parse(source, file ? extname(file).slice(1).toLowerCase() || 'auto' : 'auto')
  const s = (sheet.settings ??= {})
  if (v.theme !== undefined) s.theme = v.theme as NonNullable<Worksheet['settings']>['theme']
  if (v.exam) s.exam = true
  if (v.timer !== undefined) s.timer = seconds(v.timer)
  validate(sheet)
  if (command === 'validate') return console.error('Valid worksheet')
  if (v.wait) {
    const controller = new AbortController()
    const cancel = () => controller.abort(Error('Cancelled'))
    process.once('SIGINT', cancel)
    try {
      const result = await ask(sheet, {
        open: !v['no-open'],
        signal: controller.signal,
        timeoutMs: v.timeout === undefined ? undefined : seconds(v.timeout) * 1000,
        onReady: (url) => console.error(url),
      })
      const output = v.compact
        ? Object.fromEntries(
            result.questions.map((q) => [q.id, { a: q.answer, e: q.explanation, c: q.confidence }]),
          )
        : result
      console.log(JSON.stringify(output))
    } finally {
      process.off('SIGINT', cancel)
    }
    return
  }
  const path = v.output
    ? resolve(v.output)
    : resolve(
        await mkdtemp(resolve(tmpdir(), 'paperloop-')),
        (file ? basename(file, extname(file)) : 'paperloop') + '.html',
      )
  if (file && resolve(file) === path) throw Error('Output must differ from input')
  await writeFile(path, render(sheet), { flag: 'wx' })
  const url = pathToFileURL(path).href
  console.error(url)
  if ((demo || v.open) && !v['no-open']) openBrowser(url)
}
main().catch((error) => {
  console.error('paperloop:', error.message)
  process.exitCode = 1
})
