import { parseRounds, byRoom, headingRoom, recognizeSavedRooms } from './rounds-paste.js'
import { Fragment, Slice } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Editor, Extension, createNodeFromContent } from '@tiptap/core'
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
} from 'lucide'
import { Added, styleSince, addedLabel, setupTimeHints } from './timed-edits.js'
import { makeDoc, samples, patientNote, sections } from './samples.js'
import { packHistory, htmlOf, readBackup, mergeDocs } from './workspace.js'
import { Comment, RoomLink, annotations, roomBadges, withoutAnnotations } from './annotations.js'

const $ = selector => document.querySelector(selector)
const icon = node => createElement(node, { 'aria-hidden':true, width:18, height:18, 'stroke-width':1.8 })
const icons = { Plus, PanelLeftClose, PanelLeftOpen, Search, Trash2, CloudCheck, Clock3, Folder,
  History, Ellipsis, CalendarDays, X, BookmarkPlus, ShieldCheck, MessageSquare, Archive }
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
const roundsName = () => 'Rounds · '+dateText(Date.now())
const storageKey = 'folio.workspace.1'
const latest = doc => doc.versions[0]
const nameOf = version => version.title.trim() || 'Untitled document'
let persisted, workspace, locked = false, dirty = false
let editor, rounds, editingSince = 0, preview = 0, toastTimeout
const folded = new Set()
function notify(message) {
  clearTimeout(toastTimeout)
  $('#toast').textContent = message
  $('#toast').hidden = false
  toastTimeout = setTimeout(() => $('#toast').hidden = true, 2800)
}
function warn(message) {
  const status = $('#status')
  status.classList.add('warning')
  status.querySelector('span').textContent = message
  status.title = 'Choose Backup in the sidebar to download a copy before leaving this page.'
}
try {
  persisted = localStorage.getItem(storageKey)
  if (persisted) workspace = JSON.parse(persisted)
} catch {
  locked = true
  warn('Storage unavailable')
}
if (!workspace) workspace = { docs:samples() }
// A refresh after another tab saves should return to the document this tab had open.
let opened
try {
  opened = sessionStorage.getItem('folio.open')
  sessionStorage.removeItem('folio.open')
} catch {}
let current = workspace.docs.find(d => d.id === opened && !d.trashed) ||
  workspace.docs.find(d => d.id === workspace.active && !d.trashed) || workspace.docs.find(d => !d.trashed)

function persist() {
  dirty = true
  if (locked) return false
  try {
    if (localStorage.getItem(storageKey) !== persisted) {
      locked = true
      warn('Changed in another tab · Not saved')
      return false
    }
    workspace.active = current.id
    workspace.docs.forEach(packHistory)
    const data = JSON.stringify(workspace)
    localStorage.setItem(storageKey, data)
    persisted = data
    dirty = false
    $('#status').classList.remove('warning')
    $('#status span').textContent = 'Saved locally'
    return true
  } catch {
    warn('Not saved · Check storage')
    return false
  }
}
window.addEventListener('beforeunload', e => {
  if (dirty) { e.preventDefault(); e.returnValue = true }
})
// Pick up another tab's saved work when this one has nothing unsaved to lose.
window.addEventListener('focus',() => {
  if (locked || dirty || dialog.open || preview) return
  try {
    const stored = localStorage.getItem(storageKey)
    if (!stored || stored === persisted) return
    const content = text => JSON.stringify({...JSON.parse(text),active:null})
    if (content(stored) === content(persisted)) {
      persisted = stored
      return
    }
    sessionStorage.setItem('folio.open',current.id)
    location.reload()
  } catch { /* The next save reports storage problems. */ }
})
function resizeTitle() {
  title.style.height = 'auto'
  title.style.height = title.scrollHeight + 'px'
}
new ResizeObserver(resizeTitle).observe($('article').parentElement)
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
  $('#tag').hidden = !rounds
  if (!rounds) $('#openItems').hidden = true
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
  persist()
  if (!versions.hidden) renderHistory()
}
title.oninput = () => { resizeTitle(); record() }
title.onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); editor.commands.focus('start') }
}
function showPage(index=0) {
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
      Comment, RoomLink,
      Added.configure({getStyle:() => current.timed}),
      bands, TextStyle, Color, Highlight.configure({multicolor:true}), TableKit, TaskList, TaskItem,
    ],
    editorProps:{handlePaste:pasteRounds,transformCopied:withoutAnnotations,transformPasted:withoutAnnotations,
      attributes:{spellcheck:'false',role:'textbox','aria-label':'Document body','aria-multiline':'true'}},
    onUpdate:record,
    onTransaction:({editor}) => refreshTools(editor),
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
  }
  persist()
  if (focusTitle) title.select()
}
function newDoc(folder, doc=makeDoc(folder)) {
  workspace.docs.unshift(doc)
  openDoc(doc,true)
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
  let hit
  editor.state.doc.descendants((node,pos) => {
    if (hit || !node.isTextblock) return !hit
    const at = node.textBetween(0,node.content.size,'','\n').toLowerCase().indexOf(query)
    if (at >= 0) hit = {from:pos+1+at,to:pos+1+at+query.length}
  })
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
    row.append(element('small',new Date(version.at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})))
    if (version.location) row.append(element('small',version.location))
    if (!i && version.label) row.append(element('small',version.label))
    timeline.append(row)
  })
  const save = $('#save')
  save.replaceChildren(icon(preview ? RotateCcw : BookmarkPlus),preview ? 'Restore version' : 'Save version')
  save.onclick = preview ? restore : checkpoint
}
function checkpoint() {
  if (preview) return
  editingSince = 0
  latest(current).label = 'Saved version'
  if (persist()) notify('Version saved')
  if (!versions.hidden) renderHistory()
}
function restore() {
  const v = current.versions[preview]
  current.versions.unshift({...v,html:htmlOf(current,v),parts:undefined,at:Date.now(),label:'Restored version'})
  openDoc(current)
  if (!dirty) notify('Version restored · Previous edits kept in History')
}
function closeHistory() {
  versions.hidden = true
  if (preview) showPage()
  else resizeTitle()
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
  $('#dialogTitle').textContent = label
  $('#contents').replaceChildren(...children)
  dialog.showModal()
}
$('#close').onclick = () => dialog.close()
function pasteRounds(view,event,slice,plain) {
  if (preview || !event.clipboardData) return false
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
  const message = count ? count+' patient'+(count===1?'':'s')+' recognized' : subsectionCount+' sections recognized'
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
function patients(doc=editor.state.doc) {
  const rows = []
  doc.forEach((node,pos) => {
    const room = headingRoom(node)
    if (!room) {
      if (node.attrs.band) {
        const name = node.attrs.band === 'dispo' ? 'Dispo' : node.textContent
        rows.at(-1)?.sections.push({name,pos,band:node.attrs.band})
      }
      return
    }
    if (rows.length) rows.at(-1).to = pos
    rows.push({pos,to:doc.content.size,id:node.attrs.patientId,bed:room.bed,issue:room.issue || 'Untitled patient',sections:[]})
  })
  return rows.sort(byRoom)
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
  commentsToggle.title = count+' open comment'+(count===1?'':'s')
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
    const when = new Date(item.created)
    meta.append(when.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}))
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
      if (rows.some(r => r.bed.toLowerCase()===bed.value.toLowerCase())) {
        bed.setCustomValidity('That room is already listed. Select it above.')
        return bed.reportValidity()
      }
      const escape = text => element('span',text).innerHTML
      tr.insert(doc.content.size,createNodeFromContent(patientNote(escape(bed.value),escape(issue.value.trim())),schema))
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
  const group = $('.beds')
  if (!group) return
  group.replaceChildren()
  for (const {pos,bed,issue} of rows) {
    const item = button(issue,null,() => jump(pos))
    item.prepend(element('b',bed))
    item.title = 'Bed '+bed+' · '+issue
    group.append(item)
  }
  if (!preview) group.append(button('Add patient',Plus,addPatient))
}
function listPatients(interactive=false) {
  const table = element('table','')
  const row = table.insertRow()
  row.append(element('th','Bed'),element('th','Patient / primary issue'))
  if (interactive && !preview) row.lastChild.colSpan = 2
  const rows = patients()
  const passages = interactive ? annotations(editor.state.doc).links : []
  rows.forEach(({bed,issue,pos,to,sections,id},i) => {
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
        editor.commands.deleteRange({from:pos,to})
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
  if (!preview) items.push(pasteField(),button('Add patient',UserPlus,addPatient))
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
      const text = node.textContent.trim()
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
    if (patients().some(p => p.bed.toLowerCase() === bed.value.toLowerCase())) {
      bed.setCustomValidity('That bed is already in this list.')
      bed.reportValidity()
      return
    }
    const escape = text => element('span',text).innerHTML
    editingSince = 0
    const pos = editor.isEmpty ? 0 : editor.state.doc.content.size
    editor.view.dispatch(separateUndo(editor.state.tr))
    editor.chain().setMeta('patientTemplate',true).setMeta('sortRooms',true)
      .insertContentAt(pos,patientNote(escape(bed.value),escape(issue.value.trim()))).run()
    jump(patients().find(p => p.bed.toLowerCase()===bed.value.toLowerCase())?.pos ?? 0)
  }
  bed.oninput = () => bed.setCustomValidity('')
  openDialog('Add patient',pasteField(),form)
  if (editor.isEmpty) $('.patientPaste').focus()
  else bed.focus()
}

function menu(anchor,items,className='') {
  popup.replaceChildren(...items)
  popup.className = className
  popup.showPopover()
  const box = anchor.getBoundingClientRect()
  popup.style.left = Math.max(8,Math.min(box.left,innerWidth-popup.offsetWidth-8))+'px'
  popup.style.top = Math.max(8,Math.min(box.bottom+5,innerHeight-popup.offsetHeight-8))+'px'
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
  copy.querySelector('textarea').replaceWith(element('h1',nameOf(current.versions[preview])))
  copy.querySelectorAll('#tag,#openItems').forEach(el => el.remove())
  copy.querySelectorAll('.roomBadge').forEach(el => el.replaceWith(element('span',' ['+el.textContent+']','linkedRoom')))
  copy.querySelectorAll('[data-comment],[data-room-link]').forEach(el => el.replaceWith(...el.childNodes))
  copy.querySelectorAll('[data-patient-id]').forEach(el => el.removeAttribute('data-patient-id'))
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
async function restoreBackup(file) {
  let added
  try {
    added = mergeDocs(workspace.docs,readBackup(await file.text()))
  } catch {
    $('#backupNote').textContent = 'That file could not be read as a Folio backup. Nothing was changed.'
    return
  }
  if (added.length) {
    const before = workspace.docs
    workspace.docs = [...added,...before]
    if (!persist()) {
      // Return to the last saved state. Unsaved edits in this tab stay on the page.
      workspace.docs = before
      persist()
      $('#backupNote').textContent = 'The backup could not be saved in this browser. Nothing was changed.'
      return
    }
    renderNav()
  }
  dialog.close()
  notify(added.length ? added.length+' document'+(added.length===1?'':'s')+' restored' : 'Everything in that backup is already here')
}
$('#backup').onclick = () => {
  const picker = element('input','')
  picker.type = 'file'
  picker.accept = '.json,application/json'
  picker.hidden = true
  picker.ariaLabel = 'Backup file'
  picker.onchange = () => { if (picker.files[0]) restoreBackup(picker.files[0]) }
  const note = element('small','Restoring adds missing documents and never replaces one you have.')
  note.id = 'backupNote'
  note.role = 'status'
  openDialog('Backup',
    element('p','A backup file holds every document, comment and saved version, including Trash. It is not encrypted, so store it as carefully as the notes themselves.'),
    button('Download backup',Download,() => {
      // Later typing must not overwrite the version this file contains.
      editingSince = 0
      workspace.docs.forEach(packHistory)
      const day = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
      saveFile(JSON.stringify({folio:1,docs:workspace.docs}),'application/json','Folio backup '+day+'.json')
      notify('Backup downloaded')
    }),
    button('Restore from backup',Upload,() => picker.click()),picker,note)
}
function moveToTrash() {
  current.trashed = true
  if (!workspace.docs.some(d => !d.trashed)) workspace.docs.push(makeDoc('Personal'))
  openDoc(workspace.docs.find(d => !d.trashed))
  notify('Moved to Trash')
}
$('#trash').onclick = () => {
  const items = workspace.docs.filter(d => d.trashed).map(d => {
    const row = element('div','','trashRow')
    row.append(element('span', nameOf(latest(d))),button('Restore',RotateCcw,() => {
      d.trashed = false
      dialog.close()
      openDoc(d)
    }))
    row.append(button('Delete permanently',Trash2,() => {
      if (!confirm('Permanently delete this document and all its versions? This cannot be undone.')) return
      workspace.docs.splice(workspace.docs.indexOf(d),1)
      if (persist()) row.remove()
      else workspace.docs.push(d)
      if (!$('#contents').childElementCount) dialog.close()
    },true))
    return row
  })
  openDialog('Trash',...items.length ? items : [element('p','Trash is empty')])
}
$('#more').onclick = e => {
  const actions = [option('Print / Save as PDF',Printer,() => window.print()), option('Download HTML',Download,download)]
  if (!preview) actions.push(
    option(rounds ? 'Copy rounds for today' : 'Duplicate document',Copy,() => {
      const name = rounds ? roundsName() : nameOf(latest(current))+' copy'
      newDoc(current.folder,makeDoc(current.folder,name,editor.getHTML(),rounds))
    }),
    option('Move to '+(current.folder==='NICU'?'Personal':'NICU'),FolderInput,() => {
      current.folder = current.folder==='NICU'?'Personal':'NICU'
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
  if (dialog.open) return
  if (event.key==='Escape' && !popup.matches(':popover-open')) {
    if (!versions.hidden) closeHistory()
    else if (!comments.hidden) toggleComments(false)
    else if (narrow.matches) setSidebar(false)
  }
  if (!event.metaKey && !event.ctrlKey) return
  if (!preview && event.altKey && event.code==='KeyM' && editor.isFocused) {
    event.preventDefault()
    return commentForm()
  }
  switch (event.key.toLowerCase()) {
    case 's': event.preventDefault(); checkpoint(); break
    case 'k': event.preventDefault(); setSidebar(true); search.select(); break
  }
})
window.addEventListener('beforeprint',() => {
  if (rounds) $('#printList').replaceChildren(listPatients())
})
const timedButton = $('#timed')
const localTime = ms => new Date(ms).toLocaleString(undefined,{dateStyle:'medium', timeStyle:'medium'})
function updateTimedButton() {
  const style = current.timed
  timedButton.disabled = !!preview
  timedButton.setAttribute('aria-pressed',!!style)
  timedButton.title = style ? 'Style additions from '+localTime(style.since) : 'Style text by time added'
  timedButton.querySelector('span').textContent = style ? 'Timed edits on' : 'Timed edits'
}
function setTimedStyle(style, fromNow) {
  dialog.close()
  editingSince = 0
  current.timed = style
  editor.view.dispatch(separateUndo(editor.state.tr).setStoredMarks([]))
  if (style && !fromNow) styleSince(editor,style)
  editingSince = 0
  updateTimedButton()
  if (persist()) notify(style ? 'Style set from '+localTime(style.since) : 'Styling stopped · Timestamps stay on')
  editor.view.focus()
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
setSidebar(!narrow.matches)
openDoc(current)
