import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { isHistoryTransaction } from '@tiptap/pm/history'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { headingRoom } from './rounds-paste.js'
import { bandName, dispoText } from './compare.js'

// Text ranges owned by each patient summary, section heading or dispo line.
export function statusSections(doc) {
  const rows = []
  let bed
  doc.forEach((node,pos) => {
    const room = headingRoom(node), band = room ? 'patient' : node.attrs.band
    if (room) bed = pos
    if (!band) return
    if (rows.length) rows.at(-1).to = pos
    // Changing a heading or room number does not count as reviewing the text below it.
    rows.push({pos,node,band,bed,name:bandName(band),from:band==='dispo' ? pos : pos+node.nodeSize,to:doc.content.size})
  })
  return rows
}
export const carriedSections = doc => statusSections(doc).filter(s => s.node.attrs.carried)

// Mark every section that has text. Text already waiting for review keeps its older date.
export function carryForward(tr,at) {
  for (const {pos,node,band,from,to} of statusSections(tr.doc)) {
    const text = band==='dispo' ? dispoText(node.textContent) || tr.doc.textBetween(pos+node.nodeSize,to).trim() :
      tr.doc.textBetween(from,to).trim()
    if (!node.attrs.carried && text) tr.setNodeAttribute(pos,'carried',at)
    for (const daily of ['seen','attested']) if (node.attrs[daily]) tr.setNodeAttribute(pos,daily,null)
  }
  return tr
}
export const seenToday = at => !!at && new Date(at).toDateString() === new Date().toDateString()
const shortDate = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'})
export const carriedLabel = at => 'Carried from '+shortDate.format(at)
// Whole local days a carried date is behind. Sections this old are listed together in the Task center.
export const staleAfter = 3
export const daysCarried = (at,now=Date.now()) => Math.round((new Date(now).setHours(0,0,0,0)-new Date(at).setHours(0,0,0,0))/86400000)
export const staleSections = (doc,now=Date.now()) => carriedSections(doc).filter(s => daysCarried(s.node.attrs.carried,now)>=staleAfter)

const time = name => ({
  default:null,keepOnSplit:false,
  parseHTML:el => {
    const value = el.dataset[name], at = Number(value)
    return /^\d{1,16}$/.test(value || '') && at && at <= 8.64e15 ? at : null
  },
  renderHTML:attrs => attrs[name] ? {['data-'+name]:String(attrs[name])} : {},
})

const roundKey = new PluginKey('round')
export const roundPosition = state => roundKey.getState(state)?.pos ?? null
export const setRound = (tr,pos) => tr.setMeta(roundKey,{pos})
// True when a transaction changes any of these ranges in the document it started from.
function touches(tr,ranges) {
  let hit = false
  tr.mapping.maps.forEach((map,i) => {
    map.forEach((from,to) => {
      const before = tr.mapping.slice(0,i).invert()
      const start = before.map(from), end = before.map(to)
      if (ranges.some(r => start<r.to && end>r.from)) hit = true
    })
  })
  return hit
}

// Every patient in document order, with the range of their note and its sections.
export function roomRanges(doc) {
  const rows = []
  doc.forEach((node,pos) => {
    const room = headingRoom(node), {band} = node.attrs
    if (!room) {
      if (band) rows.at(-1)?.sections.push({name:band==='dispo' ? 'Dispo' : node.textContent,pos,band})
      return
    }
    if (rows.length) rows.at(-1).to = pos
    const issue = room.issue || 'Untitled patient', label = room.bed+' '+issue
    // A tick counts only for the heading it was made on, so it cannot pass to another patient.
    rows.push({pos,to:doc.content.size,id:node.attrs.patientId,seen:node.attrs.seen,bed:room.bed,
      issue,label,attested:node.attrs.attested===label,consult:!!node.attrs.consult,sections:[]})
  })
  return rows
}
// Undo can put back a heading from before it had its lasting ID. Returns where each lost ID belongs.
// Only the same bed and name will do. Anything else could be another patient.
export function lostIds(old,doc) {
  const before = roomRanges(old), after = roomRanges(doc), kept = new Set(after.map(r => r.id))
  const only = (rows,label) => rows.filter(r => r.label===label).length===1
  return after.flatMap(({pos,id,label}) => {
    const was = !id && only(after,label) && only(before,label) && before.find(r => r.label===label).id
    return was && !kept.has(was) ? [{pos,id:was}] : []
  })
}
const rangeAt = (doc,pos) => roomRanges(doc).find(r => r.pos===pos)
// Clinical sections of one patient that hold only blank lines. A heading with a comment or room link stays.
function blankSections(doc,pos) {
  const range = rangeAt(doc,pos), rows = []
  let written = false
  for (const {pos:from,to,node,bed,band,name} of statusSections(doc)) {
    if (bed!==range.pos || band==='patient' || band==='dispo') continue
    let blank = !node.attrs.carried
    node.descendants(child => { if (child.marks.some(m => ['comment','roomLink'].includes(m.type.name))) blank = false })
    doc.nodesBetween(from+node.nodeSize,to,(child,at) => {
      if (at>=from+node.nodeSize && (child.type.name!=='paragraph' || child.childCount)) blank = false
      return false
    })
    if (blank) rows.push({from,to,name:node.textContent.trim() || name})
    else written = true
  }
  // A patient without any notes keeps every section open to write in.
  return written ? rows : []
}
function roundView(doc,pos,blank) {
  const range = rangeAt(doc,pos), marks = []
  doc.forEach((node,at) => {
    if (at<range.pos || at>=range.to) marks.push(Decoration.node(at,at+node.nodeSize,{class:'offstage'}))
    else if (blank.some(b => at>=b.from && at<b.to)) marks.push(Decoration.node(at,at+node.nodeSize,{class:'blankSection'}))
  })
  if (blank.length) {
    const dispo = statusSections(doc).find(s => s.bed===range.pos && s.band==='dispo')
    marks.push(Decoration.widget(dispo?.pos ?? range.to,view => blankLine(view,blank.map(b => b.name)),
      {side:-1,marks:[],key:'blank'+JSON.stringify(blank.map(b => b.name)),stopEvent:() => true}))
  }
  return {pos,blank,decorations:DecorationSet.create(doc,marks)}
}
// One line stands in for the blank sections. Choosing a name opens that section to write in.
function blankLine(view,names) {
  const line = document.createElement('div')
  line.className = 'blankLine'
  line.contentEditable = 'false'
  line.role = 'group'
  line.ariaLabel = 'Sections with nothing written'
  const label = document.createElement('span')
  label.textContent = 'Nothing written:'
  line.append(label)
  const add = (text,title,click) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.textContent = text
    el.title = title
    el.onmousedown = event => event.preventDefault()
    el.onclick = click
    line.append(el)
  }
  names.forEach((name,i) => add(name,'Write in this section',() => {
    const {from} = roundKey.getState(view.state).blank[i], {doc,tr} = view.state
    const below = from+doc.nodeAt(from).nodeSize, next = doc.nodeAt(below)
    // The caret goes to the blank line, or to the heading if there is no line under it.
    const at = next?.type.name==='paragraph' && !next.attrs.band ? below+1 : below-1
    view.dispatch(tr.setMeta(roundKey,{open:[from]}).setSelection(TextSelection.create(doc,at)).scrollIntoView())
    view.focus()
  }))
  if (names.length>1) add('Show all','Show every blank section',() => openBlank(view))
  return line
}
// Bring back blank sections: the one at a position, or all of them.
function openBlank(view,pos) {
  const rows = roundKey.getState(view.state)?.blank.filter(b => pos===undefined || (pos>=b.from && pos<b.to))
  if (rows?.length) view.dispatch(view.state.tr.setMeta(roundKey,{open:rows.map(b => b.from)}))
}
// True when a step reaches outside the visible patient, such as a join at its edge.
function leavesRoom(tr,{pos,to}) {
  let from = pos, leaves = false
  for (const map of tr.mapping.maps) {
    map.forEach((start,end) => { if (start<from || end>to || end<=from) leaves = true })
    from = map.map(from,-1)
    to = map.map(to,1)
  }
  return leaves
}

export const RoomStatus = Extension.create({
  name:'roomStatus',
  addOptions() { return {readOnly:() => false,review:() => {}} },
  addGlobalAttributes() {
    return [{types:['heading','paragraph'],attributes:{carried:time('carried')}},
      {types:['heading'],attributes:{seen:time('seen'),attested:{
        default:null,keepOnSplit:false,
        parseHTML:el => el.dataset.attested || null,
        renderHTML:attrs => attrs.attested ? {'data-attested':attrs.attested} : {},
      },
      // A patient seen as a consultant. Unlike the day's marks, it stays until it is changed.
      consult:{
        default:false,keepOnSplit:false,
        parseHTML:el => el.dataset.consult==='true',
        renderHTML:attrs => attrs.consult ? {'data-consult':'true'} : {},
      }}}]
  },
  addProseMirrorPlugins() {
    const {readOnly,review} = this.options
    function carriedView(doc) {
      const marks = []
      for (const {pos,node,band,from,to,name} of carriedSections(doc)) {
        const label = carriedLabel(node.attrs.carried)
        doc.nodesBetween(from,to,(child,at) => {
          if (at>=from) marks.push(Decoration.node(at,at+child.nodeSize,{class:'carriedText'}))
          return false
        })
        marks.push(Decoration.widget(pos+node.nodeSize-1,(view,getPos) => {
          const badge = document.createElement(readOnly() ? 'span' : 'button')
          badge.className = 'carriedBadge'
          badge.textContent = label
          if (readOnly()) return badge
          badge.type = 'button'
          badge.title = 'Not changed since. Click to mark reviewed.'
          badge.ariaLabel = 'Mark '+name+' reviewed'
          badge.onmousedown = event => event.preventDefault()
          badge.onclick = () => review([view.state.doc.resolve(getPos()).before(1)])
          return badge
        },{side:1,marks:[],key:band+label,stopEvent:() => true}))
      }
      return DecorationSet.create(doc,marks)
    }
    return [new Plugin({
      state:{init:(_,state) => carriedView(state.doc),
        apply:(tr,previous) => tr.docChanged ? carriedView(tr.doc) : previous},
      props:{decorations(state) { return this.getState(state) }},
      // Editing a section's text counts as reviewing it. Undo brings both back together.
      // Condensing changes the wording only, so it does not.
      appendTransaction(changes,old,state) {
        const ranges = []
        changes.forEach((change,i) => {
          if (!change.docChanged || change.getMeta('organizeRooms') || change.getMeta('condensed') || isHistoryTransaction(change)) return
          change.mapping.maps.forEach((map,j) => map.forEach((a,b,start,end) => {
            for (let k=i;k<changes.length;k++) {
              const rest = changes[k].mapping.slice(k===i ? j+1 : 0)
              start = rest.map(start,-1)
              end = rest.map(end,1)
            }
            ranges.push([start,end])
          }))
        })
        if (!ranges.length) return
        const {tr} = state
        for (const {pos,from,to} of carriedSections(state.doc)) {
          if (ranges.some(([a,b]) => a<to && b>from)) tr.setNodeAttribute(pos,'carried',null)
        }
        return tr.docChanged ? tr : null
      },
    }),new Plugin({
      key:roundKey,
      state:{
        init:() => null,
        apply(tr,value,old,state) {
          const change = tr.getMeta(roundKey)
          if (change && 'pos' in change) {
            if (change.pos===null) return null
            // Going back to the patient on screen keeps the sections already opened.
            return roundView(tr.doc,change.pos,change.pos===value?.pos ? value.blank : blankSections(tr.doc,change.pos))
          }
          if (!value) return value
          const {from:start,to:end} = state.selection
          const kept = rows => rows.filter(b => !change?.open.includes(b.from) && !(start<b.to && end>b.from))
          if (!tr.docChanged) {
            const blank = kept(value.blank)
            return blank.length===value.blank.length ? value : roundView(tr.doc,value.pos,blank)
          }
          const rows = roomRanges(tr.doc), selected = state.selection.head
          if (!rows.length) return null
          let pos
          if (tr.getMeta('organizeRooms')) {
            // Sorting moves whole notes, so the heading node itself is unchanged.
            const heading = old.doc.nodeAt(value.pos)
            tr.doc.forEach((node,at) => { if (node===heading) pos = at })
          } else if (isHistoryTransaction(tr)) {
            pos = rows.find(r => selected>r.pos && selected<r.to)?.pos
          }
          pos ??= tr.mapping.map(value.pos,tr.getMeta('sortRooms') ? 1 : -1)
          if (!rows.some(r => r.pos===pos)) pos = (rows.find(r => pos<r.to) || rows.at(-1)).pos
          // Another patient, or a sorted list, starts over. Otherwise sections only ever come back:
          // one that is emptied while someone works in it must not disappear.
          const now = blankSections(tr.doc,pos), same = !tr.getMeta('organizeRooms') && pos===tr.mapping.map(value.pos,-1)
          const still = same && new Set(value.blank.map(b => tr.mapping.mapResult(b.from)).filter(r => !r.deleted).map(r => r.pos))
          return roundView(tr.doc,pos,kept(same ? now.filter(b => still.has(b.from)) : now))
        },
      },
      props:{
        decorations(state) { return this.getState(state)?.decorations },
        handleKeyDown(view,event) {
          const pos = roundPosition(view.state)
          if (pos===null || event.key.toLowerCase()!=='a' || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)) return false
          const {doc,tr} = view.state, range = rangeAt(doc,pos)
          view.dispatch(tr.setSelection(TextSelection.between(doc.resolve(range.pos+1),doc.resolve(range.to-1))))
          return true
        },
      },
      // Typing, deleting or pasting must not reach a patient who is not on screen.
      filterTransaction(tr,state) {
        const pos = roundPosition(state)
        if (pos===null || !tr.docChanged || isHistoryTransaction(tr) || tr.getMeta('appendedTransaction') ||
          ['organizeRooms','sortRooms','patientTemplate','wholeRooms'].some(key => tr.getMeta(key))) return true
        // Neither may a join or deletion change a blank section that is out of sight.
        const {blank} = roundKey.getState(state)
        return !leavesRoom(tr,rangeAt(state.doc,pos)) && (!!tr.getMeta('condensed') || !touches(tr,blank))
      },
    })]
  },
})

// Section folds belong to the view. Only top-level clinical H2s own foldable blocks.
const folds = new PluginKey('sectionFolds')
function foldState(doc,closed) {
  const marks = [], hidden = []
  let owner = null
  doc.forEach((node,pos)=>{
    if (headingRoom(node) || node.attrs.band) owner = null
    if (node.type.name==='heading' && node.attrs.level===2 && node.attrs.band) {
      const folded = closed.has(pos)
      if (folded) owner = pos
      marks.push(Decoration.widget(pos+node.nodeSize-1,(view,getPos)=>{
        const toggle = document.createElement('button')
        toggle.className = 'foldToggle'
        toggle.type = 'button'
        toggle.ariaLabel = (folded?'Expand ':'Collapse ')+node.textContent
        toggle.ariaExpanded = String(!folded)
        toggle.onmousedown = event=>event.preventDefault()
        toggle.onclick = ()=>{
          const current = view.state.doc.resolve(getPos()).before(1)
          const next = new Set(folds.getState(view.state).closed)
          if (next.has(current)) next.delete(current)
          else next.add(current)
          view.dispatch(view.state.tr.setMeta(folds,next))
        }
        return toggle
      },{side:2,marks:[],key:'fold'+folded+node.textContent,stopEvent:()=>true}))
    } else if (owner!==null) {
      hidden.push({from:pos,to:pos+node.nodeSize,owner})
      marks.push(Decoration.node(pos,pos+node.nodeSize,{class:'foldedBlock'}))
    }
  })
  return {closed,hidden,marks:DecorationSet.create(doc,marks)}
}
export function foldAll(editor,collapse,include=()=>true) {
  const closed = new Set()
  if (collapse) editor.state.doc.forEach((node,pos)=>{
    if (node.type.name==='heading' && node.attrs.level===2 && node.attrs.band && include(node.attrs.band,pos)) closed.add(pos)
  })
  editor.view.dispatch(editor.state.tr.setMeta(folds,closed))
  if (!collapse) openBlank(editor.view)
}
export function unfoldAt(editor,pos) {
  openBlank(editor.view,pos)
  const {closed,hidden} = folds.getState(editor.state)
  const row = hidden.find(h=>h.from<=pos && pos<h.to)
  if (!row) return
  const next = new Set(closed)
  next.delete(row.owner)
  editor.view.dispatch(editor.state.tr.setMeta(folds,next))
}
export const SectionFolds = Extension.create({
  name:'sectionFolds',
  addProseMirrorPlugins() {
    return [new Plugin({
      key:folds,
      state:{
        init:(_,state)=>foldState(state.doc,new Set()),
        apply(tr,last,old) {
          const closed = tr.getMeta(folds)
          if (closed) return foldState(tr.doc,closed)
          if (tr.docChanged) {
            const kept = new Set()
            // Several blank patients can share the same immutable section nodes.
            // Recheck each mapped position and expand on ambiguous whole-list moves.
            if (!tr.getMeta('organizeRooms')) for (const pos of last.closed) {
              const mapped = tr.mapping.mapResult(pos)
              if (!mapped.deleted && tr.doc.nodeAt(mapped.pos)===old.doc.nodeAt(pos)) kept.add(mapped.pos)
            }
            return foldState(tr.doc,kept)
          }
          if (tr.selectionSet && last.hidden.some(h=>tr.selection.from<h.to && tr.selection.to>h.from))
            return foldState(tr.doc,new Set())
          return last
        },
      },
      props:{decorations:state=>folds.getState(state).marks},
      // Block joins at a folded boundary. Selecting across a fold reveals the blocks first.
      filterTransaction(tr,state) {
        if (!tr.docChanged || isHistoryTransaction(tr) || tr.getMeta('appendedTransaction') ||
          ['organizeRooms','sortRooms','patientTemplate','wholeRooms','condensed'].some(k=>tr.getMeta(k))) return true
        const {hidden} = folds.getState(state)
        return !hidden.length || !touches(tr,hidden)
      },
      appendTransaction(changes,old,state) {
        if (!changes.some(t=>t.getMeta(folds))) return
        const {hidden} = folds.getState(state)
        const block = hidden.find(h=>state.selection.from<h.to && state.selection.to>h.from)
        if (!block) return
        return state.tr.setSelection(TextSelection.create(state.doc,block.owner+1))
      },
    })]
  },
})
