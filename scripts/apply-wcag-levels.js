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
//     "criteria": [{ "num": "2.5.8", "name": "Target Size (Minimum)", "id": "target-size-minimum" }],
//     "basis": "axe",           where the mapping comes from: axe, wcag-text or tools
//     "note": "...",            one sentence, only when the mapping has a caveat
//     "evidence": [{ "label": "Deque: axe-core rule target-size", "url": "https://..." }]
//   }
//
// `id` is the W3C slug: https://www.w3.org/WAI/WCAG22/Understanding/<id>
//
// Where the mapping comes from:
//   - AXE: the success criterion tags (wcag412 and so on) on the axe-core rule
//     with the same id as the attribute key. Checked against axe-core 4.10.3,
//     4.13.0 and 4.14.0. `title` is Lighthouse's `document-title` audit, the
//     same axe rule as the accessibility attribute of that name.
//   - RELATED: mapped by hand, from the WCAG text or from how other testing
//     tools and the Section 508 test baseline classify the same check. The
//     audit and the criterion overlap, but a failed audit does not always fail
//     the criterion, so sites word these as "Related to".
//   - Attributes in neither list have no WCAG criterion and get no field.
//     That includes most of the axe rules tagged `best-practice`.
//
// Evidence for every entry: my.scangov.com docs/wcag-level-classification.md
// and, for the RELATED accessibility audits, docs/wcag-unmapped-audits-research.md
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
  'empty-heading': ['1.3.1'],
  'image-redundant-alt': ['1.1.1'],
  'link-text': ['2.4.9'],
  'paste-preventing-inputs': ['3.3.8'],
  'reading-level': ['3.1.5'],
  'skip-link': ['2.4.1'],
}

// ---- Evidence -------------------------------------------------------------
// Written into the field as `basis`, `evidence` and, where there is a caveat,
// `note`. Notes may be shown to customers: keep them to plain sentences.

// Deque publishes one page per axe rule and axe version. Bump with axe-core.
const AXE_DOCS_VERSION = '4.10'
const dequeUrl = (rule) => `https://dequeuniversity.com/rules/axe/${AXE_DOCS_VERSION}/${rule}`
const actUrl = (id) => `https://www.w3.org/WAI/standards-guidelines/act/rules/${id}/`

// W3C ACT rules, read 2026-12-03. `status` is set when the rule is not an
// approved W3C rule.
const ACT_RULES = {
  '23a2a8': { name: 'Image has non-empty accessible name' },
  '2779a5': { name: 'HTML page has non-empty title' },
  '2ee8b8': { name: 'Visible label is part of accessible name', status: 'proposed' },
  '3ea0c8': { name: 'Id attribute value is unique', status: 'deprecated' },
  '4e8ab6': { name: 'Element with role attribute has required states and properties' },
  '59796f': { name: 'Image button has non-empty accessible name' },
  '5b7ae0': { name: 'HTML page lang and xml:lang attributes have matching values', status: 'deprecated' },
  '5c01ea': { name: 'ARIA state or property is permitted', status: 'proposed' },
  '5f99a7': { name: 'ARIA attribute is defined in WAI-ARIA' },
  '674b10': { name: 'Role attribute has valid value' },
  '6a7281': { name: 'ARIA state or property has valid value' },
  '6cfa84': { name: 'Element with aria-hidden has no content in sequential focus navigation' },
  '8fc3b6': { name: 'Object element rendering non-text content has non-empty accessible name' },
  '97a4e1': { name: 'Button has non-empty accessible name' },
  'a25f45': { name: 'Headers attribute specified on a cell refers to cells in the same table element' },
  'afw4f7': { name: 'Text has minimum contrast' },
  'b20e66': { name: 'Links with identical accessible names have equivalent purpose', status: 'proposed' },
  'b4f0c3': { name: 'Meta viewport allows for zoom' },
  'b5c3f8': { name: 'HTML page has lang attribute' },
  'bc4a75': { name: 'ARIA required owned elements', status: 'proposed' },
  'bc659a': { name: 'Meta element has no refresh delay' },
  'bf051a': { name: 'HTML page lang attribute has valid language tag' },
  'c487ae': { name: 'Link has non-empty accessible name' },
  'cae760': { name: 'Iframe element has non-empty accessible name', status: 'proposed' },
  'cf77f2': { name: 'Bypass Blocks of Repeated Content', status: 'proposed' },
  'd0f69e': { name: 'Table header cell has assigned cells', status: 'proposed' },
  'de46e4': { name: 'Element with lang attribute has valid language tag' },
  'e086e5': { name: 'Form field has non-empty accessible name' },
  'eac66b': { name: 'Video element auditory content has accessible alternative', status: 'proposed' },
  'ff89c9': { name: 'ARIA required context role', status: 'proposed' },
  'ffd0e9': { name: 'Heading has non-empty accessible name', status: 'proposed' },
  'm6b1q3': { name: 'Menuitem has non-empty accessible name' },
}

// The ACT rule that tests each axe-based audit's criterion, where one exists
const ACT = {
  'aria-allowed-attr': ['5c01ea'],
  'aria-command-name': ['97a4e1'],
  'aria-conditional-attr': ['5c01ea'],
  'aria-deprecated-role': ['674b10'],
  'aria-hidden-focus': ['6cfa84'],
  'aria-input-field-name': ['e086e5'],
  'aria-prohibited-attr': ['5c01ea'],
  'aria-required-attr': ['4e8ab6'],
  'aria-required-children': ['bc4a75', 'ff89c9'],
  'aria-required-parent': ['ff89c9'],
  'aria-roles': ['674b10'],
  'aria-toggle-field-name': ['e086e5'],
  'aria-valid-attr-value': ['6a7281'],
  'aria-valid-attr': ['5f99a7'],
  'button-name': ['97a4e1', 'm6b1q3'],
  'bypass': ['cf77f2'],
  'document-title': ['2779a5'],
  'duplicate-id-aria': ['3ea0c8'],
  'frame-title': ['cae760'],
  'html-has-lang': ['b5c3f8'],
  'html-lang-valid': ['bf051a'],
  'html-xml-lang-mismatch': ['5b7ae0'],
  'image-alt': ['23a2a8'],
  'input-button-name': ['97a4e1'],
  'input-image-alt': ['59796f'],
  'label': ['e086e5'],
  'label-content-name-mismatch': ['2ee8b8'],
  'link-name': ['c487ae'],
  'meta-refresh': ['bc659a'],
  'object-alt': ['8fc3b6'],
  'select-name': ['e086e5'],
  'td-headers-attr': ['a25f45'],
  'th-has-data-cells': ['d0f69e'],
  'video-caption': ['eac66b'],
  'color-contrast': ['afw4f7'],
  'meta-viewport': ['b4f0c3'],
  'valid-lang': ['de46e4'],
  'identical-links-same-purpose': ['b20e66'],
  'title': ['2779a5'],
}

// The axe rule behind an attribute, when the key is not the rule id
const AXE_RULE = { title: 'document-title' }

const STRICTER = 'The W3C test rule for this check lists 4.1.2 as less strict than the rule: some pages that fail the check still meet the criterion. axe-core and Deque map it to 4.1.2.'
const EXPERIMENTAL = 'axe-core marks this check as experimental, so its results are less reliable. The level is not affected.'

// Caveats on axe-based mappings
const AXE_NOTES = {
  'aria-allowed-attr': STRICTER,
  'aria-conditional-attr': STRICTER,
  'aria-deprecated-role': STRICTER,
  'aria-prohibited-attr': STRICTER,
  'aria-required-attr': STRICTER,
  'aria-roles': STRICTER,
  'aria-valid-attr': STRICTER,
  'aria-valid-attr-value': 'The W3C test rule for this check says it is not required for WCAG conformance at any level. axe-core and Deque map it to 4.1.2.',
  'duplicate-id-aria': 'The mapping rests on axe-core. The W3C test rule it cites covered 4.1.1 Parsing, which WCAG 2.2 removed.',
  'html-xml-lang-mismatch': 'The W3C test rule is deprecated, because modern screen readers ignore xml:lang when lang is present.',
  'label-content-name-mismatch': 'axe-core marked this check as experimental until version 4.14. The level is not affected.',
  'table-fake-caption': EXPERIMENTAL,
  'td-has-header': EXPERIMENTAL,
  'title': 'This is the same check as document-title: it tests that a title exists. A title that does not describe the page also fails 2.4.2, which a tool cannot judge.',
}

const W3C = 'https://www.w3.org/WAI/WCAG22'
const WAVE = 'https://wave.webaim.org/api/docs?format=html'
const ICT_BASELINE = 'https://ictbaseline.access-board.gov/allwebbaselines.html'
const IBM = 'https://github.com/IBMa/equal-access/blob/master/accessibility-checker-engine/src/v4/rules'
const HTMLCS = 'https://github.com/squizlabs/HTML_CodeSniffer/blob/master/Standards/WCAG2AAA/Sniffs'

// Basis, caveat and sources for each hand-made mapping.
//   basis 'wcag-text': our reading of the criterion
//   basis 'tools': other testing tools or test baselines report the same check
//   under the criterion
const RELATED_EVIDENCE = {
  'aria-dialog-name': {
    basis: 'wcag-text',
    note: '4.1.2 requires a name for user interface components. axe-core treats a dialog as a region of the screen, not a single control, so it does not tag this check 4.1.2.',
    evidence: [
      { label: 'WAI-ARIA 1.2: dialog role requires an accessible name', url: 'https://www.w3.org/TR/wai-aria-1.2/#dialog' },
      { label: 'IBM Equal Access: aria_widget_labelled (4.1.2 violation)', url: `${IBM}/aria_widget_labelled.ts` },
      { label: 'axe-core pull request 2609: why the rule is a best practice', url: 'https://github.com/dequelabs/axe-core/pull/2609' },
    ],
  },
  'aria-treeitem-name': {
    basis: 'wcag-text',
    note: 'An unnamed tree item fails 4.1.2 only when it can receive focus. This check also fails tree items that cannot.',
    evidence: [
      { label: 'WAI-ARIA 1.2: treeitem role requires an accessible name', url: 'https://www.w3.org/TR/wai-aria-1.2/#treeitem' },
      { label: 'IBM Equal Access: aria_widget_labelled (4.1.2 violation)', url: `${IBM}/aria_widget_labelled.ts` },
      { label: 'axe-core issue 2778: proposal to make this a WCAG rule', url: 'https://github.com/dequelabs/axe-core/issues/2778' },
    ],
  },
  'empty-heading': {
    basis: 'tools',
    note: 'Siteimprove, WAVE and HTML_CodeSniffer report an empty heading under 1.3.1. The W3C test rule maps it to an ARIA requirement only, because screen readers usually skip empty headings.',
    evidence: [
      { label: 'Siteimprove Alfa rule SIA-R64', url: 'https://alfa.siteimprove.com/rules/sia-r64' },
      { label: 'WAVE: empty heading (error)', url: WAVE },
      { label: 'HTML_CodeSniffer: 1.3.1 sniff (error H42.2)', url: `${HTMLCS}/Principle1/Guideline1_3/1_3_1.js` },
      { label: 'W3C ACT rule: Heading has non-empty accessible name (proposed)', url: actUrl('ffd0e9') },
    ],
  },
  'image-redundant-alt': {
    basis: 'tools',
    note: 'IBM Equal Access and HTML_CodeSniffer report repeated alt text under 1.1.1. The image still has a text alternative, and no W3C failure covers repetition.',
    evidence: [
      { label: 'IBM Equal Access: img_alt_redundant (1.1.1 violation)', url: `${IBM}/img_alt_redundant.ts` },
      { label: 'HTML_CodeSniffer: 1.1.1 sniff (error H2.EG5)', url: `${HTMLCS}/Principle1/Guideline1_1/1_1_1.js` },
      { label: 'WAVE: redundant alternative text (alert)', url: WAVE },
      { label: 'W3C technique H2', url: `${W3C}/Techniques/html/H2` },
    ],
  },
  'link-text': {
    basis: 'wcag-text',
    note: 'Generic link text fails 2.4.9 when the link text alone does not say where the link goes. Level A (2.4.4) lets the surrounding text explain it.',
    evidence: [
      { label: 'W3C failure F84', url: `${W3C}/Techniques/failures/F84` },
      { label: 'Understanding 2.4.4 Link Purpose (In Context)', url: `${W3C}/Understanding/link-purpose-in-context` },
    ],
  },
  'paste-preventing-inputs': {
    basis: 'wcag-text',
    note: '3.3.8 covers login steps only. This check tests every input on the page.',
    evidence: [
      { label: 'Understanding 3.3.8 Accessible Authentication (Minimum)', url: `${W3C}/Understanding/accessible-authentication-minimum` },
    ],
  },
  'reading-level': {
    basis: 'wcag-text',
    note: 'Our pass mark is a lower grade than the ninth-grade ceiling in 3.1.5, and a page with a simpler alternative version meets 3.1.5 without changing its text.',
    evidence: [
      { label: 'Understanding 3.1.5 Reading Level', url: `${W3C}/Understanding/reading-level` },
    ],
  },
  'skip-link': {
    basis: 'tools',
    note: 'A broken skip link fails 2.4.1 only when the page has no other way to bypass repeated content.',
    evidence: [
      { label: 'Section 508 ICT Testing Baseline, test 4.A', url: ICT_BASELINE },
      { label: 'WAVE: broken skip link (error)', url: WAVE },
      { label: 'HTML_CodeSniffer: 2.4.1 sniff (error)', url: `${HTMLCS}/Principle2/Guideline2_4/2_4_1.js` },
      { label: 'W3C technique G1', url: `${W3C}/Techniques/general/G1` },
    ],
  },
}

function actLabel(id) {
  const rule = ACT_RULES[id]
  if (!rule) throw new Error(`no entry in ACT_RULES for ${id}`)
  return `W3C ACT rule: ${rule.name}${rule.status ? ` (${rule.status})` : ''}`
}

// { basis, note?, evidence } for one attribute
function buildEvidence(key) {
  if (RELATED[key]) {
    const entry = RELATED_EVIDENCE[key]
    if (!entry) throw new Error(`no entry in RELATED_EVIDENCE for ${key}`)
    return entry
  }
  const rule = AXE_RULE[key] || key
  const evidence = [
    { label: `Deque: axe-core rule ${rule}`, url: dequeUrl(rule) },
    ...(ACT[key] || []).map((id) => ({ label: actLabel(id), url: actUrl(id) })),
  ]
  if (key === 'title') evidence.push({ label: 'W3C failure F25', url: `${W3C}/Techniques/failures/F25` })
  const out = { basis: 'axe' }
  if (AXE_NOTES[key]) out.note = AXE_NOTES[key]
  out.evidence = evidence
  return out
}

const LEVELS = ['A', 'AA', 'AAA']

function buildField(key, nums, related) {
  for (const num of nums) {
    if (!CRITERIA[num]) throw new Error(`no entry in CRITERIA for ${num}`)
  }
  const level = LEVELS.find((l) => nums.some((num) => CRITERIA[num].level === l))
  const atLevel = nums.filter((num) => CRITERIA[num].level === level)
  const version = atLevel.map((num) => CRITERIA[num].since).sort().pop()
  const field = { level, version }
  if (related) field.related = true
  field.criteria = nums.map((num) => ({ num, name: CRITERIA[num].name, id: CRITERIA[num].id }))
  const { basis, note, evidence } = buildEvidence(key)
  field.basis = basis
  if (note) field.note = note
  field.evidence = evidence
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
  const json = JSON.stringify(buildField(key, nums, Boolean(RELATED[key])), null, 2)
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
