// Copyright (C) 2026 devsimsek

import { readFileSync } from 'node:fs'
import { validate, type Worksheet } from './model.js'

function library(name: 'katex' | 'mermaid') {
  return readFileSync(new URL(`./${name}.fragment`, import.meta.url), 'utf8')
}

export function render(input: Worksheet): string {
  validate(input)
  const questions = input.questions.map(({ hint, answerKey, ...q }) =>
    input.settings?.exam ? q : { ...q, hint, answerKey },
  )
  const data = JSON.stringify({ ...input, questions }).replaceAll('<', '\\u003c')
  const text = [
    input.description,
    ...questions.flatMap((q) => [
      q.prompt,
      'hint' in q ? q.hint : '',
      ...(q.options ?? []),
      ...(q.items ?? []),
    ]),
  ].join('\n')
  const math = /\$\$?[^$]+\$\$?|\\\(|\\\[/.test(text) ? library('katex') : ''
  const diagrams = /```mermaid\s/.test(text) ? library('mermaid') : ''
  const asset = (name: string) =>
    readFileSync(new URL('../assets/' + name, import.meta.url), 'utf8')
  return `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; font-src data:; frame-src 'self' about:; connect-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Paperloop</title>
<style>${asset('paper.css')}</style>
<body><main></main>
${math}${diagrams}
<script type="application/json" id="sheet">${data}</script>
<script>${asset('worksheet.js')}</script></body></html>`
}
