import { EditorState, Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet, EditorView } from '@tiptap/pm/view'

function element(tag,text='',className='') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}
export const countOf = (n,word) => n+' '+word+(n===1 ? '' : 's')

// Place one section's changes on the newer note. Returns how many changes it holds.
function markSection(doc,row,{at,name,blocks},first,add) {
  const words = at?.words || []
  let next = 0, last, count = 0
  function take(text) {
    return text.split(/\s+/).filter(Boolean).map(word => {
      const found = words[next++]
      // A mark in the wrong place is worse than none.
      if (found?.text !== word) throw new Error('Comparison does not line up')
      if (found.from !== undefined) last = found
      return found
    })
  }
  function widget(pos,tag,text,className,id,side) {
    const el = element(tag,text.trim(),className)
    el.dataset.change = id
    // Spaces around the text stay outside the mark.
    const box = element('span','','changeMark')
    const [,lead,trail] = /^(\s*)[^]*?(\s*)$/.exec(text)
    box.append(lead,el,trail)
    add(Decoration.widget(pos,box,{side,marks:[],ignoreSelection:true}))
  }
  // Checkbox glyphs are hard to tell apart beside each other.
  const readable = text => text.replace('☑','Checked').replace('☐','Unchecked')
  function removeLines(text,id) {
    if (last) {
      const $pos = doc.resolve(last.from)
      let depth = $pos.depth
      for (let d=depth;d>0;d--) if ($pos.node(d).type.name==='table') depth = d
      return widget($pos.after(depth),'del',text,'removedLines',id,-1)
    }
    if (!at) {
      const box = element('div','','removedSection')
      box.dataset.change = id
      box.append(element('strong',name+' · Not in this note'),element('del',text))
      return add(Decoration.widget(row.to,box,{side:-1,marks:[],ignoreSelection:true}))
    }
    const node = doc.nodeAt(at.pos), after = at.pos+(node?.nodeSize || 0)
    if (at.band === 'heading') return widget(at.pos+1,'del',text+' ','',id,-2)
    if (at.band === 'dispo') return widget(after-1,'del',' '+text,'',id,-1)
    // The summary paragraph is styled by its place directly after the heading.
    if (at.band === 'patient' && after<at.to && doc.nodeAt(after)?.type.name==='paragraph') {
      return widget(after+1,'del',text+' ','',id,-1)
    }
    widget(at.band==='text' ? 0 : after,'del',text,'removedLines',id,-1)
  }
  let replacing = false
  for (const {lines,parts} of blocks) {
    if (lines) {
      lines.forEach(take)
      replacing = false
      continue
    }
    const whole = parts.length === 1
    // Old lines followed by the lines that replaced them are one change.
    if (!(whole && replacing && parts[0].type==='ins')) count++
    const id = first+count-1
    replacing = whole && parts[0].type==='del'
    parts.forEach(({type,text},i) => {
      if (type === 'same') return take(text)
      if (type === 'del') {
        if (whole) return removeLines(text,id)
        const following = words[next]
        if (following?.from !== undefined && (!last || !i || parts[i+1]?.type==='ins')) {
          widget(following.from,'del',readable(text)+' ','',id,-2)
        } else if (last) widget(last.to,'del',' '+readable(text),'',id,-2)
        else removeLines(text,id)
        return
      }
      let run
      const flush = () => {
        if (run) add(Decoration.inline(run.from,run.to,{nodeName:'ins','data-change':String(id)}))
        run = undefined
      }
      for (const word of take(text)) {
        if (word.from === undefined) flush()
        else if (word.from === word.to) {
          flush()
          if (!whole) widget(word.from,'ins',readable(word.text)+' ','',id,-1)
        } else if (run?.block === word.block) run.to = word.to
        else { flush(); run = {...word} }
      }
      flush()
    })
  }
  return count
}

function patientNote(row,count,onMatch) {
  const note = element('span','','compareNote')
  if (row.status !== 'unmatched') {
    note.textContent = (row.moved ? 'Moved from Bed '+row.moved+' · ' : '')+(count ? countOf(count,'change') : 'No text changes')
    return note
  }
  note.classList.add('unmatched')
  if (!row.candidates.length) {
    note.textContent = 'Not in earlier note'
    return note
  }
  for (const {index,bed,label,sameBed,sameLabel,entry} of row.candidates) {
    const line = element('span',sameBed && sameLabel ? 'Repeated in one of the notes'+(entry ? ' · Earlier entry '+entry : '') :
      sameBed ? (label ? 'Same room, different heading. Earlier note says “'+label+'”' : 'Same room, no heading in earlier note') :
      sameLabel ? 'Same heading in Bed '+bed+' in earlier note' : 'Possible match: Bed '+bed+' · '+label)
    const choose = element('button','Compare anyway')
    choose.type = 'button'
    choose.ariaLabel = 'Compare anyway with earlier Bed '+bed+' · '+label+(entry ? ', entry '+entry : '')
    choose.onclick = () => onMatch(row.index,index)
    line.append(' ',choose)
    note.append(line)
  }
  return note
}

// Decorations live only in this view. The note itself is never changed.
function decorate(doc,rows,onMatch) {
  const marks = [], add = mark => marks.push(mark)
  let total = 0
  for (const row of rows) {
    if (row.status === 'missing') continue
    const before = total
    for (const part of row.parts) total += markSection(doc,row,part,total,add)
    if (row.bed !== undefined) {
      add(Decoration.widget(row.pos+doc.nodeAt(row.pos).nodeSize-1,patientNote(row,total-before,onMatch),
        {side:1,marks:[],stopEvent:() => true,ignoreSelection:true}))
    }
    if (row.status === 'unmatched') continue
    const changed = new Set(row.parts.map(p => p.at))
    for (const section of row.sections) if (!changed.has(section)) {
      doc.nodesBetween(section.pos,section.to,(node,pos) => {
        const heading = row.bed!==undefined && pos===row.pos
        if (pos>=section.pos && pos<section.to && !heading) add(Decoration.node(pos,pos+node.nodeSize,{class:'unchanged'}))
        return false
      })
    }
  }
  return {set:DecorationSet.create(doc,marks),total}
}

function missingNotes(rows) {
  const box = element('section','','missingNotes')
  box.append(element('h2',(rows.some(r => r.possible) ? 'Not matched to this note (' : 'Not in this note (')+rows.length+')'))
  for (const row of rows) {
    const group = element('details')
    group.append(element('summary','Bed '+row.bed+' · '+(row.label || 'Untitled patient')+(row.possible ? ' · Possible match above' : '')))
    for (const {name,lines} of row.parts) if (lines.length) {
      group.append(element('h3',name),element('p',lines.join('\n')))
    }
    if (group.childElementCount === 1) group.append(element('p','No text'))
    box.append(group)
  }
  return box
}

// Draw a read-only copy of `doc`, with marks when `rows` is given.
export function showComparison(container,doc,rows,onMatch) {
  const {set,total} = rows ? decorate(doc,rows,onMatch) : {set:DecorationSet.empty,total:0}
  container.replaceChildren()
  const view = new EditorView(container,{
    state:EditorState.create({doc,plugins:[new Plugin({props:{decorations:() => set}})]}),
    editable:() => false,
    attributes:{class:'tiptap',role:'document','aria-label':'Compared note'},
    nodeViews:{taskItem(node) {
      const dom = element('li'), label = element('label'), box = element('input'), contentDOM = element('div')
      dom.dataset.checked = String(node.attrs.checked)
      box.type = 'checkbox'
      box.checked = node.attrs.checked
      box.disabled = true
      label.contentEditable = 'false'
      label.append(box)
      dom.append(label,contentDOM)
      return {dom,contentDOM}
    }},
  })
  const missing = rows?.filter(r => r.status==='missing') || []
  if (missing.length) container.append(missingNotes(missing))
  return {view,total}
}
