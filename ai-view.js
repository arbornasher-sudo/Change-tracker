import { readSources, readChanges, losses, complete, checkNote, noteBold, noteHtml } from './ai-notes.js'
import { providers, tasks, condense } from './ai-service.js'
import { element, action, checkbox, group, patientChoice } from './condensed-view.js'
import { countOf } from './compare-view.js'
import { local } from './storage.js'

const storageKey = 'folio.ai'
// Keys that were not remembered last until the page closes or reloads.
const typed = {}
function readSettings() {
  let saved
  try { saved = JSON.parse(local.get(storageKey)) } catch {}
  const settings = {provider:Object.hasOwn(providers,saved?.provider) ? saved.provider : 'claude',models:{},keys:{},
    task:Object.hasOwn(tasks,saved?.task) ? saved.task : 'condense',changes:saved?.changes!==false}
  for (const [id,{models}] of Object.entries(providers)) {
    settings.models[id] = models.some(([model]) => model===saved?.models?.[id]) ? saved.models[id] : models[0][0]
    if (typeof saved?.keys?.[id]==='string') settings.keys[id] = saved.keys[id]
  }
  return settings
}
function field(name,input) {
  const label = element('label','','aiField')
  label.append(element('span',name),input)
  return label
}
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

// earlier has read() and a name for the note as it was a day ago. It can be undefined.
// onCopy(source,html,text) returns true once copied. onReplace(position,source,result,only) returns true once replaced.
export function aiForm({doc,start,earlier,canReplace,onCopy,onReplace}) {
  const sources = readSources(doc), settings = readSettings()
  const root = element('div')
  let running
  if (!sources.length) {
    root.append(element('p','There are no patient notes to condense yet.'))
    return {element:root,stop() {}}
  }
  // A failure must not read as a note without changes.
  let changes, compared = earlier ? 'Changes since '+earlier.name+'.' : 'There is no earlier version of these notes to find changes in.'
  try { changes = earlier && readChanges(earlier.read(),doc) }
  catch { compared = 'Couldn’t compare with the earlier note, so no changes are sent.' }
  const chosen = new Set([Math.max(0,start)])
  const form = element('div','','condensedForm'), controls = element('div','','condensedSettings aiSettings')
  const preview = element('div','','condensedPreview aiPreview'), problem = element('p','','condensedProblem')
  problem.role = 'alert'

  const save = () => local.set(storageKey,JSON.stringify(settings))
  const services = Object.entries(providers).map(([id,{name}]) => {
    const pick = action(name,() => { settings.provider = id; save(); update() })
    return {id,pick}
  })
  const jobs = Object.entries(tasks).map(([id,{name}]) => ({id,pick:action(name,() => { settings.task = id; save(); update() })}))
  const recent = checkbox('Send recent changes',on => { settings.changes = on; save(); update() }), since = element('small',compared)
  const model = element('select'), key = element('input'), keyName = element('span'), keyField = field('',key)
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
  key.onkeydown = event => { if (event.key==='Enter') send() }
  const {list,sync} = patientChoice(sources,chosen,update), where = element('small'), submit = action('',send,'primary')
  controls.append(group('Task',...jobs.map(({pick}) => pick)),recent.label,since,group('Service',...services.map(({pick}) => pick)),field('Model',model),keyField,remember.label,
    element('small','A remembered key is stored in this browser without encryption. It is never in a note, backup or export.'),
    list,where,submit,problem)
  form.append(controls,preview)
  root.append(form)

  const only = () => settings.task==='interval'
  // Each note keeps the changes that go with it, so the review shows what was sent.
  const picked = () => sources.map((source,i) => {
    const sent = {...source,i,changes:only() || settings.changes ? changes?.[i] || '' : ''}
    const outgoing = source.text && (sent.changes || !only()) ? [source.text,sent.changes].filter(Boolean).join('\n\n') : ''
    return {...sent,outgoing}
  }).filter(({i}) => chosen.has(i))
  const filled = () => picked().filter(({outgoing}) => outgoing)
  // Why a patient has no changes in the text to be sent.
  function unchanged({i,text,changes:sent}) {
    if (!text || sent || !changes || !(only() || settings.changes)) return ''
    return changes[i]===undefined ? 'No clear match in the earlier note, so no changes are sent.' : 'No text changes since the earlier note.'
  }
  function update() {
    const {name,company,host,models} = providers[settings.provider], notes = filled()
    jobs.forEach(({id,pick}) => pick.ariaPressed = String(id===settings.task))
    recent.label.hidden = only()
    recent.input.checked = settings.changes && !!changes
    recent.input.disabled = !changes
    services.forEach(({id,pick}) => pick.ariaPressed = String(id===settings.provider))
    model.replaceChildren(...models.map(([value,label]) => new Option(label,value,false,value===settings.models[settings.provider])))
    keyName.textContent = name+' API key'
    remember.input.checked = settings.provider in settings.keys
    key.value = settings.keys[settings.provider] ?? typed[settings.provider] ?? ''
    sync()
    where.textContent = 'Goes to '+host+' and is billed to your '+company+' API account. Send de-identified text only.'
    submit.textContent = (notes.length>1 ? 'Send '+countOf(notes.length,'note') : 'Send')+' to '+name
    problem.textContent = ''
    const instructions = element('details')
    instructions.append(element('summary','Rules sent with each note'),element('pre',tasks[settings.task].rules))
    preview.replaceChildren(element('strong','Exact text to be sent'),
      element('small','Comments, bed numbers and patient headings stay in Folio. Check the text for other identifiers.'),
      ...notes.some(({changes}) => changes.includes('\nremoved: ')) ? [element('small','Removed lines are wording you took out, which can include a name. Check those too.','attention')] : [],
      ...picked().flatMap(note => [
        ...chosen.size>1 || !note.outgoing ? [element('small','Bed '+note.bed+' · '+note.label+(note.outgoing ? ' (heading not sent)' :
          note.text ? ': nothing to update, so nothing is sent' : ': nothing written, so nothing is sent'),'aiName')] : [],
        ...unchanged(note) ? [element('small',unchanged(note))] : [],
        ...note.outgoing ? [element('pre',note.outgoing,'aiOutgoing')] : []]),
      ...notes.some(({outgoing}) => outgoing.includes('~~')) ? [element('small','Text between ~~ marks is struck out in the note. The rules say it is not current.')] : [],instructions)
  }
  function send() {
    const {name} = providers[settings.provider], notes = filled(), secret = key.value.trim()
    if (!secret) {
      problem.textContent = 'Enter your '+name+' API key.'
      return key.focus()
    }
    // Header values hold printable ASCII only.
    if (/[^\x21-\x7e]/.test(secret)) {
      problem.textContent = 'This API key has a space or symbol that does not belong. Paste it again.'
      return key.focus()
    }
    if (!notes.length) return problem.textContent = only() ? 'Choose at least one patient with recent changes.' : 'Choose at least one patient with a written note.'
    problem.textContent = ''
    review(notes,{provider:settings.provider,task:settings.task,key:secret,model:settings.models[settings.provider]})
  }

  function review(notes,options) {
    const run = running = new AbortController(), page = element('div','','aiReview')
    const waiting = notes.map(source => {
      const card = element('section','','aiCard')
      card.ariaLabel = 'Bed '+source.bed+' · '+source.label
      page.append(card)
      return {source,card}
    })
    const back = action('Back',() => {
      stop()
      page.remove()
      form.hidden = false
      submit.focus()
    })
    page.prepend(back)
    form.hidden = true
    root.append(page)
    back.focus()
    async function ask({source,card}) {
      const top = element('h3',card.ariaLabel)
      try {
        card.replaceChildren(top,element('p',options.task==='interval' ? 'Updating…' : 'Condensing…','aiWaiting'))
        card.lastChild.role = 'status'
        const reply = await condense(options.provider,{...options,text:source.outgoing,signal:run.signal})
        if (!run.signal.aborted) show(card,top,source,reply,options.task==='interval')
      } catch (error) {
        if (run.signal.aborted) return
        const message = element('p',error.message,'condensedProblem')
        message.role = 'alert'
        card.replaceChildren(top,message,action('Try again',() => ask({source,card}),'aiAgain'))
      }
    }
    // A few at a time, so a long list does not run into a rate limit.
    waiting.forEach(({source,card}) => card.append(element('h3',card.ariaLabel),element('p','Waiting…','aiWaiting')))
    const queue = [...waiting]
    async function work() {
      while (queue.length && !run.signal.aborted) await ask(queue.shift())
    }
    for (let i=0;i<3;i++) work()
  }

  // `only` is an update of Interval history. Every other section stays as written.
  function show(card,top,source,reply,only) {
    const result = complete(only ? {sections:[]} : source,reply.sections)
    const {before:sent,after:text,missing,added,earlier,fewer,sourceMarks,resultMarks} = checkNote(source,result.sections,only)
    const checks = element('div','','aiCheck'), pair = element('div','','aiPair'), actions = element('div','','editActions')
    const note = text => checks.append(element('p',text))
    if (missing.length) note((only ? 'In the earlier Interval History only: ' : 'In the original only: ')+listed.format(missing)+'.')
    if (added.length) note((only ? 'Not in the note or its changes: ' : 'In the condensed note only: ')+listed.format(added)+'.')
    if (earlier.length) note('Only in removed text: '+listed.format(earlier)+'. Check that this reads as past, not current.')
    if (fewer.length) note('Written a different number of times: '+listed.format(fewer)+'.')
    for (const key of result.kept) note(key+' did not come back, so its original text is kept.')
    const unchecked = source.changes ? 'Wording and missed events are not checked.' : 'Wording is not checked.'
    if (checks.childElementCount) {
      checks.classList.add('attention')
      note(unchecked)
    } else note((only ? 'Every number, dose unit and *** in it is in the note. ' : 'Every number, dose unit and *** matches the original. ')+unchecked)
    const before = marked(sent,sourceMarks,'aiSource'), after = marked(text,resultMarks,'aiResult',noteBold(result.sections))
    const names = only ? ['Earlier text and changes','Updated Interval History'] : ['Original','Condensed']
    for (const [name,side] of [[names[0],before],[names[1],after]]) {
      const column = element('div')
      side.ariaLabel = only ? name : name+' note'
      column.append(element('strong',name),side)
      pair.append(column)
    }
    const copy = action('Copy',() => {
      copy.textContent = onCopy(after,noteHtml(result.sections).outerHTML,text) ? 'Copied' : 'Press ⌘C or Ctrl+C to copy'
    })
    actions.append(copy)
    card.replaceChildren(top)
    if (reply.flags.length) {
      const flags = element('div','','aiFlags'), items = element('ul')
      items.append(...reply.flags.map(flag => element('li',flag)))
      flags.append(element('strong','To check, not part of the note'),items)
      card.append(flags)
    }
    card.append(checks,pair)
    if (canReplace) {
      const replace = action(only ? 'Replace Interval History' : 'Replace note',() => {
        if (!onReplace(source.i,source,result,only)) return
        replace.textContent = 'Replaced'
        replace.disabled = true
      },'primary')
      actions.prepend(replace)
      const lost = losses(source,only)
      if (lost.length) card.append(element('small','Replacing removes the '+lost.join(', and the ')+' in '+(only ? 'Interval History' : 'this note')+'. Undo brings them back.'))
    }
    card.append(actions)
  }
  function stop() {
    running?.abort()
    running = null
  }
  update()
  return {element:root,stop}
}
