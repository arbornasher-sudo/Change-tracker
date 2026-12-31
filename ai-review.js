import { losses, complete, checkNote, noteBold, noteHtml, compareValues, toPlain } from './ai-notes.js'
import { MAX_REFINEMENTS, buildRefinement } from './ai-agent.js'
import { element, action } from './condensed-view.js'
import { countOf } from './compare-view.js'

// Text with marks and bold laid over it. It is always added as text.
function marked(text,marks,className,bold=[]) {
  const box = element('div','','aiNote '+className)
  function put(into,start,end) {
    let at = start
    for (const {from,to,kind} of marks) {
      if (to<=start || from>=end) continue
      const [first,last] = [Math.max(from,start),Math.min(to,end)]
      into.append(text.slice(at,first),element('mark',text.slice(first,last),kind))
      at = last
    }
    into.append(text.slice(at,end))
  }
  let at = 0
  for (const {from,to} of bold) {
    put(box,at,from)
    put(box.appendChild(element('b')),from,to)
    at = to
  }
  put(box,at,text.length)
  box.tabIndex = 0
  box.role = 'region'
  return box
}
const listed = new Intl.ListFormat('en')

// These are cues for a reader, not an interpretation of the note. Compare within
// each section so moving two different doses between sections cannot cancel out.
const cues = [
  ['negation',/\b(?:no|not|never|denies|without|negative for|ruled out)\b|\bw\/o\b/gi],
  ['uncertainty',/\b(?:unverified|uncertain|possible|possibly|suspected|unconfirmed|pending|unclear|unknown|conflict(?:s|ing)?|unresolved)\b/gi],
  ['hold',/\b(?:held|hold|withheld|holding)\b/gi],
  ['order',/\b(?:ordered|order|orders|planned|plan)\b/gi],
  ['administration',/\b(?:given|administered|received|started|resumed)\b/gi],
  ['stop',/\b(?:stopped|discontinued|ceased)\b/gi],
]
function concerns(before,after) {
  const {missing,added,fewer} = compareValues(before,after)
  const notes = []
  if (missing.length) notes.push('Original only: '+listed.format(missing))
  if (added.length) notes.push('Draft only: '+listed.format(added))
  if (fewer.length) notes.push('Count changed: '+listed.format(fewer))
  const changed = cues.filter(([,pattern])=>(before.match(pattern)?.length || 0)!==(after.match(pattern)?.length || 0))
  if (changed.length) notes.push('Check wording for '+listed.format(changed.map(([name])=>name)))
  return notes
}

const titleFor = key => key==='ONE-LINER' ? 'Summary' : key==='INTERVAL HISTORY' ? 'Interval history' :
  key==='REVIEW FLAGS' ? 'Review flags' : key==='DISPO' ? 'Dispo' : key

// One independent working draft per patient. Only an explicit replacement writes
// to the editor. Copy, value checks and replacement all use the same selection.
export function reviewCard({card,top,source,reply,only,manual,canReplace,onReplace,onCopy,cancelCopy,onRefine,noteIndex,onChecked,partial=false}) {
  const original = new Map(source.sections.map(s=>[s.key,s.text]))
  const base = only ? {sections:[]} : source
  const proposal = manual ? {sections:source.sections,kept:[]} :
    complete(base,reply.sections.filter(s=>!source.excluded.has(s.key)))
  const rows = proposal.sections.map(({key,text})=>{
    const before = original.get(key) ?? ''
    const locked = source.repeated.has(key) || source.excluded.has(key)
    // An echoed section should not lose its table, timestamps or annotations.
    const draft = locked || toPlain(before)===text ? before : text
    return {key,before,draft,initial:draft,locked,use:before!==draft}
  })
  // A skill returns only the sections it changes, so one that is not there was not lost.
  let missing = partial ? [] : proposal.kept.filter(key=>!source.excluded.has(key))
  let refinementsUsed = 0, refining = false, refinementNote = '', previewOpen = false
  let metaUsage = reply.usage ? {inputTokens:reply.usage.inputTokens || 0,outputTokens:reply.usage.outputTokens || 0} : null
  let totalDurationMs = reply.durationMs || 0
  let fallbackModel = reply.responseModel && reply.requestedModel && reply.responseModel!==reply.requestedModel ? reply.responseModel : ''
  const flagsList = [...reply.flags]

  const flagsBox = element('div','','aiFlags')
  const metaLine = element('small','','aiMeta')
  const choices = element('div','','reviewChoices'), summary = element('div','','reviewSummary')
  const status = element('strong'), guidance = element('small')
  const panel = element('div','','sectionPanel'), checks = element('div','','aiCheck')
  const refineBox = element('div','','aiRefine')
  const pair = element('div','','aiPair'), actions = element('div','','editActions')
  const warning = element('small'), error = element('p','','condensedProblem')
  const comparison = element('div','','reviewConcerns')
  error.role = 'alert'
  status.role = 'status'
  choices.role = 'group'
  choices.ariaLabel = 'Review sections'
  let active, applied = false, result, after, text

  function renderFlags() {
    flagsBox.replaceChildren()
    flagsBox.hidden = !flagsList.length
    if (!flagsList.length) return
    const items = element('ul')
    items.append(...flagsList.map(flag => element('li',flag)))
    flagsBox.append(element('strong','Points to check'),items)
  }

  card.replaceChildren(top,metaLine,flagsBox)
  renderFlags()
  if (source.repeated.size) {
    card.append(element('p','Repeated headings stay in their original positions in the editor. The text preview groups them together.','attention'))
  }
  if (source.excluded.size && !only) {
    card.append(element('p','The full preview and Copy include original text from sections left out of the request.'))
  }
  const keep = action('Keep all originals',()=>chooseAll(false))
  const use = action('Use all drafts',()=>chooseAll(true))
  summary.append(status,keep,use)
  guidance.textContent = manual ? 'Edit one or more sections here. Nothing is sent. Changes stay in this review until you apply them.' :
    'Choose a section to compare or edit. Check the final wording and any missing events before use.'
  card.append(summary,guidance,choices,panel,comparison,refineBox,checks,pair,warning,error,actions)
  for (const row of rows) {
    row.pick = action('',()=>{
      open(active===row ? null : row)
      if (active) panel.scrollIntoView({block:'nearest'})
    })
    row.pick.ariaLabel = 'Review '+titleFor(row.key)
    row.pick.append(element('strong',titleFor(row.key)),element('span'))
    choices.append(row.pick)
  }
  const copy = action('Copy',()=>{
    copy.textContent = onCopy(after,noteHtml(result.sections).outerHTML,text) ? 'Copied' : 'Press ⌘C or Ctrl+C to copy'
  })
  const replace = action(manual ? 'Apply edits' : only ? 'Replace Interval History' : 'Replace note',()=>{
    if (!onReplace(source.i,source,result,only,manual)) {
      error.textContent = 'This note changed or could not be updated. Reopen the review to use the current note.'
      return
    }
    applied = true
    replace.textContent = 'Replaced'
    open(null)
  },'primary')
  if (canReplace) actions.append(replace)
  actions.append(copy)

  function chooseAll(enabled) {
    for (const row of rows) row.use = enabled && !row.locked && row.draft!==row.before && !!row.draft.trim()
    open(active)
  }
  function open(row) {
    active = row
    panel.replaceChildren()
    panel.hidden = !row
    if (row) {
      const {key,before,locked} = row
      const head = element('div','','reviewSummary')
      const close = action('Done',()=>{ open(null); row.pick.focus() })
      head.append(element('strong',titleFor(key)),close)
      panel.append(head)
      if (locked) {
        const why = source.repeated.has(key) ? 'This heading occurs more than once. Edit it directly in the note.' :
          'This section was excluded from the request. Its original text stays in the note.'
        panel.append(element('small',why),element('pre',before))
      } else {
        const split = element('div','','sectionSplit'), original = element('div'), field = element('label')
        original.append(element('strong','Original section'),element('pre',before || 'No original text.'))
        const input = element('textarea')
        input.value = row.draft
        input.spellcheck = false
        input.autocomplete = 'off'
        input.ariaLabel = 'Draft for '+titleFor(key)
        input.rows = Math.min(10,Math.max(3,row.draft.split('\n').length+1))
        input.oninput = ()=>{
          row.draft = input.value.trim()
          row.use = !!row.draft && row.draft!==before
          draw()
        }
        field.append(element('strong','Editable draft'),input)
        split.append(original,field)
        const controls = element('div','','reviewSummary')
        row.toggle = action('',()=>{ row.use = !row.use; draw() })
        row.reset = action('Reset edit',()=>{
          row.draft = input.value = row.initial
          row.use = row.draft!==before
          draw()
        })
        row.hint = element('small')
        controls.append(row.toggle,row.reset)
        panel.append(split,controls,row.hint)
      }
    }
    draw()
  }

  function refinementTargets(attention) {
    const targets = []
    for (const [row,notes] of attention) {
      if (!row.locked) targets.push({key:row.key,before:row.before,draft:row.draft,issues:notes})
    }
    for (const key of missing) {
      const row = rows.find(item=>item.key===key)
      if (row && !row.locked && !row.use && !targets.some(t=>t.key===key))
        targets.push({key:row.key,before:row.before,draft:'',issues:['Section was omitted from the previous reply']})
    }
    return targets
  }

  async function runRefinement(payload,beforeTargetCount) {
    if (refining || refinementsUsed>=MAX_REFINEMENTS || !onRefine) return
    error.textContent = ''
    refining = true
    draw()
    try {
      const refined = await onRefine({source,keys:payload.keys,text:payload.text,estTokens:payload.estTokens,noteIndex})
      refinementsUsed += 1
      refining = false
      if (refined.usage) {
        metaUsage = {
          inputTokens:(metaUsage?.inputTokens || 0)+(refined.usage.inputTokens || 0),
          outputTokens:(metaUsage?.outputTokens || 0)+(refined.usage.outputTokens || 0),
        }
      }
      if (refined.durationMs) totalDurationMs += refined.durationMs
      if (refined.responseModel && refined.requestedModel && refined.responseModel!==refined.requestedModel)
        fallbackModel = refined.responseModel
      for (const {key,text:raw} of refined.sections) {
        if (!payload.keys.includes(key)) continue
        const clean = toPlain(raw).split('\n').map(line=>line.trimEnd()).filter(line=>line.trim()).join('\n')
        const row = rows.find(item=>item.key===key)
        if (!row || row.locked || !clean) continue
        row.draft = toPlain(row.before)===clean ? row.before : clean
        row.use = row.draft!==row.before
        missing = missing.filter(item=>item!==key)
      }
      for (const flag of refined.flags || []) {
        if (!flagsList.includes(flag)) flagsList.push(flag)
      }
      renderFlags()
      const remaining = rows.filter(row=>!row.locked &&
        ((row.use && concerns(row.before,row.draft).length) || (missing.includes(row.key) && !row.use))).length
      const resolved = Math.max(0,beforeTargetCount-remaining)
      refinementNote = remaining ?
        'Resolved '+resolved+' of '+countOf(beforeTargetCount,'flagged section')+'; '+countOf(remaining,'section')+' still needs review. Edit remaining differences locally.' :
        'All '+countOf(beforeTargetCount,'flagged section')+' cleared automated checks. Read the final wording before use.'
      open(active)
    } catch (err) {
      refining = false
      if (err?.name!=='AbortError') error.textContent = err.message
      draw()
    }
  }

  function drawMeta() {
    if (manual || (!metaUsage && !refinementsUsed && !fallbackModel)) {
      metaLine.hidden = true
      metaLine.textContent = ''
      return
    }
    const parts = ['Pass '+(1+refinementsUsed)+' of '+(1+MAX_REFINEMENTS)]
    if (metaUsage) parts.push(metaUsage.inputTokens.toLocaleString()+' in / '+metaUsage.outputTokens.toLocaleString()+' out tokens')
    if (totalDurationMs) parts.push((totalDurationMs/1000).toFixed(1)+' s')
    if (fallbackModel) parts.push('Fallback model: '+fallbackModel)
    metaLine.hidden = false
    metaLine.textContent = parts.join(' · ')
  }

  function drawRefine(attention) {
    refineBox.replaceChildren()
    refineBox.className = 'aiRefine'
    if (manual || !onRefine || applied) {
      refineBox.hidden = true
      return
    }
    if (refining) {
      refineBox.hidden = false
      const busy = element('p','Refining flagged sections…','refineWaiting')
      busy.role = 'status'
      refineBox.append(busy)
      return
    }
    if (refinementsUsed>=MAX_REFINEMENTS) {
      refineBox.hidden = false
      refineBox.classList.add('done')
      refineBox.append(element('strong','Refinement limit reached ('+refinementsUsed+' of '+MAX_REFINEMENTS+' pass used)'),
        element('small',refinementNote))
      return
    }
    const targets = refinementTargets(attention)
    const payload = buildRefinement({source,targets,only})
    if (!payload) {
      refineBox.hidden = true
      return
    }
    refineBox.hidden = false
    const head = element('div','','reviewSummary')
    const go = action('Refine flagged sections',()=>runRefinement(payload,targets.length))
    head.append(element('strong','Refine flagged sections ('+MAX_REFINEMENTS+' pass max)'),
      element('small',countOf(payload.keys.length,'section')+' · ~'+payload.estTokens.toLocaleString()+' est. tokens'),go)
    const details = element('details')
    details.open = previewOpen
    details.ontoggle = () => { previewOpen = details.open }
    details.append(element('summary','Preview exact refinement request'),element('pre',payload.text,'refineOutgoing'))
    refineBox.append(head,details)
  }

  function draw() {
    cancelCopy()
    copy.textContent = 'Copy'
    const selected = rows.filter(row=>row.use)
    const accepted = new Set(selected.map(s=>s.key))
    const kept = rows.filter(row=>!row.use).map(s=>s.key)
    const sections = rows.filter(row=>row.use || row.before).map(({key,use,before,draft})=>({key,text:use ? draft : before}))
    result = {sections,kept}
    const attention = []
    for (const row of rows) {
      const differences = row.draft && row.draft!==row.before ? concerns(row.before,row.draft) : []
      if (row.use && differences.length) attention.push([row,differences])
      row.pick.ariaPressed = String(row===active)
      row.pick.disabled = applied || refining
      row.pick.classList.toggle('hasConcern',row.use && !!differences.length)
      row.pick.lastChild.textContent = row.locked ? 'Protected' : !row.use ? (row.before ? 'Original' : 'Omitted') :
        (row.draft!==row.initial ? 'Edited' : 'Draft')+(differences.length ? ' · Check' : '')
      row.pick.ariaDescription = row.pick.lastChild.textContent
      if (row===active && !row.locked) {
        row.toggle.textContent = row.use ? (row.before ? 'Keep original' : 'Omit section') : 'Use draft'
        row.toggle.disabled = refining || !row.draft || row.before===row.draft
        row.reset.disabled = refining || row.draft===row.initial
        row.hint.textContent = !row.draft ? 'An empty draft leaves the original unchanged.' :
          row.draft===row.before ? 'No changes in this section.' : row.use ? 'Using the draft in the final text.' : 'Draft excluded from the final text.'
      }
    }
    drawMeta()
    guidance.hidden = applied
    status.textContent = applied ? 'Applied to note' : countOf(selected.length,'section')+' changed'
    keep.disabled = refining || !selected.length
    use.disabled = refining || !rows.some(row=>!row.use && !row.locked && row.draft && row.draft!==row.before)
    keep.hidden = use.hidden = applied || rows.length<2
    comparison.replaceChildren()
    comparison.hidden = !attention.length
    if (attention.length) {
      comparison.append(element('strong','Check these sections'))
      for (const [row,notes] of attention) {
        const link = action(titleFor(row.key),()=>{open(row); panel.scrollIntoView({block:'nearest'})})
        link.disabled = applied || refining
        const line = element('div')
        line.append(link,element('span',notes.join(' · ')))
        comparison.append(line)
      }
    }
    drawRefine(attention)
    const check = checkNote(source,sections,only)
    text = check.after
    checks.replaceChildren()
    const note = text => checks.append(element('p',text))
    if (check.missing.length && (only || !attention.length)) note((only ? 'In the earlier Interval History only: ' : 'In the original only: ')+listed.format(check.missing)+'.')
    if (check.added.length && (only || !attention.length)) note((only ? 'Not in the note or its changes: ' : 'In the draft only: ')+listed.format(check.added)+'.')
    if (check.earlier.length) note('Only in removed text: '+listed.format(check.earlier)+'. Check that this reads as past, not current.')
    if (check.fewer.length && (only || !attention.length)) note('Written a different number of times: '+listed.format(check.fewer)+'.')
    for (const key of missing) if (!accepted.has(key)) note(key+' did not come back, so its original text is kept.')
    checks.classList.toggle('attention',!!checks.childElementCount)
    if (selected.length) note('Automated checks can miss changes in meaning, values and events.')
    checks.hidden = !checks.childElementCount
    onChecked?.({missingSections:missing.length,valueIssues:check.missing.length+check.added.length+check.fewer.length+attention.length})
    const before = marked(check.before,check.sourceMarks,'aiSource')
    after = marked(text,check.resultMarks,'aiResult',noteBold(sections))
    const names = only ? ['Earlier text and changes','Updated Interval History'] : ['Original','Final text']
    const offsets = Array.from(pair.querySelectorAll('.aiNote'),el=>el.scrollTop)
    pair.replaceChildren()
    for (const [i,side] of [before,after].entries()) {
      const column = element('div')
      side.ariaLabel = names[i]
      column.append(element('strong',names[i]),side)
      pair.append(column)
      side.scrollTop = offsets[i] || 0
    }
    const lost = losses(source,accepted)
    warning.hidden = !canReplace || !lost.length || applied
    warning.textContent = warning.hidden ? '' : 'Replacing removes the '+lost.join(', and the ')+' in '+(only ? 'Interval History' : 'this note')+'. Undo brings them back.'
    replace.disabled = applied || refining || !selected.length
    copy.disabled = refining || !text
  }
  open(manual ? rows.find(r=>!r.locked) : null)
}
