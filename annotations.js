import { Mark } from '@tiptap/core'
import { Fragment, Slice } from '@tiptap/pm/model'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

// Keep annotations in the same undo steps and saved versions as their text.
const anchor = {inclusive:false,clearable:false,keepOnSplit:false,priority:110}
export const Comment = Mark.create({
  ...anchor, name:'comment',
  addAttributes() {
    return {id:{default:null},message:{default:''},created:{default:null},resolved:{default:false}}
  },
  parseHTML() {
    return [{tag:'span[data-comment]',getAttrs:el => {
      const {comment,message,created,resolved} = el.dataset
      if (!comment || !message || !Number.isFinite(Date.parse(created))) return false
      return {id:comment,message,created,resolved:resolved==='true'}
    }}]
  },
  renderHTML({mark}) {
    const {id,message,created,resolved} = mark.attrs
    return ['span',{'data-comment':id,'data-message':message,'data-created':created,'data-resolved':String(resolved)},0]
  },
})
export const RoomLink = Mark.create({
  ...anchor, name:'roomLink',
  addAttributes() { return {ref:{default:null}} },
  parseHTML() { return [{tag:'span[data-room-link]',getAttrs:el => ({ref:el.dataset.roomLink})}] },
  renderHTML({mark}) { return ['span',{'data-room-link':mark.attrs.ref},0] },
})

// Rich copy and paste carry the visible note only. Patient IDs and review status belong to one document.
export function withoutAnnotations(slice) {
  function clean(node) {
    const {patientId,carried,seen,attested,consult} = node.attrs
    if (patientId || carried || seen || attested || consult) {
      node = node.type.create({...node.attrs,patientId:null,carried:null,seen:null,attested:null,consult:false},node.content,node.marks)
    }
    if (node.isInline) return node.mark(node.marks.filter(m => !['comment','roomLink'].includes(m.type.name)))
    return node.copy(Fragment.fromArray(node.children.map(clean)))
  }
  return new Slice(Fragment.fromArray(slice.content.content.map(clean)),slice.openStart,slice.openEnd)
}

export function annotations(doc) {
  const {comment,roomLink} = doc.type.schema.marks
  const comments = new Map(), links = []
  doc.descendants((node,from) => {
    if (!node.isInline) return
    const to = from+node.nodeSize
    const mark = comment.isInSet(node.marks)
    if (mark) {
      const id = mark.attrs.id
      if (!comments.has(id)) comments.set(id,{...mark.attrs,from,ranges:[]})
      const item = comments.get(id)
      item.to = to
      item.ranges.push({from,to})
    }
    const ref = roomLink.isInSet(node.marks)?.attrs.ref
    if (!ref) return
    const last = links.at(-1)
    if (last?.ref===ref && last.to===from) last.to = to
    else links.push({ref,from,to})
  })
  return {comments:[...comments.values()],links}
}

export function roomBadges(doc,rows,links,onClick) {
  const badges = links.map(link => {
    const patient = rows.find(p => p.id===link.ref)
    return Decoration.widget(link.to,() => {
      const badge = document.createElement('button')
      badge.type = 'button'
      badge.className = 'roomBadge'
      badge.textContent = patient ? 'Bed '+patient.bed : 'Reassign'
      badge.title = patient ? 'Linked to '+patient.issue+' · Change room' : 'Original room removed · Change room'
      badge.onmousedown = event => event.preventDefault()
      badge.onclick = () => onClick(link)
      return badge
    },{side:-1,marks:[],stopEvent:() => true})
  })
  return DecorationSet.create(doc,badges)
}
