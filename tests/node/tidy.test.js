import test from 'node:test'
import assert from 'node:assert/strict'
import { schema, line, task, bullet } from './helpers.js'
import { tidyBlocks, listItem } from '../../tidy.js'

const text = node => node.textBetween(0,node.content.size,'','\n')
const para = value => schema.node('paragraph',null,value ? [schema.text(value)] : [])
const run = (...values) => tidyBlocks(schema,values.map(para))
const shape = node => [node.type.name,text(node)]
const plain = value => assert.deepEqual(run(value).map(shape),[['paragraph',value]])
const typed = /^(?:[-*•]\s+)?(?:\[[ xX]?\]|☐|☑)\s+/

test('typed bullets, checkboxes and problem lines become real formatting',() => {
  for (const value of ['• point','* point','▪ point','◦ point','‣ point']) {
    const [made] = run(value)
    assert.deepEqual([made.type.name,made.firstChild.type.name,text(made)],['bulletList','listItem','point'],value)
  }
  for (const [value,checked] of [['[ ] to do',false],['[x] done',true],['- [X] done',true],['* [ ] to do',false],['☐ to do',false],['☑ done',true]]) {
    const [made] = run(value)
    assert.deepEqual([made.type.name,made.firstChild.attrs.checked,text(made)],['taskList',checked,value.replace(typed,'')],value)
  }
  for (const value of ['# Problem','## Heading-like line',' ### Spaced problem']) {
    const [problem] = run(value)
    assert.equal(problem.type.name,'paragraph',value)
    assert.equal(text(problem),value,'a problem line keeps every word and its marker')
    assert.ok(problem.content.content.every(child => child.isText && child.marks.some(m => m.type.name==='bold')),value)
  }
})

test('a dash stays text, since "- fever" can mean "no fever"',() => {
  for (const value of ['- fever','- no fever','-5 mL','-- comment','- ','-','- •']) plain(value)
  // A marker needs a space after it, and text to follow.
  for (const value of ['*','* ','•','[ ]','[ ]x','#','# ','','','Words * in * the * middle','Temp 38.1 • afebrile']) plain(value)
})

test('neighbors made here join into one list; a note already holding a list is never joined',() => {
  const made = tidyBlocks(schema,[para('• one'),para('* two'),para('• three')])
  assert.equal(made.length,1)
  assert.equal(made[0].type.name,'bulletList')
  assert.deepEqual(made[0].children.map(text),['one','two','three'])
  // A dash between them keeps the lists apart.
  assert.deepEqual(tidyBlocks(schema,[para('• one'),para('- two'),para('• three')]).map(shape),
    [['bulletList','one'],['paragraph','- two'],['bulletList','three']])
  // A bullet list and a task list stay separate.
  assert.deepEqual(tidyBlocks(schema,[para('• one'),para('[ ] two')]).map(n => n.type.name),['bulletList','taskList'])
  const kept = bullet('kept')
  assert.equal(tidyBlocks(schema,[kept])[0],kept)
  // A made list before a list already in the note is not joined onto it.
  assert.equal(tidyBlocks(schema,[para('• made'),kept]).length,2)
})

test('section headings and multi-line paragraphs are left to the editor',() => {
  const heading = schema.node('heading',{level:2,band:'1'},[schema.text('• Neuro')])
  const banded = schema.node('paragraph',{band:'dispo'},[schema.text('DISPO • text')])
  const both = tidyBlocks(schema,[heading,banded])
  assert.equal(both[0],heading)
  assert.equal(both[1],banded)
  const hard = schema.node('paragraph',null,[schema.text('- first'),schema.nodes.hardBreak.create(),schema.text('• second')])
  assert.equal(tidyBlocks(schema,[hard])[0],hard)
})

test('made lists join only in sequence',() => {
  const one = listItem(schema,para('one'),{type:'orderedList',start:1})
  const two = listItem(schema,para('two'),{type:'orderedList',start:2})
  const five = listItem(schema,para('five'),{type:'orderedList',start:5})
  assert.deepEqual(tidyBlocks(schema,[one,two])[0].children.map(text),['one','two'])
  assert.equal(tidyBlocks(schema,[one,five]).length,2)
  const todo = listItem(schema,para('to do'),{type:'taskList'}), done = listItem(schema,para('done'),{type:'taskList',checked:true})
  const joined = tidyBlocks(schema,[todo,done])
  assert.equal(joined.length,1)
  assert.deepEqual(joined[0].children.map(n => n.attrs.checked),[false,true])
  // A task list made here does not join one that was already in the note.
  const kept = task('kept',true)
  assert.equal(tidyBlocks(schema,[todo,kept]).length,2)
})
