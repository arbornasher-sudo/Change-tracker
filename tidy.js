import { Fragment } from '@tiptap/pm/model'

// Typed formatting that has one clear meaning. A dash is left alone: "- fever" can mean "no fever".
const task = /^(?:[-*•]\s+)?(?:\[([ xX]?)\]|(☐)|(☑))\s+(?=\S)/
const bullet = /^[•▪◦‣*]\s+(?=\S)/
const problem = /^\s*#{1,3}\s+\S/
const wrappers = {bulletList:'listItem',orderedList:'listItem',taskList:'taskItem'}

// Lists made here, one item each. Lists already in a note are never joined.
const made = new WeakSet()
export function listItem(schema,block,{type,checked=false,start=1}) {
  const {nodes} = schema, item = nodes[wrappers[type]].create(type==='taskList' ? {checked} : null,block)
  const list = nodes[type].create(type==='orderedList' ? {start} : null,item)
  made.add(list)
  return list
}
function tidyBlock(schema,node) {
  if (node.type.name!=='paragraph' || node.attrs.band) return node
  const text = node.textBetween(0,node.content.size,'','\n')
  if (text.includes('\n')) return node
  const body = from => node.copy(node.content.cut(from))
  let found
  if ((found = task.exec(text))) return listItem(schema,body(found[0].length),{type:'taskList',checked:/x/i.test(found[1] || '') || !!found[3]})
  if ((found = bullet.exec(text))) return listItem(schema,body(found[0].length),{type:'bulletList'})
  if (!problem.test(text)) return node
  const bold = schema.marks.bold.create(), content = Fragment.fromArray(node.children.map(child => child.mark(bold.addToSet(child.marks))))
  return content.eq(node.content) ? node : node.copy(content)
}
// Neighboring items become one list. Unchanged blocks are the same nodes as before, so a caller can tell what to replace.
export function tidyBlocks(schema,blocks) {
  const done = []
  for (const block of blocks) {
    const node = tidyBlock(schema,block), last = done.at(-1)
    const joins = made.has(node) && last && made.has(last) && last.type===node.type &&
      (node.type.name!=='orderedList' || node.attrs.start===last.attrs.start+last.childCount)
    if (!joins) {
      done.push(node)
      continue
    }
    const list = last.copy(last.content.append(node.content))
    made.add(list)
    done[done.length-1] = list
  }
  return done
}
