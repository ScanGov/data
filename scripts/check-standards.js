#!/usr/bin/env node
// Enforces the cross-reference rules in standards/ARCHITECTURE.md between
// standards/audits.json and standards/guidance.json:
//   1. every guidance entry's standards[].url (without the leading /) is an attribute key
//   2. every attribute's guidance[].url (without the leading /) is a guidance key
//   3. every guidance entry's topics[] value is a top-level audits.json topic key
//   4. displayName in a cross-reference matches the canonical displayName
//   5. every attribute's scorekey equals its key (the auditor and my.scangov.com
//      syncs refuse the file otherwise), and no attribute key is also a topic key
//      (standards.scangov.org builds /<topic>/ and /<attribute>/ at the same level)
//   6. an attribute's optional wcag field has a basis, at least one evidence
//      link and, when related, a note; and a level of A, AA or AAA, a version,
//      and at least one criterion with num, name and id (written by
//      scripts/apply-wcag-levels.js)
//   7. an attribute's optional shortName is plain text of 40 characters or
//      fewer, with no < > [ ], differs from its displayName, and is unique
//      within its topic (against other shortNames and displayNames shown in
//      its place)
// Exits non-zero with every violation listed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const audits = JSON.parse(fs.readFileSync(path.join(root, 'standards/audits.json'), 'utf8'))
const guidance = JSON.parse(fs.readFileSync(path.join(root, 'standards/guidance.json'), 'utf8'))

const strip = (url) => String(url || '').replace(/^\//, '').replace(/\/$/, '')
const problems = []

const topics = Object.keys(audits)
const attributes = new Map()
for (const topic of topics) {
  for (const attr of audits[topic].attributes || []) {
    if (attributes.has(attr.key)) problems.push(`duplicate attribute key ${attr.key} (${attributes.get(attr.key).topic} and ${topic})`)
    attributes.set(attr.key, { topic, attr })
    if (attr.scorekey !== undefined && attr.scorekey !== attr.key) problems.push(`${topic}/${attr.key}: scorekey "${attr.scorekey}" must equal key`)
    if (topics.includes(attr.key)) problems.push(`${topic}/${attr.key}: attribute key collides with topic key ${attr.key}`)
    if (attr.wcag !== undefined) {
      const w = attr.wcag
      if (!['A', 'AA', 'AAA'].includes(w.level)) problems.push(`${topic}/${attr.key}: wcag.level "${w.level}" must be A, AA or AAA`)
      if (!['2.0', '2.1', '2.2'].includes(w.version)) problems.push(`${topic}/${attr.key}: wcag.version "${w.version}" must be 2.0, 2.1 or 2.2`)
      if (!Array.isArray(w.criteria) || !w.criteria.length) problems.push(`${topic}/${attr.key}: wcag.criteria must list at least one criterion`)
      for (const c of w.criteria || []) {
        if (!/^\d\.\d\.\d+$/.test(c.num || '') || !c.name || !c.id) problems.push(`${topic}/${attr.key}: wcag criterion ${JSON.stringify(c)} needs num, name and id`)
      }
      if (!['axe', 'wcag-text', 'tools'].includes(w.basis)) problems.push(`${topic}/${attr.key}: wcag.basis "${w.basis}" must be axe, wcag-text or tools`)
      if (Boolean(w.related) === (w.basis === 'axe')) problems.push(`${topic}/${attr.key}: wcag.related must be set exactly when wcag.basis is not axe`)
      if (w.related && !w.note) problems.push(`${topic}/${attr.key}: a related wcag mapping needs a note saying why the link is loose`)
      if (w.note !== undefined && (typeof w.note !== 'string' || !w.note.trim())) problems.push(`${topic}/${attr.key}: wcag.note must be a non-empty string`)
      if (!Array.isArray(w.evidence) || !w.evidence.length) problems.push(`${topic}/${attr.key}: wcag.evidence must list at least one source`)
      for (const e of w.evidence || []) {
        if (!e.label || !/^https:\/\//.test(e.url || '')) problems.push(`${topic}/${attr.key}: wcag evidence ${JSON.stringify(e)} needs a label and an https url`)
      }
    }
  }
}

for (const topic of topics) {
  const seen = new Map()
  for (const attr of audits[topic].attributes || []) {
    if (attr.shortName !== undefined) {
      const s = attr.shortName
      if (typeof s !== 'string' || !s.trim() || s !== s.trim()) problems.push(`${topic}/${attr.key}: shortName must be a non-empty string with no leading or trailing spaces`)
      else {
        if (s.length > 40) problems.push(`${topic}/${attr.key}: shortName "${s}" is ${s.length} characters; keep it to 40 or fewer`)
        if (/[<>[\]]/.test(s)) problems.push(`${topic}/${attr.key}: shortName "${s}" must not contain < > [ or ]`)
        if (s === attr.displayName) problems.push(`${topic}/${attr.key}: shortName equals displayName; leave it out`)
      }
    }
    const shown = String(attr.shortName || attr.displayName || '').toLowerCase()
    if (seen.has(shown)) problems.push(`${topic}/${attr.key}: name "${attr.shortName || attr.displayName}" is also used by ${seen.get(shown)}`)
    else seen.set(shown, attr.key)
  }
}

const guidanceByKey = new Map(guidance.map((g) => [g.key, g]))

for (const g of guidance) {
  for (const t of g.topics || []) {
    if (!topics.includes(t)) problems.push(`guidance ${g.key}: topic "${t}" is not a topic in audits.json`)
  }
  for (const s of g.standards || []) {
    const key = strip(s.url)
    const found = attributes.get(key)
    if (!found) problems.push(`guidance ${g.key}: standards url ${s.url} is not an attribute key`)
    else if (s.displayName && s.displayName !== found.attr.displayName) problems.push(`guidance ${g.key}: standards displayName "${s.displayName}" for ${key} should be "${found.attr.displayName}"`)
  }
}

for (const [key, { topic, attr }] of attributes) {
  for (const ref of attr.guidance || []) {
    const gkey = strip(ref.url)
    const g = guidanceByKey.get(gkey)
    if (!g) problems.push(`${topic}/${key}: guidance url ${ref.url} is not a guidance key`)
    else if (ref.displayName && ref.displayName !== g.displayName) problems.push(`${topic}/${key}: guidance displayName "${ref.displayName}" for ${gkey} should be "${g.displayName}"`)
  }
}

if (problems.length) {
  console.error(`check-standards: ${problems.length} problem(s)`)
  for (const p of problems) console.error('  - ' + p)
  process.exit(1)
}
console.log(`check-standards: ok (${topics.length} topics, ${attributes.size} attributes, ${guidance.length} guidance entries)`)
