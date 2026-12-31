import { Mic, Square, Trash2, ListTree, Undo2, ArrowRight } from 'lucide'
import { clipStore } from './audio-store.js'
import { createRecorder } from './audio-notes.js'
import { transcribe, condense, dictationTask, providers } from './ai-service.js'
import { serviceKey, keepServiceKey, serviceModel } from './ai-view.js'
import { bandOf, compareValues, readValues, toPlain } from './ai-notes.js'
import { element, action, checkbox } from './condensed-view.js'

const listed = new Intl.ListFormat('en')
const clock = ms => Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')
const started = at => new Date(at).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit'})

// The recording bar and the list of recordings. The editor supplies what is on the page:
// target() is the patient to record for, still(who) whether they are still on screen, sectionsOf(clip) the sections
// of the clip's patient or null, and insert(clip,rows) resolves true once the note holding the text is saved.
export function setupDictation({bar,dialog,button,openDialog,notify,onChange,target,still,sectionsOf,patients,assign,insert,here,documentName,openDocument}) {
  let clips = [], page = null, failed = false
  // `placed` holds clips whose text is in the note while the note itself is not saved yet.
  const placed = new Set(), busy = new Map(), problems = new Map(), cards = new Map(), players = new Map()
  const recorder = createRecorder({onStop,onTick:ms => {
    const time = bar.querySelector('.recordTime')
    if (time) time.textContent = clock(ms)
    else drawBar()
  }})
  const shown = () => dialog.open && !!page?.isConnected
  async function refresh() {
    try {
      const old = new Map(clips.map(clip => [clip.id,clip]))
      // A transcript that could not be stored is still in memory.
      clips = (await clipStore.list()).map(clip => Object.assign(old.get(clip.id) ?? {},clip))
      failed = false
    } catch { failed = true }
    onChange()
  }
  const usable = () => clips.filter(({state}) => state==='saved')

  function drawBar() {
    const {clip} = recorder
    bar.hidden = !clip
    if (!clip) return bar.replaceChildren()
    const name = element('div','','recordName'), actions = element('div','','recordActions')
    const dot = element('i')
    dot.ariaHidden = 'true'
    name.append(dot,element('strong','Dictating · '+clip.label),element('span','0:00','recordTime'),element('small','Do not say names or other identifiers.'))
    const send = button('Stop & transcribe',Square,async () => {
      if (await recorder.stop('saved')) await review(clip.id,true)
    })
    send.classList.add('primary')
    actions.append(send,button('Save for later',null,() => recorder.stop('later')))
    bar.replaceChildren(name,actions)
  }
  async function onStop({label},reason,kept) {
    drawBar()
    await refresh()
    const message = {later:'Recording saved for '+label,moved:'Recording saved for '+label,limit:'Recording stopped at 10 minutes and saved',
      lost:'The microphone stopped. What was recorded is saved.',empty:'Nothing was recorded.',
      storage:kept ? 'There is no space left for the recording. The first part is saved.' : 'There is no space for a recording, so nothing was saved.'}[reason]
    if (message) notify(message)
  }
  async function record() {
    if (recorder.clip) return
    const who = target()
    if (!who) return notify('Put the cursor in a patient’s note first')
    try { await recorder.start(who,() => still(who)) }
    catch (error) { openDialog('Dictation',element('p',error.message)) }
    drawBar()
    onChange()
  }

  // Requests go on when the window closes, so rounds can continue. The text waits in the list.
  async function run(clip) {
    const key = serviceKey('openai')
    problems.delete(clip.id)
    busy.set(clip.id,'Transcribing…')
    draw(clip)
    let problem
    try {
      const {text} = await transcribe({key,audio:await clipStore.audio(clip)})
      const fields = {text:toPlain(text),rows:[{band:'',text:toPlain(text)}]}
      Object.assign(clip,fields)
      await clipStore.update(clip.id,fields).catch(() => problems.set(clip.id,'The text could not be stored. Insert or copy it before closing Folio.'))
    } catch (error) {
      problem = error
      problems.set(clip.id,error.message)
    }
    busy.delete(clip.id)
    await refresh()
    if (shown()) draw(clip)
    else notify(problem ? 'Could not transcribe '+clip.label+'. The recording is kept.' : 'Text is ready for '+clip.label)
    return problem
  }
  async function sort(clip,signal) {
    const text = textOf(clip.rows)
    problems.delete(clip.id)
    busy.set(clip.id,'Sorting…')
    draw(clip)
    try {
      const {sections,flags} = await condense('openai',{key:serviceKey('openai'),model:serviceModel('openai'),text,spec:dictationTask,signal})
      const rows = sections.filter(({text}) => text.trim()).map(({key,text}) => ({band:bandOf(key),text:toPlain(text).trim()}))
      change(clip,{rows,unsorted:text,flags})
    } catch (error) {
      if (signal.aborted) return busy.delete(clip.id)
      problems.set(clip.id,error.message)
    }
    busy.delete(clip.id)
    draw(clip)
  }
  function change(clip,fields) {
    Object.assign(clip,fields)
    clipStore.update(clip.id,fields).catch(() => {
      problems.set(clip.id,'This edit could not be stored. Insert the text before closing Folio.')
    })
  }
  const textOf = rows => rows.map(({text}) => text.trim()).filter(Boolean).join('\n')
  async function remove(clip) {
    try { await clipStore.remove(clip.id) }
    catch {
      problems.set(clip.id,'The recording could not be deleted. Try again.')
      return draw(clip)
    }
    clips = clips.filter(({id}) => id!==clip.id)
    silence(cards.get(clip.id))
    cards.get(clip.id)?.remove()
    cards.delete(clip.id)
    onChange()
    if (shown() && !cards.size) dialog.close()
    else if (shown()) sync()
  }

  let sync, askKey, limit
  async function review(focus,send=false) {
    await recorder.recover()
    await refresh()
    limit?.abort()
    limit = new AbortController()
    cards.clear()
    for (const card of players.keys()) silence(card)
    page = element('div','','clips')
    const key = element('input'), keyField = element('label','','aiField'), settings = element('details','','clipKey'), alert = element('p','','condensedProblem')
    alert.role = 'alert'
    key.type = 'password'
    key.autocomplete = 'off'
    key.spellcheck = false
    key.value = serviceKey('openai')
    keyField.append(element('span','OpenAI API key'),key)
    const remember = checkbox('Remember on this device',() => keep())
    remember.input.checked = !!key.value && serviceKey('openai',true)===key.value
    const keep = () => {
      alert.textContent = ''
      if (!keepServiceKey('openai',key.value.trim(),remember.input.checked)) alert.textContent = 'Could not update browser settings. A previously saved key may still be stored.'
    }
    key.oninput = keep
    settings.append(element('summary','OpenAI API key'),keyField,remember.label,element('small','A remembered key is stored in this browser without encryption.'))
    settings.open = !key.value
    askKey = () => {
      if (serviceKey('openai')) return true
      settings.open = true
      alert.textContent = 'Enter your OpenAI API key.'
      key.focus()
      return false
    }
    const all = action('',async () => {
      if (!askKey()) return
      const signal = limit
      for (const clip of usable()) {
        if (clip.text || busy.has(clip.id)) continue
        const problem = await run(clip)
        // The next one would fail the same way.
        if (['auth','rate_limit','network'].includes(problem?.code) || signal.signal.aborted) break
      }
    },'outlined')
    sync = () => {
      const left = usable().filter(clip => !clip.text).length
      all.hidden = left<2
      all.textContent = 'Transcribe all '+left
    }
    sync()
    page.append(element('p','Transcribing sends the recording to '+providers.openai.host+' and is billed to your OpenAI account. Send de-identified speech only.'),settings,alert,all)
    if (failed) alert.textContent = 'The recordings could not be read in this browser. They were left as they are.'
    const list = usable()
    // This document first.
    for (const clip of [...list.filter(here),...list.filter(clip => !here(clip))]) {
      const card = element('section','','clipCard')
      card.ariaLabel = clip.label
      card.tabIndex = -1
      cards.set(clip.id,card)
      page.append(card)
      draw(clip)
    }
    if (!list.length && !failed) page.append(element('p','There are no recordings.'))
    page.append(element('small','Recordings and their text are stored in this browser without encryption, and are not in backups. They are deleted once the text is inserted.'))
    openDialog('Recordings',page)
    dialog.className = 'wide clipDialog'
    const {signal} = limit
    dialog.addEventListener('close',() => {
      if (limit.signal!==signal) return
      limit.abort()
      for (const card of players.keys()) silence(card)
    },{once:true})
    const chosen = list.find(({id}) => id===focus)
    if (!chosen) return
    cards.get(focus).scrollIntoView({block:'nearest'})
    if (send && askKey()) await run(chosen)
  }

  // An audio element plays on after it leaves the page, so stop it before its card goes.
  function silence(card) {
    const audio = players.get(card), url = audio?.src
    players.delete(card)
    if (!url) return
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(url)
  }
  function player(clip,card) {
    if (players.has(card)) return players.get(card)
    const audio = element('audio')
    audio.controls = true
    audio.preload = 'metadata'
    audio.ariaLabel = 'Recording for '+clip.label
    players.set(card,audio)
    clipStore.audio(clip).then(blob => {
      // The window may have closed in the meantime.
      if (players.get(card)===audio) audio.src = URL.createObjectURL(blob)
    }).catch(() => problems.set(clip.id,'The recording could not be read.'))
    return audio
  }
  function draw(clip) {
    const card = cards.get(clip.id)
    if (!card) return
    sync?.()
    const top = element('div','','clipTop'), actions = element('div','','editActions'), problem = element('p',problems.get(clip.id) || '','condensedProblem')
    problem.role = 'alert'
    top.append(element('h3',clip.label),element('small',[started(clip.at),clock(clip.ms),clip.interrupted && 'interrupted, the end may be missing'].filter(Boolean).join(' · ')))
    const drop = button('Delete',Trash2,() => { if (confirm('Delete this recording and its text? This cannot be undone.')) remove(clip) })
    const parts = [top,player(clip,card)], state = busy.get(clip.id)
    if (state) {
      const waiting = element('p',state,'aiWaiting')
      waiting.role = 'status'
      return card.replaceChildren(...parts,waiting)
    }
    const name = here(clip) ? undefined : documentName(clip.docId)
    if (name!==undefined) {
      if (name!==null) {
        parts.push(element('p','Recorded in '+name+'.'))
        actions.append(button('Open '+name,ArrowRight,() => { dialog.close(); openDocument(clip.docId) }))
      } else parts.push(element('p','The document it was recorded in is no longer here.'))
    }
    if (placed.has(clip.id)) parts.push(element('p',textOf(clip.rows),'spoken'))
    else if (clip.text===undefined) {
      const send = button('Transcribe',Mic,() => { if (askKey()) run(clip) })
      send.classList.add('primary')
      actions.prepend(send)
    } else parts.push(...editor(clip,actions,name===null))
    actions.append(drop)
    card.replaceChildren(...parts,problem,actions)
  }
  // The text of one recording, as one row or sorted into several.
  function editor(clip,actions,orphan) {
    const sections = here(clip) ? sectionsOf(clip) : orphan && patients().length ? null : undefined, box = element('div','','clipRows'), notes = element('div','','aiCheck')
    const parts = [], sorted = clip.unsorted!==undefined, send = button('Insert',null,commit)
    send.classList.add('primary')
    if (sections===null) {
      const field = element('label','','aiField'), pick = element('select')
      pick.ariaLabel = 'Patient'
      pick.add(new Option('Choose a patient',''))
      patients().forEach(({label},i) => pick.add(new Option(label,String(i))))
      pick.onchange = () => {
        const who = patients()[pick.value]
        if (!who) return
        change(clip,{...assign(who),label:who.label})
        draw(clip)
      }
      field.append(element('span',orphan ? 'Choose a patient in the open list.' : 'This patient is no longer in this list. Choose where the text belongs.'),pick)
      parts.push(field)
    }
    if (clip.flags?.length) {
      const flags = element('div','','aiFlags'), items = element('ul')
      items.append(...clip.flags.map(flag => element('li',flag)))
      flags.append(element('strong','Points to check'),items)
      parts.push(flags)
    }
    for (const row of clip.rows) {
      const line = element('div','','clipRow'), text = element('textarea'), heard = element('div','','heard')
      if (sections) {
        const pick = element('select'), field = element('label','','aiField')
        pick.ariaLabel = 'Insert into'
        pick.add(new Option('Choose a section',''))
        sections.forEach(({name},i) => pick.add(new Option(name,String(i))))
        // A heading can repeat, so its place counts while it still has the same kind.
        const at = sections[row.at]?.band===row.band ? row.at : sections.findIndex(({band}) => band===row.band)
        if (row.band && at>=0) pick.value = String(at)
        row.at = row.band && at>=0 ? at : undefined
        pick.onchange = () => {
          row.at = pick.value==='' ? undefined : Number(pick.value)
          row.band = sections[row.at]?.band ?? ''
          change(clip,{rows:clip.rows})
          check()
        }
        field.append(element('span','Insert into'),pick)
        line.append(field)
      }
      text.ariaLabel = 'Dictated text'
      text.value = row.text
      text.rows = Math.min(10,Math.max(sorted ? 2 : 4,Math.ceil(row.text.length/80)+row.text.split('\n').length-1))
      const values = () => {
        // The easiest words to mishear. Each one selects itself in the text.
        heard.replaceChildren(...readValues(row.text).filter(({key}) => !/^[[*]/.test(key)).map(({from,to}) => action(row.text.slice(from,to).trim(),() => {
          text.focus()
          text.setSelectionRange(from,to)
        })))
        if (heard.childElementCount) heard.prepend(element('small','Listen again for:'))
      }
      text.oninput = () => {
        row.text = text.value
        change(clip,{rows:clip.rows})
        values()
        check()
      }
      values()
      line.append(text,heard)
      box.append(line)
    }
    function check() {
      const filled = clip.rows.filter(({text}) => text.trim())
      send.disabled = !sections || !filled.length || filled.some(({at}) => at===undefined)
      notes.replaceChildren()
      if (!sorted) return
      const {missing,added} = compareValues(clip.unsorted,textOf(clip.rows),{repeats:() => false})
      if (missing.length) notes.append(element('p','Missing after sorting: '+listed.format(missing)+'.','attention'))
      if (added.length) notes.append(element('p','Not in your dictation: '+listed.format(added)+'.','attention'))
      notes.append(element('p','Folio checks only numbers and doses. Read each section before inserting. Clear a box to leave it out.'))
    }
    async function commit() {
      send.disabled = true
      // Another tab may have used this recording already.
      if (!await clipStore.update(clip.id,{}).catch(() => true)) {
        problems.set(clip.id,'This recording was used or deleted in another tab, so nothing was inserted.')
        return draw(clip)
      }
      const done = await insert(clip,clip.rows.filter(({text}) => text.trim()).map(({at,text}) => ({at,text:text.trim()})))
      if (done===true) {
        notify('Added to '+clip.label)
        return remove(clip)
      }
      if (done==='unsaved') placed.add(clip.id)
      problems.set(clip.id,done==='unsaved' ? 'The text is in the note, but the note is not saved yet, so the recording is kept. Delete it once the note is saved.' :
        'This note changed, so nothing was inserted. Close this window and try again.')
      draw(clip)
    }
    check()
    if (sections) actions.append(send)
    if (sorted) actions.append(button('Undo sorting',Undo2,() => {
      change(clip,{rows:[{band:'',text:clip.unsorted}],unsorted:undefined,flags:undefined})
      draw(clip)
    }))
    else actions.append(button('Sort into sections',ListTree,() => { if (askKey() && textOf(clip.rows)) sort(clip,limit.signal) }))
    parts.push(box,notes)
    if (sorted) {
      const original = element('details')
      original.append(element('summary','Your dictation before sorting'),element('p',clip.unsorted,'spoken'))
      parts.push(original)
    }
    if (!sorted) parts.push(element('small','Check drug names against the recording too. Sort into sections sends this text, and nothing from the note, to OpenAI.'))
    return parts
  }

  recorder.recover().then(refresh)
  return {
    record,review,refresh,
    get clip() { return recorder.clip },
    get count() { return usable().length },
    waiting:() => usable().filter(here).length,
    // Stops when the patient being recorded is no longer the one on screen.
    follow() { if (recorder.clip && !still(recorder.clip)) recorder.stop('moved') },
    async forget(docId) {
      for (const {id} of clips.filter(clip => clip.docId===docId)) await clipStore.remove(id).catch(() => {})
      await refresh()
    },
  }
}
