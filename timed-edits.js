import { Mark } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { ReplaceStep } from '@tiptap/pm/transform'
import { isHistoryTransaction } from '@tiptap/pm/history'

function formatAddedText(tr, from, to, style) {
  const {textStyle, bold, italic} = tr.doc.type.schema.marks
  tr.addMark(from, to, textStyle.create({color:style.color}))
  for (const type of [bold, italic]) {
    if (style[type.name]) tr.addMark(from, to, type.create())
    else tr.removeMark(from, to, type)
  }
}

export function styleSince(editor, style) {
  const {doc, tr, schema} = editor.state
  doc.descendants((node, pos) => {
    if (!node.isText) return
    const stamp = schema.marks.added.isInSet(node.marks)
    if (stamp && stamp.attrs.at >= style.since) formatAddedText(tr, pos, pos+node.nodeSize, style)
  })
  if (tr.docChanged) editor.view.dispatch(tr)
}

// Keep insertion times independent of presentation, including when formatting is cleared.
export const Added = Mark.create({
  name:'added', inclusive:false, clearable:false, keepOnSplit:false, priority:99,
  addAttributes() {
    return {at:{
      default:null,
      parseHTML:el => Date.parse(el.dateTime),
      renderHTML:attrs => ({datetime:new Date(attrs.at).toISOString()}),
    }}
  },
  parseHTML() {
    return [{tag:'time[datetime]', getAttrs:el => Number.isFinite(Date.parse(el.dateTime)) ? {} : false}]
  },
  renderHTML({HTMLAttributes}) { return ['time',HTMLAttributes,0] },
  addProseMirrorPlugins() {
    const type = this.type
    const getStyle = this.options.getStyle
    return [new Plugin({
      appendTransaction(transactions, oldState, state) {
        const tr = state.tr
        transactions.forEach((change, index) => {
          if (!change.docChanged || change.getMeta('organizeRooms') || isHistoryTransaction(change)) return
          const style = getStyle()
          const active = style && change.time >= style.since
          // Adjacent characters within a second share one time element.
          const at = Math.max(Math.floor(change.time/1000)*1000, active ? style.since : 0)
          const stamp = type.create({at})
          change.steps.forEach((step,i) => {
            if (!(step instanceof ReplaceStep) || !step.slice.size) return
            // Only mark inserted ranges, mapped through any subsequent steps in this edit.
            let from = step.from, to = from + step.slice.size
            for (let j=index; j<transactions.length; j++) {
              const map = transactions[j].mapping.slice(j===index ? i+1 : 0)
              from = map.map(from,1)
              to = map.map(to,-1)
            }
            if (from >= to) return
            state.doc.nodesBetween(from,to,(node,pos,parent) => {
              if (!node.isText) return
              const start = Math.max(from,pos), end = Math.min(to,pos+node.nodeSize)
              if (change.getMeta('patientTemplate') && parent.attrs.level !== 1) return
              tr.addMark(start,end,stamp)
              if (active) formatAddedText(tr,start,end,style)
            })
          })
        })
        return tr.docChanged ? tr : null
      },
    })]
  },
})

export const addedLabel = iso => 'Added ' + new Date(iso).toLocaleString(undefined,
  {dateStyle:'medium',timeStyle:'medium'})

export function setupTimeHints(container) {
  const hint = document.createElement('div')
  hint.id = 'addedHint'
  hint.role = 'tooltip'
  document.body.append(hint)
  function hide() { hint.hidden = true }
  function show(event) {
    const time = event.target.closest('time[datetime]')
    if (!time) return hide()
    hint.textContent = addedLabel(time.dateTime)
    hint.hidden = false
    hint.style.left = Math.max(8,Math.min(event.clientX-18,innerWidth-hint.offsetWidth-8))+'px'
    hint.style.top = (event.clientY > 70 ? event.clientY-hint.offsetHeight-16 : event.clientY+24)+'px'
  }
  hide()
  container.addEventListener('pointerover',show)
  container.addEventListener('pointerout',e => { if (e.pointerType !== 'touch') hide() })
  container.addEventListener('pointerup',show)
  container.addEventListener('pointerleave',e => { if (e.pointerType !== 'touch') hide() })
  document.addEventListener('pointerdown',hide)
  document.addEventListener('keydown',hide)
  document.addEventListener('scroll',hide,true)
  window.addEventListener('blur',hide)
}
