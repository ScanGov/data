#!/usr/bin/env node
// Writes the `wcag` field on audit attributes in standards/audits.json.
//
//   node scripts/apply-wcag-levels.js
//
// The field says which WCAG success criteria a failure of the audit fails:
//
//   "wcag": {
//     "level": "AA",            lowest level among the criteria
//     "version": "2.2",         WCAG version that introduced that criterion
//     "related": true,          only on audits mapped by hand (see below)
//     "criteria": [{ "num": "2.5.8", "name": "Target Size (Minimum)", "id": "target-size-minimum" }]
//   }
//
// `id` is the W3C slug: https://www.w3.org/WAI/WCAG22/Understanding/<id>
//
// Where the mapping comes from:
//   - AXE: the success criterion tags (wcag412 and so on) on the axe-core rule
//     with the same id as the attribute key. Checked against axe-core 4.10.3,
//     4.13.0 and 4.14.0. `title` is Lighthouse's `document-title` audit, the
//     same axe rule as the accessibility attribute of that name.
//   - RELATED: mapped by hand from the WCAG text. The audit and the criterion
//     overlap, but a failed audit does not always fail the criterion, so sites
//     word these as "Related to".
//   - Attributes in neither list have no WCAG criterion and get no field.
//     That includes the axe rules tagged `best-practice`.
//
// Evidence for every entry: my.scangov.com docs/wcag-level-classification.md
//
// The script edits the file as text, because audits.json does not round-trip
// through JSON.stringify. It is safe to re-run: an existing field is replaced.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// From https://www.w3.org/WAI/WCAG22/wcag.json
const CRITERIA = {
  '1.1.1': { name: 'Non-text Content', id: 'non-text-content', level: 'A', since: '2.0' },
  '1.2.2': { name: 'Captions (Prerecorded)', id: 'captions-prerecorded', level: 'A', since: '2.0' },
  '1.3.1': { name: 'Info and Relationships', id: 'info-and-relationships', level: 'A', since: '2.0' },
  '1.4.1': { name: 'Use of Color', id: 'use-of-color', level: 'A', since: '2.0' },
  '1.4.3': { name: 'Contrast (Minimum)', id: 'contrast-minimum', level: 'AA', since: '2.0' },
  '1.4.4': { name: 'Resize Text', id: 'resize-text', level: 'AA', since: '2.0' },
  '2.2.1': { name: 'Timing Adjustable', id: 'timing-adjustable', level: 'A', since: '2.0' },
  '2.4.1': { name: 'Bypass Blocks', id: 'bypass-blocks', level: 'A', since: '2.0' },
  '2.4.2': { name: 'Page Titled', id: 'page-titled', level: 'A', since: '2.0' },
  '2.4.4': { name: 'Link Purpose (In Context)', id: 'link-purpose-in-context', level: 'A', since: '2.0' },
  '2.4.9': { name: 'Link Purpose (Link Only)', id: 'link-purpose-link-only', level: 'AAA', since: '2.0' },
  '2.5.3': { name: 'Label in Name', id: 'label-in-name', level: 'A', since: '2.1' },
  '2.5.8': { name: 'Target Size (Minimum)', id: 'target-size-minimum', level: 'AA', since: '2.2' },
  '3.1.1': { name: 'Language of Page', id: 'language-of-page', level: 'A', since: '2.0' },
  '3.1.2': { name: 'Language of Parts', id: 'language-of-parts', level: 'AA', since: '2.0' },
  '3.1.5': { name: 'Reading Level', id: 'reading-level', level: 'AAA', since: '2.0' },
  '3.3.2': { name: 'Labels or Instructions', id: 'labels-or-instructions', level: 'A', since: '2.0' },
  '3.3.8': { name: 'Accessible Authentication (Minimum)', id: 'accessible-authentication-minimum', level: 'AA', since: '2.2' },
  '4.1.2': { name: 'Name, Role, Value', id: 'name-role-value', level: 'A', since: '2.0' },
}

const AXE = {
  'aria-allowed-attr': ['4.1.2'],
  'aria-command-name': ['4.1.2'],
  'aria-conditional-attr': ['4.1.2'],
  'aria-deprecated-role': ['4.1.2'],
  'aria-hidden-body': ['1.3.1', '4.1.2'],
  'aria-hidden-focus': ['4.1.2'],
  'aria-input-field-name': ['4.1.2'],
  'aria-meter-name': ['1.1.1'],
  'aria-progressbar-name': ['1.1.1'],
  'aria-prohibited-attr': ['4.1.2'],
  'aria-required-attr': ['4.1.2'],
  'aria-required-children': ['1.3.1'],
  'aria-required-parent': ['1.3.1'],
  'aria-roles': ['4.1.2'],
  'aria-toggle-field-name': ['4.1.2'],
  'aria-tooltip-name': ['4.1.2'],
  'aria-valid-attr-value': ['4.1.2'],
  'aria-valid-attr': ['4.1.2'],
  'button-name': ['4.1.2'],
  'bypass': ['2.4.1'],
  'color-contrast': ['1.4.3'],
  'definition-list': ['1.3.1'],
  'dlitem': ['1.3.1'],
  'document-title': ['2.4.2'],
  'duplicate-id-aria': ['4.1.2'],
  'form-field-multiple-labels': ['3.3.2'],
  'frame-title': ['4.1.2'],
  'html-has-lang': ['3.1.1'],
  'html-lang-valid': ['3.1.1'],
  'html-xml-lang-mismatch': ['3.1.1'],
  'identical-links-same-purpose': ['2.4.9'],
  'image-alt': ['1.1.1'],
  'input-button-name': ['4.1.2'],
  'input-image-alt': ['1.1.1', '4.1.2'],
  'label': ['4.1.2'],
  'label-content-name-mismatch': ['2.5.3'],
  'link-in-text-block': ['1.4.1'],
  'link-name': ['2.4.4', '4.1.2'],
  'list': ['1.3.1'],
  'listitem': ['1.3.1'],
  'meta-refresh': ['2.2.1'],
  'meta-viewport': ['1.4.4'],
  'object-alt': ['1.1.1'],
  'select-name': ['4.1.2'],
  'table-fake-caption': ['1.3.1'],
  'target-size': ['2.5.8'],
  'td-has-header': ['1.3.1'],
  'td-headers-attr': ['1.3.1'],
  'th-has-data-cells': ['1.3.1'],
  'valid-lang': ['3.1.2'],
  'video-caption': ['1.2.2'],
  'title': ['2.4.2'],
}

const RELATED = {
  'aria-dialog-name': ['4.1.2'],
  'aria-treeitem-name': ['4.1.2'],
  'link-text': ['2.4.9'],
  'paste-preventing-inputs': ['3.3.8'],
  'reading-level': ['3.1.5'],
}

const LEVELS = ['A', 'AA', 'AAA']

function buildField(nums, related) {
  for (const num of nums) {
    if (!CRITERIA[num]) throw new Error(`no entry in CRITERIA for ${num}`)
  }
  const level = LEVELS.find((l) => nums.some((num) => CRITERIA[num].level === l))
  const atLevel = nums.filter((num) => CRITERIA[num].level === level)
  const version = atLevel.map((num) => CRITERIA[num].since).sort().pop()
  const field = { level, version }
  if (related) field.related = true
  field.criteria = nums.map((num) => ({ num, name: CRITERIA[num].name, id: CRITERIA[num].id }))
  return field
}

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'standards/audits.json')
const original = fs.readFileSync(file, 'utf8')
const lines = original.split('\n')

const ATTR_INDENT = '        '
const keyLine = /^ {8}"key": "([^"]+)",?$/
const out = []
const applied = new Set()

for (let i = 0; i < lines.length; i++) {
  const line = lines[i]

  // Drop a field written by an earlier run
  if (line === `${ATTR_INDENT}"wcag": {`) {
    while (!/^ {8}\},?$/.test(lines[i])) i++
    continue
  }

  out.push(line)
  const match = line.match(keyLine)
  if (!match) continue
  const key = match[1]
  const nums = AXE[key] || RELATED[key]
  if (!nums) continue
  if (!line.endsWith(',')) throw new Error(`${key}: "key" is the last property, cannot insert after it`)
  const json = JSON.stringify(buildField(nums, Boolean(RELATED[key])), null, 2)
  out.push(...`"wcag": ${json},`.split('\n').map((l) => ATTR_INDENT + l))
  applied.add(key)
}

const missing = [...Object.keys(AXE), ...Object.keys(RELATED)].filter((k) => !applied.has(k))
if (missing.length) {
  console.error(`apply-wcag-levels: no attribute found for ${missing.join(', ')}`)
  process.exit(1)
}

const updated = out.join('\n')
JSON.parse(updated)
if (updated === original) {
  console.log(`apply-wcag-levels: no change (${applied.size} attributes already up to date)`)
} else {
  fs.writeFileSync(file, updated)
  console.log(`apply-wcag-levels: wrote wcag on ${applied.size} attributes`)
}
