// Copyright (C) 2026 devsimsek

export interface Question {
  id: string
  prompt: string
  type:
    | 'text'
    | 'textarea'
    | 'choice'
    | 'multiple'
    | 'boolean'
    | 'code'
    | 'blanks'
    | 'matching'
    | 'ordering'
  tags?: string[]
  options?: string[]
  items?: string[]
  explanation?: boolean
  hint?: string
  answerKey?: string | string[] | boolean
}

export interface Worksheet {
  version?: 1
  title: string
  description?: string
  language?: string
  settings?: {
    requireExplanation?: boolean
    explanations?: 'off' | 'optional' | 'required'
    theme?: 'academic' | 'minimal' | 'terminal'
    confidence?: boolean
    timer?: number
    shuffle?: boolean
    exam?: boolean
    drafts?: boolean
  }
  questions: Question[]
}

export interface Answer extends Pick<Question, 'id' | 'prompt' | 'tags' | 'type'> {
  answer: string | string[] | boolean | null
  explanation?: string
  confidence?: number
  correct?: boolean
}

export interface Result {
  version: 1
  title: string
  durationSeconds: number
  summary: { total: number; answered: number; skipped: number }
  questions: Answer[]
}

function check(ok: unknown, field: string): asserts ok {
  if (!ok) throw new Error(`Invalid ${field}`)
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string' && v.trim())
}

export function validAnswer(q: Question, value: unknown, partial = false): boolean {
  if (q.type === 'boolean') return typeof value === 'boolean'
  if (q.type === 'choice') return typeof value === 'string' && !!q.options?.includes(value)
  if (['text', 'textarea', 'code'].includes(q.type))
    return typeof value === 'string' && !!value.trim()
  if (!Array.isArray(value) || !value.length || !value.every((v) => typeof v === 'string'))
    return false
  if (!partial && !strings(value)) return false
  const selected = value.filter((v) => v !== '')
  if (q.type !== 'blanks' && !selected.every((v) => q.options?.includes(v))) return false
  if (q.type === 'multiple') return strings(value) && new Set(value).size === value.length
  if (q.type === 'ordering')
    return (
      value.length === q.options?.length && (partial || new Set(selected).size === selected.length)
    )
  return value.length === q.items?.length
}

export function validate(data: unknown): asserts data is Worksheet {
  const sheet = data as Worksheet
  check(sheet && typeof sheet.title === 'string' && sheet.title.trim(), 'title')
  check(sheet.version === undefined || sheet.version === 1, 'version')
  for (const key of ['description', 'language'] as const)
    check(sheet[key] === undefined || typeof sheet[key] === 'string', key)
  const s = sheet.settings
  if (s !== undefined) {
    check(s && typeof s === 'object' && !Array.isArray(s), 'settings')
    for (const key of ['confidence', 'requireExplanation', 'shuffle', 'exam', 'drafts'] as const)
      check(s[key] === undefined || typeof s[key] === 'boolean', `settings.${key}`)
    if (s.timer !== undefined) check(Number.isSafeInteger(s.timer) && s.timer > 0, 'timer')
    if (s.theme !== undefined) check(['academic', 'minimal', 'terminal'].includes(s.theme), 'theme')
    if (s.explanations !== undefined)
      check(['off', 'optional', 'required'].includes(s.explanations), 'explanations')
  }
  check(Array.isArray(sheet.questions) && sheet.questions.length, 'questions')
  const ids = new Set()
  for (const [i, q] of sheet.questions.entries()) {
    const path = `questions[${i}]`
    check(q && typeof q.id === 'string' && q.id.trim(), `${path}.id`)
    check(!ids.has(q.id), `duplicate ${path}.id`)
    ids.add(q.id)
    check(typeof q.prompt === 'string' && q.prompt.trim(), `${path}.prompt`)
    check(
      [
        'text',
        'textarea',
        'choice',
        'multiple',
        'boolean',
        'code',
        'blanks',
        'matching',
        'ordering',
      ].includes(q.type),
      `${path}.type`,
    )
    if (q.tags !== undefined) check(strings(q.tags), `${path}.tags`)
    if (q.hint !== undefined) check(typeof q.hint === 'string', `${path}.hint`)
    if (q.explanation !== undefined)
      check(typeof q.explanation === 'boolean', `${path}.explanation`)
    if (q.options !== undefined || ['choice', 'multiple', 'matching', 'ordering'].includes(q.type))
      check(
        strings(q.options) && q.options.length >= 2 && new Set(q.options).size === q.options.length,
        `${path}.options`,
      )
    if (q.items !== undefined || ['blanks', 'matching'].includes(q.type))
      check(strings(q.items) && q.items.length, `${path}.items`)
    if (q.answerKey !== undefined) check(validAnswer(q, q.answerKey), `${path}.answerKey`)
  }
}
