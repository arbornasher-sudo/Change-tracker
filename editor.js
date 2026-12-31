import { parseRounds, byRoom, headingRoom, recognizeSavedRooms } from './rounds-paste.js'
import { Fragment, Slice } from '@tiptap/pm/model'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { Editor, Extension, createNodeFromContent, getHTMLFromFragment } from '@tiptap/core'
import { closeHistory as separateUndo } from '@tiptap/pm/history'
import StarterKit from '@tiptap/starter-kit'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import Code from '@tiptap/extension-code'
import CodeBlock from '@tiptap/extension-code-block'
import { Highlight } from '@tiptap/extension-highlight'
import { TableKit } from '@tiptap/extension-table'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import {
  createElement, Plus, PanelLeftClose, PanelLeftOpen, Search, FileText, Folder, ChevronDown,
  Trash2, CloudCheck, Clock3, History, Ellipsis, CalendarDays, X, BookmarkPlus, ShieldCheck,
  Undo2, Redo2, Bold, Italic, Underline, Strikethrough, Highlighter, List, ListOrdered,
  ListChecks, Table2, RemoveFormatting, RotateCcw, Copy, Printer, FolderInput,
  FilePlus2, Download, Heading2, Heading3, Pilcrow, Columns2, Rows2, ClipboardList, UserPlus, ChevronRight,
  MessageSquare, MessageSquarePlus, BedDouble, Check, Pencil, Undo, Archive, Upload, ListTodo,
  ChevronLeft, CircleCheck, Circle, LockKeyhole, ClipboardCheck, ChevronUp, TextSelect, GitCompare, RefreshCw, Stethoscope, Newspaper, Sparkles,
} from 'lucide'
import { Added, styleSince, addedLabel, setupTimeHints } from './timed-edits.js'
import { makeDoc, patientNote, sections } from './samples.js'
import { packHistory, htmlOf, readBackup, mergeDocs } from './workspace.js'
import { protect, unlock, isProtected } from './backup.js'
import { insertSnippet } from './snippets.js'
import { matches, noteFinder } from './find.js'
import { createStore } from './storage.js'
import { Comment, RoomLink, annotations, roomBadges, withoutAnnotations } from './annotations.js'
import { compareNotes, suggestMatches, outline } from './compare.js'
import { showComparison, countOf } from './compare-view.js'
import { condensedForm } from './condensed-view.js'
import { formattedForm } from './formatted-view.js'
import { aiForm } from './ai-view.js'
import { readSources, replaceNote } from './ai-notes.js'
import { RoomStatus, carryForward, carriedSections, carriedLabel, seenToday, roomRanges, roundPosition, setRound } from './rounding.js'

const $ = selector => document.querySelector(selector)
const icon = node => createElement(node, { 'aria-hidden':true, width:18, height:18, 'stroke-width':1.8 })
const icons = { Plus, PanelLeftClose, PanelLeftOpen, Search, Trash2, CloudCheck, Clock3, Folder,
  History, Ellipsis, CalendarDays, X, BookmarkPlus, ShieldCheck, MessageSquare, Archive, ChevronDown, ChevronUp, TextSelect }
for (const el of document.querySelectorAll('[data-icon]')) {
  el.prepend(icon(icons[el.dataset.icon]))
  if (el.ariaLabel) el.title = el.ariaLabel
}
function element(tag, text, className='') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}
function button(label, symbol, click, iconOnly=false) {
  const el = element('button', '')
  if (symbol) el.append(icon(symbol))
  if (iconOnly) el.ariaLabel = el.title = label
  else el.append(element('span', label))
  el.onclick = click
  return el
}

const title = $('#title'), tools = $('#tools'), sidebar = $('#sidebar'), popup = $('#popup')
const versions = $('#versions'), search = $('#find'), dialog = $('dialog')
const narrow = matchMedia('(max-width: 1020px)')
const dateText = at => new Date(at).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})
const localTime = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})
const shortTime = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const roundsName = () => 'Rounds · '+dateText(Date.now())
const latest = doc => doc.versions[0]
const nameOf = version => version.title.trim() || 'Untitled document'
let current
const workspace = {docs:[]}, notices = []
let editor, rounds, editingSince = 0, preview = 0, comparing = null, toastTimeout
const finder = noteFinder(() => editor)
const shortcut = /Mac|iPad|iPhone|iPod/.test(navigator.platform) ? '⌘' : 'Ctrl'
$('.search kbd').textContent = shortcut+' K'
$('#findNote').title = 'Find in note ('+shortcut+' F)'
const folded = new Set()
function notify(message) {
  clearTimeout(toastTimeout)
  $('#toast').textContent = message
  $('#toast').hidden = false
  toastTimeout = setTimeout(() => $('#toast').hidden = true, 2800)
}
const store = createStore({documents:() => Object.assign(workspace.docs,{active:current?.id}),onStatus:showStatus,onRemote:adopt})
function showStatus(state) {
  const status = $('#status'), message = {
    conflict:'Changed in another tab · Not saved', failed:'Not saved · Check storage', saving:'Saving…',
  }[state] || 'Saved locally'
  const problem = state === 'conflict' || state === 'failed'
  status.classList.toggle('warning',problem)
  status.title = problem ? 'Choose Backup in the sidebar to download a copy before leaving this page.' : ''
  if (status.textContent !== message) status.querySelector('span').textContent = message
  renderBanner(state)
}
// Record a change to a document. Typing is also kept as a draft until the save is confirmed.
function save(doc=current, how) {
  store.touch(doc,how)
}
const saved = async (doc=current) => await store.flush([doc])
const daysAgo = at => {
  const days = Math.round((new Date().setHours(0,0,0,0)-new Date(at).setHours(0,0,0,0))/86400000)
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : days+' days ago'
}
let bannerShown
// One message at a time, most urgent first.
function renderBanner(state=store.status) {
  if (!current) return
  $('#lastBackup').textContent = store.lastBackup ? 'Last backup: '+daysAgo(store.lastBackup) : 'No backup yet'
  $('#lastBackup').hidden = store.limited
  const get = () => button('Download backup',Download,() => $('#backup').click())
  let text = '', actions = []
  if (state === 'conflict' && !store.limited) {
    const names = workspace.docs.filter(d => store.conflicts.includes(d.id)).map(d => '“'+nameOf(latest(d))+'”')
    text = names.join(', ')+' changed in another tab. Your version here is not saved.'
    actions = [() => button('Keep both',Copy,keepBoth),get]
  } else if (state === 'conflict') {
    text = 'Notes changed in another tab. Your version here is not saved. Download a backup, then reload.'
    actions = [get]
  } else if (state === 'failed') {
    text = 'Recent changes are not saved. Folio keeps trying. Download a backup before closing this page.'
    actions = [get]
  } else if (notices.length) {
    text = notices[0].text
    actions = [...(notices[0].restore ? [() => button('Restore from backup',Upload,() => $('#backup').click())] : []),
      () => button('OK',null,() => { notices.shift(); renderBanner() })]
  } else if (store.backupDue) {
    text = 'Changes since your last backup'+(store.lastBackup ? ' ('+daysAgo(store.lastBackup)+')' : '')+'.'
    actions = [get,() => button('Tomorrow',null,async () => { await store.snooze(); renderBanner() })]
  }
  if (text === bannerShown) return
  bannerShown = text
  $('#banner').hidden = !text
  $('#banner').replaceChildren(element('span',text),...actions.map(make => make()))
}
window.addEventListener('beforeunload',e => {
  if (store.atRisk) { e.preventDefault(); e.returnValue = true }
})
// Show what another tab saved. The store never offers a document with unsaved changes here.
function adopt(id, doc, orders) {
  const at = workspace.docs.findIndex(d => d.id===id), old = workspace.docs[at]
  if (dialog.open || comparing || (old === current && preview)) return false
  if (!doc) {
    if (at < 0) return true
    workspace.docs.splice(at,1)
  } else if (old) workspace.docs[at] = doc
  else {
    const below = workspace.docs.findIndex(d => orders.get(d.id) < orders.get(id))
    workspace.docs.splice(below < 0 ? workspace.docs.length : below,0,doc)
  }
  if (old !== current) renderNav()
  else if (!doc || doc.trashed) {
    openFirst()
    notify('This document was moved to Trash in another tab')
  } else {
    const same = latest(doc).html === latest(old).html && latest(doc).title === latest(old).title
    current = doc
    editingSince = 0
    rounds = undefined
    if (same) syncRounds()
    else {
      const top = $('#scroll').scrollTop
      showPage()
      $('#scroll').scrollTop = top
    }
    updateTimedButton()
    renderNav()
    if (!versions.hidden) renderHistory()
  }
  return true
}
function forkNote(doc,id) {
  const {html,title:name} = latest(doc)
  doc.source = doc.id
  doc.id = id
  doc.versions.unshift({title:(name.trim() || 'Untitled document')+' (this tab)',html,at:Date.now(),label:'Kept from another tab'})
}
// The other tab's note keeps its place. The one on this page becomes a new document.
async function keepBoth(event) {
  const control = event.currentTarget
  control.disabled = true
  try {
    for (const id of store.conflicts) {
      const doc = workspace.docs.find(d => d.id===id)
      if (!doc) continue
      const copy = structuredClone(doc)
      forkNote(copy,crypto.randomUUID())
      const {other,changed} = await store.keepBoth(id,copy)
      const at = workspace.docs.indexOf(doc)
      if (other) workspace.docs[at] = other
      else workspace.docs.splice(at,1)
      if (changed) {
        // Keep edits made while IndexedDB was committing, including their history.
        forkNote(doc,copy.id)
      } else Object.assign(doc,copy)
      workspace.docs.unshift(doc)
      store.finishFork(id,doc,changed)
      if (doc===current) {
        editingSince = 0
        if (preview) showPage()
        title.value = latest(doc).title
        resizeTitle()
        updateName()
        remember()
      }
    }
    if (await store.flush()) notify('Both versions kept')
  } catch {
    notify('Could not keep both versions. Download a backup and try again.')
  } finally {
    control.disabled = false
    renderNav()
    if (!versions.hidden) renderHistory()
  }
}
window.addEventListener('focus',() => {
  if (!current) return
  // Without IndexedDB there is one shared value, so take another tab's save by reloading.
  if (store.changedElsewhere()) {
    if (!dialog.open && !preview && !comparing) location.reload()
  } else store.refresh()
})
dialog.addEventListener('close',() => { if (current) store.refresh() })
// This tab returns to its own document after a reload. A new tab opens the last one used.
function remember() {
  try { sessionStorage.setItem('folio.open',current.id) } catch { /* Only a convenience. */ }
  store.setActive(current.id)
}
function resizeTitle() {
  title.style.height = 'auto'
  title.style.height = title.scrollHeight + 'px'
}
new ResizeObserver(() => requestAnimationFrame(resizeTitle)).observe($('article').parentElement)
function updateName() {
  $('#name').textContent = nameOf(current.versions[preview])
  document.title = $('#name').textContent + ' · Folio'
  const item = $('nav [aria-current] span')
  if (item) item.textContent = nameOf(latest(current))
}
const bands = Extension.create({
  name:'bands',
  // Reorder after Added has stamped only the newly inserted text.
  priority:90,
  addProseMirrorPlugins() {
    function badges(doc) {
      const {links} = annotations(doc)
      if (links.length) return roomBadges(doc,patients(doc),links,link => {
        if (!preview) assignRoom(link)
      })
    }
    return [new Plugin({
      state:{
        init:(_,state) => badges(state.doc),
        apply:(tr,previous) => tr.docChanged ? badges(tr.doc) : previous,
      },
      props:{decorations(state) { return this.getState(state) }},
      appendTransaction(changes,old,state) {
        if (changes.some(tr => tr.getMeta('sortRooms'))) return orderRooms(state.tr)
      },
    })]
  },
  addGlobalAttributes() {
    return [{types:['heading','paragraph'], attributes:{band:{
      default:null, keepOnSplit:false,
      parseHTML:el => el.dataset.band || null,
      renderHTML:attrs => attrs.band ? {'data-band':attrs.band} : {},
    }}},{types:['heading'], attributes:{patientId:{
      default:null,keepOnSplit:false,
      parseHTML:el => el.dataset.patientId || null,
      renderHTML:attrs => attrs.patientId ? {'data-patient-id':attrs.patientId} : {},
    }}}]
  },
})

function syncRounds() {
  // Imported headings follow document history, including undo back to a blank document.
  const active = current.rounds || editor.state.doc.children.some(node =>
    node.type.name==='heading' && node.attrs.level===1 && node.attrs.band==='patient')
  if (active === rounds) return
  rounds = active
  $('article').classList.toggle('rounds',rounds)
  $('#tag').hidden = $('#round').hidden = !rounds
  if (!rounds) $('#openItems').hidden = $('#carried').hidden = true
  renderNav()
}
function editLocation() {
  if (document.activeElement === title) return 'Title'
  if (!rounds) return ''
  let bed = '', section = ''
  editor.state.doc.forEach((node,pos) => {
    if (pos > editor.state.selection.from) return
    const room = headingRoom(node)
    if (room) {
      bed = 'Bed '+room.bed
      section = ''
    } else if (node.attrs.band) {
      section = node.attrs.band === 'dispo' ? 'Dispo' : node.textContent
    }
  })
  return [bed,section].filter(Boolean).join(' · ')
}
function record() {
  if (preview) return
  const at = Date.now()
  const before = latest(current)
  const next = {title:title.value, html:editor.getHTML(), at}
  if (next.title === before.title && next.html === before.html) return
  syncRounds()
  next.location = editLocation()
  // Keep a single live version per typing burst, with a checkpoint at least every two minutes.
  if (!editingSince || next.location !== before.location || at-before.at > 15000 || at-editingSince > 120000) {
    current.versions.unshift(next)
    editingSince = at
  } else current.versions[0] = next
  updateName()
  updateCensus()
  renderComments()
  save(current,{text:true})
  if (!versions.hidden) renderHistory()
}
title.oninput = () => { resizeTitle(); record() }
title.onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); editor.commands.focus('start') }
}
function showPage(index=0) {
  finder.hide()
  if (comparing) stopComparing()
  preview = index
  const v = current.versions[index]
  $('#printList').replaceChildren()
  title.value = v.title
  title.readOnly = !!index
  $('#folder').replaceChildren(icon(Folder),current.folder)
  $('#date').replaceChildren(icon(CalendarDays), dateText(current.created))
  updateName()
  editor?.destroy()
  editor = new Editor({
    element:$('#editor'), content:htmlOf(current,v), editable:!index,
    extensions:[
      StarterKit.configure({link:false, code:false, codeBlock:false, heading:{levels:[1,2,3]}}),
      Code.extend({excludes:'code'}), CodeBlock.extend({marks:'added bold italic textStyle roomLink comment'}),
      Comment, RoomLink, finder.extension,
      Added.configure({getStyle:() => current.timed}),
      RoomStatus.configure({readOnly:() => !!preview,review:markReviewed}),
      bands, TextStyle, Color, Highlight.configure({multicolor:true}), TableKit, TaskList, TaskItem,
    ],
    editorProps:{
      // Some touch browsers report a Mac user agent on Linux. Tiptap then
      // maps Ctrl+A to start of line. Keep the single-patient handler in charge there.
      handleKeyDown(view,event) {
        if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
            event.key.toLowerCase()==='a' && !/Mac|iPhone|iPad|iPod/.test(navigator.platform) &&
            roundPosition(view.state)===null) return editor.commands.selectAll()
        return false
      },
      handlePaste:pasteRounds,transformCopied:withoutAnnotations,transformPasted:withoutAnnotations,
      attributes:{spellcheck:'false',role:'textbox','aria-label':'Document body','aria-multiline':'true'}},
    onUpdate:record,
    onTransaction:({editor}) => { refreshTools(editor); finder.sync(editor.state) },
  })
  syncRounds()
  updateCensus()
  renderComments()
  refreshTools(editor)
  tools.inert = !!index
  updateTimedButton()
  $('#scroll').scrollTop = 0
  resizeTitle()
}
function openDoc(doc, focusTitle=false) {
  editingSince = 0
  current = doc
  folded.delete(doc.folder)
  search.value = ''
  toggleComments(false)
  showResolved = false
  versions.hidden = true
  if (narrow.matches) setSidebar(false)
  rounds = undefined
  showPage()
  if (!doc.roomsScanned) {
    doc.roomsScanned = true
    const {tr} = editor.state
    const content = recognizeSavedRooms(tr.doc)
    if (!content.eq(tr.doc.content)) tr.replaceWith(0,tr.doc.content.size,content)
    if (orderRooms(tr)) {
      editor.view.dispatch(tr)
      editor.view.dispatch(separateUndo(editor.state.tr))
      editingSince = 0
      notify('Organized by room · Original kept in History')
    }
    save(doc,{quietly:true})
  }
  remember()
  if (focusTitle) title.select()
}
function newDoc(folder, doc=makeDoc(folder)) {
  workspace.docs.unshift(doc)
  save(doc)
  openDoc(doc,true)
}
function openFirst() {
  if (!workspace.docs.some(d => !d.trashed)) {
    const doc = makeDoc('Personal')
    workspace.docs.push(doc)
    save(doc)
  }
  openDoc(workspace.docs.find(d => !d.trashed))
}
function setSidebar(open) {
  document.body.classList.toggle('with-sidebar',open)
  sidebar.inert = !open
  if (open && narrow.matches) closeHistory()
}
const plainText = new WeakMap()
function textOf(version) {
  if (!plainText.has(version)) {
    const {body} = new DOMParser().parseFromString(version.html,'text/html')
    body.querySelectorAll('p,h1,h2,h3,li,td,th,pre,br').forEach(el => el.after(' '))
    plainText.set(version,body.textContent.replace(/\s+/g,' '))
  }
  return plainText.get(version)
}
function openMatch(doc,query) {
  openDoc(doc)
  const [hit] = matches(editor.state.doc,query,false,null,true)
  if (hit) reveal(hit)
}
function renderNav() {
  const nav = $('nav'), query = search.value.trim().toLowerCase()
  nav.replaceChildren()
  for (const folder of ['NICU','Personal']) {
    const docs = workspace.docs.filter(d => !d.trashed && d.folder === folder &&
      (nameOf(latest(d))+'\n'+(query && textOf(latest(d)))).toLowerCase().includes(query))
    if (query && !docs.length) continue
    const row = element('div','','folder')
    const expand = button(folder,ChevronDown,() => {
      if (folded.has(folder)) folded.delete(folder)
      else folded.add(folder)
      search.value = ''
      renderNav()
    })
    expand.setAttribute('aria-expanded',!!query || !folded.has(folder))
    row.append(expand,button('New document in '+folder,Plus,() => newDoc(folder),true))
    nav.append(row)
    if (expand.ariaExpanded === 'false') continue
    for (const doc of docs) {
      const inTitle = nameOf(latest(doc)).toLowerCase().includes(query)
      const item = button(nameOf(latest(doc)), FileText, () => inTitle ? openDoc(doc) : openMatch(doc,query))
      if (!inTitle) {
        const text = textOf(latest(doc)), at = text.toLowerCase().indexOf(query)
        item.classList.add('match')
        item.append(element('small',(at>24?'…':'')+text.slice(Math.max(0,at-24),at+60)))
      }
      item.title = nameOf(latest(doc))
      if (doc===current) item.setAttribute('aria-current','page')
      nav.append(item)
      if (doc===current && rounds) nav.append(element('div','','beds'))
    }
  }
  if (editor && !editor.isDestroyed) updateCensus()
  if (!nav.childElementCount) nav.append(element('p','No matching documents'))
}
search.oninput = renderNav
$('#collapse').onclick = () => setSidebar(false)
$('#expand').onclick = () => setSidebar(true)
$('#shade').onclick = () => setSidebar(false)
narrow.onchange = () => setSidebar(!narrow.matches)


function renderHistory() {
  const timeline = $('#timeline')
  timeline.replaceChildren()
  current.versions.forEach((version,i) => {
    const row = button(!i ? 'Current version' : version.label || nameOf(version), null, () => {
      showPage(i)
      renderHistory()
    })
    row.className = 'version'
    row.setAttribute('aria-pressed',i===preview)
    row.append(element('small',localTime(version.at)))
    if (version.location) row.append(element('small',version.location))
    if (!i && version.label) row.append(element('small',version.label))
    timeline.append(row)
  })
  const save = $('#save')
  save.replaceChildren(icon(preview ? RotateCcw : BookmarkPlus),preview ? 'Restore version' : 'Save version')
  save.onclick = preview ? restore : checkpoint
}
async function checkpoint() {
  if (preview || comparing || !current) return
  editingSince = 0
  latest(current).label = 'Saved version'
  save()
  if (!versions.hidden) renderHistory()
  if (await saved()) notify('Version saved')
}
async function restore() {
  const v = current.versions[preview]
  current.versions.unshift({...v,html:htmlOf(current,v),parts:undefined,at:Date.now(),label:'Restored version'})
  save()
  openDoc(current)
  if (await saved()) notify('Version restored · Previous edits kept in History')
}
function closeHistory() {
  versions.hidden = true
  if (preview) {
    showPage()
    store.refresh()
  } else resizeTitle()
}
$('#history').onclick = () => {
  if (!versions.hidden) return closeHistory()
  toggleComments(false)
  editingSince = 0
  versions.hidden = false
  renderHistory()
  resizeTitle()
}
$('#closeHistory').onclick = closeHistory

function openDialog(label, ...children) {
  dialog.className = ''
  $('#dialogTitle').textContent = label
  $('#contents').replaceChildren(...children)
  dialog.showModal()
}
$('#close').onclick = () => dialog.close()
function pasteRounds(view,event,slice,plain) {
  if (preview || comparing || !event.clipboardData) return false
  const {doc,schema,selection} = view.state
  const outside = dialog.open || event.target === title
  const replace = editor.isEmpty || (!outside && selection.from <= 1 && selection.to >= doc.content.size-1)
  if (!rounds && !replace && outside) return false
  const parsed = parseRounds(schema,event.clipboardData,slice,plain,rounds,event.target.matches('.patientPaste'))
  if (!parsed || (outside && !parsed.count)) return false
  const {content,count,subsectionCount,template,firstBed} = parsed
  const tr = separateUndo(view.state.tr).setMeta('patientTemplate',template)
  const pos = replace ? 0 : doc.content.size
  // A new patient must never split another bed's note at the caret.
  if (count) tr.replaceWith(pos,doc.content.size,content).setMeta('sortRooms',true)
  else tr.replaceSelection(new Slice(content,0,0))
  if (dialog.open) dialog.close()
  editingSince = 0
  view.dispatch(tr.setMeta('paste',true).setMeta('uiEvent','paste'))
  view.dispatch(separateUndo(view.state.tr))
  editingSince = 0
  if (count) {
    const rows = patients()
    jump(rows.findLast(p => p.bed===firstBed)?.pos ?? 0)
    if (new Set(rows.map(p => p.bed.toLowerCase())).size < rows.length) {
      notify('Repeated bed · Review separate entries in Patient list')
      return true
    }
  }
  const message = count ? countOf(count,'patient')+' recognized' : subsectionCount+' sections recognized'
  notify(message+' · Review before use')
  return true
}
function pasteOutsideEditor(event) {
  if (pasteRounds(editor.view,event)) event.preventDefault()
}
title.onpaste = pasteOutsideEditor
dialog.onpaste = event => {
  if (!dialog.querySelector('.patientPaste') || event.target.type==='search') return
  pasteOutsideEditor(event)
  if (!event.defaultPrevented && event.target.matches('.patientPaste')) {
    $('#pasteHint').textContent = 'Try one room and surname per line, such as “1234 Example” or “H22-3 Example”.'
  }
}
function pasteField() {
  const box = element('div','')
  const paste = element('textarea','','patientPaste')
  paste.rows = 2
  paste.placeholder = 'Paste a patient list or full rounding notes here'
  paste.ariaLabel = 'Paste patient list'
  paste.spellcheck = false
  const hint = element('small','Use de-identified information only.')
  hint.id = 'pasteHint'
  hint.role = 'status'
  box.append(paste,hint)
  return box
}
const patients = (doc=editor.state.doc) => roomRanges(doc).sort(byRoom)
const bedListed = (rows,bed) => rows.some(p => p.bed.toLowerCase()===bed.toLowerCase())
function blankPatient(bed,issue) {
  const escape = text => element('span',text).innerHTML
  return patientNote(escape(bed),escape(issue.trim()))
}
function orderRooms(tr) {
  const rows = patients(tr.doc)
  if (rows.some((p,i) => i && p.pos<rows[i-1].pos)) {
    const content = tr.doc.content
    const from = Math.min(...rows.map(p => p.pos))
    const ordered = rows.reduce((all,p) => all.append(content.cut(p.pos,p.to)),Fragment.empty)
    tr.replaceWith(from,content.size,ordered)
  }
  return tr.docChanged ? tr.setMeta('organizeRooms',true) : null
}
function jump(pos) {
  dialog.close()
  if (comparing) {
    if (narrow.matches) setSidebar(false)
    return comparing.view.nodeDOM(pos)?.scrollIntoView({block:'start'})
  }
  showRoom(pos)
  if (narrow.matches) setSidebar(false)
  if (!preview) {
    editor.commands.setTextSelection(pos+1)
    editor.view.focus()
  }
  editor.view.nodeDOM(pos)?.scrollIntoView({block:'start'})
}
function excerpt({from,to}) {
  return editor.state.doc.textBetween(from,to,' ').trim()
}
function reveal({from,to}) {
  dialog.close()
  showRoom(from)
  if (narrow.matches) setSidebar(false)
  if (!preview) {
    editor.commands.setTextSelection({from,to})
    editor.view.focus()
  }
  const {node} = editor.view.domAtPos(from)
  const el = node.nodeType===1 ? node : node.parentElement
  el.scrollIntoView({block:'center'})
}
function commitReview(tr) {
  dialog.close()
  editingSince = 0
  editor.view.dispatch(separateUndo(tr))
  editor.view.dispatch(separateUndo(editor.state.tr))
  editingSince = 0
}

const comments = $('#comments'), commentsToggle = $('#commentsToggle')
let showResolved = false
function toggleComments(open) {
  if (open && !versions.hidden) closeHistory()
  comments.hidden = !open
  commentsToggle.ariaExpanded = String(open)
  if (open) renderComments()
}
commentsToggle.onclick = () => toggleComments(comments.hidden)
$('#closeComments').onclick = () => toggleComments(false)
$('#openThreads').onclick = () => { showResolved = false; renderComments() }
$('#closedThreads').onclick = () => { showResolved = true; renderComments() }

function changeComment(item,attrs) {
  const {tr,schema} = editor.state
  const type = schema.marks.comment
  for (const {from,to} of item.ranges) {
    if (attrs) tr.addMark(from,to,type.create(attrs))
    else tr.removeMark(from,to,type)
  }
  commitReview(tr)
}
function commentForm(existing) {
  const {from,to} = editor.state.selection
  if (!existing) {
    if (!excerpt({from,to})) return notify('Select text to comment on')
    const hits = annotations(editor.state.doc).comments.filter(c => c.from<to && c.to>from)
    if (hits.length>1) return notify('Select one commented passage at a time')
    if (hits.length) existing = hits[0]
  }
  const item = existing || {id:crypto.randomUUID(),created:new Date().toISOString(),resolved:false,from,to,ranges:[{from,to}]}
  openDialog(existing ? 'Edit comment' : 'Add comment',$('#commentForm').content.cloneNode(true))
  const form = $('dialog form'), field = form.querySelector('textarea')
  form.querySelector('blockquote').textContent = excerpt(item)
  field.value = item.message || ''
  const remove = form.querySelector('.delete')
  remove.hidden = !existing
  remove.onclick = () => {
    if (confirm('Delete this comment? The selected text will stay in your note.')) changeComment(item,null)
  }
  form.onsubmit = e => {
    e.preventDefault()
    if (!field.value.trim()) return field.focus()
    changeComment(item,{...item,message:field.value.trim()})
    focusComment(item)
  }
  field.onkeydown = e => {
    if (e.key==='Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit()
  }
  field.focus()
}
function focusComment(item) {
  showResolved = item.resolved
  toggleComments(true)
  const card = Array.from($('#commentCards').children).find(el => el.dataset.id===item.id)
  card?.classList.add('active')
  card?.scrollIntoView({block:'nearest'})
}
$('#editor').addEventListener('click',e => {
  const mark = e.target.closest('[data-comment]')
  if (mark && !preview && getSelection().isCollapsed) {
    const item = annotations(editor.state.doc).comments.find(c => c.id===mark.dataset.comment)
    if (item) focusComment(item)
  }
})
function renderComments() {
  const {comments:items,links} = annotations(editor.state.doc)
  const count = items.filter(item => !item.resolved).length
  const badge = commentsToggle.querySelector('b')
  badge.hidden = !count
  badge.textContent = count
  commentsToggle.title = countOf(count,'open comment')
  commentsToggle.disabled = !!preview
  if (comments.hidden) return
  $('#openThreads').ariaPressed = String(!showResolved)
  $('#closedThreads').ariaPressed = String(showResolved)
  const cards = $('#commentCards'), rooms = patients()
  cards.replaceChildren()
  for (const item of items) {
    if (item.resolved!==showResolved) continue
    const card = element('div','','commentCard')
    card.dataset.id = item.id
    const link = links.find(l => l.from<item.to && l.to>item.from)
    const room = rooms.find(p => link ? p.id===link.ref : item.from>=p.pos && item.from<p.to)
    const head = element('div','','commentHead')
    const meta = element('small','')
    if (room) meta.append(element('b','Bed '+room.bed))
    meta.append(shortTime(item.created))
    meta.title = localTime(item.created)
    head.append(meta)
    const edit = button('Edit comment',Pencil,() => commentForm(item),true)
    const resolve = button(item.resolved?'Reopen comment':'Resolve comment',item.resolved?Undo:Check,() => {
      changeComment(item,{...item,resolved:!item.resolved})
      notify(item.resolved?'Comment reopened':'Comment resolved')
    },true)
    head.append(edit,resolve)
    const quote = button(excerpt(item),null,() => reveal(item))
    quote.title = 'Go to passage'
    card.append(head,quote,element('p',item.message))
    cards.append(card)
  }
  if (!cards.childElementCount) cards.append(element('p',showResolved ? 'No resolved comments.' :
    'Select text in the note, then choose Comment in the toolbar.','emptyComments'))
}
function assignRoom({from,to,ref}=editor.state.selection) {
  if (preview || !excerpt({from,to})) return notify('Select text to assign to a room')
  const {doc,schema} = editor.state, rows = patients()
  const {links,comments:threads} = annotations(doc)
  const linked = links.filter(l => l.from<to && l.to>from)
  const existing = ref || linked[0]?.ref
  const selected = rows.findIndex(row => row.id===existing)
  openDialog('Assign to room',$('#assignForm').content.cloneNode(true))
  const form = $('dialog form'), choice = $('#roomChoice'), dest = $('#destination')
  const newRoom = $('#newRoom'), [bed,issue] = newRoom.querySelectorAll('input')
  const link = $('#linkChoice'), move = $('#moveChoice'), unlink = form.querySelector('.delete')
  const save = form.querySelector('.primary')
  form.querySelector('blockquote').textContent = excerpt({from,to})
  choice.add(new Option('Choose a patient…',''))
  rows.forEach((p,i) => choice.add(new Option(p.bed+' · '+p.issue,String(i))))
  choice.add(new Option('+ New room','new'))
  choice.value = selected>=0 ? String(selected) : rows.length ? '' : 'new'
  unlink.hidden = !linked.length
  unlink.onclick = () => {
    commitReview(editor.state.tr.removeMark(from,to,schema.marks.roomLink))
    notify('Room link removed')
  }
  // A move must never take a heading, split a comment, or collapse a table into text.
  let movable = !threads.some(c => c.from<to && c.to>from && (c.from<from || c.to>to))
  doc.nodesBetween(from,to,node => {
    if (node.isBlock && (node.type.name!=='paragraph' || node.attrs.band)) movable = false
  })
  move.disabled = !movable
  function setMove(moving) {
    link.ariaPressed = String(!moving)
    move.ariaPressed = String(moving)
    $('#destLabel').hidden = !moving
    save.textContent = moving ? 'Move text' : 'Assign to room'
    $('#assignHint').textContent = moving ? 'Remove the selection from its current location and place it in the chosen section. Formatting and comments move with it.' :
      movable ? 'Keep the text here and add a shortcut to it in the patient list.' :
      'Link this selection in place. To move text, select body paragraphs and include any full commented passages.'
  }
  function choose() {
    newRoom.hidden = newRoom.disabled = choice.value!=='new'
    const row = rows[choice.value]
    const names = row ? row.sections.map(s => s.name) : [...sections,'Dispo','Review flags']
    dest.replaceChildren(new Option('Summary','-1'))
    names.forEach((name,i) => dest.add(new Option(name,String(i))))
    if (names.length) dest.selectedIndex = 1
  }
  choice.onchange = choose
  link.onclick = () => setMove(false)
  move.onclick = () => setMove(true)
  bed.oninput = () => bed.setCustomValidity('')
  choose()
  setMove(false)
  form.onsubmit = event => {
    event.preventDefault()
    if (editor.state.doc!==doc) return dialog.close()
    const tr = editor.state.tr
    let row = rows[choice.value]
    if (choice.value==='new') {
      if (!issue.value.trim()) return issue.focus()
      if (bedListed(rows,bed.value)) {
        bed.setCustomValidity('That room is already listed. Select it above.')
        return bed.reportValidity()
      }
      tr.insert(doc.content.size,createNodeFromContent(blankPatient(bed.value,issue.value),schema))
      tr.setMeta('sortRooms',true)
      row = patients(tr.doc).find(p => p.pos===doc.content.size)
    }
    if (!row) return
    const id = row.id || crypto.randomUUID()
    if (!row.id) tr.setNodeAttribute(row.pos,'patientId',id)
    const moving = move.ariaPressed==='true'
    // The existing text retains its insertion times. Only a new room heading gets a stamp.
    tr.setMeta('patientTemplate',true)
    if (!moving) {
      tr.addMark(from,to,schema.marks.roomLink.create({ref:id}))
      commitReview(tr)
      notify('Linked to bed '+row.bed+' · See Patient list')
      return
    }
    const blocks = []
    tr.removeMark(from,to,schema.marks.roomLink)
    tr.doc.nodesBetween(from,to,(node,pos) => {
      if (!node.isTextblock) return
      const part = node.content.cut(Math.max(0,from-pos-1),Math.min(node.content.size,to-pos-1))
      if (part.size) blocks.push(schema.node('paragraph',null,part))
    })
    if (!blocks.length) return
    const sectionEnd = p => p.sections[Number(dest.value)+1]?.pos ?? p.to
    const target = sectionEnd(row)
    const before = tr.mapping.maps.length
    tr.delete(from,to)
    const end = tr.mapping.slice(before).map(target)
    const last = tr.doc.resolve(end).nodeBefore
    const start = last?.type.name==='paragraph' && !last.attrs.band && !last.content.size ? end-last.nodeSize : end
    const content = Fragment.fromArray(blocks)
    tr.replaceWith(start,end,content)
    commitReview(tr)
    const placed = sectionEnd(patients().find(p => p.id===id))
    reveal({from:placed-content.size+1,to:placed-1})
    notify('Moved to bed '+row.bed+' · '+dest.selectedOptions[0].text)
  }
  if (rows.length) choice.focus()
  else bed.focus()
}
function updateCensus() {
  if (!rounds) return
  const rows = patients()
  $('#tag').replaceChildren(icon(ClipboardList),'Patient list ('+rows.length+')',icon(ChevronDown))
  const count = openItems().length
  $('#openItems').hidden = !count
  $('#openItems').replaceChildren(icon(ListTodo),'Open items ('+count+')')
  const waiting = carriedSections(editor.state.doc).length
  $('#carried').hidden = !waiting
  $('#carried').replaceChildren(icon(ClipboardCheck),'To review ('+waiting+')')
  $('#round').disabled = !!preview || !rows.length
  renderRound(rows)
  const group = $('.beds')
  if (!group) return
  group.replaceChildren()
  for (const {pos,bed,issue} of rows) {
    const item = button(issue,null,() => jump(pos))
    item.prepend(element('b',bed))
    item.title = 'Bed '+bed+' · '+issue
    group.append(item)
  }
  if (!preview && !comparing) group.append(button('Add patient',Plus,addPatient))
}
function listPatients(interactive=false) {
  const table = element('table','')
  const row = table.insertRow()
  row.append(element('th','Bed'),element('th','Patient / primary issue'))
  if (interactive && !preview) row.lastChild.colSpan = 2
  const rows = patients()
  const passages = interactive ? annotations(editor.state.doc).links : []
  rows.forEach(({bed,issue,pos,to,sections,id,seen},i) => {
    const tr = table.insertRow()
    const code = tr.insertCell()
    code.textContent = bed
    const detail = tr.insertCell()
    if (!interactive) {
      detail.textContent = issue
      return
    }
    tr.dataset.search = (bed+' '+issue).toLowerCase()
    if (rows.some((p,j) => j!==i && p.bed.toLowerCase()===bed.toLowerCase())) {
      code.append(element('small','Repeated bed','duplicate'))
    }
    detail.append(button(issue,ChevronRight,() => jump(pos)))
    if (seenToday(seen)) detail.append(element('small',seenLabel(seen),'seenNote'))
    for (const range of passages.filter(l => l.ref===id)) {
      const passage = button(excerpt(range),BedDouble,() => reveal(range))
      passage.className = 'linkedPassage'
      passage.title = 'Go to linked text'
      detail.append(passage)
    }
    if (sections.length) {
      const links = element('div','','sectionLinks')
      links.hidden = true
      const expand = button(sections.length+(sections.length===1?' section':' sections'),ChevronDown,() => {
        links.hidden = !links.hidden
        expand.ariaExpanded = String(!links.hidden)
        expand.ariaLabel = (links.hidden?'Show':'Hide')+' sections for bed '+bed
      })
      expand.className = 'sectionToggle'
      expand.ariaLabel = 'Show sections for bed '+bed
      expand.ariaExpanded = 'false'
      for (const section of sections) links.append(button(section.name,null,() => jump(section.pos)))
      detail.append(expand,links)
    }
    if (!preview) {
      const remove = button('Remove bed '+bed,Trash2,() => {
        const warning = passages.some(l => l.ref===id && (l.from<pos || l.to>to)) ?
          ' Linked text elsewhere will need reassignment.' : ''
        if (!confirm('Remove bed '+bed+' and its note from this list?'+warning+' The previous version will remain in History.')) return
        editingSince = 0
        editor.view.dispatch(separateUndo(editor.state.tr))
        editor.chain().setMeta('wholeRooms',true).deleteRange({from:pos,to}).run()
        dialog.close()
      },true)
      tr.insertCell().append(remove)
    }
  })
  return table
}
$('#tag').onclick = () => {
  const table = listPatients(true)
  const filter = element('input','')
  filter.type = 'search'
  filter.placeholder = filter.ariaLabel = 'Find a room or patient'
  const empty = element('p','No matching patients')
  empty.hidden = true
  filter.oninput = () => {
    const term = filter.value.trim().toLowerCase()
    const rows = Array.from(table.rows).slice(1)
    for (const row of rows) row.hidden = !row.dataset.search.includes(term)
    empty.hidden = rows.some(row => !row.hidden)
  }
  const items = [filter,table,empty]
  if (!preview) {
    items.push(pasteField(),button('Add patient',UserPlus,addPatient))
    if (table.rows.length>1) items.push(button('Update from a new list',RefreshCw,updateList))
  }
  openDialog('Patient list',...items)
}
// Unchecked tasks, *** placeholders and review flags, in room order.
function openItems() {
  const {doc} = editor.state, items = []
  let flags = false
  doc.forEach((node,offset) => {
    if (node.attrs.band || headingRoom(node)) flags = node.attrs.band === 'flags'
    function visit(node,pos) {
      if (node.type.name === 'taskItem' && node.attrs.checked) return false
      if (!node.isTextblock) return
      const {parent} = doc.resolve(pos)
      const text = node.textBetween(0,node.content.size,'','\n').trim()
      const task = parent.type.name === 'taskItem' && parent.firstChild === node
      const flagged = flags && node.attrs.band !== 'flags' && !/^(?:none|n\/a|[–—-]+)\.?$/i.test(text)
      if (text && (task || flagged || text.includes('***'))) items.push({text,from:pos+1,to:pos+1+node.content.size})
    }
    if (visit(node,offset) !== false) node.descendants((child,pos) => visit(child,offset+1+pos))
  })
  return items
}
$('#openItems').onclick = () => {
  const items = openItems(), rooms = patients(), groups = []
  const inside = (item,p) => item.from>p.pos && item.from<p.to
  const general = items.filter(item => !rooms.some(p => inside(item,p)))
  for (const [name,rows] of [['General',general],...rooms.map(p =>
    ['Bed '+p.bed+' · '+p.issue,items.filter(item => inside(item,p))])]) {
    if (!rows.length) continue
    const group = element('section','','openGroup')
    group.append(element('h3',name),...rows.map(item => button(item.text,ChevronRight,() => reveal(item))))
    groups.push(group)
  }
  openDialog('Open items',element('small','Unchecked tasks, *** placeholders and review flags. Choose one to go to it.'),...groups)
}
function addPatient() {
  const form = element('form','')
  form.append(element('p','Or enter one patient','manualEntry'))
  const bed = element('input',''), issue = element('input','')
  for (const [input,name,limit] of [[bed,'Bed',16],[issue,'Primary issue',100]]) {
    const label = element('label',name)
    input.maxLength = limit
    input.required = true
    label.append(input)
    form.append(label)
  }
  bed.pattern = String.raw`\S+`
  bed.title = 'Use a single bed code without spaces'
  const submit = element('button','Add patient','primary')
  form.append(submit)
  form.onsubmit = event => {
    event.preventDefault()
    if (!issue.value.trim()) return issue.focus()
    if (bedListed(patients(),bed.value)) {
      bed.setCustomValidity('That bed is already in this list.')
      bed.reportValidity()
      return
    }
    editingSince = 0
    const pos = editor.isEmpty ? 0 : editor.state.doc.content.size
    editor.view.dispatch(separateUndo(editor.state.tr))
    editor.chain().setMeta('patientTemplate',true).setMeta('sortRooms',true)
      .insertContentAt(pos,blankPatient(bed.value,issue.value)).run()
    jump(patients().find(p => p.bed.toLowerCase()===bed.value.toLowerCase())?.pos ?? 0)
  }
  bed.oninput = () => bed.setCustomValidity('')
  openDialog('Add patient',pasteField(),form)
  if (editor.isEmpty) $('.patientPaste').focus()
  else bed.focus()
}

// Patient-by-patient rounding. The same editor stays open with the other notes hidden.
const roundBar = $('#roundBar')
const seenLabel = at => 'Seen '+new Date(at).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})
const isRounding = () => editor && !editor.isDestroyed && roundPosition(editor.state)!==null
const activeRoom = rows => rows.findIndex(p => p.pos===roundPosition(editor.state))
function moveRound(pos,scroll=true) {
  const tr = setRound(editor.state.tr,pos)
  if (pos!==null) tr.setSelection(TextSelection.near(tr.doc.resolve(pos+1)))
  editor.view.dispatch(tr)
  renderRound()
  if (scroll) $('#scroll').scrollTop = 0
}
// Links from lists and comments bring their patient on screen first.
function showRoom(pos) {
  if (!isRounding()) return
  const room = patients().find(p => pos>=p.pos && pos<p.to)
  moveRound(room ? room.pos : null,false)
}
function renderRound(rows=patients()) {
  const at = isRounding() ? activeRoom(rows) : -1, on = at>=0
  roundBar.hidden = !on
  document.body.classList.toggle('rounding',on)
  if (!on) return
  const focus = roundBar.contains(document.activeElement) && document.activeElement.dataset.action
  const room = rows[at], seen = seenToday(room.seen)
  const action = (name,symbol,click,key,iconOnly) => {
    const el = button(name,symbol,click,iconOnly)
    el.dataset.action = key
    return el
  }
  const back = action('Previous patient',ChevronLeft,() => moveRound(rows[at-1].pos),'back',true)
  const next = action('Next patient',ChevronRight,() => moveRound(rows[at+1].pos),'next',true)
  back.disabled = !at
  next.disabled = at===rows.length-1
  const name = action('Bed '+room.bed+' · '+room.issue,null,() => $('#tag').click(),'list')
  name.className = 'roundName'
  name.title = 'Open patient list'
  name.append(element('small',(at+1)+' of '+rows.length+' · '+rows.filter(p => seenToday(p.seen)).length+' seen'))
  const mark = action(seen ? seenLabel(room.seen) : 'Mark seen',seen ? CircleCheck : Circle,() => {
    commitReview(editor.state.tr.setNodeAttribute(room.pos,'seen',seen ? null : Date.now()))
  },'seen')
  mark.className = 'seenButton'
  mark.ariaPressed = String(seen)
  const main = element('div','','roundMain')
  main.append(back,name,next,mark,action('End rounding',X,() => moveRound(null),'end',true))
  const items = element('div','','roundItems')
  for (const item of openItems()) {
    if (item.from<=room.pos || item.from>=room.to) continue
    const open = button(item.text,ListTodo,() => reveal(item))
    open.title = 'Go to open item'
    items.append(open)
  }
  const waiting = carriedSections(editor.state.doc).filter(s => s.bed===room.pos)
  if (waiting.length) {
    const review = button('Mark '+countOf(waiting.length,'carried section')+' reviewed',ClipboardCheck,
      () => markReviewed(waiting.map(s => s.pos)))
    items.append(review)
  }
  roundBar.replaceChildren(main)
  if (items.childElementCount) roundBar.append(items)
  if (focus) roundBar.querySelector(`[data-action="${focus}"]`)?.focus()
}
$('#round').prepend(icon(Stethoscope))
$('#round').onclick = () => {
  if (preview) return
  toggleComments(false)
  if (!versions.hidden) closeHistory()
  const rows = patients()
  if (rows.length) moveRound((rows.find(p => !seenToday(p.seen)) || rows[0]).pos)
}

// Text brought over from an earlier day, until it is edited or marked reviewed.
function markReviewed(positions) {
  if (preview) return
  const {tr} = editor.state
  for (const pos of positions) tr.setNodeAttribute(pos,'carried',null)
  commitReview(tr)
  notify(positions.length===1 ? 'Section marked reviewed' : positions.length+' sections marked reviewed')
}
$('#carried').onclick = () => {
  const waiting = carriedSections(editor.state.doc), groups = []
  const general = {pos:undefined}
  for (const room of [general,...patients()]) {
    const rows = waiting.filter(s => s.bed===room.pos)
    if (!rows.length) continue
    const name = room===general ? 'General' : 'Bed '+room.bed+' · '+room.issue
    const group = element('section','','openGroup')
    group.append(element('h3',name),...rows.map(s => {
      const link = button(s.name,ChevronRight,() => jump(s.pos))
      link.append(element('small',carriedLabel(s.node.attrs.carried)))
      return link
    }))
    if (!preview) {
      const all = button('Mark all reviewed',Check,() => markReviewed(rows.map(s => s.pos)))
      all.ariaLabel = 'Mark all reviewed for '+name
      all.className = 'reviewAll'
      group.append(all)
    }
    groups.push(group)
  }
  openDialog('To review',element('small','Text copied from an earlier day. Editing a section clears it from this list.'),...groups)
}

// Compare the current note with an earlier version or another document.
const parseNote = html => createNodeFromContent(html,editor.schema,{slice:false})
const isRounds = doc => doc.rounds || latest(doc).html.includes('data-band="patient"')
// Notes the one on screen can be compared with, and the most useful one to start from.
function earlierNotes() {
  const now = current.versions[preview], dayStart = new Date(now.at).setHours(0,0,0,0)
  const older = current.versions.slice(preview+1), choices = []
  const others = workspace.docs.filter(d => d!==current && !d.trashed &&
    (d.folder===current.folder || (rounds && isRounds(d))))
  const previousRounds = rounds && others.filter(d => isRounds(d) && d.created<current.created)
    .sort((a,b) => b.created-a.created)[0]
  let usual = older.find(v => v.at<dayStart)
  // A note pasted today starts from a blank version, so yesterday's document is the better start.
  if (!usual) usual = previousRounds ? latest(previousRounds) : rounds ? older[0] : older.at(-1)
  // Long histories stay readable: recent edits, saved versions and the last edit of each day.
  older.forEach((v,i) => {
    const lastOfDay = new Date(v.at).toDateString() !== new Date(current.versions[preview+i].at).toDateString()
    if (i<15 || v.label || lastOfDay || v===usual || i===older.length-1) choices.push({doc:current,version:v,
      name:shortTime(v.at)+(v.label ? ' · '+v.label : v.location ? ' · '+v.location : '')})
  })
  for (const doc of others) choices.push({doc,version:latest(doc),name:nameOf(latest(doc))+' · '+shortTime(latest(doc).at)})
  return {choices,usual}
}
// The live note stays in the page, hidden on screen only, so printing and downloads never show marks.
function showChanges() {
  if (comparing) return
  finder.hide()
  const {choices,usual} = earlierNotes()
  if (!choices.length) return notify('There is no earlier note to compare with yet')
  const bar = $('#compareBar'), container = $('#compared'), scroll = $('#scroll')
  const target = editor.state.doc
  const clean = target.copy(withoutAnnotations(new Slice(target.content,0,0)).content)
  const pick = element('select',''), summary = element('strong','')
  pick.id = 'comparePick'
  summary.id = 'compareSummary'
  summary.role = 'status'
  const start = choices.findIndex(c => c.version===usual)
  if (start<0) pick.append(new Option('Choose a note…',''))
  for (const [label,group] of [['This document',choices.filter(c => c.doc===current)],
    ['Other documents',choices.filter(c => c.doc!==current)]]) {
    if (!group.length) continue
    const options = element('optgroup','')
    options.label = label
    for (const choice of group) options.append(new Option(choice.name,String(choices.indexOf(choice))))
    pick.append(options)
  }
  pick.value = start<0 ? '' : String(start)
  let confirmed = new Map(), at = -1
  function describe(rows,total) {
    const beds = rows.filter(r => r.bed!==undefined), count = test => beds.filter(test).length
    const text = total ? [countOf(total,'change')] : []
    const here = count(r => r.status!=='missing')
    if (total && here) text.push(count(r => r.status==='changed')+' of '+countOf(here,'patient'))
    for (const [n,label] of [[count(r => r.candidates?.length),'to match'],
      [count(r => r.candidates?.length===0),'not in earlier note'],[count(r => r.status==='missing' && !r.possible),'not in this note']]) {
      if (n) text.push(n+' '+label)
    }
    return text.join(' · ') || 'No text changes'
  }
  function render() {
    comparing.view?.destroy()
    at = -1
    let rows, drawn
    summary.classList.remove('failed')
    if (!pick.value) summary.textContent = 'Choose a note to compare with'
    else try {
      const {doc,version} = choices[pick.value]
      rows = compareNotes(parseNote(htmlOf(doc,version)),target,confirmed)
      drawn = showComparison(container,clean,rows,(index,old) => {
        const top = scroll.scrollTop
        confirmed.set(index,old)
        render()
        scroll.scrollTop = top
        pick.focus({preventScroll:true})
      })
      summary.textContent = describe(rows,drawn.total)
    } catch {
      // Never let a failure read as an unchanged note.
      summary.textContent = 'Couldn’t compare these notes'
      summary.classList.add('failed')
      drawn = undefined
    }
    comparing.view = (drawn ?? showComparison(container,clean)).view
    for (const step of [back,next]) step.disabled = !stops().length
  }
  // The first mark of each change on screen, then patients that need a decision.
  function stops() {
    const seen = new Set()
    return Array.from(container.querySelectorAll('[data-change],.compareNote.unmatched,.missingNotes')).filter(el => {
      const id = el.dataset.change
      if (!el.getClientRects().length || (id && seen.has(id))) return false
      if (id) seen.add(id)
      return true
    })
  }
  function step(by) {
    const all = stops()
    if (!all.length) return
    at = at<0 ? (by>0 ? 0 : all.length-1) : (at+by+all.length)%all.length
    all[at].scrollIntoView({block:'center'})
    // An animation leaves the view's own markup alone.
    all[at].animate([{outline:'3px solid #d09824',outlineOffset:'2px'},{outline:'3px solid transparent',outlineOffset:'2px'}],1400)
  }
  const back = button('Previous change',ChevronLeft,() => step(-1),true)
  const next = button('Next change',ChevronRight,() => step(1),true)
  const only = button('Changes only',null,() => {
    const on = only.ariaPressed !== 'true'
    only.ariaPressed = String(on)
    container.classList.toggle('changesOnly',on)
    at = -1
  })
  only.ariaPressed = 'false'
  const done = button('Done',null,leaveComparison)
  done.className = 'primary'
  const label = element('label','Compared with')
  label.append(pick)
  const key = element('small','')
  key.append(element('ins','Added'),' ',element('del','Removed'),' Wording and checkboxes only')
  bar.replaceChildren(label,back,next,only,done,summary,key)
  pick.onchange = () => { confirmed = new Map(); render(); scroll.scrollTop = 0 }

  editingSince = 0
  toggleComments(false)
  comparing = {top:scroll.scrollTop,history:!versions.hidden}
  versions.hidden = true
  bar.hidden = container.hidden = false
  document.body.classList.add('comparing')
  title.readOnly = true
  for (const control of [commentsToggle,timedButton,$('#history')]) control.disabled = true
  render()
  updateCensus()
  resizeTitle()
  scroll.scrollTop = 0
  pick.focus({preventScroll:true})
}
function stopComparing() {
  const state = comparing
  comparing = null
  state.view?.destroy()
  $('#compared').replaceChildren()
  $('#compared').className = ''
  $('#compareBar').replaceChildren()
  $('#compareBar').hidden = $('#compared').hidden = true
  document.body.classList.remove('comparing')
  title.readOnly = !!preview
  commentsToggle.disabled = !!preview
  $('#history').disabled = false
  updateTimedButton()
  return state
}
function leaveComparison() {
  const {top,history} = stopComparing()
  if (history) {
    versions.hidden = false
    renderHistory()
  }
  updateCensus()
  resizeTitle()
  $('#scroll').scrollTop = top
  $('#more').focus()
  store.refresh()
}
$('#compare').prepend(icon(GitCompare))
$('#compare').onclick = showChanges

// Match a refreshed census against the open list. Nothing changes until the user applies it.
function updateList() {
  const box = element('form','','updateForm'), paste = element('textarea','','newList')
  paste.rows = 7
  paste.required = true
  paste.spellcheck = false
  paste.ariaLabel = 'New patient list'
  paste.placeholder = '1234 Example\nH22-3 Sample'
  const hint = element('small','Paste the whole list, one patient per line. You can review every match before anything changes. Use de-identified information only.')
  hint.role = 'status'
  box.append(hint,paste,element('button','Review changes','primary'))
  box.onsubmit = event => {
    event.preventDefault()
    const data = {getData:type => type==='text/plain' ? paste.value : ''}
    const parsed = parseRounds(editor.schema,data,null,true,true,true)
    if (!parsed?.count) {
      hint.textContent = 'No patients found. Try one room and surname per line, such as “1234 Example” or “H22-3 Example”.'
      return paste.focus()
    }
    reviewList(parsed)
  }
  openDialog('Update from a new list',box)
  paste.focus()
}
function reviewList(parsed) {
  const {doc,schema} = editor.state, existing = patients()
  const list = schema.node('doc',null,parsed.content), incoming = patients(list)
  const notes = outline(list), {links} = annotations(doc)
  const spare = notes[0].parts.flatMap(p => p.lines)
  const form = element('form','','updateForm'), gone = element('div',''), problem = element('small','')
  problem.role = 'alert'
  // Make identical labels distinguishable in both the match and removal controls.
  const labels = new Map()
  for (const rows of [existing,incoming]) {
    const groups = new Map()
    for (const p of rows) {
      const name = 'Bed '+p.bed+' · '+p.issue
      if (!groups.has(name)) groups.set(name,[])
      groups.get(name).push(p)
    }
    for (const [name,group] of groups) group.forEach((p,i) =>
      labels.set(p,group.length>1 ? name+' · Entry '+(i+1) : name))
  }
  const rowName = p => labels.get(p)
  const suggestions = suggestMatches(existing,incoming), picks = [], remove = new Set()
  form.append(element('small','Kept notes stay as written. Only the bed changes when a patient has moved.'))
  if (spare.length) form.append(element('small','Not recognized as patients, so not added: '+spare.join(' / '),'attention'))
  incoming.forEach((row,i) => {
    const {match,reason} = suggestions[i]
    const label = element('label','','listRow'), pick = element('select','')
    label.append(element('b',rowName(row)))
    if (reason) {
      label.classList.add('unsure')
      label.append(element('small',reason+' · Choose who this is'))
    }
    pick.required = true
    pick.ariaLabel = 'Match for '+rowName(row)
    if (reason) pick.add(new Option('Choose…',''))
    pick.add(new Option('New patient','-1'))
    existing.forEach((p,j) => pick.add(new Option('Keep note from '+rowName(p),String(j))))
    pick.value = reason ? '' : String(match)
    const extra = notes.find(n => n.pos===row.pos).parts.flatMap(p => p.lines)
    const warning = element('small','List text not added to the kept note: '+extra.join(' / '),'attention')
    label.append(pick,warning)
    pick.onchange = () => {
      warning.hidden = !extra.length || !pick.value || pick.value==='-1'
      showGone()
    }
    warning.hidden = !extra.length || !pick.value || pick.value==='-1'
    picks.push(pick)
    form.append(label)
  })
  function showGone() {
    problem.textContent = ''
    const used = new Set(picks.map(p => p.value))
    const rows = existing.filter((p,j) => !used.has(String(j)))
    gone.replaceChildren()
    if (!rows.length) return
    gone.append(element('h3','Not on the new list'),element('small','These notes stay unless you tick Remove.'))
    for (const p of rows) {
      const label = element('label','','goneRow'), check = element('input','')
      check.type = 'checkbox'
      check.checked = remove.has(p)
      check.onchange = () => check.checked ? remove.add(p) : remove.delete(p)
      label.append(check,element('span','Remove '+rowName(p)))
      if (links.some(l => l.ref===p.id && p.id && (l.from<p.pos || l.to>p.to))) {
        label.append(element('small','Linked text elsewhere will need reassignment.'))
      }
      gone.append(label)
    }
  }
  showGone()
  form.append(gone,problem,element('button','Update list','primary'))
  form.onsubmit = event => {
    event.preventDefault()
    if (editor.state.doc!==doc) return dialog.close()
    const matched = picks.map(p => Number(p.value)), kept = matched.filter(j => j>=0)
    if (new Set(kept).size<kept.length) {
      problem.textContent = 'Two rows keep the same note. Choose a different match for one of them.'
      return
    }
    const {tr} = editor.state
    let added = 0, moved = 0, removed = 0
    for (const [i,row] of incoming.entries()) {
      const old = existing[matched[i]]
      if (!old) {
        tr.insert(tr.doc.content.size,list.content.cut(row.pos,row.to))
        added++
      } else if (byRoom(old,row)) {
        // Earlier transfers can change the length of any preceding heading.
        // Map the original position and verify the result before committing the list.
        const pos = tr.mapping.map(old.pos), heading = tr.doc.nodeAt(pos)
        const [from,to] = bedRange(heading,old)
        tr.insertText(row.bed+(from===to ? ' ' : ''),pos+1+from,pos+1+to)
        const updated = headingRoom(tr.doc.nodeAt(pos))
        if (!updated || byRoom(updated,row) || updated.issue!==headingRoom(heading).issue) {
          problem.textContent = 'Could not change the bed for '+rowName(old)+'. Check the original heading. Nothing was changed.'
          return
        }
        moved++
      }
    }
    existing.forEach((p,j) => {
      if (!remove.has(p) || kept.includes(j)) return
      // New notes were added after every original position, and bed edits only shift later ones.
      tr.delete(tr.mapping.map(p.pos,1),tr.mapping.map(p.to,-1))
      removed++
    })
    if (!tr.docChanged) {
      dialog.close()
      return notify('The list already matches')
    }
    commitReview(tr.setMeta('patientTemplate',parsed.template).setMeta('sortRooms',true).setMeta('wholeRooms',true))
    const beds = patients().map(p => p.bed.toLowerCase())
    notify(new Set(beds).size<beds.length ? 'Repeated bed · Review separate entries in Patient list' :
      [[added,'added'],[moved,'moved'],[removed,'removed']].filter(([n]) => n).map(([n,word]) => n+' '+word).join(' · '))
  }
  openDialog('Review list changes',form)
  dialog.className = 'wide'
}
// Where the room code sits in a heading, so a move keeps the label and its formatting.
function bedRange(node,{bed,issue}) {
  const text = node.textContent
  const start = /^\s*(?:(?:bed|room|rm)\b[ .:#\t-]*)?/i.exec(text)[0].length
  if (bed==='—') return [start,start]
  const label = text.lastIndexOf(issue)
  const code = text.slice(start,label<0 ? text.length : label).replace(/[\s.):|,–—-]+$/,'')
  return [start,start+code.length]
}

// Copy the formatted and plain text of something shown on the page. False if the browser refuses.
function copyRich(source,html,text) {
  let copied = false
  function put(event) {
    event.clipboardData.setData('text/plain',text)
    event.clipboardData.setData('text/html',html)
    event.preventDefault()
    event.stopPropagation()
    copied = true
  }
  getSelection().selectAllChildren(source)
  // execCommand dispatches copy synchronously. If blocked, leave the preview
  // selected for native copy, without intercepting any later selection.
  document.addEventListener('copy',put,{once:true,capture:true})
  try { document.execCommand('copy') }
  catch { return false }
  finally { document.removeEventListener('copy',put,true) }
  return copied
}
// One compact page for handoff. Comments are never included.
function handoffRows() {
  const items = openItems(), waiting = carriedSections(editor.state.doc)
  const rows = outline(editor.state.doc).map(({pos,to,bed,label,parts}) => {
    // Text before the first patient has no position of its own.
    const mine = item => item.from>(pos ?? 0) && item.from<to
    return {bed,label,dispo:parts.filter(p => p.band==='dispo').flatMap(p => p.lines),
      items:items.filter(mine).map(item => item.text),
      stale:waiting.filter(s => s.bed===pos).length}
  })
  const [general,...rooms] = rows
  rooms.sort(byRoom)
  return {general,rooms}
}
function handoffSheet() {
  const {general,rooms} = handoffRows()
  const heading = nameOf(current.versions[preview])
  const when = shortTime(Date.now())
  const stale = n => countOf(n,'section')+' carried forward, not reviewed'
  const sheet = element('div','','handoff'), table = element('table',''), top = table.createTHead().insertRow()
  sheet.append(element('h2',heading),element('p','Handoff · '+when))
  if (general.items.length) sheet.append(element('p','General: '+general.items.join('; ')))
  for (const name of ['Bed','Patient / primary issue','Dispo','Open items']) top.append(element('th',name))
  const body = table.createTBody(), text = [heading,'Handoff · '+when]
  if (general.items.length) text.push('',...general.items.map(item => '- '+item))
  for (const room of rooms) {
    const row = body.insertRow(), list = element('ul','')
    row.append(element('td',room.bed),element('td',room.label),element('td',room.dispo.join('\n') || '—'))
    list.append(...room.items.map(item => element('li',item)))
    const last = row.insertCell()
    last.append(room.items.length ? list : '—')
    if (room.stale) last.append(element('small',stale(room.stale)))
    text.push('','Bed '+room.bed+' · '+room.label)
    if (room.dispo.length) text.push('Dispo: '+room.dispo.join(' / '))
    text.push(...room.items.map(item => '- '+item))
    if (room.stale) text.push('('+stale(room.stale)+')')
  }
  sheet.append(table)
  // Borders have to travel inside the copied markup.
  const rich = sheet.cloneNode(true)
  rich.querySelector('table').style.borderCollapse = 'collapse'
  for (const cell of rich.querySelectorAll('th,td')) cell.style.cssText = 'border:1px solid #999;padding:4px 8px;text-align:left;vertical-align:top'
  const copy = button('Copy',Copy,() => {
    const copied = copyRich(sheet,rich.outerHTML,text.join('\n'))
    copy.querySelector('span').textContent = copied ? 'Copied' : 'Press ⌘C or Ctrl+C to copy'
  })
  copy.className = 'primary'
  const actions = element('div','','editActions')
  actions.append(copy,button('Print',Printer,() => window.print()))
  // While this dialog is open, printing produces the sheet instead of the full notes.
  $('#printSheet').replaceChildren(sheet.cloneNode(true))
  document.body.classList.add('printHandoff')
  openDialog('Handoff sheet',element('small','Dispo and open items for each patient. Check it against the notes before use.'),sheet,actions)
  dialog.className = 'wide'
}
function exportFormatted() {
  const title = nameOf(current.versions[preview])
  const form = formattedForm({doc:editor.state.doc,title,onCopy:copyRich,
    onFile(content,type,ending) { saveFile(content,type,title+ending) }})
  openDialog('Export formatted text',form.element)
  dialog.className = 'wide condensed'
  form.update()
}
// The note as it was 24 hours ago, or the oldest one there is. A list copied today continues an earlier document.
function noteADayAgo() {
  const since = (preview ? current.versions[preview].at : Date.now())-24*60*60*1000
  const filled = (d,v) => htmlOf(d,v).includes('data-band="patient"')
  const before = workspace.docs.filter(d => d!==current && !d.trashed && d.created<current.created && isRounds(d))
    .sort((a,b) => b.created-a.created)
  let found
  for (const doc of [current,...before]) {
    const version = doc.versions.slice(doc===current ? preview : 0).find(v => v.at<=since)
    if (version && filled(doc,version)) {
      found = {doc,version}
      break
    }
  }
  const oldest = !found && current.versions.slice(preview+1).findLast(v => filled(current,v))
  if (oldest) found = {doc:current,version:oldest}
  return found && {read:() => parseNote(htmlOf(found.doc,found.version)),
    name:(found.doc===current ? '' : nameOf(found.version)+' · ')+shortTime(found.version.at)}
}
let asking
function condenseWithAi() {
  const {doc,selection} = editor.state, rows = roomRanges(doc), visible = roundPosition(editor.state)
  asking = aiForm({doc,earlier:noteADayAgo(),canReplace:!preview && !comparing,onCopy:copyRich,onReplace:applyCondensed,
    start:rows.findIndex(r => visible===null ? selection.head>=r.pos && selection.head<r.to : r.pos===visible)})
  openDialog('Condense with AI',asking.element)
  dialog.className = 'wide condensed'
}
// Beds can repeat, so the patient is found by position. The text must be what was sent.
function applyCondensed(i,source,result,only) {
  const {doc,tr} = editor.state, row = roomRanges(doc)[i]
  if (preview || comparing || readSources(doc)[i]?.text!==source.text) {
    notify('This note changed after it was sent. Nothing was replaced.')
    return false
  }
  editingSince = 0
  editor.view.dispatch(separateUndo(replaceNote(tr,{from:row.pos+doc.nodeAt(row.pos).nodeSize,to:row.to},source,result)
    .setMeta('condensed',true).setMeta('wholeRooms',true)))
  editor.view.dispatch(separateUndo(editor.state.tr))
  editingSince = 0
  latest(current).label = (only ? 'Interval History updated with AI' : 'Condensed with AI')+' · Bed '+row.bed
  save()
  return true
}
let condensing
function condensedPdf() {
  const form = condensedForm({doc:editor.state.doc,title:nameOf(current.versions[preview]),date:dateText(current.created),
    container:$('#condensedPages'),onFull() { dialog.close(); stopCondensing(); window.print() }})
  condensing = form
  openDialog('Condensed PDF',form.element)
  dialog.className = 'wide condensed'
  form.update()
}
// The close event arrives later, after a print started from the same click.
function stopCondensing() {
  condensing?.stop()
  condensing = null
}
dialog.addEventListener('close',() => {
  document.body.classList.remove('printHandoff')
  $('#printSheet').replaceChildren()
  stopCondensing()
  asking?.stop()
  asking = null
})

function menu(anchor,items,className='') {
  popup.replaceChildren(...items)
  popup.className = className
  const keyboard = anchor.matches(':focus-visible')
  anchor.setAttribute('aria-expanded','true')
  anchor.setAttribute('aria-controls',popup.id)
  popup.ariaLabel = anchor.ariaLabel || anchor.textContent
  popup.onbeforetoggle = event => {
    if (event.newState==='closed') anchor.setAttribute('aria-expanded','false')
  }
  popup.onkeydown = event => {
    if (event.key==='Escape') {
      event.preventDefault()
      event.stopPropagation()
      popup.hidePopover()
      anchor.focus()
      return
    }
    if (!event.target.matches('button')) return
    const choices = [...popup.querySelectorAll('button:enabled')]
    const i = choices.indexOf(event.target), n = choices.length
    const index = {ArrowDown:(i+1)%n,ArrowUp:(i+n-1)%n,Home:0,End:n-1}[event.key]
    if (index===undefined) return
    event.preventDefault()
    choices[index].focus()
  }
  popup.showPopover({source:anchor})
  const box = anchor.getBoundingClientRect()
  popup.style.left = Math.max(8,Math.min(box.left,innerWidth-popup.offsetWidth-8))+'px'
  popup.style.top = Math.max(8,Math.min(box.bottom+5,innerHeight-popup.offsetHeight-8))+'px'
  if (keyboard) popup.querySelector('button:enabled')?.focus()
}
function option(name,symbol,action) {
  return button(name,symbol,() => { popup.hidePopover(); action() })
}
$('#new').onclick = e => menu(e.currentTarget,[
  option('Blank document',FilePlus2,() => newDoc('Personal')),
  option('New rounds',ClipboardList,() => {
    newDoc('NICU',makeDoc('NICU',roundsName(),'<p></p>',true))
    addPatient()
  }),
])
function download() {
  const copy = $('article').cloneNode(true)
  copy.querySelector('#compared').remove()
  copy.querySelectorAll('.findHit').forEach(el => el.replaceWith(...el.childNodes))
  copy.querySelector('textarea').replaceWith(element('h1',nameOf(current.versions[preview])))
  copy.querySelectorAll('#tag,#openItems,#carried,#round,.carriedBadge').forEach(el => el.remove())
  copy.querySelectorAll('.offstage,.carriedText').forEach(el => el.classList.remove('offstage','carriedText'))
  copy.querySelectorAll('[data-carried],[data-seen]').forEach(el => {
    el.removeAttribute('data-carried')
    el.removeAttribute('data-seen')
  })
  copy.querySelectorAll('.roomBadge').forEach(el => el.replaceWith(element('span',' ['+el.textContent+']','linkedRoom')))
  copy.querySelectorAll('[data-comment],[data-room-link]').forEach(el => el.replaceWith(...el.childNodes))
  copy.querySelectorAll('[data-patient-id]').forEach(el => el.removeAttribute('data-patient-id'))
  // Tiptap updates the live checkbox property. outerHTML only includes attributes.
  copy.querySelectorAll('li[data-checked] input[type=checkbox]').forEach(box => {
    box.toggleAttribute('checked',box.closest('li').dataset.checked==='true')
    box.disabled = true
  })
  copy.querySelector('.tiptap').removeAttribute('contenteditable')
  for (const time of copy.querySelectorAll('time')) time.title = addedLabel(time.dateTime)
  if (rounds) {
    copy.querySelector('#printList').replaceChildren(listPatients())
  }
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><style>` +
    $('style').textContent + 'body{display:block;overflow:auto;height:auto}article{margin:24px auto}</style><body>'+copy.outerHTML
  saveFile(html,'text/html',nameOf(current.versions[preview])+'.html')
}
function saveFile(content,type,name) {
  const a = element('a','')
  a.href = URL.createObjectURL(new Blob([content],{type}))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href),1000)
}
function backupText() {
  // Later typing must not overwrite the version this file contains.
  editingSince = 0
  workspace.docs.forEach(packHistory)
  return JSON.stringify({folio:1,docs:workspace.docs})
}
function downloadBackup(content,encrypted) {
  const day = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
  saveFile(content,encrypted ? 'application/octet-stream' : 'application/json',
    'Folio backup '+day+(encrypted ? '.folio' : '.json'))
  store.backedUp().then(() => {
    renderBanner()
    if ($('#oldCopy')) $('#oldCopy').replaceWith(oldCopy())
  })
}
// The notes as they were before the move to larger storage.
function oldCopy() {
  const row = element('div','')
  row.id = 'oldCopy'
  if (!store.oldCopy) return row
  const remove = button('Remove old copy',Trash2,async () => {
    if (!confirm('Remove the copy of your notes from before the storage update? Your current notes stay.')) return
    try { await store.removeOldCopy() } catch { return notify('The old copy could not be removed') }
    row.replaceChildren()
    notify('Old copy removed')
  })
  remove.disabled = store.oldCopy !== 'removable'
  row.append(element('p','Folio also keeps a copy of your notes from before they moved to larger storage. An older copy of Folio would still open it.'+
    (remove.disabled ? ' Download a backup to be able to remove it.' : '')),remove)
  return row
}
$('#backup').onclick = () => {
  const panel = $('#backupPanel').content.firstElementChild.cloneNode(true)
  const choices = panel.querySelector('.backupChoices'), form = panel.querySelector('form')
  const picker = choices.querySelector('input'), note = panel.querySelector('#backupNote')
  const [password,confirm] = form.querySelectorAll('input')
  const [back,submit] = form.querySelectorAll('button')
  const protectButton = panel.querySelector('#protectBackup'), plain = panel.querySelector('#plainBackup')
  const restore = panel.querySelector('#restoreBackup')
  protectButton.prepend(icon(LockKeyhole))
  plain.prepend(icon(Download))
  restore.prepend(icon(Upload))
  const hint = 'Restore a .folio or .json file. Existing documents stay as they are.'
  let encrypted, writing = false
  const active = () => dialog.open && panel.isConnected
  function message(text,problem=false) {
    note.classList.toggle('problem',problem)
    note.textContent = text
  }
  function busy(on) {
    for (const input of panel.querySelectorAll('button,input')) input.disabled = on
    confirm.disabled = on || !!encrypted
  }
  function reset() {
    encrypted = undefined
    form.reset()
    picker.value = ''
    form.hidden = true
    choices.hidden = false
    busy(false)
    message(hint)
  }
  function passwordForm(bytes) {
    if (!crypto.subtle) return message('This browser cannot open or create encrypted backups. Try a current browser offline or over HTTPS.',true)
    encrypted = bytes
    form.reset()
    form.querySelector('p').textContent = bytes ?
      'Enter the password used to create this backup. Restoring adds missing documents and keeps existing ones.' :
      'Use a unique passphrase of at least 12 characters. Folio cannot recover it. Only the downloaded file is encrypted.'
    submit.textContent = bytes ? 'Unlock and restore' : 'Download encrypted backup'
    confirm.parentElement.hidden = !!bytes
    choices.hidden = true
    form.hidden = false
    busy(false)
    message('')
    password.focus()
  }
  async function importText(text) {
    let added
    try { added = mergeDocs(workspace.docs,readBackup(text)) }
    catch { return message('That file could not be read as a Folio backup. Nothing was changed.',true) }
    writing = true
    $('#close').disabled = true
    try {
      await store.restoreMissing(added)
      workspace.docs.unshift(...added)
      renderNav()
      renderBanner()
      dialog.close()
      notify(added.length ? countOf(added.length,'document')+' restored' : 'Everything in that backup is already here')
    } catch {
      message('The backup could not be saved. Check available space and reload if another tab has changed your notes.',true)
    } finally {
      writing = false
      $('#close').disabled = false
    }
  }
  function cancelDuringWrite(event) { if (writing) event.preventDefault() }
  dialog.addEventListener('cancel',cancelDuringWrite)
  dialog.addEventListener('close',() => {
    dialog.removeEventListener('cancel',cancelDuringWrite)
    reset()
    panel.remove()
  },{once:true})
  back.onclick = () => {
    const target = encrypted ? restore : protectButton
    reset()
    target.focus()
  }
  protectButton.onclick = () => passwordForm()
  plain.onclick = () => {
    try {
      downloadBackup(backupText(),false)
      message('Unencrypted JSON download started. Check your downloads before closing Folio.')
    } catch { message('Could not create the backup. Keep Folio open and try again.',true) }
  }
  restore.onclick = () => picker.click()
  picker.onchange = async () => {
    const file = picker.files[0]
    if (!file) return
    picker.value = ''
    busy(true)
    message('Reading backup…')
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (!active()) return
      if (isProtected(bytes)) passwordForm(bytes)
      else await importText(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
    } catch { message('That file could not be read as a Folio backup. Nothing was changed.',true) }
    finally { busy(false) }
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (!encrypted && Array.from(password.value.trim()).length<12) {
      password.focus()
      return message('Use at least 12 characters for the backup password.',true)
    }
    if (!encrypted && password.value!==confirm.value) {
      confirm.select()
      return message('Passwords do not match. Check both entries.',true)
    }
    busy(true)
    const restoring = !!encrypted
    message(restoring ? 'Unlocking backup…' : 'Encrypting backup…')
    try {
      if (restoring) {
        const text = await unlock(encrypted,password.value)
        if (active()) await importText(text)
      } else {
        const file = await protect(backupText(),password.value)
        if (!active()) return
        downloadBackup(file,true)
        reset()
        message('Encrypted download started. Keep the password separate from the file.')
        protectButton.focus()
      }
    } catch {
      if (!active()) return
      if (restoring) password.value = ''
      message(restoring ? 'Could not unlock this backup. Check the password and file. Nothing was changed.' :
        'Could not encrypt the backup. Keep Folio open and try again.',true)
    } finally {
      busy(false)
      if (active() && !form.hidden) password.focus()
    }
  }
  reset()
  openDialog('Backup',panel,oldCopy())
}
function moveToTrash() {
  current.trashed = true
  save()
  openFirst()
  notify('Moved to Trash')
}
$('#trash').onclick = () => {
  const items = workspace.docs.filter(d => d.trashed).map(d => {
    const row = element('div','','trashRow')
    row.append(element('span', nameOf(latest(d))),button('Restore',RotateCcw,() => {
      d.trashed = false
      save(d)
      dialog.close()
      openDoc(d)
    }))
    row.append(button('Delete permanently',Trash2,async () => {
      if (!confirm('Permanently delete this document and all its versions? This cannot be undone.')) return
      const result = await store.remove(d)
      if (result === 'changed') return notify('This document changed in another tab. It was not deleted.')
      if (result === 'failed') return notify('The document could not be deleted')
      workspace.docs.splice(workspace.docs.indexOf(d),1)
      if (store.limited) save()
      row.remove()
      if (!$('#contents').childElementCount) dialog.close()
    },true))
    return row
  })
  openDialog('Trash',...items.length ? items : [element('p','Trash is empty')])
}
$('#more').onclick = e => {
  const actions = []
  if (rounds) actions.push(option('Handoff sheet',ClipboardList,handoffSheet))
  if (!comparing) actions.push(option('Show what changed',GitCompare,showChanges))
  if (rounds) actions.push(option('Condense with AI',Sparkles,condenseWithAi))
  if (rounds) actions.push(option('Condensed PDF',Newspaper,condensedPdf))
  actions.push(option('Print / Save as PDF',Printer,() => window.print()), option('Download HTML',Download,download))
  if (rounds) actions.push(option('Export formatted text',FileText,exportFormatted))
  if (!preview && !comparing) actions.push(
    option('Insert snippet',FilePlus2,() => insertSnippet({
      editor,current,docs:workspace.docs,parseNote,openDialog,notify,commitReview,
      add(doc) {
        workspace.docs.unshift(doc)
        save(doc,{text:true})
        renderNav()
      },
    })),
    option(rounds ? 'Copy rounds for today' : 'Duplicate document',Copy,() => {
      const name = rounds ? roundsName() : nameOf(latest(current))+' copy'
      const {tr,schema} = editor.state
      const html = rounds ? getHTMLFromFragment(carryForward(tr,latest(current).at).doc.content,schema) : editor.getHTML()
      newDoc(current.folder,makeDoc(current.folder,name,html,rounds))
    }),
    option('Move to '+(current.folder==='NICU'?'Personal':'NICU'),FolderInput,() => {
      current.folder = current.folder==='NICU'?'Personal':'NICU'
      save()
      openDoc(current)
    }),
    option('Move to Trash',Trash2,moveToTrash),
  )
  menu(e.currentTarget,actions)
}

const commands = []
const run = (command,...args) => editor.chain().focus()[command](...args).run()
function tool(label,symbol,action,mark) {
  const control = button(label,symbol,action,true)
  if (mark) commands.push([control,mark])
  tools.append(control)
  return control
}
function divider() { tools.append(element('i','')) }
function formatMenu() {
  menu(format,[
    option('Paragraph',Pilcrow,() => run('setParagraph')),
    option('Heading 2',Heading2,() => run('setHeading',{level:2})),
    option('Heading 3',Heading3,() => run('setHeading',{level:3})),
    ...(rounds ? [option('Patient heading',ClipboardList,() => run('setHeading',{level:1,band:'patient'}))] : []),
  ])
}
const undo = tool('Undo',Undo2,() => run('undo'))
const redo = tool('Redo',Redo2,() => run('redo'))
divider()
const format = tool('Text style',null,formatMenu)
format.append(element('span','Paragraph'),icon(ChevronDown))
format.className = 'format'
divider()
tool('Bold',Bold,() => run('toggleBold'),'bold')
tool('Italic',Italic,() => run('toggleItalic'),'italic')
tool('Underline',Underline,() => run('toggleUnderline'),'underline')
tool('Strikethrough',Strikethrough,() => run('toggleStrike'),'strike')
divider()
const ink = ['#202823','#595959','#c00000','#b04d00','#936500','#375623','#126452','#245abb','#1f3864','#7030a0','#ad2672','#ffffff']
const tints = ['#d9dee2','#efefef','#ffc7c7','#ffdfbc','#fff099','#dbefad','#b6f1d8','#c4e4ff','#cbd4fc','#e6cdff','#ffd2ed','#ffffff']
const names = ['Black','Gray','Red','Orange','Gold','Green','Teal','Blue','Navy','Purple','Pink','White']
function palette(anchor,highlight) {
  const swatches = element('div','','swatches')
  const colors = highlight ? tints : ink
  function apply(color) {
    popup.hidePopover()
    if (highlight) run('setHighlight',{color})
    else run('setColor',color)
  }
  colors.forEach((color,i) => {
    const sample = button(names[i],null,() => apply(color),true)
    sample.style.backgroundColor = color
    swatches.append(sample)
  })
  const custom = element('label','Custom color')
  const picker = element('input','')
  picker.type = 'color'
  picker.value = colors[highlight ? 4 : 6]
  picker.onchange = () => apply(picker.value)
  custom.append(picker)
  menu(anchor,[element('strong',highlight?'Highlight':'Text color'),swatches,custom,
    option(highlight?'Remove highlight':'Default color',RemoveFormatting,() => run(highlight?'unsetHighlight':'unsetColor'))],'palette')
}
const color = tool('Text color',null,e => palette(e.currentTarget,false))
color.append(element('b','A'),icon(ChevronDown))
color.className = 'ink'
tool('Highlight',Highlighter,e => palette(e.currentTarget,true),'highlight')
divider()
const assign = tool('Assign to room',BedDouble,() => assignRoom())
const annotate = tool('Add comment',MessageSquarePlus,() => commentForm())
for (const [control,name] of [[assign,'Assign'],[annotate,'Comment']]) {
  control.className = 'reviewTool'
  control.append(element('span',name))
  control.setAttribute('aria-haspopup','dialog')
}
annotate.title = 'Add comment (⌘ or Ctrl + Option/Alt + M)'
divider()
tool('Bulleted list',List,() => run('toggleBulletList'),'bulletList')
tool('Numbered list',ListOrdered,() => run('toggleOrderedList'),'orderedList')
tool('Checklist',ListChecks,() => run('toggleTaskList'),'taskList')
tool('Table',Table2,e => {
  if (!editor.isActive('table')) return run('insertTable',{rows:3,cols:3,withHeaderRow:true})
  menu(e.currentTarget,[
    option('Add row below',Rows2,() => run('addRowAfter')),
    option('Add column right',Columns2,() => run('addColumnAfter')),
    option('Delete row',Trash2,() => run('deleteRow')),
    option('Delete column',Trash2,() => run('deleteColumn')),
    option('Delete table',Trash2,() => run('deleteTable')),
  ])
},'table')
divider()
tool('Clear formatting',RemoveFormatting,() => run('unsetAllMarks'))
function refreshTools(ed) {
  for (const control of [annotate,assign]) control.classList.toggle('ready',!ed.state.selection.empty)
  for (const [el,mark] of commands) el.setAttribute('aria-pressed',ed.isActive(mark))
  const level = ed.getAttributes('heading').level
  format.firstChild.textContent = level === 1 ? 'Patient' : level ? 'Heading '+level : 'Paragraph'
  color.style.setProperty('--ink',ed.getAttributes('textStyle').color || '#126452')
  undo.disabled = !ed.can().undo()
  redo.disabled = !ed.can().redo()
}
for (const el of [tools,popup]) el.onmousedown = event => {
  if (event.target.closest('button')) event.preventDefault()
}
document.addEventListener('keydown',event => {
  if (dialog.open || !editor || event.isComposing) return
  if (event.key==='Escape' && !popup.matches(':popover-open')) {
    if (!$('#findBar').hidden && !(narrow.matches && !sidebar.inert)) {
      event.preventDefault()
      return finder.hide(true)
    }
    if (comparing) leaveComparison()
    else if (!versions.hidden) closeHistory()
    else if (!comments.hidden) toggleComments(false)
    else if (narrow.matches) setSidebar(false)
  }
  if (!event.metaKey && !event.ctrlKey) return
  if (!preview && event.altKey && event.code==='KeyM' && editor.isFocused) {
    event.preventDefault()
    return commentForm()
  }
  switch (event.key.toLowerCase()) {
    case 'f':
      if (comparing || event.altKey || event.shiftKey) break
      event.preventDefault()
      if (narrow.matches) setSidebar(false)
      finder.open()
      break
    case 's': event.preventDefault(); checkpoint(); break
    case 'k': event.preventDefault(); setSidebar(true); search.select(); break
  }
})
window.addEventListener('beforeprint',() => {
  if (rounds) $('#printList').replaceChildren(listPatients())
})
const timedButton = $('#timed')
function updateTimedButton() {
  const style = current.timed
  timedButton.disabled = !!preview
  timedButton.setAttribute('aria-pressed',!!style)
  timedButton.title = style ? 'Style additions from '+localTime(style.since) : 'Style text by time added'
  timedButton.querySelector('span').textContent = style ? 'Timed edits on' : 'Timed edits'
}
async function setTimedStyle(style, fromNow) {
  dialog.close()
  editingSince = 0
  current.timed = style
  editor.view.dispatch(separateUndo(editor.state.tr).setStoredMarks([]))
  if (style && !fromNow) styleSince(editor,style)
  editingSince = 0
  updateTimedButton()
  save()
  editor.view.focus()
  if (await saved()) notify(style ? 'Style set from '+localTime(style.since) : 'Styling stopped · Timestamps stay on')
}
timedButton.onclick = () => {
  const style = current.timed
  openDialog('Timed edits',$('#timedForm').content.cloneNode(true))
  const form = $('.timedForm'), since = $('#since'), color = $('#editInk')
  const bold = $('#editBold'), italic = $('#editItalic'), sample = $('#editSample')
  const date = new Date(style?.since ?? Date.now())
  since.value = new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,19)
  const initialTime = since.value
  function chooseStart(now) {
    $('#fromNow').ariaPressed = String(now)
    $('#chooseTime').ariaPressed = String(!now)
    $('#sinceLabel').hidden = since.disabled = now
  }
  chooseStart(!style)
  $('#fromNow').onclick = () => chooseStart(true)
  $('#chooseTime').onclick = () => chooseStart(false)
  color.value = style?.color ?? '#245abb'
  bold.ariaPressed = String(style?.bold ?? true)
  italic.ariaPressed = String(style?.italic ?? false)
  function refreshSample() {
    sample.style.color = color.value
    sample.style.fontWeight = bold.ariaPressed === 'true' ? '700' : '400'
    sample.style.fontStyle = italic.ariaPressed === 'true' ? 'italic' : 'normal'
  }
  color.oninput = refreshSample
  for (const control of [bold,italic]) control.onclick = () => {
    control.ariaPressed = String(control.ariaPressed !== 'true')
    refreshSample()
  }
  refreshSample()
  $('#stopStyle').hidden = !style
  $('#stopStyle').onclick = () => setTimedStyle(null)
  form.onsubmit = event => {
    event.preventDefault()
    const chosen = style && since.value === initialTime ? style.since : new Date(since.value).getTime()
    const start = since.disabled ? Date.now() : chosen
    if (!Number.isFinite(start)) return
    setTimedStyle({since:start,color:color.value,bold:bold.ariaPressed==='true',italic:italic.ariaPressed==='true'},since.disabled)
  }
}
setupTimeHints($('#editor'))

const covered = [sidebar,...$('main').children].filter(el => el !== $('#banner'))
setSidebar(!narrow.matches)
async function start() {
  covered.forEach(el => el.inert = true)
  let loaded
  try { loaded = await store.load() }
  catch {
    // An empty page here could be taken for lost notes.
    $('#work').hidden = tools.hidden = true
    $('#status span').textContent = 'Notes not opened'
    $('#status').classList.add('warning')
    $('#banner').hidden = false
    $('#banner').replaceChildren(element('span','Your notes could not be opened. Nothing was changed. Close other Folio tabs, then try again.'),
      button('Try again',RotateCcw,() => location.reload()))
    return
  }
  workspace.docs = loaded.docs
  if (loaded.missing) notices.push({restore:true,text:loaded.fresh ? 'This browser no longer has your saved notes. If you have a backup, restore it.' :
    'This browser cleared your saved notes. An older copy from before the storage update was opened. Restore your latest backup to get newer notes.'})
  else if (loaded.fresh && !store.limited) notices.push({restore:true,text:'These are sample notes. Notes stay in this browser on this device. Use a backup to bring notes from another one.'})
  if (store.limited) notices.push({text:'Folio could not use this browser’s larger storage, so space is limited. Your notes are unchanged. Download backups often.'})
  const damaged = loaded.damaged.length
  if (damaged) notices.push({restore:true,text:countOf(damaged,'document')+' could not be read and '+(damaged===1?'was':'were')+' left alone. A backup may hold a good copy.'})
  if (loaded.separate) notices.push({text:'Unsaved text was recovered, but its document had changed since. It is in a separate document marked “(recovered)”.'})
  if (loaded.imported) notices.push({text:countOf(loaded.imported,'document')+' changed in an older copy of Folio '+(loaded.imported===1?'was':'were')+' added.'})
  let opened
  try { opened = sessionStorage.getItem('folio.open') } catch { /* Open the last one used. */ }
  const usable = id => workspace.docs.find(d => d.id === id && !d.trashed)
  covered.forEach(el => el.inert = false)
  sidebar.inert = !document.body.classList.contains('with-sidebar')
  current = usable(opened) || usable(loaded.active)
  if (current) openDoc(current)
  else openFirst()
  renderBanner()
  if (loaded.recovered) notify('Unsaved text restored')
  await loaded.settle()
  showStatus(store.status)
  // Ask the browser not to clear these notes when space runs low.
  navigator.storage?.persist?.().catch(() => {})
}
start()
