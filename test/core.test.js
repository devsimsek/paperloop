// Copyright (C) 2026 devsimsek

import test from 'node:test'
import assert from 'node:assert/strict'
import { render } from '../dist/index.js'
import {readFileSync} from 'node:fs'

test('the published package only needs YAML at runtime',()=>{
  const pkg=JSON.parse(readFileSync('package.json','utf8'))
  assert.deepEqual(Object.keys(pkg.dependencies),['yaml'])
})

const question = { id: 'a', type: 'text', prompt: 'Name a prime.' }
const sheet = { title: 'Math', questions: [question] }

test('rejects keys the form cannot produce', () => {
  for (const partial of [
    { type: 'choice', options: ['a', 'b'], answerKey: 'c' },
    { type: 'ordering', options: ['a', 'b'], answerKey: ['a', 'a'] },
    { type: 'matching', options: ['a', 'b'], items: ['1', '2'], answerKey: ['b'] },
    { type: 'multiple', options: ['a', 'b'], answerKey: [] },
    { type: 'blanks', items: ['1'], answerKey: ['a', 'b'] },
  ])
    assert.throws(() => render({ ...sheet, questions: [{ ...question, ...partial }] }), /answerKey/)
})

test('embed only the renderers in use, strip exam solutions', () => {
  const plain = render(sheet)
  assert.ok(plain.length < 60000)
  const rich = render({
    ...sheet,
    settings: { exam: true },
    questions: [
      {
        ...question,
        prompt: '$x$\n```mermaid\ngraph LR; A-->B\n```',
        hint: 'classified-hint',
        answerKey: 'secret-key-value',
      },
    ],
  })
  assert.doesNotMatch(rich, /classified-hint|secret-key-value/)
  assert.match(rich, /data:font\/woff2/)
  assert.match(rich, /id="mermaid-source"/)
})

test('render produces standalone HTML with inert question data', () => {
  const html = render({ ...sheet, title: '</script><img src=x>' })
  assert.match(html, /<!doctype html>/i)
  assert.doesNotMatch(html, /<img|<script src|<link rel="stylesheet"/i)
  assert.match(html, /Name a prime/)
})

test('rejects ambiguous or incomplete input before rendering', () => {
  assert.throws(() => render({ ...sheet, questions: [question, question] }), /duplicate/i)
  assert.throws(() => render({ ...sheet, questions: [{ ...question, type: 'choice' }] }), /options/)
  assert.throws(() => render({ ...sheet, settings: { timer: -1 } }), /timer/)
  assert.throws(() => render({ ...sheet, version: 2 }), /version/)
})
