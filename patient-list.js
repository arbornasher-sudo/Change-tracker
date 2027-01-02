import { BedDouble, ChevronDown, ChevronRight, CircleCheck, ClipboardCheck, ListTodo, Search, Trash2 } from 'lucide'
import { seenToday } from './rounding.js'
import { countOf } from './compare-view.js'

// Keep the document title at the top of a note. Further down, show the
// patient at the visible caret, or at the top of the viewport while reading.
// onSelect() follows a change. While held() is true, for example with the focus in the images
// panel, only scrolling changes the patient.
export function trackPatient({scroll,control,view,open,onSelect,held}) {
  let rows = [], active, frame, scrolled = false, pointed = false
  // Rows are made again after each edit. This is the same heading among the new ones.
  const sameRow = () => active && (rows.includes(active) ? active :
    rows.find(row => row.pos===active.pos && row.bed===active.bed && row.issue===active.issue))
  const title = control.querySelector('span')
  function select(row) {
    if (active===row && (!row?.link || row.link.hasAttribute('aria-current'))) return
    active?.link?.removeAttribute('aria-current')
    active = row
    active?.link?.setAttribute('aria-current','location')
    control.hidden = !row
    title.textContent = row ? 'Bed '+row.bed+' · '+row.issue : ''
    control.title = row ? title.textContent+' · Open patient list' : ''
    onSelect()
  }
  function update() {
    frame = null
    if (!rows.length) return select(null)
    const editor = view(), box = scroll.getBoundingClientRect(), same = !scrolled && (held() || (pointed && !editor.hasFocus())) && sameRow()
    scrolled = pointed = false
    if (same) {
      pointed = !held()
      return select(same)
    }
    if (editor.hasFocus()) {
      const pos = editor.state.selection.head
      const caret = editor.coordsAtPos(pos)
      if (caret.bottom>box.top && caret.top<box.bottom) {
        return select(rows.find(row => pos>row.pos && pos<row.to))
      }
    }
    // Binary search bounds layout reads on long lists. Rows here are in
    // physical order even when someone edits a bed code without sorting.
    let low = 0, high = rows.length
    while (low<high) {
      const mid = (low+high)>>1
      if (editor.nodeDOM(rows[mid].pos).getBoundingClientRect().top <= box.top+24) low = mid+1
      else high = mid
    }
    select(rows[low-1])
  }
  function schedule() {
    if (!frame && rows.length) frame = requestAnimationFrame(update)
  }
  control.onclick = () => {
    // Ignore a click between replacing the document and the next paint.
    if (active && rows.includes(active)) open(active.pos)
  }
  scroll.addEventListener('scroll',() => { scrolled = true; schedule() },{passive:true})
  const observer = new ResizeObserver(schedule)
  observer.observe(scroll)
  return {
    schedule,
    get active() { return sameRow() },
    // An earlier version has no caret, so a click names the patient until the note is scrolled.
    point(pos) {
      pointed = true
      select(rows.find(row => pos>=row.pos && pos<row.to))
    },
    reset(notes) {
      rows = notes
      if (rows.length) schedule()
      else select(null)
    },
  }
}

export function patientList({rows,focus,passages,taskCenter,excerpt,jump,reveal,remove,attestBox,consultButton,element,button,icon,seenLabel}) {
  const panel = element('div','','patientPanel')
  const search = element('label','','patientSearch'), input = element('input','')
  input.type = 'search'
  input.placeholder = input.ariaLabel = 'Find a room or patient'
  search.append(icon(Search),input)
  const filters = element('div','','patientFilters')
  filters.role = 'group'
  filters.ariaLabel = 'Filter patients'
  const table = element('table',''), head = table.createTHead().insertRow()
  head.append(element('th','Bed'),element('th','Patient / primary issue'),element('th','Attested'))
  if (remove) head.append(element('th',''))
  const list = table.createTBody(), repeated = new Set(), beds = new Set()
  for (const row of rows) {
    const key = row.bed.toLowerCase()
    if (beds.has(key)) repeated.add(key)
    beds.add(key)
  }
  const entries = rows.map(row => {
    const {bed,issue,pos,id,sections,items,waiting,seen} = row
    const tr = list.insertRow(), code = tr.insertCell(), detail = tr.insertCell()
    const duplicate = repeated.has(bed.toLowerCase())
    code.textContent = bed
    if (duplicate) code.append(element('small','Repeated bed','duplicate'))
    if (pos===focus) tr.setAttribute('aria-current','location')
    const name = button(issue,ChevronRight,() => jump(pos))
    name.className = 'patientJump'
    name.onkeydown = event => {
      if (event.key!=='ArrowDown' && event.key!=='ArrowUp') return
      event.preventDefault()
      const at = visible.findIndex(entry => entry.name===name)
      if (!at && event.key==='ArrowUp') input.focus()
      else visible[at+(event.key==='ArrowDown' ? 1 : -1)]?.name.focus()
    }
    detail.append(name)
    const status = element('div','','patientStats')
    const label = element('small','')
    function updateSeen() {
      const seenNow = seenToday(seen)
      label.classList.toggle('seenNote',seenNow)
      label.textContent = seenNow ? seenLabel(seen) : 'Unseen'
      if (seenNow) label.prepend(icon(CircleCheck))
    }
    updateSeen()
    status.append(label)
    detail.append(status)
    if (sections.length) {
      const group = element('div','','sectionLinks')
      group.append(...sections.map(section => button(section.name,null,() => jump(section.pos))))
      function show(on) {
        group.hidden = !on
        toggle.ariaExpanded = String(on)
        toggle.ariaLabel = (on?'Hide ':'Show ')+'sections for bed '+bed
      }
      const toggle = button(countOf(sections.length,'section'),ChevronDown,() => show(group.hidden))
      toggle.className = 'sectionLinksToggle'
      toggle.setAttribute('aria-description',issue+' · '+toggle.textContent)
      show(pos===focus)
      status.append(toggle)
      detail.append(group)
    }
    status.append(consultButton(row,() => updateConsults(name)))
    for (const [list,title,mode,symbol] of [[items,'open','open',ListTodo],[waiting,'to review','review',ClipboardCheck]]) {
      const count = button(list.length+' '+title,symbol,() => taskCenter(mode,pos))
      count.disabled = !list.length
      count.ariaLabel = 'Bed '+bed+' · '+count.textContent
      count.setAttribute('aria-description',issue)
      count.className = mode==='open' ? 'patientTasksToggle' : 'patientReviewToggle'
      status.append(count)
    }
    for (const range of passages.filter(link => link.ref===id)) {
      const passage = button(excerpt(range),BedDouble,() => reveal(range))
      passage.className = 'linkedPassage'
      passage.title = 'Go to linked text'
      detail.append(passage)
    }
    tr.insertCell().append(attestBox(row))
    if (remove) {
      const trash = button('Remove bed '+bed,Trash2,() => remove(row),true)
      trash.title += ' · '+issue
      trash.setAttribute('aria-description',issue)
      tr.insertCell().append(trash)
    }
    return {row,tr,name,duplicate,updateSeen,text:(bed+' '+issue).toLowerCase()}
  })
  const region = element('div','','patientRows')
  const empty = element('div','','noPatients')
  const clear = button('Clear filters',null,() => { input.value = ''; choose(all); input.focus() })
  empty.append(element('p',rows.length?'No matching patients':'No patients yet'),clear)
  clear.hidden = !rows.length
  region.append(table,empty)
  const result = element('span','','patientResult')
  result.role = 'status'
  const progress = element('p','','progressLabel')
  function updateProgress() {
    progress.textContent = rows.filter(row => seenToday(row.seen)).length+' of '+rows.length+' seen today'
  }
  updateProgress()
  panel.append(progress,search,filters,result,region)
  const all = () => true
  const unseen = ({row}) => !seenToday(row.seen)
  const consults = ({row}) => row.consult
  const choices = [['All',all],['Unseen',unseen],['Consults',consults],
    ['Open items',({row}) => row.items.length],['To review',({row}) => row.waiting.length],
    ['Repeated beds',entry => entry.duplicate]]
  let selected, visible
  function choose(test) {
    selected = test
    visible = []
    const term = input.value.trim().toLowerCase().replace(/^bed\s+/,'')
    for (const entry of entries) {
      entry.tr.hidden = !test(entry) || !entry.text.includes(term)
      if (!entry.tr.hidden) visible.push(entry)
    }
    for (const [test,control] of buttons) control.ariaPressed = String(selected===test)
    result.textContent = countOf(visible.length,'patient')+' shown'
    table.hidden = !visible.length
    empty.hidden = !!visible.length
    region.scrollTop = 0
  }
  const buttons = new Map()
  function recount(test) {
    const control = buttons.get(test), count = entries.filter(test).length
    control.querySelector('b').textContent = count
    control.title = countOf(count,'patient')
    control.disabled = !count
    if (test===consults) control.hidden = !count
    return count
  }
  // Under the filter, a patient who is no longer a consult leaves the list, and focus moves to what is left.
  function updateConsults(name) {
    const count = recount(consults)
    if (selected!==consults) return
    choose(count ? consults : all)
    if (count && !visible.some(entry => entry.name===name)) buttons.get(consults).focus()
  }
  for (const [label,test] of choices) {
    const count = entries.filter(test).length
    if (!count && label==='Repeated beds') continue
    const control = button(label,null,() => choose(test))
    control.ariaLabel = label
    control.append(element('b',''))
    buttons.set(test,control)
    recount(test)
    filters.append(control)
  }
  search.hidden = filters.hidden = !entries.length
  input.oninput = () => choose(selected)
  input.onkeydown = event => {
    if (event.isComposing || !visible.length) return
    if (event.key==='Enter' && visible.length===1) {
      event.preventDefault()
      visible[0].name.click()
    } else if (event.key==='ArrowDown') {
      event.preventDefault()
      visible[0].name.focus()
    }
  }
  choose(all)
  function newDay() {
    for (const entry of entries) entry.updateSeen()
    updateProgress()
    const count = recount(unseen)
    if (selected===unseen) choose(count ? unseen : all)
  }
  return {panel,newDay,show() {
    const current = entries.find(entry => entry.row.pos===focus)
    if (current) current.tr.scrollIntoView({block:'nearest'})
    else if (entries.length && !matchMedia('(pointer: coarse)').matches) input.focus()
  }}
}
