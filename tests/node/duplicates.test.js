import test from 'node:test'
import assert from 'node:assert/strict'
import { note, patient, section, bullet, task } from './helpers.js'
import { repeatedBlocks, repeatsIn, elsewhere, repeatMinimum } from '../../duplicates.js'

const shared = 'No acute events overnight. Family updated at bedside after the imaging report.'
const other = 'Awake and conversant. Speech clear. Follows commands in all four extremities.'
const both = () => [...patient('04','Postoperative monitoring','p4',[section('Neuro','1',shared),section('Resp','3',other)]),
  ...patient('07','Seizure monitoring','p7',[section('Neuro','1',shared),section('Resp','3','Own wording for the second note here.')])]
const count = document => repeatedBlocks(document).length

test('the same block under two patients is raised once, with every place it is in',() => {
  const document = note(both(), patient('09','Stroke observation','p9',[section('Neuro','1',shared)]))
  const groups = repeatedBlocks(document)
  assert.equal(groups.length,1)
  const [group] = groups
  assert.equal(group.text,shared)
  assert.deepEqual(group.blocks.map(b => b.bed),['04','07','09'])
  // Each block is the paragraph under its Neuro heading, in the document as it stands.
  for (const b of group.blocks) assert.equal(document.textBetween(b.from,b.to,' '),shared)
  // Section headings and distinct text are not repeats.
  assert.equal(count(note(patient('04','A','a',[section('Neuro','1',other)]),
    patient('07','B','b',[section('Resp','3','Own wording here for the second patient to compare.')]))),0)
  assert.equal(count(note(both())),1)
})

test('short lines, headings and blank sections are left out of the comparison',() => {
  assert.ok(repeatMinimum>=40)
  const short = 'Continue current plan.'
  assert.equal(count(note(patient('04','A','a',[section('Neuro','1',short),section('Resp','3','***')]),
    patient('07','B','b',[section('Neuro','1',short),section('Resp','3','***')]))),0)
  // A long heading shared by two patients is a section name, not a repeated note.
  const name = 'Neuro examination findings for the attending visit this morning'
  assert.equal(count(note(patient('04','A','a',[section(name,'1','')]),patient('07','B','b',[section(name,'1','')]))),0)
  // Whitespace and line breaks do not hide a repeat.
  const wrapped = 'No acute events overnight. Family updated at bedside after the\nimaging report.'
  assert.equal(count(note(patient('04','A','a',[section('Neuro','1',shared)]),patient('07','B','b',[section('Neuro','1',wrapped)]))),1)
})

test('repeated text inside one note is not a cross-patient mistake',() => {
  const own = 'Plan to wean the ventilator today if the morning gas and the drainage stay the same.'
  assert.equal(count(note(patient('04','A','a',[section('Neuro','1',own),section('Resp','3',own)]))),0)
  assert.equal(count(note(patient('04','A','a',[section('Neuro','1',own),section('Resp','3',own)]),patient('07','B','b',[section('Neuro','1','')]))),0)
  // One patient's note pasted in again under a second heading repeats every block.
  const twice = note(patient('04','A','a',[section('Neuro','1',shared),section('Resp','3',other)]),
    patient('04','A again','a2',[section('Neuro','1',shared),section('Resp','3',other)]))
  assert.deepEqual(repeatedBlocks(twice).map(g => g.text),[shared,other])
})

test('items of lists and tasks are compared one by one',() => {
  const item = 'Follow up on the culture results before the family meeting at eleven.'
  const document = note(patient('04','A','a',[bullet('Short item'),bullet(item)]),
    patient('07','B','b',[bullet(item),bullet('Another short one')]))
  const groups = repeatedBlocks(document)
  assert.equal(groups.length,1)
  assert.equal(groups[0].text,item)
  assert.deepEqual(groups[0].blocks.map(b => b.bed),['04','07'])
  // A checked task is the same text as an unchecked one.
  assert.equal(count(note(patient('04','A','a',[task(item,false)]),patient('07','B','b',[task(item,true)]))),1)
})

test('repeatsIn and elsewhere give each patient its groups and where else they are',() => {
  const second = 'Awaiting the magnetic resonance imaging later today, with sedation planned and consent signed.'
  const document = note(patient('04','A','a',[section('Neuro','1',shared),section('Resp','3',second)]),
    patient('07','B','b',[section('Neuro','1',shared)]),patient('09','C','c',[section('Resp','3',second)]))
  const groups = repeatedBlocks(document)
  assert.equal(groups.length,2)
  const positions = []
  document.forEach((node,pos) => { if (node.attrs.band==='patient') positions.push(pos) })
  const view = pos => repeatsIn(groups,pos).map(g => [g.text,elsewhere(g,pos).map(b => b.bed)])
  assert.deepEqual(view(positions[0]),[[shared,['07']],[second,['09']]])
  assert.deepEqual(view(positions[1]),[[shared,['04']]])
  assert.deepEqual(view(positions[2]),[[second,['04']]])
  assert.deepEqual(repeatsIn(groups,-1),[])
})
