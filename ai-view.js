import { readSources, complete, compareValues, noteText, noteHtml } from './ai-notes.js'
import { providers, rules, condense } from './ai-service.js'
import { element, action, checkbox, group, patientChoice } from './condensed-view.js'
import { countOf } from './compare-view.js'
import { local } from './storage.js'

const storageKey = 'folio.ai'
// Keys that were not remembered last until the page closes or reloads.
const typed = {}
function readSettings() {
  let saved
  try { saved = JSON.parse(local.get(storageKey)) } catch {}
  const settings = {provider:Object.hasOwn(providers,saved?.provider) ? saved.provider : 'claude',models:{},keys:{}}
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
// Text with marks laid over it. It is always added as text.
function marked(text,marks,className) {
  const box = element('div','','aiNote '+className)
  let at = 0
  for (const {from,to,kind} of marks) {
    box.append(text.slice(at,from),element('mark',text.slice(from,to),kind))
    at = to
  }
  box.append(text.slice(at))
  box.tabIndex = 0
  box.role = 'region'
  return box
}
const listed = new Intl.ListFormat('en')

// onCopy(source,html,text) returns true once copied. onReplace(position,source,result) returns true once replaced.
export function aiForm({doc,start,canReplace,onCopy,onReplace}) {
  const sources = readSources(doc), settings = readSettings()
  const root = element('div')
  let running
  if (!sources.length) {
    root.append(element('p','There are no patient notes to condense yet.'))
    return {element:root,stop() {}}
  }
  const chosen = new Set([Math.max(0,start)])
  const form = element('div','','condensedForm'), controls = element('div','','condensedSettings aiSettings')
  const preview = element('div','','condensedPreview aiPreview'), problem = element('p','','condensedProblem')
  problem.role = 'alert'

  const save = () => local.set(storageKey,JSON.stringify(settings))
  const services = Object.entries(providers).map(([id,{name}]) => {
    const pick = action(name,() => { settings.provider = id; save(); update() })
    return {id,pick}
  })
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
  controls.append(group('Service',...services.map(({pick}) => pick)),field('Model',model),keyField,remember.label,
    element('small','A remembered key is stored in this browser without encryption. It is never in a note, backup or export.'),
    list,where,submit,problem)
  form.append(controls,preview)
  root.append(form)

  const picked = () => sources.map((source,i) => ({...source,i})).filter(({i}) => chosen.has(i))
  const filled = () => picked().filter(({text}) => text)
  function update() {
    const {name,company,host,models} = providers[settings.provider], notes = filled()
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
    instructions.append(element('summary','Rules sent with each note'),element('pre',rules))
    preview.replaceChildren(element('strong','Exact text to be sent'),
      element('small','Comments, history, bed numbers and patient headings stay in Folio. Check the text for other identifiers.'),
      ...picked().flatMap(({bed,label,text}) => [
        ...chosen.size>1 || !text ? [element('small','Bed '+bed+' · '+label+(text ? ' (heading not sent)' : ': nothing written, so nothing is sent'),'aiName')] : [],
        ...text ? [element('pre',text,'aiOutgoing')] : []]),
      ...notes.some(({text}) => text.includes('~~')) ? [element('small','Text between ~~ marks is struck out in the note. The rules say to leave it out.')] : [],instructions)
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
    if (!notes.length) return problem.textContent = 'Choose at least one patient with a written note.'
    problem.textContent = ''
    review(notes,{provider:settings.provider,key:secret,model:settings.models[settings.provider]})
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
        card.replaceChildren(top,element('p','Condensing…','aiWaiting'))
        card.lastChild.role = 'status'
        const reply = await condense(options.provider,{...options,text:source.text,signal:run.signal})
        if (!run.signal.aborted) show(card,top,source,reply)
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

  function show(card,top,source,reply) {
    const result = complete(source,reply.sections), text = noteText(result.sections)
    const {missing,added,fewer,sourceMarks,resultMarks} = compareValues(source.text,text)
    const checks = element('div','','aiCheck'), pair = element('div','','aiPair'), actions = element('div','','editActions')
    const note = text => checks.append(element('p',text))
    if (missing.length) note('In the original only: '+listed.format(missing)+'.')
    if (added.length) note('In the condensed note only: '+listed.format(added)+'.')
    if (fewer.length) note('Written a different number of times: '+listed.format(fewer)+'.')
    for (const key of result.kept) note(key+' did not come back, so its original text is kept.')
    if (checks.childElementCount) {
      checks.classList.add('attention')
      note('Wording is not checked.')
    } else note('Every number, dose unit and *** matches the original. Wording is not checked.')
    const before = marked(source.text,sourceMarks,'aiSource'), after = marked(text,resultMarks,'aiResult')
    before.ariaLabel = 'Original note'
    after.ariaLabel = 'Condensed note'
    for (const [name,side] of [['Original',before],['Condensed',after]]) {
      const column = element('div')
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
      const replace = action('Replace note',() => {
        if (!onReplace(source.i,source,result)) return
        replace.textContent = 'Replaced'
        replace.disabled = true
      },'primary')
      actions.prepend(replace)
      const lost = [...source.marked ? ['comments and room links'] : [],...source.styled ? ['colors, highlights and tables'] : []]
      if (lost.length) card.append(element('small','Replacing removes the '+lost.join(', and the ')+' in this note. Undo brings them back.'))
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
