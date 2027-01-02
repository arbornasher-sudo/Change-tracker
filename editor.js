import { setupAppearance } from './appearance.js'
import { parseRounds, settleRounds, buildRounds, tidyNote, byRoom, headingRoom, recognizeSavedRooms } from './rounds-paste.js'
import { checkPatients } from './add-patients.js'
import { Fragment, Slice } from '@tiptap/pm/model'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { Editor, Extension, createNodeFromContent, getHTMLFromFragment } from '@tiptap/core'
import { closeHistory as separateUndo, isHistoryTransaction } from '@tiptap/pm/history'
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
  BookOpen, Settings2, Maximize2, Pin, PinOff, Command, ChevronsDownUp, ChevronsUpDown, ArrowUp, ArrowDown, SkipForward, ArrowRight, ArrowLeft,
  Undo2, Redo2, Bold, Italic, Underline, Strikethrough, Highlighter, List, ListOrdered,
  ListChecks, Table2, RemoveFormatting, RotateCcw, Copy, Printer, FolderInput,
  FilePlus2, Download, Heading2, Heading3, Pilcrow, Columns2, Rows2, ClipboardList, UserPlus, ChevronRight,
  MessageSquare, MessageSquarePlus, BedDouble, Check, Pencil, Undo, Archive, Upload, ListTodo,
  ChevronLeft, CircleCheck, Circle, LockKeyhole, ChevronUp, TextSelect, ClipboardCheck, GitCompare, RefreshCw, Stethoscope, Newspaper, Sparkles, Mic,
  Hourglass, Image, ImagePlus,
} from 'lucide'
import { Added, styleSince, addedLabel, setupTimeHints } from './timed-edits.js'
import { makeDoc, patientNote, sections, sectionOrder } from './samples.js'
import { packHistory, htmlOf, readBackup, readLibrary, mergeDocs } from './workspace.js'
import { protect, unlock, isProtected } from './backup.js'
import { insertSnippet as previewSnippet } from './snippets.js'
import { matches, noteFinder } from './find.js'
import { createStore, storageText, sizeText, backupLine } from './storage.js'
import { Comment, RoomLink, annotations, roomBadges, withoutAnnotations } from './annotations.js'
import { compareNotes, suggestMatches, outline, bandName } from './compare.js'
import { showComparison, countOf } from './compare-view.js'
import { exportForm } from './export-view.js'
import { collectItems } from './handoff.js'
import { formattedForm } from './formatted-view.js'
import { aiForm } from './ai-view.js'
import { replaceNote, replaceBlocks, blocksFrom } from './ai-notes.js'
import { loadSkills, saveSkills, mergeSkills } from './skills.js'
import { setupSkills } from './skills-view.js'
import { setupDictation } from './audio-view.js'
import { setupImages, imagesIn } from './images-view.js'
import { onlyNames, heldImages, changedImages } from './patient-images.js'
import { patientList, trackPatient } from './patient-list.js'
import { SectionFolds, foldAll, unfoldAt, RoomStatus, carryForward, statusSections, carriedSections, carriedLabel, seenToday, roomRanges, lostIds, roundPosition, setRound, staleAfter, daysCarried, staleSections } from './rounding.js'
import { repeatedBlocks, repeatsIn, elsewhere } from './duplicates.js'

const $ = selector => document.querySelector(selector)
const icon = node => createElement(node, { 'aria-hidden':true, width:18, height:18, 'stroke-width':1.8 })
const icons = { BedDouble, Plus, PanelLeftClose, PanelLeftOpen, Search, Trash2, CloudCheck, Clock3, Folder,
  History, Ellipsis, CalendarDays, X, BookmarkPlus, ShieldCheck, MessageSquare, Archive, BookOpen, Settings2, Maximize2, Download, ChevronDown, ChevronUp, TextSelect, Image, ImagePlus }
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
$('#currentPatient').append(icon(ChevronDown))
const context = trackPatient({
  scroll:$('#scroll'), control:$('#currentPatient'), view:() => editor.view, open:showPatientList,
  onSelect:() => images.follow(), held:() => !!document.activeElement?.closest('#images,dialog.imageViewer'),
})
const narrow = matchMedia('(max-width: 1020px)')
const dateText = at => new Date(at).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})
const localTime = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})
const shortTime = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const roundsName = () => 'Rounds · '+dateText(Date.now())
const latest = doc => doc.versions[0]
const nameOf = version => version.title.trim() || 'Untitled document'
// Set by build.js from package.json.
const appVersion = FOLIO_VERSION
let current, damagedCount = 0
const workspace = {docs:[]}, notices = []
let editor, rounds, editingSince = 0, preview = 0, comparing = null, toastTimeout
const finder = noteFinder(() => editor)
const shortcut = /Mac|iPad|iPhone|iPod/.test(navigator.platform) ? '⌘' : 'Ctrl'
$('.search kbd').textContent = shortcut+' K'
$('#findNote').title = 'Find in note ('+shortcut+' F)'
const folded = new Set()
const resumes = new Map()
let ended = false
const filters = $('#filters')
const [folderFilter,typeFilter] = filters.querySelectorAll('select')
filters.onchange = () => renderNav()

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
  $('#banner').classList.toggle('sample',!!text && text===notices[0]?.text && !!notices[0]?.sample)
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
// Print mode changes the scroll area's height. Resizing its child during the same
// observer delivery feeds that change back to WebKit. Only reflow for width changes.
let titleWidth
new ResizeObserver(([entry]) => {
  const {width} = entry.contentRect
  if (width!==titleWidth) {
    titleWidth = width
    if (width) requestAnimationFrame(resizeTitle)
  }
}).observe($('article').parentElement)
function updateName() {
  $('#name').textContent = nameOf(current.versions[preview])
  document.title = $('#name').textContent + ' · Folio'
  const item = $('nav > [aria-current] span')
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
        if (!changes.some(tr => tr.docChanged && isHistoryTransaction(tr))) return
        const {tr} = state
        for (const {pos,id} of lostIds(old.doc,state.doc)) tr.setNodeAttribute(pos,'patientId',id)
        return tr.docChanged ? tr.setMeta('addToHistory',false) : null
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
  $('#summary').hidden = $('#tag').hidden = $('#round').hidden = $('#imagesToggle').hidden = !rounds
  if (!rounds) {
    $('#openItems').hidden = $('#carried').hidden = $('#recordings').hidden = roundBar.hidden = true
    document.body.classList.remove('rounding')
    context.reset([])
    if (images.open) images.toggle(false)
  }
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
  // The text is stored before anything is drawn. A fault in the display must not cost the note.
  try { syncRounds() } finally { keep(next,before,at) }
  updateName()
  updateCensus()
  renderComments()
}
function keep(next,before,at) {
  next.location = editLocation()
  // Keep a single live version per typing burst, with a checkpoint at least every two minutes.
  if (!editingSince || next.location !== before.location || at-before.at > 15000 || at-editingSince > 120000) {
    current.versions.unshift(next)
    editingSince = at
    save(current,{text:true})
    if (!versions.hidden) renderHistory()
  } else {
    current.versions[0] = next
    save(current,{text:true})
    // A long history is not drawn again at every key.
    if (!versions.hidden) $('#timeline').firstChild.replaceWith(versionRow(next,0))
  }
}
title.oninput = () => { resizeTitle(); record() }
title.onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); editor.commands.focus('start') }
}
function showPage(index=0) {
  finder.hide()
  if (comparing) stopComparing()
  preview = index
  ended = false
  $('#results').hidden = true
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
      SectionFolds, bands, TextStyle, Color, Highlight.configure({multicolor:true}), TableKit, TaskList, TaskItem,
    ],
    editorProps:{handlePaste:pasteRounds, handleKeyDown(view,event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='a' && !event.altKey && !event.shiftKey && !isRounding()) {
        editor.commands.selectAll()
        return true
      }
      const {empty,$from} = view.state.selection
      if (event.key!=='/' || event.isComposing || event.metaKey || event.ctrlKey || event.altKey ||
          preview || comparing || !empty || $from.parentOffset || $from.parent.type.name!=='paragraph') return false
      libraryView('snippet',true)
      return true
    },transformCopied:withoutAnnotations,transformPasted:withoutAnnotations,
      attributes:{spellcheck:'false',role:'textbox','aria-label':'Document body','aria-multiline':'true'}},
    onUpdate:record,
    onSelectionUpdate:context.schedule, onFocus:context.schedule,
    onTransaction:({editor,transaction:tr}) => {
      refreshTools(editor)
      finder.sync(editor.state)
      if (tr.docChanged && isHistoryTransaction(tr)) {
        const ids = new Set(roomRanges(editor.state.doc).map(room => room.id))
        images.lost(roomRanges(tr.before).filter(({id}) => id && !ids.has(id)).map(room => ({id:room.id,label:roomLabel(room)})))
      }
      if (tr.docChanged && !tr.getMeta('seenMark') && tr.getMeta('addToHistory')!==false) showTools()
    },
  })
  syncRounds()
  updateCensus()
  offerToday()
  dictation.follow()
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
  search.value = folderFilter.value = typeFilter.value = ''
  folded.delete('Pinned')
  toggleComments(false)
  images.toggle(false)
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
  if (open && document.body.classList.contains('focused')) $('#focusMode').click()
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
function highlighted(el,text,query) {
  const at = text.toLowerCase().indexOf(query)
  if (!query || at<0) return
  el.replaceChildren(text.slice(0,at),element('mark',text.slice(at,at+query.length)),text.slice(at+query.length))
}
function openMatch(doc,query) {
  openDoc(doc)
  const bar = $('#results'), label = element('span','')
  let index = 0
  function find(delta) {
    const hits = matches(editor.state.doc,query)
    if (!hits.length) {
      label.textContent = 'No matches in the body'
      return
    }
    index = (index+delta+hits.length)%hits.length
    label.textContent = '“'+query+'” · '+(index+1)+' of '+hits.length
    reveal(hits[index])
  }
  bar.replaceChildren(label,button('Previous match',ArrowLeft,()=>find(-1),true),
    button('Next match',ArrowRight,()=>find(1),true),button('Close matches',X,()=>bar.hidden=true,true))
  bar.hidden = false
  find(0)
}
function renderNav() {
  const nav = $('nav'), query = search.value.trim().toLowerCase()
  nav.replaceChildren()
  filters.hidden = !query
  for (const folder of ['Pinned','NICU','Personal']) {
    const docs = workspace.docs.filter(d => !d.trashed &&
      (folder==='Pinned' ? d.pinned && !query : d.folder===folder && (!d.pinned || query)) &&
      (!query || ((!folderFilter.value || d.folder===folderFilter.value) &&
        (!typeFilter.value || typeFilter.value===(isRounds(d)?'rounds':'writing')))) &&
      (nameOf(latest(d))+'\n'+(query && textOf(latest(d)))).toLowerCase().includes(query))
    if ((query || folder==='Pinned') && !docs.length) continue
    const row = element('div','','folder')
    const expand = button(folder,ChevronDown,() => {
      if (folded.has(folder)) folded.delete(folder)
      else folded.add(folder)
      search.value = ''
      renderNav()
    })
    expand.setAttribute('aria-expanded',!!query || !folded.has(folder))
    row.append(expand)
    if (folder!=='Pinned') row.append(button('New document in '+folder,Plus,() => newDoc(folder),true))
    nav.append(row)
    if (expand.ariaExpanded === 'false') continue
    for (const doc of docs) {
      const inTitle = nameOf(latest(doc)).toLowerCase().includes(query)
      const item = button(nameOf(latest(doc)),doc.pinned ? Pin : FileText,() =>
        query && textOf(latest(doc)).toLowerCase().includes(query) ? openMatch(doc,query) : openDoc(doc))
      highlighted(item.querySelector('span'),nameOf(latest(doc)),query)
      if (!inTitle) {
        const text = textOf(latest(doc)), at = text.toLowerCase().indexOf(query)
        item.classList.add('match')
        const snippet = element('small',(at>24?'…':'')+text.slice(Math.max(0,at-24),at+query.length+38))
        highlighted(snippet,snippet.textContent,query)
        item.append(snippet)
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


function versionRow(version,i) {
  const row = button(!i ? 'Current version' : version.label || nameOf(version), null, () => {
    showPage(i)
    renderHistory()
  })
  row.className = 'version'
  row.setAttribute('aria-pressed',i===preview)
  row.append(element('small',localTime(version.at)))
  if (version.location) row.append(element('small',version.location))
  if (!i && version.label) row.append(element('small',version.label))
  return row
}
function renderHistory() {
  $('#timeline').replaceChildren(...current.versions.map(versionRow))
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
  images.toggle(false)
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
  // Cells copied from a spreadsheet come with a picture of themselves. Their text is what was meant.
  if (!outside) {
    const files = imagesIn(event.clipboardData)
    if (files.length && onlyNames(event.clipboardData.getData('text/plain'),files.map(({name}) => name))) {
      // The open panel names a patient, and the caret may be with another one out of view.
      const named = images.open && images.target()
      if (named) images.add(files,named)
      else imageAt(files,selection.head,'Click in a patient’s note first, then paste the image.')
      return true
    }
  }
  const replace = editor.isEmpty || (!outside && selection.from <= 1 && selection.to >= doc.content.size-1)
  if (!rounds && !replace && outside) return false
  const parsed = parseRounds(schema,event.clipboardData,slice,plain,rounds,event.target.matches('.patientPaste'),current.layout)
  if (!parsed || (outside && !parsed.count && !parsed.check)) return false
  if (parsed.check) {
    // Only a paste into the note can fall back to plain text.
    settle(parsed.check,{add:settled => addRounds(settled,replace),asText:!outside && !parsed.count && slice ? () => {
      dialog.close()
      editingSince = 0
      editor.view.dispatch(separateUndo(editor.state.tr).replaceSelection(slice).setMeta('paste',true).setMeta('uiEvent','paste').scrollIntoView())
      editor.view.focus()
    } : null})
    return true
  }
  return addRounds(parsed,replace)
}
// Ask about lines that may start a patient. Nothing changes until the answers are in.
function settle(check,{add,asText,submitText}) {
  const {doc,schema} = editor.state
  openDialog('Check patients',checkPatients({check,submitText,asText,listed:editor.isEmpty ? [] : patients().map(p => p.bed),onAdd(answers) {
    if (editor.state.doc!==doc) {
      dialog.close()
      return notify('The note changed, so nothing was added. Paste again.')
    }
    add(buildRounds(schema,settleRounds(check,answers),current.layout))
  }}))
  dialog.className = 'wide'
}
function addRounds({content,count,subsectionCount,template,firstBed},replace) {
  const {view} = editor, {doc} = view.state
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
  if (!event.defaultPrevented && event.target.matches('.patientPaste')) unreadable()
}
function unreadable() {
  $('#pasteHint').textContent = 'Try one room and surname per line, such as “1234 Example” or “H22-3 Example”.'
}
// `text` was typed in another form. onText hears whether there is any, so only one button leads.
function pasteField(text='',onText=()=>{}) {
  const box = element('div','')
  const paste = element('textarea','','patientPaste')
  paste.rows = 2
  paste.placeholder = 'Paste or type a patient, a list or full rounding notes'
  paste.ariaLabel = 'Paste patient list'
  paste.spellcheck = false
  paste.value = text
  const hint = element('small','Use de-identified information only.')
  hint.id = 'pasteHint'
  hint.role = 'status'
  // Typed text takes the same path as a paste.
  const add = button('Add from text',Plus,() => {
    if (!paste.value.trim()) return paste.focus()
    const clipboardData = {getData:type => type==='text/plain' ? paste.value : ''}
    if (pasteRounds(editor.view,{clipboardData,target:paste})) return
    unreadable()
    paste.focus()
  })
  paste.oninput = () => {
    const typed = !!paste.value.trim()
    add.className = typed ? 'primary' : 'outlined'
    onText(typed)
  }
  paste.oninput()
  box.append(paste,hint,add)
  return box
}
const patients = (doc=editor.state.doc) => roomRanges(doc).sort(byRoom)
const bedListed = (rows,bed) => rows.some(p => p.bed.toLowerCase()===bed.toLowerCase())
function blankPatient(bed,issue) {
  const escape = text => element('span',text).innerHTML
  return patientNote(escape(bed),escape(issue.trim()),'',[],'','',current.layout)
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
  unfoldAt(editor,pos)
  if (narrow.matches) setSidebar(false)
  const heading = editor.state.doc.nodeAt(pos)
  if (heading?.attrs.band) unfoldAt(editor,pos+heading.nodeSize)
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
  unfoldAt(editor,from)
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
  if (open) {
    images.toggle(false)
    if (!versions.hidden) closeHistory()
  }
  comments.hidden = !open
  commentsToggle.ariaExpanded = String(open)
  if (open) renderComments()
}
commentsToggle.onclick = () => toggleComments(comments.hidden)
$('#closeComments').onclick = () => toggleComments(false)
// Images of the current patient. An earlier version stays on screen, and closing the panel returns to its History.
function toggleImages(open) {
  const back = !open && images.open && preview
  if (open) {
    toggleComments(false)
    if (!versions.hidden) preview ? versions.hidden = true : closeHistory()
  }
  images.toggle(open)
  if (back) {
    versions.hidden = false
    renderHistory()
  }
  resizeTitle()
}
$('#imagesToggle').onclick = () => toggleImages(!images.open)
$('#closeImages').onclick = () => toggleImages(false)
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
    const names = row ? row.sections.map(s => s.name) : [...(current.layout ?? sectionOrder).map(i=>sections[i]),'Dispo','Review flags']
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
// All three views share a snapshot. Positions only live as long as this editor document.
let census
function progress() {
  const {doc} = editor.state, day = new Date().toDateString()
  if (census?.doc===doc && census.day===day) return census
  const physical = roomRanges(doc), rows = [...physical].sort(byRoom)
  const general = {issue:'General'}, groups = [general,...rows]
  const items = openItems(), waiting = carriedSections(doc), stale = staleSections(doc), repeats = repeatedBlocks(doc)
  const byPos = new Map()
  for (const room of groups) {
    room.items = []
    room.waiting = []
    room.stale = []
    room.repeats = repeatsIn(repeats,room.pos)
    room.name = room===general ? 'General' : 'Bed '+room.bed+' · '+room.issue
    byPos.set(room.pos,room)
  }
  // Both items and physical ranges follow document order. Repeated beds stay separate.
  let i = 0
  for (const item of items) {
    while (i<physical.length && item.from>=physical[i].to) i++
    const room = physical[i]
    const owner = room && item.from>room.pos ? room : general
    owner.items.push(item)
  }
  for (const section of waiting) byPos.get(section.bed)?.waiting.push(section)
  for (const section of stale) byPos.get(section.bed)?.stale.push(section)
  const seen = rows.filter(p=>seenToday(p.seen)).length
  census = {doc,day,rows,physical,groups,items,waiting,stale,repeats,seen,byPos}
  return census
}
function resumeRoom() {
  const last = resumes.get(current.id)
  if (!last || last.day!==new Date().toDateString()) return
  const {rows,doc} = progress()
  return rows.find(r=>doc.nodeAt(r.pos)===last.heading) ||
    // Reopening the note makes new nodes, but the same text has the same positions.
    (latest(current).html===last.html && rows.find(r=>r.pos===last.pos))
}
function renderSummary() {
  const {rows,seen,items,waiting} = progress()
  const summary = $('#summary')
  const tasks = button(ended ? 'Review remaining work' : 'Task center',ListTodo,()=>taskCenter())
  const meter = element('progress','')
  meter.max = rows.length || 1
  meter.value = seen
  meter.ariaLabel = 'Seen today'
  summary.replaceChildren(meter,element('span',seen+' of '+rows.length+' seen'),tasks)
  if (ended) summary.append(element('span',items.length+' open · '+waiting.length+' to review'))
  if (!preview && !isRounding() && resumeRoom()) summary.append(button('Resume rounding',Stethoscope,()=>startRound(resumeRoom())))
  if (rows.length) summary.append(button('Sections',ChevronsDownUp,e=>sectionMenu(e.currentTarget)))
}
// A mark on a patient's heading, as one undo step. It is not an edit to the note,
// so Resume rounding keeps its place and carried text stays waiting for review.
function markHeading(pos,name,value) {
  const resume = resumeRoom()
  const tr = separateUndo(editor.state.tr).setNodeAttribute(pos,name,value), last = resume && resumes.get(current.id)
  if (last) Object.assign(last,{pos:resume.pos,heading:tr.doc.nodeAt(resume.pos)})
  editingSince = 0
  editor.view.dispatch(tr.setMeta('seenMark',true))
  if (last) last.html = latest(current).html
  editor.view.dispatch(separateUndo(editor.state.tr))
  editingSince = 0
}
// Marks a patient the team sees as a consultant. While it is on, the button is also the tag.
function consultButton(row,after) {
  const mark = button('Consult',null,() => {
    row.consult = !row.consult
    markHeading(row.pos,'consult',row.consult)
    sync()
    after()
  })
  const sync = () => {
    mark.className = row.consult ? 'consultToggle consultTag' : 'consultToggle'
    mark.ariaPressed = String(row.consult)
  }
  mark.disabled = !!preview
  mark.title = 'Your team is consulting on this patient'
  mark.ariaLabel = 'Consult for bed '+row.bed
  mark.setAttribute('aria-description',row.issue)
  sync()
  return mark
}
// The user's own reminder that an attestation is done in Epic. Nothing is sent or read.
function attestBox({pos,bed,issue,label,attested}) {
  const wrap = element('label','','attest'), box = element('input','')
  box.type = 'checkbox'
  box.checked = attested
  box.disabled = !!preview
  box.dataset.pos = pos
  box.ariaLabel = 'Attestation done for bed '+bed
  box.setAttribute('aria-description',issue)
  wrap.title = 'Attestation done in Epic'
  box.onchange = () => {
    const inSidebar = !!box.closest('.beds')
    markHeading(pos,'attested',box.checked ? label : null)
    // The sidebar list is rebuilt after each change. Keep keyboard focus on the same patient.
    if (inSidebar) $(`.beds [data-pos="${pos}"]`)?.focus()
  }
  wrap.append(box)
  return wrap
}
function updateCensus() {
  if (!rounds) return
  offerToday()
  const {rows,physical,items,waiting} = progress()
  $('#tag').replaceChildren(icon(ClipboardList),'Patient list ('+rows.length+')',icon(ChevronDown))
  const count = items.length
  $('#openItems').hidden = !count
  $('#openItems').replaceChildren(icon(ListTodo),'Open items ('+count+')')
  $('#carried').hidden = !waiting.length
  $('#carried').replaceChildren(icon(ClipboardCheck),'To review ('+waiting.length+')')
  const recorded = dictation.count
  $('#recordings').hidden = !recorded
  $('#recordings').replaceChildren(icon(Mic),'Recordings ('+recorded+')')
  $('#round').disabled = !!preview || !rows.length
  renderRound()
  context.reset(comparing || isRounding() ? [] : physical)
  images.follow()
  const group = $('.beds')
  if (!group) return
  group.replaceChildren()
  for (const row of rows) {
    const {pos,bed,issue,seen,items,waiting,consult} = row
    const item = button(issue,null,() => jump(pos))
    row.link = item
    item.prepend(element('b',bed))
    item.title = 'Bed '+bed+' · '+issue
    if (consult && !comparing) {
      const name = element('span','','bedName')
      name.append(item.querySelector('span'),element('em','Consult','consultTag'))
      item.append(name)
      item.title += ' · Consult'
    }
    if (!comparing) {
      const status = [seenToday(seen) ? 'Seen today' : 'Unseen',items.length+' open',waiting.length+' to review'].join(' · ')
      item.title += ' · '+status
      const state = element('i','','bedState')
      state.classList.toggle('seen',seenToday(seen))
      state.classList.toggle('pending',!!(items.length || waiting.length))
      state.ariaLabel = status
      state.role = 'img'
      if (items.length) {
        const count = element('small',String(items.length))
        count.ariaHidden = 'true'
        item.append(count)
      }
      item.append(state)
      if (roundPosition(editor.state)===pos) item.setAttribute('aria-current','location')
    }
    const line = element('div','')
    line.append(item)
    if (!comparing) line.append(attestBox(row))
    group.append(line)
  }
  if (!preview && !comparing) group.append(button('Add patient',Plus,()=>addPatient()))
}
// Print and download use only the two public columns.
function listPatients() {
  const table = element('table','')
  table.insertRow().append(element('th','Bed'),element('th','Patient / primary issue'))
  for (const {bed,issue} of patients()) table.insertRow().append(element('td',bed),element('td',issue))
  return table
}
function showPatientList(focus) {
  const {doc} = editor.state, passages = annotations(doc).links
  const {rows} = progress()
  function remove({bed,issue,id,pos,to}) {
    const warning = passages.some(l => l.ref===id && (l.from<pos || l.to>to)) ?
      ' Linked text elsewhere will need reassignment.' : ''
    if (!confirm('Remove bed '+bed+' · '+issue+' and its note from this list?'+warning+' The previous version will remain in History.')) return
    editingSince = 0
    editor.view.dispatch(separateUndo(editor.state.tr))
    editor.chain().setMeta('wholeRooms',true).deleteRange({from:pos,to}).run()
    dialog.close()
  }
  const {panel,newDay,show} = patientList({rows,focus,passages,taskCenter,
    excerpt,jump,reveal,remove:preview ? null : remove,attestBox,consultButton,element,button,icon,seenLabel})
  const items = [panel]
  if (!preview) {
    const actions = element('div','','patientActions')
    // Text already typed here goes along to the next form.
    const typed = () => dialog.querySelector('.patientPaste').value
    if (rows.length) actions.append(button('Update from a new list',RefreshCw,()=>updateList(typed())))
    const add = button('Add patient',UserPlus,()=>addPatient(typed()))
    actions.append(add)
    items.push(pasteField('',on => add.className = on ? 'outlined' : 'primary'),actions)
  }
  openDialog('Patient list',...items)
  dialog.className = 'patientDialog'
  refreshListDay = newDay
  show()
}
$('#tag').onclick = () => showPatientList()

// Seen marks belong to a local calendar day, even if the file stays open
// overnight. Refresh the controls without changing the note or the selection.
let displayedDay = new Date().toDateString(), refreshListDay
function checkDay() {
  const today = new Date().toDateString()
  if (today===displayedDay) return
  displayedDay = today
  if (current && rounds) updateCensus()
  if (dialog.open && dialog.classList.contains('patientDialog')) refreshListDay?.()
}
dialog.addEventListener('close',() => { refreshListDay = null })
window.addEventListener('focus',checkDay)
document.addEventListener('visibilitychange',checkDay)
setInterval(checkDay,30000)

// A rounds note last changed on an earlier day can start today's list. The choice is offered
// once a day for each note, when it opens and when the day changes. Nothing is copied until it is made.
const dayOffered = new Set()
function offerToday() {
  const prompt = $('#dayPrompt'), day = new Date().toDateString()
  const at = current && rounds && !preview && !comparing ? latest(current).at : 0
  const key = current?.id+' '+day
  const earlier = !!at && at<new Date().setHours(0,0,0,0) && !dayOffered.has(key)
  prompt.hidden = !earlier
  if (!earlier || prompt.dataset.for===key) return
  prompt.dataset.for = key
  prompt.replaceChildren(element('span','This list was last changed '+daysAgo(at)+'. Copy it to start today’s rounds.'),
    button('Copy for today',Copy,() => { dayOffered.add(key); copyRounds() }),
    button('Not now',null,() => { dayOffered.add(key); offerToday() }))
}
function copyRounds() {
  const {tr,schema} = editor.state
  // The Carried from date is the day of this note's last change.
  const html = getHTMLFromFragment(carryForward(tr,latest(current).at).doc.content,schema)
  const copy = makeDoc(current.folder,roundsName(),html,true)
  if (current.layout) copy.layout = current.layout.slice()
  newDoc(current.folder,copy)
}

// Unchecked tasks, *** placeholders and review flags, in room order.
function openItems() { return collectItems(editor.state.doc) }
function tabRow(entries,selected,change) {
  const tabs = element('div','','tabs')
  for (const [key,label] of entries) {
    const tab = button(label,null,()=>{
      for (const child of tabs.children) child.ariaPressed = String(child===tab)
      change(key)
    })
    tab.ariaPressed = String(selected===key)
    tabs.append(tab)
  }
  return tabs
}
$('#openItems').onclick = () => taskCenter('open')
$('#carried').onclick = () => taskCenter('review')
function newTask(only=null,back) {
  const {doc,rows} = progress()
  if (preview || comparing || !rows.length) return
  const form = element('form','','taskForm')
  const patient = element('select',''), target = element('select',''), text = element('input','')
  const hint = element('p','')
  hint.role = 'status'
  patient.required = target.required = text.required = true
  text.maxLength = 500
  text.autocomplete = 'off'
  text.spellcheck = false
  text.placeholder = 'What needs to be done?'
  patient.add(new Option('Choose a patient',''))
  rows.forEach((room,i)=>patient.add(new Option((i+1)+'. '+room.name,String(i))))
  const selected = rows.findIndex(p=>p.pos===(only ?? roundPosition(editor.state)))
  patient.selectedIndex = selected<0 && rows.length===1 ? 1 : selected+1
  const parts = statusSections(doc)
  let options
  function describe() {
    const part = options[target.value]
    hint.textContent = part?.node.attrs.carried ?
      'Editing this section clears its Carried from label. Check the section before adding a task.' :
      'Adds an unchecked item at the end of the section. It will be part of the note and its exports.'
  }
  patient.onchange = ()=>{
    const room = rows[patient.value]
    options = room ? parts.filter(p=>p.bed===room.pos) : []
    target.replaceChildren()
    options.forEach((p,i)=>{
      target.add(new Option(sectionTitle(p),String(i)))
    })
    target.disabled = !room
    const flags = options.findIndex(p=>p.band==='flags')
    if (flags>=0) target.selectedIndex = flags
    describe()
  }
  target.onchange = describe
  patient.onchange()
  for (const [label,input] of [['Patient',patient],['Section',target],['Task',text]]) {
    const field = element('label',label)
    field.append(input)
    form.append(field)
  }
  form.append(hint,element('button','Add task','primary'))
  form.onsubmit = e=>{
    e.preventDefault()
    const part = options[target.value], value = text.value.trim()
    if (!value) return text.focus()
    if (!part || editor.state.doc!==doc || preview || comparing) {
      hint.textContent = 'The note changed. Reopen Add task to choose a destination.'
      return
    }
    showRoom(part.pos)
    unfoldAt(editor,part.from)
    const {tr,schema} = editor.state
    const paragraph = schema.node('paragraph',null,schema.text(value))
    const list = schema.node('taskList',null,schema.node('taskItem',{checked:false},paragraph))
    tr.insert(part.to,list)
    // Select the end of the new paragraph inside the list item.
    tr.setSelection(TextSelection.near(tr.doc.resolve(part.to+list.nodeSize),-1))
    commitReview(tr.scrollIntoView())
    unfoldAt(editor,part.to)
    if (narrow.matches) setSidebar(false)
    editor.view.focus()
    editor.view.nodeDOM(part.to)?.scrollIntoView({block:'center'})
  }
  openDialog('Add task',form)
  if (back) $('#contents').append(button('Back to Task center',ArrowLeft,back))
  if (patient.value) text.focus()
  else patient.focus()
}
function taskCenter(mode='all',only=null,filter={query:'',kind:''}) {
  const snapshot = progress()
  const groups = only===null ? snapshot.groups : [snapshot.byPos.get(only)].filter(Boolean)
  const {items,waiting,stale,repeats} = only===null ? snapshot : groups[0] || {items:[],waiting:[],stale:[],repeats:[]}
  const refresh = ()=>taskCenter(mode,only,filter)
  const tabs = tabRow([['all','All'],['open','Open items ('+items.length+')'],['review','To review ('+waiting.length+')'],
    ['stale','Carried '+staleAfter+'+ days ('+stale.length+')'],['repeats','Repeated text ('+repeats.length+')']],
    mode,key=>taskCenter(key,only,{query:filter.query,kind:''}))
  const controls = element('div','','taskFilters')
  const query = element('input',''), kind = element('select','')
  query.type = 'search'
  query.placeholder = query.ariaLabel = 'Search tasks, beds or sections'
  query.autocomplete = 'off'
  query.value = filter.query
  kind.ariaLabel = 'Item type'
  for (const [key,label] of [['','All types'],['task','Checklist tasks'],['placeholder','Placeholders'],['flag','Review flags']])
    kind.add(new Option(label,key))
  kind.value = filter.kind
  kind.hidden = !['all','open'].includes(mode)
  controls.append(query,kind)
  if (!preview && snapshot.rows.length) controls.append(button('Add task',Plus,()=>newTask(only,refresh)))
  const results = element('div','','taskResults')
  const count = element('div','','taskCount')
  count.role = 'status'
  const clear = button('Clear filters',X,()=>{
    query.value = kind.value = ''
    draw()
    query.focus()
  })
  const summary = element('div','','taskMatches')
  summary.append(count,clear)
  if (only!==null) summary.append(button('Show all patients',ClipboardList,()=>taskCenter(mode,null,filter)))
  function draw() {
    filter.query = query.value
    filter.kind = kind.value
    const term = query.value.trim().toLowerCase()
    clear.hidden = !term && !kind.value
    results.replaceChildren()
    let total = 0
    for (const room of groups) {
      const matches = text=>(room.name+' '+text).toLowerCase().includes(term)
      const lists = {open:['items'],review:['waiting'],stale:['stale'],repeats:['repeats']}[mode] || ['items','waiting','repeats']
      const open = !lists.includes('items') ? [] : room.items.filter(item=>
        (!kind.value || item.types.includes(kind.value)) && matches(bandName(item.band)+' '+item.text))
      const pending = !lists.includes('waiting') || kind.value ? [] : room.waiting.filter(s=>matches(s.name))
      const aged = lists.includes('stale') && !kind.value ? room.stale.filter(s=>matches(s.name)) : []
      const again = lists.includes('repeats') && !kind.value ? room.repeats.filter(g=>matches(g.text)) : []
      if (!open.length && !pending.length && !aged.length && !again.length) continue
      total += open.length+pending.length+aged.length+again.length
      const group = element('section','','openGroup')
      group.append(element('h3',room.name))
      for (const item of open) {
        const row = element('div','','taskLine')
        if (item.task!==null && !preview) {
          const box = element('input','')
          box.type = 'checkbox'
          box.ariaLabel = 'Complete '+item.text
          box.onchange = () => {
            showRoom(item.from)
            unfoldAt(editor,item.from)
            commitReview(editor.state.tr.setNodeAttribute(item.task,'checked',true))
            refresh()
          }
          row.append(box)
        }
        row.append(button(item.text,ChevronRight,()=>reveal(item)))
        const labels = [item.task!==null && 'Task',item.placeholder && 'Placeholder']
        const label = element('span',labels.filter(Boolean).join(' · '),'kind')
        if (item.band!=='text') label.prepend(element('b',bandName(item.band)))
        row.append(label)
        group.append(row)
      }
      const carried = [...pending,...aged]
      for (const s of carried) {
        const row = element('div','','taskLine')
        const link = button(s.name,ChevronRight,() => jump(s.pos))
        const days = daysCarried(s.node.attrs.carried)
        link.append(element('small',carriedLabel(s.node.attrs.carried)+(days>=staleAfter ? ' · '+countOf(days,'day') : '')))
        row.append(link)
        if (!preview) row.append(button('Mark '+s.name+' reviewed',Check,()=>{
          showRoom(s.pos)
          markReviewed([s.pos])
          refresh()
        },true))
        group.append(row)
      }
      if (carried.length && !preview && clear.hidden) {
        const all = button('Mark all reviewed',Check,()=>{
          showRoom(carried[0].pos)
          markReviewed(carried.map(s => s.pos))
        })
        all.ariaLabel = 'Mark all reviewed for '+room.name
        all.className = 'reviewAll'
        group.append(all)
      }
      // The same text in another patient's note. Both copies can be opened from here; neither is changed.
      for (const g of again) {
        const row = element('div','','taskLine')
        const mine = g.blocks.find(b => b.pos===room.pos), others = elsewhere(g,room.pos)
        const link = button(g.text.replace(/\s+/g,' ').slice(0,160),ChevronRight,() => reveal(mine))
        link.title = 'Go to this text'
        link.append(element('small','Also in '+[...new Set(others.map(b => 'bed '+b.bed))].join(', ')))
        row.append(link)
        for (const other of others) if (!preview) {
          const show = button('Show in bed '+other.bed,BedDouble,() => reveal(other),true)
          show.title = 'Show the copy in the other note'
          row.append(show)
        }
        group.append(row)
      }
      results.append(group)
    }
    count.textContent = total ? countOf(total,'item') : clear.hidden ? 'No outstanding items in this view.' : 'No matching items.'
  }
  query.oninput = kind.onchange = draw
  draw()
  openDialog('Task center',tabs,controls,summary,results)
  dialog.className = 'overview'
}
function addPatient(typed='') {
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
  openDialog('Add patient',pasteField(typed,on => submit.className = on ? 'outlined' : 'primary'),form)
  if (editor.isEmpty || typed.trim()) $('.patientPaste').focus()
  else bed.focus()
}

// Patient-by-patient rounding. The same editor stays open with the other notes hidden.
const roundBar = $('#roundBar')
const seenLabel = at => 'Seen '+new Date(at).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})
const isRounding = () => editor && !editor.isDestroyed && roundPosition(editor.state)!==null
const activeRoom = rows => rows.findIndex(p => p.pos===roundPosition(editor.state))
// The formatting bar stays away until the note is edited or clicked, and leaves again with the next patient.
// The text keeps its place on screen when the bar appears, so a second tap lands where it was aimed.
function showTools() {
  if (!isRounding() || document.body.classList.contains('editingRound')) return
  document.body.classList.add('editingRound')
  $('#scroll').scrollTop += tools.offsetHeight
}
$('#editor').addEventListener('click',event => {
  if (!event.target.closest('.foldToggle,.carriedBadge')) showTools()
})
function moveRound(pos,scroll=true) {
  if (scroll) document.body.classList.remove('editingRound')
  const tr = setRound(editor.state.tr,pos)
  if (pos!==null) tr.setSelection(TextSelection.near(tr.doc.resolve(pos+1)))
  editor.view.dispatch(tr)
  dictation.follow()
  updateCensus()
  if (scroll) $('#scroll').scrollTop = 0
}
// Links from lists and comments bring their patient on screen first.
function showRoom(pos) {
  if (!isRounding()) return
  const room = patients().find(p => pos>=p.pos && pos<p.to)
  moveRound(room ? room.pos : null,false)
}
function renderRound() {
  const {rows,doc,seen:seenCount} = progress()
  renderSummary()
  const at = isRounding() ? activeRoom(rows) : -1, on = at>=0
  roundBar.hidden = !on
  document.body.classList.toggle('rounding',on)
  if (!on) return
  const focus = roundBar.contains(document.activeElement) && document.activeElement.dataset.action
  const room = rows[at], seen = seenToday(room.seen)
  resumes.set(current.id,{pos:room.pos,heading:doc.nodeAt(room.pos),html:latest(current).html,day:new Date().toDateString()})
  const action = (name,symbol,click,key,iconOnly) => {
    const el = button(name,symbol,click,iconOnly)
    el.dataset.action = key
    return el
  }
  const back = action('Previous patient',ChevronLeft,() => moveRound(rows[at-1].pos),'back',true)
  const next = action('Next patient',ChevronRight,() => moveRound(rows[at+1].pos),'next',true)
  back.disabled = !at
  next.disabled = at===rows.length-1
  const name = action('Bed '+room.bed+' · '+room.issue,null,() => showPatientList(room.pos),'list')
  name.className = 'roundName'
  name.title = 'Open patient list'
  name.append(element('small',(at+1)+' of '+rows.length+' · '+seenCount+' seen · '+room.items.length+' open · '+room.waiting.length+' to review'))
  const mark = action(seen ? seenLabel(room.seen) : 'Mark seen',seen ? CircleCheck : Circle,() => {
    commitReview(editor.state.tr.setNodeAttribute(room.pos,'seen',seen ? null : Date.now()).setMeta('seenMark',true))
  },'seen')
  mark.className = seen ? 'seenButton' : 'seenButton primary'
  mark.ariaPressed = String(seen)
  const talk = action('Dictate',Mic,() => dictation.record(),'dictate',true)
  talk.disabled = !!dictation.clip
  const main = element('div','','roundMain')
  const unseen = [...rows.slice(at+1),...rows.slice(0,at)].find(p=>!seenToday(p.seen))
  // One tap marks this patient seen and brings the next unseen one on screen.
  const step = !seen && unseen ? action('Seen, next',CircleCheck,() => {
    const keyboard = roundBar.contains(document.activeElement)
    commitReview(editor.state.tr.setNodeAttribute(room.pos,'seen',Date.now()).setMeta('seenMark',true))
    moveRound(unseen.pos)
    // Back to the same button for the next patient, or to Mark seen when it is the last unseen one.
    if (keyboard) (roundBar.querySelector('[data-action="seenNext"]') || roundBar.querySelector('[data-action="seen"]'))?.focus()
  },'seenNext') : null
  if (step) {
    step.className = 'primary nextUnseen'
    mark.className = 'seenButton'
  }
  // Once this patient is seen, the way to the next unseen one leads.
  const skip = action('Next unseen patient',SkipForward,()=>moveRound(unseen.pos),'unseen',true)
  skip.disabled = !unseen
  if (seen && unseen) {
    skip.className = 'primary nextUnseen'
    skip.append(element('span','Next unseen'))
  }
  main.append(back,name,next,talk,action('Task center',ListTodo,()=>taskCenter(),'tasks',true),mark,skip,...(step ? [step] : []),
    action('End rounding',X,()=>{ ended=true; moveRound(null) },'end',true))
  const items = element('div','','roundItems')
  const consult = action('Consult',null,() => markHeading(room.pos,'consult',!room.consult),'consult')
  consult.className = room.consult ? 'consultToggle consultTag' : 'consultToggle'
  consult.ariaPressed = String(room.consult)
  consult.title = 'Your team is consulting on this patient'
  items.append(consult)
  for (const item of room.items) {
    const open = button(item.text,ListTodo,() => reveal(item))
    open.title = 'Go to open item'
    items.append(open)
  }
  const waiting = room.waiting
  if (waiting.length) {
    const review = button('Mark '+countOf(waiting.length,'carried section')+' reviewed',ClipboardCheck,
      () => markReviewed(waiting.map(s => s.pos)))
    items.append(review)
  }
  if (room.stale.length) {
    const aged = button(countOf(room.stale.length,'section')+' carried '+staleAfter+'+ days',Hourglass,() => taskCenter('stale',room.pos))
    aged.title = 'Sections carried from '+staleAfter+' or more days ago that are still waiting for review'
    items.append(aged)
  }
  for (const group of room.repeats.slice(0,2)) {
    const again = button('Same text as '+[...new Set(elsewhere(group,room.pos).map(b => 'bed '+b.bed))].join(', '),Copy,
      () => taskCenter('repeats',room.pos))
    again.title = 'This text is also in another patient’s note. Check that it is in the right place.'
    items.append(again)
  }
  if (room.repeats.length>2) items.append(button((room.repeats.length-2)+' more repeated',Copy,() => taskCenter('repeats',room.pos)))
  const recordings = dictation.waiting()
  if (recordings) items.append(button(countOf(recordings,'recording')+' waiting',Mic,() => dictation.review()))
  roundBar.replaceChildren(main,items)
  if (focus) (roundBar.querySelector(`[data-action="${focus}"]`) || (focus==='seenNext' && roundBar.querySelector('[data-action="seen"]')))?.focus()
}
$('#round').prepend(icon(Stethoscope))
$('#round').onclick = () => startRound()
function startRound(target) {
  if (preview || comparing) return
  toggleComments(false)
  if (!versions.hidden) closeHistory()
  const rows = patients()
  if (rows.length) moveRound((target || rows.find(p => !seenToday(p.seen)) || rows[0]).pos)
}

// Text brought over from an earlier day, until it is edited or marked reviewed.
function markReviewed(positions) {
  if (preview) return
  const {tr} = editor.state
  for (const pos of positions) tr.setNodeAttribute(pos,'carried',null)
  commitReview(tr)
  notify(positions.length===1 ? 'Section marked reviewed' : positions.length+' sections marked reviewed')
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
  $('#results').hidden = true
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
  comparing = {top:scroll.scrollTop,history:!versions.hidden || !!(preview && images.open)}
  images.toggle(false)
  versions.hidden = true
  bar.hidden = container.hidden = false
  document.body.classList.add('comparing')
  title.readOnly = true
  for (const control of [commentsToggle,$('#imagesToggle'),timedButton,$('#history')]) control.disabled = true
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
  $('#history').disabled = $('#imagesToggle').disabled = false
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
function updateList(typed='') {
  const box = element('form','','updateForm'), paste = element('textarea','','newList')
  paste.rows = 7
  paste.required = true
  paste.spellcheck = false
  paste.ariaLabel = 'New patient list'
  paste.placeholder = '1234 Example\nH22-3 Sample'
  paste.value = typed
  const hint = element('small','Paste the whole list, one patient per line. You can review every match before anything changes. Use de-identified information only.')
  hint.role = 'status'
  box.append(hint,paste,element('button','Review changes','primary'))
  box.onsubmit = event => {
    event.preventDefault()
    const data = {getData:type => type==='text/plain' ? paste.value : ''}
    const parsed = parseRounds(editor.schema,data,null,true,true,true,current.layout)
    if (parsed?.check) return settle(parsed.check,{add:reviewList,submitText:'Continue'})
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
let waitingCopy
function cancelCopy() {
  document.removeEventListener('copy',waitingCopy,true)
  waitingCopy = undefined
}
function copyRich(source,html,text) {
  let copied = false
  function put(event) {
    event.clipboardData.setData('text/plain',text)
    if (html!=null) event.clipboardData.setData('text/html',html)
    event.preventDefault()
    event.stopPropagation()
    copied = true
  }
  getSelection().selectAllChildren(source)
  // execCommand dispatches copy synchronously. If blocked, leave the preview
  // selected for native copy, without intercepting any later selection.
  document.addEventListener('copy',waitingCopy = put,{once:true,capture:true})
  try { document.execCommand('copy') }
  catch { return false }
  finally { cancelCopy() }
  return copied
}
function handoffSheet() { showExport(true) }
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
function condenseWithAi(localOnly=false,task) {
  const {doc,selection} = editor.state, rows = roomRanges(doc), visible = roundPosition(editor.state)
  asking = aiForm({doc,earlier:localOnly ? null : noteADayAgo(),canReplace:!preview && !comparing,onCopy:copyRich,onReplace:applyCondensed,
    onInsert:insertResult,sectionsOf:(i,source) => unchangedNote(i,source) ? sectionsIn(i).map(sectionTitle) : [],task,
    cancelCopy,localOnly,
    start:rows.findIndex(r => visible===null ? selection.head>=r.pos && selection.head<r.to : r.pos===visible)})
  openDialog(localOnly ? 'Review locally' : 'AI skills',asking.element)
  dialog.className = 'wide condensed'
}
// Beds can repeat, so the patient is found by position. The text must be what was sent.
function unchangedNote(i,source) {
  const {doc} = editor.state, row = roomRanges(doc)[i]
  // Index alone can match a different patient, and plain text misses edits to
  // annotations and formatting. Earlier replacements can shift the whole range.
  const blocks = source.physical.flatMap(part=>part.nodes)
  const from = row && row.pos+doc.nodeAt(row.pos).nodeSize
  if (preview || comparing || !row || doc.nodeAt(row.pos)!==source.heading ||
      !doc.content.cut(from,row.to).eq(Fragment.fromArray(blocks))) return
  return {...row,from}
}
function applyCondensed(i,source,result,only,manual,skill) {
  const {doc,tr} = editor.state, row = unchangedNote(i,source)
  if (!row) return false
  const edit = replaceNote(tr,row,source,result)
  if (!edit.docChanged) return false
  editingSince = 0
  editor.view.dispatch(separateUndo(edit.setMeta('condensed',true).setMeta('wholeRooms',true)))
  editor.view.dispatch(separateUndo(editor.state.tr))
  if (editor.state.doc===doc) return false
  editingSince = 0
  latest(current).label = (skill ? 'AI skill: '+skill : manual ? 'Reviewed draft' : only ? 'Interval History updated with AI' : 'Condensed with AI')+' · Bed '+row.bed
  save()
  return true
}
const sectionTitle = part => part.band==='patient' || part.band==='dispo' ? part.name : part.node.textContent.trim() || part.name
const partsOf = pos => statusSections(editor.state.doc).filter(part => part.bed===pos)
const sectionsIn = i => partsOf(roomRanges(editor.state.doc)[i].pos)
// New text goes below what a section holds. Nothing is replaced, and one Undo takes it all out.
function addToSections(room,rows,label) {
  const parts = partsOf(room.pos), {doc,tr,schema} = editor.state
  const edits = rows.map(({at,text}) => ({part:parts[at],text}))
  if (!edits.length || edits.some(({part,text}) => !part || !text)) return false
  // The last place comes first, so earlier positions stay right. Rows for one section keep their order.
  const later = edits.map((edit,i) => ({...edit,i})).sort((a,b) => b.part.to-a.part.to || b.i-a.i)
  for (const {part:{band,from,to},text} of later) {
    // An empty section holds one blank line, which the text takes the place of.
    const only = band!=='dispo' && doc.nodeAt(from)
    const blank = only && from+only.nodeSize===to && only.type.name==='paragraph' && !only.childCount
    // A second row for the same section finds the blank line already used.
    if (blank && tr.doc.nodeAt(from)===only) tr.replaceWith(from,to,blocksFrom(schema,text))
    else tr.insert(blank ? from : to,blocksFrom(schema,text))
  }
  editingSince = 0
  editor.view.dispatch(separateUndo(tr.setMeta('condensed',true).setMeta('wholeRooms',true)))
  editor.view.dispatch(separateUndo(editor.state.tr))
  if (editor.state.doc===doc) return false
  editingSince = 0
  latest(current).label = label+' · Bed '+room.bed
  save()
  return true
}
function insertResult(i,source,section,text,name) {
  const row = unchangedNote(i,source)
  return !!row && addToSections(row,[{at:section,text}],'AI skill: '+name)
}
// Dictation belongs to a patient's heading, not to a bed, since beds repeat.
const dictation = setupDictation({bar:$('#recordBar'),dialog,button,openDialog,notify,onChange:updateCensus,
  target() {
    if (!rounds || preview || comparing) return
    const {doc,selection} = editor.state, visible = roundPosition(editor.state)
    const room = roomRanges(doc).find(r => visible===null ? selection.head>=r.pos && selection.head<r.to : r.pos===visible)
    return room && {docId:current.id,patientId:identify(room.pos),label:roomLabel(room)}
  },
  still:({docId,patientId}) => current.id===docId && !preview && !comparing && (!isRounding() || spokenRoom(patientId)?.pos===roundPosition(editor.state)),
  here:({docId}) => current.id===docId,
  sectionsOf({patientId}) {
    const room = spokenRoom(patientId)
    if (preview || comparing) return
    return room ? partsOf(room.pos).map(part => ({band:part.band,name:sectionTitle(part)})) : null
  },
  patients:() => !rounds || preview || comparing ? [] : roomRanges(editor.state.doc).map(room => ({pos:room.pos,label:roomLabel(room)})),
  assign:({pos}) => ({docId:current.id,patientId:identify(pos)}),
  async insert({docId,patientId},rows) {
    const room = current.id===docId && !preview && !comparing && spokenRoom(patientId)
    if (!room || !addToSections(room,rows,'Dictation added')) return false
    return await saved() || 'unsaved'
  },
  documentName(id) {
    const doc = workspace.docs.find(d => d.id===id && !d.trashed)
    return doc ? nameOf(latest(doc)) : null
  },
  openDocument:id => openDoc(workspace.docs.find(d => d.id===id))})
$('#recordings').onclick = () => dictation.review()
$('#editor').addEventListener('click',({clientX:left,clientY:top}) => {
  const at = preview && !comparing && editor.view.posAtCoords({left,top})
  if (at) context.point(at.pos)
})
// Images belong to the same lasting ID.
const images = setupImages({panel:$('#images'),toggle:$('#imagesToggle'),dialog,openDialog,notify,identify,renew,
  documents:() => workspace.docs,show:() => images.open || toggleImages(true),
  target() {
    if (!rounds || comparing) return
    const pos = roundPosition(editor.state) ?? context.active?.pos
    return imagePatients().find(p => p.pos===pos)
  },
  patients:() => !rounds || comparing ? [] : imagePatients(),
  changed(id) {
    const doc = workspace.docs.find(d => d.id===id)
    if (doc) save(doc)
  }})
// Images for the patient at a place in the note. The caret and the panel go to that patient.
function imageAt(files,pos,hint) {
  if (!rounds) return notify('Images can be added to patients in a rounds note.')
  const only = roundPosition(editor.state)
  const to = imagePatients().find(p => only===null ? pos>=p.pos && pos<p.to : p.pos===only)
  if (!to) return notify(hint)
  const {tr} = editor.state
  if (tr.selection.head!==pos) tr.setSelection(TextSelection.near(tr.doc.resolve(pos)))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  images.add(files,to)
}
const imagesPanel = $('#images')
document.addEventListener('paste',event => {
  // In the panel, or with the focus nowhere while the panel is open.
  if (dialog.open || !images.open || !(imagesPanel.contains(event.target) || event.target===document.body)) return
  const files = imagesIn(event.clipboardData)
  if (!files.length) return
  event.preventDefault()
  const to = images.target()
  if (to) images.add(files,to)
  else notify('Click in a patient’s note first, then paste the image.')
})
// Where files are being dragged: the panel, the note or somewhere that takes none.
function dropPlace({target}) {
  if (dialog.open || comparing || preview) return
  if (images.open && imagesPanel.contains(target)) return 'panel'
  if (editor?.view.dom.contains(target)) return 'note'
}
const carriesFiles = event => event.dataTransfer?.types.includes('Files') && !event.target.closest?.('input[type=file]')
// A file dropped beside its place must not replace Folio with that file, so every drop of files is stopped.
document.addEventListener('dragover',event => {
  if (!carriesFiles(event)) return
  event.preventDefault()
  const place = dropPlace(event)
  event.dataTransfer.dropEffect = place ? 'copy' : 'none'
  imagesPanel.classList.toggle('dropping',place==='panel')
})
document.addEventListener('dragleave',event => { if (!event.relatedTarget) imagesPanel.classList.remove('dropping') })
document.addEventListener('drop',event => {
  imagesPanel.classList.remove('dropping')
  if (!carriesFiles(event)) return
  // Before the editor sees it, since a dragged web image also carries its address as text.
  event.preventDefault()
  event.stopPropagation()
  const place = dropPlace(event), files = imagesIn(event.dataTransfer)
  if (!place || !files.length) return
  if (place==='note') {
    const at = editor.view.posAtCoords({left:event.clientX,top:event.clientY})
    return imageAt(files,at ? at.pos : 0,'Drop the image on a patient’s note.')
  }
  const to = images.target()
  if (to) images.add(files,to)
  else notify('Click in a patient’s note first, then drop the image.')
},true)
const imagePatients = () => progress().physical.map(room => ({docId:current.id,pos:room.pos,to:room.to,id:room.id,label:roomLabel(room),readOnly:!!preview}))
const roomLabel = ({bed,issue}) => 'Bed '+bed+' · '+issue
// Two headings with one ID could be two patients, so neither is used.
function spokenRoom(id) {
  const found = roomRanges(editor.state.doc).filter(room => room.id===id)
  return found.length===1 ? found[0] : undefined
}
// A lasting ID for a heading. It is not an edit, so Undo does not take it away.
function identify(pos) {
  const {id} = roomRanges(editor.state.doc).find(room => room.pos===pos)
  if (id && spokenRoom(id)) return id
  return renew(pos)
}
function renew(pos) {
  const fresh = crypto.randomUUID()
  editor.view.dispatch(editor.state.tr.setNodeAttribute(pos,'patientId',fresh).setMeta('addToHistory',false))
  return fresh
}
// Apply typed formatting to the patient on screen while rounding, or to every patient.
function tidyFormatting() {
  const {tr,doc,schema} = editor.state, only = roundPosition(editor.state)
  let count = 0
  for (const {pos,to} of roomRanges(doc).reverse()) {
    if (only!==null && pos!==only) continue
    const from = pos+doc.nodeAt(pos).nodeSize, old = doc.content.cut(from,to).content
    const fresh = tidyNote(schema,old)
    if (!replaceBlocks(tr,from,old,fresh)) continue
    count++
  }
  if (!count) return notify('Nothing to tidy')
  // Not new text or a review, so insertion times and carried-forward labels stay.
  commitReview(tr.setMeta('organizeRooms',true))
  notify('Tidied '+countOf(count,'patient'))
}
let condensing
function condensedPdf() { showExport(false) }
function showExport(handoff) {
  const form = exportForm({handoff,doc:editor.state.doc,byPos:progress().byPos,onPatient:jump,title:nameOf(current.versions[preview]),date:dateText(current.created),
    time:shortTime(Date.now()),container:$(handoff ? '#printSheet' : '#condensedPages'),
    onCopy:copyRich,cancelCopy,
    onFull() { dialog.close(); stopCondensing(); window.print() }})
  condensing = form
  openDialog(handoff ? 'Handoff sheet' : 'Condensed PDF',form.element)
  dialog.className = 'wide exportDialog'
  form.update()
}

// The close event arrives later, after a print started from the same click.
function stopCondensing() {
  condensing?.stop()
  condensing = null
}
dialog.addEventListener('close',() => {
  stopCondensing()
  // Commands can reopen the dialog before the previous close event arrives.
  if (asking && !(dialog.open && dialog.contains(asking.element))) {
    asking.stop()
    asking.element.remove()
    asking = null
  }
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
  option('From template',BookOpen,()=>libraryView('writing')),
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
  copy.querySelectorAll('#summary,#tag,#openItems,#carried,#recordings,#round,.carriedBadge,.foldToggle,.blankLine').forEach(el => el.remove())
  copy.querySelectorAll('.offstage,.carriedText,.foldedBlock,.blankSection').forEach(el => el.classList.remove('offstage','carriedText','foldedBlock','blankSection'))
  copy.querySelectorAll('[data-carried],[data-seen],[data-attested],[data-consult]').forEach(el => {
    el.removeAttribute('data-carried')
    el.removeAttribute('data-seen')
    el.removeAttribute('data-attested')
    el.removeAttribute('data-consult')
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
const alsoList = parts => new Intl.ListFormat('en').format(parts)
const entryCount = n => n===1 ? '1 library entry' : n+' library entries'
function restoreExtras(added,{library:incoming,skills,unreadable},pictures) {
  const extras = [], problems = []
  if (incoming.length || skills.skills.length) {
    try {
      const mine = loadSkills(), merged = mergeSkills(mine.skills,skills.skills)
      if (merged.length>mine.skills.length) {
        if (mine.failed) throw new Error('Skills could not be read')
        saveSkills(merged)
        extras.push(countOf(merged.length-mine.skills.length,'skill'))
      }
      const entries = libraryEntries(), count = entries.length
      const existing = new Set(entries.map(e=>JSON.stringify(e)))
      for (const entry of incoming) {
        const key = JSON.stringify(entry)
        if (!existing.has(key)) entries.push(entry)
        existing.add(key)
      }
      if (entries.length>count) {
        writeLibrary(entries)
        extras.unshift(entryCount(entries.length-count))
      }
    } catch {
      problems.push('Templates, snippets or skills could not be saved.')
    }
  }
  if (pictures.failed) problems.push('The images could not be saved.')
  if (problems.length) {
    $('#backupNote').textContent = ['Documents processed.',...problems,'Keep your backup.'].join(' ')
    return
  }
  if (pictures.count) extras.push(countOf(pictures.count,'image'))
  dialog.close()
  const lost = [unreadable.docs && countOf(unreadable.docs,'document'),unreadable.library && entryCount(unreadable.library),
    skills.damaged && countOf(skills.damaged,'skill'),pictures.damaged && countOf(pictures.damaged,'image')].filter(Boolean)
  const damaged = lost.length ? '. '+alsoList(lost)+' could not be read' : ''
  if (extras.length) return notify('Restored '+alsoList([countOf(added.length,'document'),...extras])+damaged)
  notify((added.length ? countOf(added.length,'document')+' restored' : lost.length ? 'Nothing new to restore' : 'Everything in that backup is already here')+damaged)
}
async function backupText(withImages) {
  // Read first, so that everything after it is one moment of the notes.
  // Images that cannot be listed are named in the warning, never left out without a word.
  await images.refresh()
  const {packed,missing} = withImages && !images.failed ? await images.pack() : {missing:0}
  // Later typing must not overwrite the version this file contains.
  editingSince = 0
  workspace.docs.forEach(packHistory)
  let library
  try { library = libraryEntries() } catch { /* Keep document backup available. */ }
  const {skills,failed} = loadSkills()
  const text = JSON.stringify({folio:1,app:appVersion,docs:workspace.docs,library,skills:failed ? undefined : skills,
    images:packed?.length ? packed : undefined})
  const lost = [!library ? 'templates or snippets' : failed && 'skills',missing && countOf(missing,'image'),
    withImages && images.failed && !store.limited && 'images'].filter(Boolean)
  const warning = lost.length ? 'Notes downloaded. Could not read '+alsoList(lost)+'.' : ''
  return {text,warning,held:packed ? heldImages(packed) : null}
}
function downloadBackup(content,encrypted,{warning,held}) {
  const day = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
  saveFile(content,encrypted ? 'application/octet-stream' : 'application/json',
    'Folio backup '+day+(encrypted ? '.folio' : '.json'))
  if (warning) return notify(warning)
  notify('Backup downloaded'+(damagedCount ? ' without '+countOf(damagedCount,'document')+' that could not be read' : ''))
  store.backedUp(held).then(() => {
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
  const picker = choices.querySelector('input[type=file]'), note = panel.querySelector('#backupNote')
  const use = panel.querySelector('#storageUse'), last = panel.querySelector('#backupTime')
  // The browser's own figures, so that a full or cleared store is no surprise.
  const include = panel.querySelector('.includeImages'), withImages = include.querySelector('input')
  function readout() {
    const at = store.lastBackup, since = list => at ? list.filter(when => when>at).length : 0
    last.textContent = backupLine({at,changed:since(workspace.docs.map(d => latest(d).at)),
      images:images.failed ? 0 : changedImages(images.all,store.backedImages,at),leftOut:store.backedImages===null},store.limited)
    include.hidden = !images.all.length
    include.querySelector('span').textContent = 'Include images ('+images.all.length+' · '+sizeText(images.all.reduce((sum,i) => sum+i.size,0))+')'
  }
  readout()
  // Another tab may have added some.
  images.refresh().then(() => { if (active()) readout() })
  const wanted = () => withImages.checked
  const leftOut = () => withImages.checked && images.failed ? ' Images could not be read and are not included.' :
    withImages.checked || !images.all.length ? '' : ' Images are not included.'
  const tooLarge = error => wanted() && images.all.length && error instanceof RangeError &&
    'This backup is too large with its images. Clear Include images and try again.'
  use.textContent = storageText({},store.limited)
  if (!store.limited) Promise.all([navigator.storage?.estimate?.(),navigator.storage?.persisted?.().catch(() => false)])
    .then(([estimate,persisted]) => { if (active()) use.textContent = storageText({usage:estimate?.usage,quota:estimate?.quota,persisted}) })
    .catch(() => { if (active()) use.textContent = storageText({}) })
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
    let added, backup
    try {
      backup = readBackup(text)
      added = mergeDocs(workspace.docs,backup.docs)
    }
    catch { return message('That file could not be read as a Folio backup. Nothing was changed.',true) }
    writing = true
    $('#close').disabled = true
    try {
      await store.restoreMissing(added)
      workspace.docs.unshift(...added)
      renderNav()
      renderBanner()
      // The notes are safe before the images are tried.
      const {images:found,damaged} = backup.images, pictures = {count:0,damaged}
      if (found.length) {
        message('Restoring images…')
        try {
          const result = await images.restore(found)
          pictures.count = result.count
          pictures.damaged += result.damaged
        } catch { pictures.failed = true }
      }
      restoreExtras(added,backup,pictures)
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
  plain.onclick = async () => {
    busy(true)
    message('Creating backup…')
    try {
      const made = await backupText(wanted())
      if (!active()) return
      downloadBackup(made.text,false,made)
      message('Unencrypted JSON download started. Check your downloads before closing Folio.'+leftOut())
    } catch (error) {
      if (active()) message(tooLarge(error) || 'Could not create the backup. Keep Folio open and try again.',true)
    } finally {
      busy(false)
      if (active()) plain.focus()
    }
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
        const made = await backupText(wanted())
        const file = await protect(made.text,password.value)
        if (!active()) return
        downloadBackup(file,true,made)
        reset()
        message('Encrypted download started. Keep the password separate from the file.'+leftOut())
        protectButton.focus()
      }
    } catch (error) {
      if (!active()) return
      if (restoring) password.value = ''
      message(restoring ? 'Could not unlock this backup. Check the password and file. Nothing was changed.' :
        tooLarge(error) || 'Could not encrypt the backup. Keep Folio open and try again.',true)
    } finally {
      busy(false)
      if (active() && !form.hidden) password.focus()
    }
  }
  reset()
  openDialog('Backup',panel,oldCopy(),element('small','Folio '+appVersion,'appVersion'))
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
      // Images are kept while the patient is in any other note, or could be in one that was not read.
      const pictures = damagedCount ? [] : await images.only(d)
      if (!confirm('Permanently delete this document, all its versions'+(pictures.length ?
        ', any recordings for it and '+countOf(pictures.length,'image') : ' and any recordings for it')+'? This cannot be undone.')) return
      const result = await store.remove(d)
      if (result === 'changed') return notify('This document changed in another tab. It was not deleted.')
      if (result === 'failed') return notify('The document could not be deleted')
      workspace.docs.splice(workspace.docs.indexOf(d),1)
      if (store.limited) save()
      dictation.forget(d.id)
      images.forget(pictures)
      row.remove()
      if (!$('#contents').childElementCount) dialog.close()
    },true))
    return row
  })
  openDialog('Trash',...items.length ? items : [element('p','Trash is empty')])
}
// A saved view is applied on request. Persist only built-in band IDs and the
// choice to show outstanding work, never headings, room positions or text.
const viewKey = 'folio.sections.1'
const viewBands = [...sectionOrder.map(String),'flags']
function readSectionView() {
  try {
    const view = JSON.parse(localStorage.getItem(viewKey))
    if (Array.isArray(view?.bands) && view.bands.every(id=>viewBands.includes(id)) && typeof view.pending==='boolean')
      return view
  } catch {}
  return {bands:['0','1','flags'],pending:true}
}
let sectionView = readSectionView()
function applySectionView({bands,pending}) {
  const keep = new Set(bands)
  const busy = new Set()
  if (pending) {
    const {doc,items} = progress()
    for (const part of statusSections(doc)) {
      if (part.node.attrs.carried || items.some(item=>item.from>=part.pos && item.from<part.to)) busy.add(part.pos)
    }
  }
  foldAll(editor,true,(band,pos)=>viewBands.includes(band) && !keep.has(band) && !busy.has(pos))
}
function chooseSections() {
  const form = element('form','','sectionView')
  const group = element('div','')
  function check(parent,label,checked) {
    const wrap = element('label',''), box = element('input','')
    box.type = 'checkbox'
    box.checked = checked
    wrap.append(box,label)
    parent.append(wrap)
    return box
  }
  const choices = viewBands.map(id=>check(group,bandName(id),sectionView.bands.includes(id)))
  form.append(element('p','Choose which sections to expand for every patient. Summaries and Dispo stay visible. Printing includes all sections.'),group)
  const pending = check(form,'Also expand sections with open items or pending review',sectionView.pending)
  form.append(element('button','Save and apply','primary'))
  form.onsubmit = e=>{
    e.preventDefault()
    sectionView = {bands:viewBands.filter((id,i)=>choices[i].checked),pending:pending.checked}
    dialog.close()
    applySectionView(sectionView)
    try { localStorage.setItem(viewKey,JSON.stringify(sectionView)) }
    catch { notify('Section choices changed for this session only') }
  }
  openDialog('Choose sections',form)
}
function sectionMenu(anchor) {
  menu(anchor,[
    option('Expand all',ChevronsUpDown,()=>foldAll(editor,false)),
    option('Collapse all',ChevronsDownUp,()=>foldAll(editor,true)),
    option('Expand my sections',BookOpen,()=>applySectionView(sectionView)),
    option('Show pending work',ListTodo,()=>applySectionView({bands:[],pending:true})),
    option('Choose sections',Settings2,chooseSections),
  ])
}
$('#exports').onclick = e=>menu(e.currentTarget,exportActions())
function exportActions() {
  const actions = [
    option('Print / Save as PDF',Printer,()=>window.print()),
    option('Download HTML',Download,download),
  ]
  if (rounds) actions.push(option('Condensed PDF',Newspaper,condensedPdf),
    option('Word, RTF, HTML or text',FileText,exportFormatted),option('Handoff sheet',ClipboardList,handoffSheet))
  return actions
}
function togglePin() {
  current.pinned = !current.pinned
  folded.delete(current.pinned ? 'Pinned' : current.folder)
  save()
  renderNav()
}
$('#more').onclick = e => {
  const actions = []
  if (rounds) actions.push(option('Handoff sheet',ClipboardList,handoffSheet))
  if (!comparing) actions.push(option('Show what changed',GitCompare,showChanges))
  if (rounds) actions.push(option('AI skills',Sparkles,()=>condenseWithAi()),
    option('Review locally',Pencil,()=>condenseWithAi(true)))
  if (rounds && !preview && !comparing) actions.push(option('Dictate',Mic,()=>dictation.record()))
  if (rounds && !preview && !comparing) actions.push(option('Tidy formatting',ListChecks,tidyFormatting))
  if (rounds) actions.push(option('Condensed PDF',Newspaper,condensedPdf))
  actions.push(option('Print / Save as PDF',Printer,() => window.print()), option('Download HTML',Download,download))
  if (rounds) actions.push(option('Export formatted text',FileText,exportFormatted))
  if (!preview && !comparing) actions.push(
    option(current.pinned?'Unpin document':'Pin document',current.pinned?PinOff:Pin,togglePin),
    option('Insert snippet',FilePlus2,() => previewSnippet({
      editor,current,docs:workspace.docs,libraryEntries,parseNote,openDialog,notify,commitReview,
      add(doc) {
        workspace.docs.unshift(doc)
        save(doc,{text:true})
        renderNav()
      },
    })),
    option(rounds ? 'Copy rounds for today' : 'Duplicate document',Copy,() => {
      if (rounds) return copyRounds()
      newDoc(current.folder,makeDoc(current.folder,nameOf(latest(current))+' copy',editor.getHTML()))
    }),
    option('Move to '+(current.folder==='NICU'?'Personal':'NICU'),FolderInput,() => {
      current.folder = current.folder==='NICU'?'Personal':'NICU'
      save()
      openDoc(current)
    }),
    option('Move to Trash',Trash2,moveToTrash),
  )
  actions.unshift(option('Commands',Command,commandPalette))
  if (!sidebar.offsetWidth) actions.unshift(option('Appearance',Settings2,appearance))
  menu(e.currentTarget,actions)
}

// Reusable content stays separate from document history. Clinical layouts contain section indexes only.
const libraryKey = 'folio.library.1'
function libraryEntries() {
  return readLibrary(JSON.parse(localStorage.getItem(libraryKey) ?? '[]'))
}
function writeLibrary(entries) {
  localStorage.setItem(libraryKey,JSON.stringify(readLibrary(entries)))
}
function insertSnippet(text) {
  if (preview || comparing) return
  dialog.close()
  if (narrow.matches) setSidebar(false)
  const {tr,schema} = editor.state
  const nodes = []
  for (const [i,line] of text.split('\n').entries()) {
    if (i) nodes.push(schema.nodes.hardBreak.create())
    if (line) nodes.push(schema.text(line))
  }
  commitReview(tr.replaceSelection(new Slice(Fragment.fromArray(nodes),0,0)).scrollIntoView())
  editor.view.focus()
}
// Resolve a repeated field once, at insertion time. Never write values back to the library.
function fillSnippet({text,name}) {
  const token = /\{\{([^{}\n]{1,60})\}\}/g
  const keys = new Set([...text.matchAll(token)].map(m=>m[1].trim()).filter(Boolean))
  if (!keys.size) return insertSnippet(text)
  const form = element('form','','libraryForm'), fields = new Map(), now = new Date()
  const automatic = new Map([['date',dateText(now)],['time',now.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})]])
  const sample = element('div','','snippetSample')
  function render() {
    sample.textContent = text.replace(token,(original,key)=>{
      const field = key.trim()
      return automatic.get(field) ?? (fields.get(field)?.value.trim() || original)
    })
  }
  form.append(element('p',name,'snippetName'))
  for (const key of keys) {
    if (automatic.has(key)) continue
    const label = element('label',key), input = element('input','')
    input.required = true
    input.maxLength = 300
    input.autocomplete = 'off'
    input.spellcheck = false
    input.pattern = '.*\\S.*'
    input.oninput = render
    fields.set(key,input)
    label.append(input)
    form.append(label)
  }
  render()
  form.append(sample,element('small','Check the text before inserting. Your answers are saved only in the note.'),
    element('button','Insert snippet','primary'))
  form.onsubmit = e=>{ e.preventDefault(); insertSnippet(sample.textContent) }
  openDialog('Fill in snippet',form,button('Insert as written',null,()=>insertSnippet(text)))
  form.querySelector('input,button').focus()
}
function useEntry(entry) {
  if (entry.kind==='snippet') return fillSnippet(entry)
  dialog.close()
  if (entry.kind==='rounds') {
    const doc = makeDoc('NICU',roundsName(),'<p></p>',true)
    doc.layout = entry.layout
    newDoc('NICU',doc)
    addPatient()
  } else {
    const html = entry.text.split('\n').filter(t=>t.trim()).map(t=>element('h2',t.trim()).outerHTML+'<p></p>').join('')
    newDoc('Personal',makeDoc('Personal',entry.name,html))
  }
}
const libraryTypes = [['writing','Writing'],['rounds','Rounds'],['snippet','Snippets'],['skill','Skills']]
const skillsView = setupSkills({button,openDialog,tabs:kind=>tabRow(libraryTypes,kind,key=>libraryView(key))})
function libraryView(kind='writing',slash=false) {
  if (kind==='skill') return skillsView(rounds && !comparing ? task=>{
    dialog.close()
    if (narrow.matches) setSidebar(false)
    condenseWithAi(false,task)
  } : null)
  let entries
  try { entries=libraryEntries() } catch {
    if (slash) insertSnippet('/')
    return notify('Could not read the library in this browser')
  }
  const tabs = tabRow(libraryTypes,kind,key=>libraryView(key))
  const list = element('div','','libraryList')
  const searchBox = element('input','')
  searchBox.type = 'search'
  searchBox.placeholder = searchBox.ariaLabel = kind==='snippet'?'Find a snippet':'Find a template'
  searchBox.oninput = ()=>{
    list.replaceChildren()
    const query = searchBox.value.trim().toLowerCase()
    for (const entry of entries) {
      if (entry.kind!==kind) continue
      const description = entry.text ?? entry.layout.map(i=>sections[i]).join(', ')
      if (![entry.name,description].some(t=>t.toLowerCase().includes(query))) continue
      const row = element('div','','libraryRow')
      const use = button(entry.name,kind==='snippet'?Plus:FilePlus2,()=>useEntry(entry))
      use.disabled = kind==='snippet' && (!!preview || !!comparing)
      use.append(element('small',description))
      row.append(use,
        button('Edit '+entry.name,Pencil,()=>entryForm(kind,entry),true),
        button('Duplicate '+entry.name,Copy,()=>entryForm(kind,entry,true),true),
        button('Delete '+entry.name,Trash2,()=>{
          if (!confirm('Delete this library entry? Existing notes stay unchanged.')) return
          try {
            const updated = libraryEntries()
            const index = updated.findIndex(e=>JSON.stringify(e)===JSON.stringify(entry))
            if (index>=0) updated.splice(index,1)
            writeLibrary(updated)
            libraryView(kind)
          } catch { notify('Could not update the library') }
        },true))
      list.append(row)
    }
    if (!list.childElementCount) list.append(element('p',query?'No matches.':'Create a '+(kind==='snippet'?'snippet':'template')+' to reuse it here.'))
  }
  searchBox.onkeydown = e=>{
    if (e.key==='Enter') { e.preventDefault(); list.querySelector('button')?.click() }
  }
  searchBox.oninput()
  const add = button(kind==='snippet'?'New snippet':'New template',Plus,()=>entryForm(kind))
  openDialog('Templates & snippets',tabs,searchBox,list,add)
  if (slash) $('#contents').append(button('Insert /',null,()=>insertSnippet('/')))
  searchBox.focus()
}
function sectionPicker(form,layout) {
  const list = element('div','','sectionOrder')
  function update() {
    for (const row of list.children) {
      row.querySelector('button:first-of-type').disabled = !row.previousElementSibling
      row.querySelector('button:last-of-type').disabled = !row.nextElementSibling
    }
  }
  for (const i of new Set([...layout,...sectionOrder])) {
    const row = element('div',''), label = element('label',''), box = element('input','')
    box.type = 'checkbox'
    box.checked = layout.includes(i)
    box.value = i
    label.append(box,sections[i])
    row.append(label)
    for (const up of [true,false]) {
      const move = button('Move '+sections[i]+(up?' up':' down'),up?ArrowUp:ArrowDown,()=>{
        if (up) row.previousElementSibling.before(row)
        else row.nextElementSibling.after(row)
        update()
        const next = move.disabled ? row.querySelector('button:enabled') : move
        next.focus()
      },true)
      move.type = 'button'
      row.append(move)
    }
    list.append(row)
  }
  update()
  form.append(list)
}
function entryForm(kind,source,duplicate=false) {
  const form = element('form','','libraryForm'), name = element('input','')
  name.ariaLabel = name.placeholder = 'Name'
  name.required = true
  name.maxLength = 80
  if (source) name.value = duplicate ? source.name.slice(0,73)+' (copy)' : source.name
  form.append(name)
  const text = element('textarea','')
  if (kind==='rounds') {
    form.append(element('p','Choose and order sections for blank patients. Summary, Dispo and Review flags are always included.'))
    sectionPicker(form,source?.layout ?? current.layout ?? sectionOrder)
  } else {
    text.ariaLabel = text.placeholder = kind==='snippet'?'Snippet text':'Section headings, one per line'
    text.maxLength = 8000
    text.rows = 6
    text.required = true
    text.value = source?.text ?? ''
    form.append(element('p',text.placeholder),text)
    if (kind==='snippet') {
      const actions = element('div','','snippetActions')
      for (const [label,key] of [['Add field','Field name'],['Date','date'],['Time','time']]) {
        const add = button(label,Plus,()=>{
          if (text.value.length+key.length+4>text.maxLength) return
          const at = text.selectionStart
          text.setRangeText('{{'+key+'}}',at,text.selectionEnd,'end')
          text.focus()
          if (label==='Add field') text.setSelectionRange(at+2,at+2+key.length)
        })
        add.type = 'button'
        actions.append(add)
      }
      form.append(actions,element('p','Use {{Topic}} to ask for a value when inserting. Repeat a field to reuse the answer. {{date}} and {{time}} use the local clock.'))
    }
  }
  const error = element('p','')
  error.role = 'alert'
  form.append(element('small','Use de-identified information only. Included in backups.'),error,
    element('button',kind==='snippet'?'Save snippet':'Save template','primary'))
  form.onsubmit = e=>{
    e.preventDefault()
    const entry = {kind,name:name.value.trim()}
    if (!entry.name) return name.focus()
    if (kind==='rounds') {
      entry.layout = Array.from(form.querySelectorAll(':checked'),b=>Number(b.value))
      if (!entry.layout.length) { error.textContent = 'Select a section.'; return }
    } else {
      if (!text.value.trim()) return text.focus()
      entry.text = text.value
    }
    try {
      const entries = libraryEntries()
      const editing = source && !duplicate
      const index = editing ? entries.findIndex(e=>JSON.stringify(e)===JSON.stringify(source)) : entries.length
      if (index<0) {
        error.textContent = 'This entry changed elsewhere. Reopen the library before editing.'
        return
      }
      if (entries.some((e,i)=>i!==index && e.kind===kind && e.name.toLowerCase()===entry.name.toLowerCase())) {
        error.textContent = 'Choose a different name.'
        return
      }
      entries[index] = entry
      writeLibrary(entries)
      libraryView(kind)
    } catch { error.textContent = 'Could not save in this browser. Check available storage.' }
  }
  const action = duplicate ? 'Duplicate' : source ? 'Edit' : 'New'
  openDialog(action+(kind==='snippet'?' snippet':' template'),form,button('Back to library',ArrowLeft,()=>libraryView(kind)))
  name.focus()
}
$('#library').onclick = ()=>libraryView(rounds?'rounds':'writing')
function commandPalette() {
  const input = element('input',''), list = element('div','','commands')
  input.type = 'search'
  input.placeholder = input.ariaLabel = 'Find a command or patient'
  const actions = [
    ['Appearance',appearance],['Focus mode',()=>$('#focusMode').click()],
    ['Search documents',()=>{ setSidebar(true); search.select() }],
    ['Templates & snippets',()=>libraryView()],['History',()=>$('#history').click()],
    ['Export',()=>$('#exports').click()],['Download HTML',download],['Print / Save as PDF',()=>window.print()],
  ]
  if (!preview && !comparing) actions.push(['Snippets',()=>libraryView('snippet')],
    [current.pinned?'Unpin document':'Pin document',togglePin],['Save version',checkpoint])
  if (rounds && !comparing) {
    actions.push(['Condense with AI',()=>condenseWithAi(false,'condense')],['AI skills',()=>condenseWithAi()],
      ...loadSkills().skills.map(({id,name})=>['Skill: '+name,()=>condenseWithAi(false,'skill:'+id)]),['Review locally',()=>condenseWithAi(true)],['Patient list',()=>$('#tag').click()],['Task center',()=>taskCenter()],
      ['Expand all',()=>foldAll(editor,false)],['Collapse all',()=>foldAll(editor,true)],
      ['Expand my sections',()=>applySectionView(sectionView)],['Choose sections',chooseSections],
      ['Show pending work',()=>applySectionView({bands:[],pending:true})],
      ['Handoff sheet',handoffSheet],['Condensed PDF',condensedPdf],['Export formatted text',exportFormatted])
    if (!preview) actions.push(['Start rounding',()=>startRound()],['Add patient',()=>addPatient()],['Dictate',()=>dictation.record()],['Tidy formatting',tidyFormatting])
    if (dictation.count) actions.push(['Recordings',()=>dictation.review()])
    if (!preview && progress().rows.length) actions.push(['Add task',()=>newTask()])
    for (const room of progress().rows) actions.push([room.name,()=>jump(room.pos)])
  }
  input.oninput = ()=>{
    list.replaceChildren()
    for (const [label,run] of actions.filter(([label])=>label.toLowerCase().includes(input.value.trim().toLowerCase()))) {
      list.append(button(label,ArrowRight,()=>{ dialog.close(); run() }))
    }
    if (!list.childElementCount) list.append(element('p','No matches.'))
  }
  input.onkeydown = e=>{
    if (e.key==='Enter') { e.preventDefault(); list.querySelector('button')?.click() }
    if (e.key==='ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus() }
  }
  input.oninput()
  openDialog('Commands',input,list)
  input.focus()
}
const appearance = setupAppearance({element,button,tabRow,openDialog,resizeTitle,resetIcon:RotateCcw})
$('#appearance').onclick = appearance
$('#focusMode').onclick = () => {
  const on = document.body.classList.toggle('focused')
  $('#focusMode').ariaPressed = String(on)
  if (on) {
    toggleComments(false)
    if (images.open) toggleImages(false)
    if (!versions.hidden && !preview) closeHistory()
    if (narrow.matches) setSidebar(false)
  }
  resizeTitle()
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
function formatMenu(anchor=format) {
  menu(anchor,[
    option('Paragraph',Pilcrow,() => run('setParagraph')),
    option('Heading 2',Heading2,() => run('setHeading',{level:2})),
    option('Heading 3',Heading3,() => run('setHeading',{level:3})),
    ...(rounds ? [option('Patient heading',ClipboardList,() => run('setHeading',{level:1,band:'patient'}))] : []),
  ])
}
const undo = tool('Undo',Undo2,() => run('undo'))
const redo = tool('Redo',Redo2,() => run('redo'))
divider()
const format = tool('Text style',null,()=>formatMenu())
format.append(element('span','Paragraph'),icon(ChevronDown))
format.className = 'format'
divider()
tool('Bold',Bold,() => run('toggleBold'),'bold')
tool('Italic',Italic,() => run('toggleItalic'),'italic')
tool('Underline',Underline,() => run('toggleUnderline'),'underline')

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
annotate.title = 'Add comment ('+(shortcut==='⌘' ? '⌘ + Option' : 'Ctrl + Alt')+' + M)'
divider()
tool('Bulleted list',List,() => run('toggleBulletList'),'bulletList')
tool('Numbered list',ListOrdered,() => run('toggleOrderedList'),'orderedList')
tool('Checklist',ListChecks,() => run('toggleTaskList'),'taskList')
function tableOptions(anchor) {
  if (!editor.isActive('table')) return run('insertTable',{rows:3,cols:3,withHeaderRow:true})
  menu(anchor,[
    option('Add row below',Rows2,() => run('addRowAfter')),
    option('Add column right',Columns2,() => run('addColumnAfter')),
    option('Delete row',Trash2,() => run('deleteRow')),
    option('Delete column',Trash2,() => run('deleteColumn')),
    option('Delete table',Trash2,() => run('deleteTable')),
  ])
}
tool('More formatting',Ellipsis,e=>{
  const anchor = e.currentTarget
  const extra = [...tools.querySelectorAll('.secondary')].filter(el=>!el.offsetWidth).map(el=>
    option(el.ariaLabel,null,()=>{
      if (el===format) return formatMenu(anchor)
      if (el===color || el.ariaLabel==='Highlight') return palette(anchor,el!==color)
      el.click()
    }))
  menu(anchor,[...extra,option('Strikethrough',Strikethrough,()=>run('toggleStrike')),
    option('Table',Table2,()=>tableOptions(anchor)),option('Snippets',BookOpen,()=>libraryView('snippet')),
    option('Commands',Command,commandPalette)])
})
divider()
tool('Clear formatting',RemoveFormatting,() => run('unsetAllMarks'))
for (const el of tools.querySelectorAll('button')) {
  if (!['Undo','Redo','Bold','Italic','Checklist','Add comment','More formatting'].includes(el.ariaLabel)) el.classList.add('secondary')
}
function refreshTools(ed) {
  for (const control of [annotate,assign]) control.classList.toggle('ready',!ed.state.selection.empty)
  for (const [el,mark] of commands) el.setAttribute('aria-pressed',ed.isActive(mark))
  const level = ed.getAttributes('heading').level
  const style = level === 1 ? 'Patient' : level ? 'Heading '+level : 'Paragraph'
  if (format.firstChild.textContent !== style || format.ariaLabel === 'Text style') {
    format.firstChild.textContent = style
    format.ariaLabel = 'Text style: '+style
  }
  color.style.setProperty('--ink',ed.getAttributes('textStyle').color || '#126452')
  undo.disabled = !ed.can().undo()
  redo.disabled = !ed.can().redo()
}
for (const el of [tools,popup]) el.onmousedown = event => {
  if (event.target.closest('button')) event.preventDefault()
}
document.addEventListener('keydown',event => {
  if (dialog.open) {
    // Notes save themselves. Keep the browser from offering to save the page instead.
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase()==='s') event.preventDefault()
    return
  }
  if (!editor || event.isComposing) return
  if (event.key==='Escape' && !popup.matches(':popover-open')) {
    if (!$('#findBar').hidden && !(narrow.matches && !sidebar.inert)) {
      event.preventDefault()
      return finder.hide(true)
    }
    if (document.body.classList.contains('focused')) $('#focusMode').click()
    else if (narrow.matches && document.body.classList.contains('with-sidebar')) setSidebar(false)
    else if (!$('#results').hidden) $('#results').hidden=true
    else if (comparing) leaveComparison()
    else if (!versions.hidden) closeHistory()
    else if (!comments.hidden) toggleComments(false)
    else if (images.open) toggleImages(false)
    else if (narrow.matches) setSidebar(false)
  }
  if (!event.metaKey && !event.ctrlKey) return
  if (!preview && event.altKey && event.code==='KeyM' && editor.isFocused) {
    event.preventDefault()
    return commentForm()
  }
  switch (event.key.toLowerCase()) {
    case 'p': if (event.shiftKey) { event.preventDefault(); commandPalette() } break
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
  else if (loaded.fresh && !store.limited) notices.push({restore:true,sample:true,text:'These are sample notes. Your notes stay in this browser. Use a backup to move them to another device.'})
  if (store.limited) notices.push({text:'Folio could not use this browser’s larger storage, so space is limited. Your notes are unchanged. Download backups often.'})
  const damaged = damagedCount = loaded.damaged.length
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
