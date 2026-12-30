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
    if (node.attrs.seen) tr.setNodeAttribute(pos,'seen',null)
  }
  return tr
}
export const seenToday = at => !!at && new Date(at).toDateString() === new Date().toDateString()
const shortDate = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'})
export const carriedLabel = at => 'Carried from '+shortDate.format(at)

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
    rows.push({pos,to:doc.content.size,id:node.attrs.patientId,seen:node.attrs.seen,bed:room.bed,
      issue:room.issue || 'Untitled patient',sections:[]})
  })
  return rows
}
const rangeAt = (doc,pos) => roomRanges(doc).find(r => r.pos===pos)
function roundView(doc,pos) {
  const range = rangeAt(doc,pos), hidden = []
  doc.forEach((node,at) => {
    if (at<range.pos || at>=range.to) hidden.push(Decoration.node(at,at+node.nodeSize,{class:'offstage'}))
  })
  return {pos,decorations:DecorationSet.create(doc,hidden)}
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
      {types:['heading'],attributes:{seen:time('seen')}}]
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
          if (change) return change.pos===null ? null : roundView(tr.doc,change.pos)
          if (!value || !tr.docChanged) return value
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
          return roundView(tr.doc,pos)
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
        return !leavesRoom(tr,rangeAt(state.doc,pos))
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
}
export function unfoldAt(editor,pos) {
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
        if (!hidden.length) return true
        let touches = false
        tr.mapping.maps.forEach((map,i)=>{
          map.forEach((from,to)=>{
            const before = tr.mapping.slice(0,i).invert()
            const start = before.map(from), end = before.map(to)
            if (hidden.some(h=>start<h.to && end>h.from)) touches = true
          })
        })
        return !touches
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
