import { roomRanges } from './rounding.js'

// The same text under two patients. It is often a paste into the wrong note, so it is raised
// and never changed. Headings, short lines and blank sections are left out of the comparison.
export const repeatMinimum = 40
const opens = ['bulletList','orderedList','taskList','listItem','taskItem','blockquote']
const key = node => node.textContent.replace(/\s+/g,'')

// Each group holds identical blocks and the patients whose notes hold them.
export function repeatedBlocks(doc) {
  const found = new Map()
  function visit(node,at,room) {
    if (node.type.name==='heading') return
    if (opens.includes(node.type.name)) {
      let child = at+1
      for (const inner of node.children) { visit(inner,child,room); child += inner.nodeSize }
      return
    }
    const text = key(node)
    if (text.length<repeatMinimum) return
    if (!found.has(text)) found.set(text,{text:node.textContent.trim(),blocks:[]})
    found.get(text).blocks.push({from:at,to:at+node.nodeSize,pos:room.pos,bed:room.bed})
  }
  for (const room of roomRanges(doc)) {
    const from = room.pos+doc.nodeAt(room.pos).nodeSize
    doc.nodesBetween(from,room.to,(node,at) => { visit(node,at,room); return false })
  }
  // Repeated text inside one note is not a cross-patient mistake.
  return [...found.values()].filter(group => new Set(group.blocks.map(b => b.pos)).size>1)
}
// The groups with a block in one patient's note, and where else each is.
export const repeatsIn = (groups,pos) => groups.filter(group => group.blocks.some(b => b.pos===pos))
export const elsewhere = (group,pos) => group.blocks.filter(b => b.pos!==pos)
