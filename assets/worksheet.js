// Copyright (C) 2026 devsimsek

'use strict'
const sheet = JSON.parse(document.querySelector('#sheet').textContent)
const settings = sheet.settings || {}
const main = document.querySelector('main')
const root = document.documentElement
root.lang = sheet.language || 'en'
root.dataset.theme = settings.theme || 'academic'
root.dataset.mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
document.title = sheet.title + ' | Paperloop'

function add(parent, tag, text, props = {}) {
  const node = Object.assign(document.createElement(tag), props)
  if (text != null) node.textContent = text
  parent.append(node)
  return node
}

// Keep diagram code and generated SVG outside the form's origin.
function diagram(parent, source) {
  const frame = add(parent, 'iframe', null, { title: 'Diagram' })
  frame.setAttribute('sandbox', 'allow-scripts')
  const bundle = document.getElementById('mermaid-source').textContent
  const code = JSON.stringify(source).replaceAll('<', '\\u003c')
  window.addEventListener('message', (event) => {
    if (event.source !== frame.contentWindow || !event.data) return
    frame.height = String(Math.min(1400, Math.max(60, Number(event.data.height) || 120)))
    frame.dataset.ready = String(event.data.ok === true)
  })
  frame.srcdoc = `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src data: 'unsafe-inline'; style-src 'unsafe-inline'">
    <style>body{margin:0;text-align:center;background:white}svg{max-width:100%;height:auto}pre{white-space:pre-wrap}</style>
    <body><div></div>\x3cscript src="data:text/javascript;base64,${bundle}">\x3c/script>
    \x3cscript>
    const target=document.querySelector('div'), source=${code};
    (async()=>{
      let ok=false;
      try {
        mermaid.initialize({startOnLoad:false,securityLevel:'strict',suppressErrorRendering:true,htmlLabels:false});
        const {svg}=await mermaid.render('figure',source);
        target.innerHTML=svg;
        ok=true;
      } catch {
        target.appendChild(document.createElement('pre')).textContent=source;
      }
      new ResizeObserver(()=>parent.postMessage({height:target.offsetHeight+4,ok},'*')).observe(target);
    })()
    \x3c/script>`
}

function rich(parent, text) {
  const pattern =
    /```mermaid\s+([\s\S]*?)```|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\((.+?)\\\)|(?<!\\)\$([^$\n]+?)\$/g
  let end = 0
  for (const match of text.matchAll(pattern)) {
    parent.append(text.slice(end, match.index))
    if (match[1] !== undefined) diagram(parent, match[1])
    else {
      try {
        katex.render(match.slice(2).find(Boolean), add(parent, 'span'), {
          displayMode: !!(match[2] || match[3]),
          trust: false,
          maxSize: 20,
          maxExpand: 500,
        })
      } catch {
        parent.append(match[0])
      }
    }
    end = match.index + match[0].length
  }
  parent.append(text.slice(end))
}

const toolbar = add(main, 'header')
add(toolbar, 'strong', 'Paperloop')
const progress = add(toolbar, 'span')
const clock = add(toolbar, 'time')
const mode = add(toolbar, 'button', null, { type: 'button' })
function appearance() {
  mode.textContent = root.dataset.mode === 'dark' ? 'Light mode' : 'Dark mode'
}
mode.onclick = () => {
  root.dataset.mode = root.dataset.mode === 'dark' ? 'light' : 'dark'
  appearance()
}
appearance()
const meter = add(main, 'progress', null, {
  max: sheet.questions.length,
  value: 0,
  ariaLabel: 'Answered',
})
add(main, 'h1', sheet.title)
if (sheet.description) rich(add(main, 'p'), sheet.description)
const form = add(main, 'form')
const key = 'paperloop:' + JSON.stringify(sheet)
let draft = {}
function storage(action) {
  if (settings.drafts !== false)
    try {
      action(localStorage)
    } catch {}
}
storage((store) => {
  draft = JSON.parse(store.getItem(key)) || {}
})
const started = Number(draft.started) || Date.now()
const elapsed = () => Math.floor((Date.now() - started) / 1000)
const fields = []

function answerField(parent, q, index, saved) {
  const name = 'q' + index
  if (['choice', 'multiple', 'boolean'].includes(q.type)) {
    const multi = q.type === 'multiple'
    const choices = q.type === 'boolean' ? [true, false] : q.options
    const nodes = choices.map((value) => {
      const label = add(parent, 'label', null, { className: 'option' })
      const input = add(label, 'input', null, {
        type: multi ? 'checkbox' : 'radio',
        name,
        checked: multi ? Array.isArray(saved) && saved.includes(value) : saved === value,
      })
      rich(add(label, 'span'), String(value))
      return input
    })
    return () => {
      const values = choices.filter((_, i) => nodes[i].checked)
      return multi ? (values.length ? values : null) : (values[0] ?? null)
    }
  }
  if (['matching', 'blanks', 'ordering'].includes(q.type)) {
    const ordering = q.type === 'ordering'
    const inputs = (ordering ? q.options : q.items).map((item, i) => {
      const label = add(parent, 'label')
      rich(label, ordering ? `Position ${i + 1}` : item)
      const field = add(label, q.type === 'blanks' ? 'input' : 'select')
      if (field.tagName === 'SELECT') {
        add(field, 'option', 'Choose…', { value: '' })
        for (const value of q.options) add(field, 'option', value, { value })
      }
      field.value = saved?.[i] ?? ''
      return field
    })
    return () => {
      const values = inputs.map((node) => node.value)
      if (ordering)
        for (const node of inputs)
          node.setCustomValidity(
            node.value && values.indexOf(node.value) !== values.lastIndexOf(node.value)
              ? 'Use each option once.'
              : '',
          )
      return values.some((v) => v.trim()) ? values : null
    }
  }
  const input = add(parent, q.type === 'text' ? 'input' : 'textarea', null, {
    ariaLabel: 'Answer',
    placeholder: 'Your answer',
    value: saved ?? '',
    className: q.type,
  })
  return () => (input.value.trim() ? input.value : null)
}

const questions = [...sheet.questions]
if (settings.shuffle)
  for (let i = questions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[questions[i], questions[j]] = [questions[j], questions[i]]
  }
for (const [i, q] of questions.entries()) {
  const field = add(form, 'fieldset')
  const legend = add(field, 'legend')
  add(legend, 'b', String(i + 1).padStart(2, '0'))
  rich(add(legend, 'span'), q.prompt)
  if (q.hint) {
    const details = add(field, 'details')
    add(details, 'summary', 'Hint')
    rich(add(details, 'p'), q.hint)
  }
  const previous = draft.questions?.find((row) => row.id === q.id)
  const read = answerField(field, q, i, previous?.answer)
  const required = settings.requireExplanation || settings.explanations === 'required'
  let explanation, confidence
  if (required || (q.explanation ?? settings.explanations === 'optional')) {
    explanation = add(
      add(field, 'label', 'Explain your reasoning' + (required ? ' (required)' : '')),
      'textarea',
      null,
      {
        rows: 2,
        required: !!required,
        value: previous?.explanation ?? '',
      },
    )
  }
  if (settings.confidence) {
    confidence = add(add(field, 'label', 'Confidence (1 to 5)'), 'select')
    add(confidence, 'option', 'Unrated', { value: '' })
    for (let n = 1; n <= 5; n++) add(confidence, 'option', n)
    confidence.value = previous?.confidence || ''
  }
  fields.push(() => {
    const { id, type, prompt, tags } = q
    const answer = read()
    return {
      id,
      type,
      prompt,
      tags,
      answer,
      explanation: explanation?.value,
      confidence: Number(confidence?.value) || undefined,
    }
  })
}
const submit = add(form, 'button', 'Submit answers', { type: 'submit' })
function complete(row) {
  return Array.isArray(row.answer) ? row.answer.every((v) => v.trim()) : row.answer !== null
}
function update() {
  const rows = fields.map((read) => read())
  meter.value = rows.filter(complete).length
  progress.textContent = `${meter.value} / ${meter.max}`
  storage((store) => store.setItem(key, JSON.stringify({ started, questions: rows })))
}
form.oninput = update
update()
form.onkeydown = (event) => {
  if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault()
  if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const field = event.target.closest('fieldset')
  const next = event.key === 'ArrowDown' ? field?.nextElementSibling : field?.previousElementSibling
  next?.querySelector('input,textarea,select')?.focus()
}
let interval
if (settings.timer) {
  const tick = () => {
    const left = Math.max(0, settings.timer - elapsed())
    clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
    if (!left) finish()
  }
  interval = setInterval(tick, 500)
  tick()
}
form.onsubmit = (event) => {
  event.preventDefault()
  finish()
}
function finish() {
  clearInterval(interval)
  form.hidden = true
  const rows = fields.map((read) => read())
  const answered = rows.filter(complete).length
  rows.forEach((row, i) => {
    const expected = questions[i].answerKey
    if (expected === undefined) return
    const normalize = (v) =>
      JSON.stringify(row.type === 'multiple' && Array.isArray(v) ? [...v].sort() : v)
    row.correct = normalize(row.answer) === normalize(expected)
  })
  const result = {
    version: 1,
    title: sheet.title,
    durationSeconds: elapsed(),
    summary: { total: rows.length, answered, skipped: rows.length - answered },
    questions: rows,
  }
  const json = JSON.stringify(result, null, 2)
  storage((store) => store.removeItem(key))
  const graded = rows.filter((row) => row.correct !== undefined)
  const heading = add(main, 'h2', `${answered} of ${rows.length} answered`, { tabIndex: -1 })
  if (graded.length)
    add(main, 'p', `${graded.filter((r) => r.correct).length} of ${graded.length} correct`)
  const status = add(main, 'p', 'Copy the JSON or download your answers.', { role: 'status' })
  const copy = add(main, 'button', 'Copy JSON', { id: 'copy' })
  add(main, 'a', 'Download JSON', {
    download: 'answers.json',
    href: URL.createObjectURL(new Blob([json], { type: 'application/json' })),
  })
  const output = add(main, 'textarea', null, {
    value: json,
    readOnly: true,
    rows: 14,
    ariaLabel: 'Answers JSON',
  })
  heading.focus()
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(json)
      copy.textContent = 'Copied'
    } catch {
      output.focus()
      output.select()
      status.textContent = 'Press Ctrl+C or Command+C to copy the selected JSON.'
    }
  }
  if (document.body.hasAttribute('data-wait')) {
    status.textContent = 'Sending answers…'
    fetch(location.href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: json,
    })
      .then((response) => {
        if (!response.ok) throw Error()
        status.textContent = 'Answers sent. You can close this tab.'
      })
      .catch(() => {
        status.textContent = 'Could not send answers. Copy or download the JSON.'
      })
  }
}
