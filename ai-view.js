import { reviewCard } from './ai-review.js'
import { textCard, textHtml } from './ai-text-review.js'
import { readSources, readChanges, changeText, sectionKeys, sectionText, intervalKey } from './ai-notes.js'
import { providers, tasks, skillTask, condense, refine } from './ai-service.js'
import { loadSkills } from './skills.js'
import { DEFAULT_MAX_REQUESTS, REQUEST_LIMITS, estimateTokens, planSummary, privacyKinds, pauseReason, createRunLog } from './ai-agent.js'
import { element, action, checkbox, group, patientChoice } from './condensed-view.js'
import { countOf } from './compare-view.js'
import { local } from './storage.js'

const storageKey = 'folio.ai'
// Keys that were not remembered last until the page closes or reloads.
const typed = {}
function readSettings(jobs) {
  let saved
  try { saved = JSON.parse(local.get(storageKey)) } catch {}
  const settings = {provider:Object.hasOwn(providers,saved?.provider) ? saved.provider : 'claude',models:{},keys:{},
    task:jobs.has(saved?.task) ? saved.task : 'condense',changes:saved?.changes!==false,
    maxRequests:REQUEST_LIMITS.includes(saved?.maxRequests) ? saved.maxRequests : DEFAULT_MAX_REQUESTS}
  for (const [id,{models}] of Object.entries(providers)) {
    settings.models[id] = models.some(([model]) => model===saved?.models?.[id]) ? saved.models[id] : models[0][0]
    if (typeof saved?.keys?.[id]==='string') settings.keys[id] = saved.keys[id]
  }
  return settings
}
// Dictation uses the same keys and models. `remembered` asks only for a key saved on this device.
export function serviceKey(id,remembered=false) {
  return readSettings(new Map()).keys[id] ?? (remembered ? '' : typed[id] ?? '')
}
export const serviceModel = id => readSettings(new Map()).models[id]
// Returns false if the browser did not take the change.
export function keepServiceKey(id,key,remember) {
  typed[id] = key
  let saved
  try { saved = JSON.parse(local.get(storageKey)) } catch {}
  if (!remember && saved?.keys?.[id]===undefined) return true
  const keys = {...saved?.keys}
  if (remember) keys[id] = key
  else delete keys[id]
  const value = JSON.stringify({...saved,keys})
  return local.set(storageKey,value) && local.get(storageKey)===value
}
function field(name,input) {
  const label = element('label','','aiField')
  label.append(element('span',name),input)
  return label
}
// earlier has read() and a name for the note as it was a day ago. It can be undefined.
// `task` opens the form with a built-in task or 'skill:' and a skill's ID. sectionsOf(position,source) names the
// sections new text can go into, and onInsert(position,source,section,text,name) returns true once it is there.
// onCopy(source,html,text) returns true once copied. onReplace(position,source,result,only,manual,skill) returns true once replaced.
export function aiForm({doc,start,earlier,canReplace,onCopy,onReplace,onInsert,sectionsOf,cancelCopy,localOnly=false,task}) {
  const sources = readSources(doc)
  const root = element('div')
  let running
  if (!sources.length) {
    root.append(element('p','There are no patient notes to condense yet.'))
    return {element:root,stop() {}}
  }
  const initial = Math.max(0,start)
  if (localOnly) {
    const source = {...sources[initial],i:initial,excluded:new Set(),changes:''}
    if (!source.text) root.append(element('p','Write a section in this patient’s note to compare edits.'))
    else {
      const card = element('section','','aiCard')
      const top = element('h3','Bed '+source.bed+' · '+source.label)
      card.ariaLabel = top.textContent
      root.append(card)
      reviewCard({card,top,source,reply:{flags:[]},manual:true,only:false,canReplace,onCopy,onReplace,cancelCopy})
    }
    return {element:root,stop() {}}
  }
  const jobs = new Map([...Object.entries(tasks),...loadSkills().skills.map(skill => ['skill:'+skill.id,skillTask(skill)])])
  const settings = readSettings(jobs)
  if (jobs.has(task)) settings.task = task
  // A failure must not read as a note without changes.
  let changes, compared = earlier ? 'Changes since '+earlier.name+'.' : 'There is no earlier version of these notes to find changes in.'
  try { changes = earlier && readChanges(earlier.read(),doc) }
  catch { compared = 'Couldn’t compare with the earlier note, so no changes are sent.' }
  const chosen = new Set([initial])
  const form = element('div','','condensedForm aiForm'), controls = element('div','','condensedSettings aiSettings')
  const preview = element('div','','condensedPreview aiPreview'), problem = element('p','','condensedProblem')
  problem.role = 'alert'

  const storageMessage = element('small')
  storageMessage.role = 'status'
  storageMessage.hidden = true
  function save() {
    const value = JSON.stringify(settings)
    const stored = local.set(storageKey,value) && local.get(storageKey)===value
    storageMessage.hidden = stored
    storageMessage.textContent = stored ? '' : 'Could not update browser settings. A previously saved key may still be stored.'
    return stored
  }
  const services = Object.entries(providers).map(([id,{name}]) => {
    const pick = action(name,() => { settings.provider = id; save(); update() })
    return {id,pick}
  })
  const job = element('select')
  job.ariaLabel = 'Skill'
  for (const [id,{name}] of jobs) job.add(new Option(name,id,false,id===settings.task))
  job.onchange = () => { settings.task = job.value; save(); update() }
  const recent = checkbox('Send recent changes',on => { settings.changes = on; save(); update() }), since = element('small',compared)
  const model = element('select'), key = element('input'), keyName = element('span'), keyField = field('',key)
  const maxReq = element('select')
  for (const cap of REQUEST_LIMITS) maxReq.add(new Option(countOf(cap,'note'),String(cap),false,cap===settings.maxRequests))
  maxReq.onchange = () => { settings.maxRequests = Number(maxReq.value); save(); update() }
  keyField.firstChild.replaceWith(keyName)
  key.type = 'password'
  key.autocomplete = 'off'
  key.spellcheck = false
  model.onchange = () => { settings.models[settings.provider] = model.value; save() }
  const remember = checkbox('Remember on this device',on => {
    if (on) settings.keys[settings.provider] = key.value.trim()
    else delete settings.keys[settings.provider]
    save()
  })
  key.oninput = () => {
    typed[settings.provider] = key.value.trim()
    if (!remember.input.checked) return
    settings.keys[settings.provider] = key.value.trim()
    save()
  }
  const forget = action('Clear API keys',()=>{
    for (const id of Object.keys(providers)) delete typed[id]
    settings.keys = {}
    key.value = ''
    remember.input.checked = false
    if (save()) {
      storageMessage.hidden = false
      storageMessage.textContent = 'Both API keys cleared in this tab and browser storage.'
    }
  },'clearKeys')
  // Never submit on Enter in a password field.
  const offline = action('Review locally',()=>{
    const notes = sources.flatMap((source,i)=>chosen.has(i) && source.text ?
      [{...source,i,excluded:new Set(),changes:''}] : [])
    if (!notes.length) return problem.textContent = 'Choose a patient with a written note.'
    review(notes,{manual:true})
  },'outlined')
  const excluded = new Set(), scope = element('details','','sendScope'), scopeTitle = element('summary')
  const scopeFields = element('div','','scopeFields'), exact = element('div')
  const choices = sectionKeys.map(id=>{
    const item = checkbox(id,on=>{ excluded[on?'delete':'add'](id); update() })
    scopeFields.append(item.label)
    return {id,...item}
  })
  const reset = action('Include all',()=>{excluded.clear(); update()})
  scope.append(scopeTitle,element('small','Applies to every selected patient and their recent changes. Check the exact text below for details also mentioned in other sections.'),scopeFields,reset)
  preview.append(scope,exact)
  const {list,sync} = patientChoice(sources,chosen,update), where = element('small'), planInfo = element('small','','aiPlan'), submit = action('',send,'primary')
  controls.append(field('Skill',job),recent.label,since,group('Service',...services.map(({pick}) => pick)),field('Model',model),field('Max requests per run',maxReq),keyField,remember.label,
    element('small','A remembered key is stored in this browser without encryption. It is never in a note, backup or export.'),
    forget,storageMessage,list)
  const actions = element('div','','aiSettings sendActions')
  actions.append(planInfo,where,submit,problem,offline,
    element('small','Review locally opens the selected notes for editing and comparison without sending anything or using a key.'))
  form.append(controls,preview,actions)
  root.append(form)

  const only = () => settings.task==='interval'
  // Each note keeps the changes that go with it, so the review shows what was sent.
  const picked = () => sources.flatMap((source,i) => {
    if (!chosen.has(i)) return []
    const body = sectionText(source.sections.filter(s=>!excluded.has(s.key)))
    const recent = only() || settings.changes ? changeText(changes?.[i],excluded) : ''
    const outgoing = body && (recent || !only()) ? [body,recent].filter(Boolean).join('\n\n') : ''
    return {...source,i,excluded:new Set(excluded),body,outgoing,changes:recent}
  })
  // Why a patient has no changes in the text to be sent.
  function unchanged({i,text,changes:sent}) {
    if (!text || sent || !changes || !(only() || settings.changes)) return ''
    if (changes[i]?.length) return 'Recent changes are in excluded sections.'
    return changes[i]===undefined ? 'No clear match in the earlier note, so no changes are sent.' : 'No text changes since the earlier note.'
  }
  // Local hints only. Never record matches or claim that a note is de-identified.
  function privacyHint(text) {
    const kinds = privacyKinds(text)
    return kinds.length ? [element('p','Check for possible identifying information before sending ('+kinds.join(', ')+').','privacyHint')] : []
  }
  function update() {
    const {name,company,host,models} = providers[settings.provider]
    const selected = picked(), notes = selected.filter(note=>note.outgoing)
    recent.label.hidden = only()
    recent.input.checked = settings.changes && !!changes
    recent.input.disabled = !changes
    services.forEach(({id,pick}) => pick.ariaPressed = String(id===settings.provider))
    model.replaceChildren(...models.map(([value,label]) => new Option(label,value,false,value===settings.models[settings.provider])))
    maxReq.value = String(settings.maxRequests)
    keyName.textContent = name+' API key'
    remember.input.checked = settings.provider in settings.keys
    key.value = settings.keys[settings.provider] ?? typed[settings.provider] ?? ''
    sync()
    const available = new Set()
    for (const i of chosen) {
      for (const part of sources[i].sections) available.add(part.key)
      if (only() || settings.changes) for (const part of changes?.[i] || []) available.add(part.key)
    }
    for (const id of excluded) available.add(id)
    const included = [...available].filter(id=>!excluded.has(id)).length
    scopeTitle.textContent = 'Sections to send · '+included+' of '+available.size
    for (const {id,input,label} of choices) {
      label.hidden = !available.has(id)
      input.checked = !excluded.has(id)
    }
    reset.disabled = !excluded.size
    const plan = planSummary(notes,jobs.get(settings.task).rules)
    planInfo.hidden = !notes.length
    const overLimit = notes.length>settings.maxRequests
    planInfo.classList.toggle('attention',overLimit || !!plan.oversized.length)
    planInfo.textContent = !notes.length ? '' :
      'Plan: '+countOf(plan.count,'request')+' · ~'+plan.estTotalTokens.toLocaleString()+' est. input tokens (incl. rules)'+
      (overLimit ? ' · Exceeds limit of '+settings.maxRequests+'.' :
        plan.oversized.length ? ' · Large note detected; review sections before sending.' : '')
    where.textContent = 'Goes to '+host+' and is billed to your '+company+' API account. Send de-identified text only.'
    submit.textContent = (notes.length>1 ? 'Send '+countOf(notes.length,'note') : 'Send')+' to '+name
    problem.textContent = ''
    const instructions = element('details')
    instructions.append(element('summary','Rules sent with each note'),element('pre',jobs.get(settings.task).rules))
    exact.replaceChildren(element('strong','Exact text to be sent'),
      element('small','Folio leaves out patient headings and private comments. Check the remaining text yourself for names and other identifiers.'),
      ...notes.some(({changes}) => changes.includes('\nremoved: ')) ? [element('small','Removed lines are wording you took out, which can include a name. Check those too.','attention')] : [],
      ...selected.flatMap(note => [
        ...chosen.size>1 || !note.outgoing ? [element('small','Bed '+note.bed+' · '+note.label+(note.outgoing ? ' (heading not sent)' :
          note.text ? ': nothing to update, so nothing is sent' : ': nothing written, so nothing is sent'),'aiName')] : [],
        ...unchanged(note) ? [element('small',unchanged(note))] : [],
        ...note.outgoing ? [...privacyHint(note.outgoing),element('pre',note.outgoing,'aiOutgoing')] : []]),
      ...notes.some(({outgoing}) => outgoing.includes('~~')) ? [element('small','Text between ~~ marks is struck out in the note. The rules say it is not current.')] : [],instructions)
  }
  function send() {
    const {name} = providers[settings.provider], notes = picked().filter(note=>note.outgoing), secret = key.value.trim()
    if (only() && excluded.has(intervalKey)) {
      problem.textContent = 'Include Interval History to update it, or choose another skill.'
      return
    }
    if (!secret) {
      problem.textContent = 'Enter your '+name+' API key.'
      return key.focus()
    }
    // Header values hold printable ASCII only.
    if (/[^\x21-\x7e]/.test(secret)) {
      problem.textContent = 'This API key has a space or symbol that does not belong. Paste it again.'
      return key.focus()
    }
    if (!notes.length && excluded.size) return problem.textContent = 'Include a written section and any changes needed for this task.'
    if (!notes.length) return problem.textContent = only() ? 'Choose at least one patient with recent changes.' : 'Choose at least one patient with a written note.'
    if (notes.length>settings.maxRequests) {
      problem.textContent = 'Selected '+countOf(notes.length,'note')+', above your limit of '+settings.maxRequests+'. Raise Max requests per run or select fewer patients.'
      return maxReq.focus()
    }
    problem.textContent = ''
    review(notes,{provider:settings.provider,task:settings.task.startsWith('skill:') ? 'skill' : settings.task,spec:jobs.get(settings.task),key:secret,model:settings.models[settings.provider]})
  }

  function review(notes,options) {
    const run = running = new AbortController(), page = element('div','','aiReview')
    const runLog = options.manual ? null : createRunLog()
    let batch = new AbortController(), circuitPaused = null
    const waiting = notes.map((source,idx) => {
      const card = element('section','','aiCard')
      card.ariaLabel = 'Bed '+source.bed+' · '+source.label
      page.append(card)
      return {source,card,noteIndex:idx+1,state:options.manual ? 'ready' : 'waiting'}
    })
    const back = action('Back',() => {
      stop()
      page.remove()
      form.hidden = false
      cancelCopy()
      const origin = options.manual ? offline : submit
      origin.focus()
    })
    const nav = element('div','','reviewNav')
    nav.append(back,element('strong',options.manual ? 'Local review · Nothing sent' : providers[options.provider].name+' · '+options.spec.name))
    const progress = element('small','','reviewProgress')
    progress.role = 'status'
    const stopBtn = action('Stop remaining',stopRemaining)
    const retryBtn = action('Retry failed',retryPending)
    if (!options.manual) {
      stopBtn.hidden = true
      retryBtn.hidden = true
      nav.append(progress,stopBtn,retryBtn)
    }
    // Results stay in room order and keep their own heading, since beds can repeat.
    const copyAll = action('Copy all',() => {
      const done = waiting.filter(item => item.text)
      const parts = done.map(({card,text}) => ({title:card.ariaLabel,text}))
      const html = parts.map(({title,text}) => {
        const head = element('p')
        head.append(element('b',title))
        return head.outerHTML+textHtml(text)
      }).join('<p><br></p>')
      copyAll.textContent = onCopy(page,html,parts.map(({title,text}) => title+'\n'+text).join('\n\n')) ? 'Copied '+countOf(done.length,'result') : 'Press ⌘C or Ctrl+C to copy'
    })
    if (options.spec?.result==='text' && waiting.length>1) nav.append(copyAll)
    function syncCopy() {
      copyAll.textContent = 'Copy all'
      copyAll.disabled = !waiting.some(item => item.text)
    }
    syncCopy()
    if (waiting.length>1) {
      const jump = element('select')
      jump.ariaLabel = 'Jump to review'
      jump.add(new Option('Jump to patient',''))
      waiting.forEach(({card},i)=>jump.add(new Option((i+1)+'. '+card.ariaLabel,String(i))))
      jump.onchange = ()=>{
        const next = waiting[jump.value]?.card
        if (!next) return
        next.tabIndex = -1
        next.focus({preventScroll:true})
        next.scrollIntoView({block:'start'})
        jump.selectedIndex = 0
      }
      nav.append(jump)
    }
    page.prepend(nav)

    let logSummary, logPre, logCopy
    if (!options.manual) {
      const logBox = element('details','','runLog')
      logSummary = element('summary','Run log · 0 events (redacted)')
      logPre = element('pre','','runLogBody')
      logCopy = action('Copy redacted log',()=>{
        const json = runLog.toJSON()
        logCopy.textContent = onCopy(logPre,'<pre>'+json.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</pre>',json) ? 'Copied' : 'Press ⌘C or Ctrl+C to copy'
      })
      logBox.append(logSummary,
        element('small','Records only status, timing, token counts and check counts. Note text, patient labels, comments and API keys are never logged.'),
        logCopy,logPre)
      page.append(logBox)
    }

    function syncNav() {
      if (options.manual) return
      const ready = waiting.filter(item=>item.state==='ready').length
      const active = waiting.filter(item=>item.state==='running' || item.state==='waiting').length
      const pending = waiting.filter(item=>item.state==='error' || item.state==='paused' || item.state==='stopped').length
      const totals = runLog.totals()
      const parts = [ready+' of '+waiting.length+' ready']
      if (active) parts.push(active+' active')
      if (pending) parts.push(pending+(circuitPaused ? ' paused/failed' : ' failed/stopped'))
      if (totals.inputTokens || totals.outputTokens)
        parts.push(totals.inputTokens.toLocaleString()+' in / '+totals.outputTokens.toLocaleString()+' out tokens')
      progress.textContent = parts.join(' · ')
      stopBtn.hidden = !active
      retryBtn.hidden = !!active || !pending
      retryBtn.textContent = waiting.some(item=>item.state==='paused') ? 'Resume paused' : 'Retry failed'
      logSummary.textContent = 'Run log · '+countOf(runLog.events.length,'event')+' (redacted)'
      logPre.textContent = runLog.toJSON()
      logCopy.textContent = 'Copy redacted log'
    }

    function chainSignal(extra) {
      const combined = new AbortController()
      const cancel = () => combined.abort()
      for (const sig of [run.signal,extra]) {
        if (!sig) continue
        if (sig.aborted) { combined.abort(); break }
        sig.addEventListener('abort',cancel,{once:true})
      }
      return {
        signal:combined.signal,
        cleanup() {
          run.signal.removeEventListener('abort',cancel)
          extra?.removeEventListener('abort',cancel)
        },
      }
    }

    const queue = []
    function stopRemaining() {
      batch.abort()
      for (const item of queue.splice(0)) {
        item.state = 'stopped'
        const top = element('h3',item.card.ariaLabel)
        item.card.replaceChildren(top,element('p','Stopped before sending.'),action('Try again',() => runSingle(item),'aiAgain'))
        runLog.record({note:item.noteIndex,phase:'initial',provider:options.provider,model:options.model,task:options.task,status:'stopped'})
      }
      syncNav()
    }
    function pauseQueue(reason) {
      if (circuitPaused || !queue.length) return
      circuitPaused = reason
      const detail = reason==='auth' ?
        'Paused after an API key error on another note. Check your key or try again.' :
        'Paused after a rate limit response on another note. Wait a moment, then resume or try again.'
      for (const item of queue.splice(0)) {
        item.state = 'paused'
        const top = element('h3',item.card.ariaLabel)
        item.card.replaceChildren(top,element('p',detail),action('Try again',() => runSingle(item),'aiAgain'))
        runLog.record({note:item.noteIndex,phase:'circuit_break',provider:options.provider,model:options.model,task:options.task,status:'paused',errorCode:reason})
      }
      syncNav()
    }

    async function doRefine({source,keys,text,estTokens,noteIndex}) {
      const {signal,cleanup} = chainSignal()
      try {
        const reply = await refine(options.provider,{key:options.key,model:options.model,text,keys,signal})
        runLog.record({note:noteIndex,phase:'refine',provider:options.provider,model:options.model,
          responseModel:reply.responseModel,task:'refine',status:'ok',durationMs:reply.durationMs,
          estInputTokens:estTokens,inputTokens:reply.usage?.inputTokens,outputTokens:reply.usage?.outputTokens,
          sectionCount:reply.sections.length,flagCount:reply.flags.length})
        syncNav()
        return {...reply,requestedModel:options.model}
      } catch (error) {
        if (!run.signal.aborted) {
          runLog.record({note:noteIndex,phase:'refine',provider:options.provider,model:options.model,
            task:'refine',status:'error',httpStatus:error.status,errorCode:error.code})
          syncNav()
        }
        throw error
      } finally { cleanup() }
    }

    async function ask(item,batchSignal) {
      const {source,card,noteIndex} = item
      const top = element('h3',card.ariaLabel)
      const estTokens = estimateTokens(source.outgoing)+estimateTokens(options.spec?.rules || '')
      try {
        // Do not offer to resend an obsolete snapshot after the note changed.
        const changed = () => {
          back.textContent = 'Close review'
          back.onclick = ()=>root.closest('dialog').close()
          return true
        }
        const checked = stats => {
          const last = stats && runLog?.events.findLast(ev=>ev.note===noteIndex && ev.status==='ok')
          if (!last) return
          // Counts only: the run log never holds text.
          for (const key of ['missingSections','valueIssues']) if (key in stats) last[key] = stats[key]
          syncNav()
        }
        const show = reply=>options.spec?.result==='text' ? textCard({card,top,source,reply,onCopy,cancelCopy,
          places:canReplace ? sectionsOf(source.i,source) : [],
          onInsert:(place,text) => onInsert(source.i,source,place,text,options.spec.name) && changed(),
          onEdit(text,valueIssues) {
            item.text = text
            syncCopy()
            checked({valueIssues})
          }}) : reviewCard({card,top,source,reply,only:options.task==='interval',manual:options.manual,partial:!!options.spec?.skill,
          canReplace,onCopy,cancelCopy,noteIndex,
          // Refining applies the rules of Condense, which a skill does not follow.
          onRefine:options.manual || options.spec.skill ? null : doRefine,onReplace(...args) {
            return onReplace(...args,options.spec?.skill ? options.spec.name : '') && changed()
          },onChecked:checked})
        if (options.manual) return show({flags:[]})
        item.state = 'running'
        item.text = ''
        syncCopy()
        card.replaceChildren(top,element('p',options.task==='interval' ? 'Updating…' : options.spec.skill ? 'Working…' : 'Condensing…','aiWaiting'))
        card.lastChild.role = 'status'
        syncNav()
        const {signal,cleanup} = chainSignal(batchSignal)
        let reply
        try {
          reply = await condense(options.provider,{...options,text:source.outgoing,signal})
        } finally { cleanup() }
        if (run.signal.aborted) return
        item.state = 'ready'
        runLog.record({note:noteIndex,phase:'initial',provider:options.provider,model:options.model,
          responseModel:reply.responseModel,task:options.task,status:'ok',durationMs:reply.durationMs,
          estInputTokens:estTokens,inputTokens:reply.usage?.inputTokens,outputTokens:reply.usage?.outputTokens,
          sectionCount:reply.sections.length,flagCount:reply.flags.length})
        show({...reply,requestedModel:options.model})
        syncNav()
      } catch (error) {
        if (run.signal.aborted) return
        if (batchSignal?.aborted) {
          item.state = 'stopped'
          card.replaceChildren(top,element('p','Stopped before finishing.'),action('Try again',() => runSingle(item),'aiAgain'))
          runLog.record({note:noteIndex,phase:'initial',provider:options.provider,model:options.model,task:options.task,status:'stopped'})
          syncNav()
          return
        }
        item.state = 'error'
        runLog.record({note:noteIndex,phase:'initial',provider:options.provider,model:options.model,task:options.task,
          status:'error',httpStatus:error.status,errorCode:error.code})
        const message = element('p',error.message,'condensedProblem')
        message.role = 'alert'
        card.replaceChildren(top,message,action('Try again',() => runSingle(item),'aiAgain'))
        const reason = pauseReason(error)
        if (reason && waiting.length>1) pauseQueue(reason)
        syncNav()
      }
    }

    function runSingle(item) {
      if (run.signal.aborted) return
      ask(item,null)
    }

    function startBatch(items) {
      if (!items.length || run.signal.aborted) return
      batch = new AbortController()
      circuitPaused = null
      const batchSignal = batch.signal
      for (const item of items) {
        item.state = 'waiting'
        item.card.replaceChildren(element('h3',item.card.ariaLabel),element('p','Waiting…','aiWaiting'))
        queue.push(item)
      }
      syncNav()
      async function work() {
        while (queue.length && !run.signal.aborted && !batchSignal.aborted) await ask(queue.shift(),batchSignal)
      }
      for (let i=0;i<Math.min(3,items.length);i++) work()
    }

    function retryPending() {
      const pending = waiting.filter(item=>item.state==='error' || item.state==='paused' || item.state==='stopped')
      startBatch(pending)
    }

    form.hidden = true
    root.append(page)
    back.focus()
    if (options.manual) waiting.forEach(item => ask(item,null))
    else startBatch(waiting)
  }

  function stop() {
    running?.abort()
    running = null
  }
  update()
  return {element:root,stop}
}
