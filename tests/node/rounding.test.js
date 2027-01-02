import test from 'node:test'
import assert from 'node:assert/strict'
import { schema, note, patient, section, line, dispo } from './helpers.js'
import { headingRoom } from '../../rounds-paste.js'
import { withoutAnnotations } from '../../annotations.js'
import { statusSections, carriedSections, carryForward, seenToday, carriedLabel, roomRanges,
  daysCarried, staleAfter, staleSections, lostIds } from '../../rounding.js'

const day = 86400000
const today = new Date(2026,11,31,9).getTime()
const yesterday = today-day, lastWeek = today-7*day
const list = () => note(
  line('Rounds list'),
  patient('04','Postoperative monitoring','p4',[section('Interval history','0','No acute events overnight.'),
    section('Neuro','1','',{carried:lastWeek}),section('Resp','3','Comfortable on room air.',{carried:yesterday})]),
  patient('07','Seizure monitoring','p7',[section('Neuro','1','Awake and conversant.'),dispo('Neuro ICU')]),
)
// Each section by the bed of the heading that owns it, as the Task center lists them.
const named = (rows,document) => {
  const beds = new Map()
  document.forEach((node,pos) => { if (node.attrs.band==='patient') beds.set(pos,headingRoom(node).bed) })
  return rows.map(s => beds.get(s.bed)+' '+s.name)
}

test('statusSections lists every summary, section heading and dispo line with the text it owns',() => {
  const document = list()
  const rows = statusSections(document)
  assert.deepEqual(named(rows,document),['04 Summary','04 Interval history','04 Neuro','04 Resp','07 Summary','07 Neuro','07 Dispo'])
  // A section owns the text up to the next heading of its kind. A dispo line is itself the text.
  const [summary,history,neuro,resp,second,theirNeuro,line] = rows
  assert.equal(summary.from,summary.pos+summary.node.nodeSize)
  assert.equal(summary.to,history.pos)
  assert.equal(history.from,history.pos+history.node.nodeSize)
  assert.equal(resp.to,second.pos)
  assert.equal(line.from,line.pos)
  assert.equal(line.to,document.content.size)
  // The paragraph before the first patient has no band and is owned by nothing.
  assert.equal(rows[0].pos,document.child(0).nodeSize)
})

test('carryForward marks sections with text, keeps an older date and starts the day unseen',() => {
  const document = list()
  // Seen and attested as Mark seen and a tick leave them.
  const heading = document.child(1)
  const marked = document.copy(document.content.replaceChild(1,
    heading.type.create({...heading.attrs,seen:yesterday,attested:'Bed 04 Postoperative monitoring'},heading.content)))
  const at04 = statusSections(marked).find(s => s.band==='patient').pos
  const marks = [], at = today
  const tr = {doc:marked,setNodeAttribute(pos,name,value) { marks.push([pos,name,value]); return this }}
  assert.equal(carryForward(tr,at),tr)
  const carried = marks.filter(m => m[1]==='carried')
  assert.deepEqual(named(statusSections(marked).filter(s => carried.some(m => m[0]===s.pos)),marked),
    ['04 Interval history','07 Neuro','07 Dispo'])
  assert.ok(carried.every(m => m[2]===at))
  // An empty section gets no date, and text already waiting keeps the date it had.
  assert.deepEqual(named(statusSections(marked).filter(s => !carried.some(m => m[0]===s.pos)),marked),
    ['04 Summary','04 Neuro','04 Resp','07 Summary'])
  assert.deepEqual(named(statusSections(marked).filter(s => s.node.attrs.carried),marked),['04 Neuro','04 Resp'])
  // The day's marks are cleared, on headings only.
  assert.deepEqual(marks.filter(m => m[1]!=='carried'),[[at04,'seen',null],[at04,'attested',null]])
})

test('roomRanges keeps repeated beds apart and counts a tick only for the heading it was made on',() => {
  const document = note(patient('1200','East','a',[section('Neuro','1','East note')]),patient('1200','West','b',[section('Neuro','1','West note')]),
    patient('04','Stroke observation','c',[]))
  const rows = roomRanges(document)
  assert.deepEqual(rows.map(r => [r.bed,r.issue,r.label]),[['1200','East','1200 East'],['1200','West','1200 West'],['04','Stroke observation','04 Stroke observation']])
  assert.notEqual(rows[0].pos,rows[1].pos)
  assert.deepEqual(rows[0].sections.map(s => [s.name,s.band]),[['Neuro','1']])
  assert.equal(rows[0].to,rows[1].pos)
  assert.equal(rows[2].to,document.content.size)
  // A tick is for the label it was made on, so a changed heading loses it.
  const [first] = roomRanges(note(patient('04','Stroke','c',[])))
  assert.equal(first.attested,false)
  // An untitled patient is named, not dropped.
  assert.deepEqual(roomRanges(note(patient('—','','u',[]))).map(r => [r.bed,r.issue]),[['—','Untitled patient']])
})

test('seen and carried labels follow the local calendar day',() => {
  // seenToday reads the clock itself, so its dates come from the clock too.
  const midnight = new Date().setHours(0,0,0,0)
  assert.equal(seenToday(midnight),true)
  assert.equal(seenToday(midnight+86399999),true)
  assert.equal(seenToday(midnight-1),false)
  assert.equal(seenToday(midnight+86400000),false)
  assert.equal(seenToday(null),false)
  assert.equal(seenToday(0),false)
  assert.match(carriedLabel(lastWeek),/^Carried from Dec 24$/)
})

test('a section carried for three whole days or more is listed as waiting too long',() => {
  assert.equal(staleAfter,3)
  assert.equal(daysCarried(today,today),0)
  assert.equal(daysCarried(yesterday,today),1)
  assert.equal(daysCarried(new Date(2026,11,31,0,0).getTime(),new Date(2026,11,31,23,0).getTime()),0)
  assert.equal(daysCarried(new Date(2026,11,28,23,50).getTime(),new Date(2026,11,31,0,5).getTime()),3)
  assert.equal(daysCarried(lastWeek,today),7)
  assert.equal(carriedSections(list()).length,2)
  // Yesterday's text is not stale yet. Last week's is, and in two days so is yesterday's.
  assert.deepEqual(named(staleSections(list(),today),list()),['04 Neuro'])
  assert.deepEqual(named(staleSections(list(),today+2*day),list()).sort(),['04 Neuro','04 Resp'])
  assert.deepEqual(staleSections(note(patient('04','X','p4',[section('Neuro','1','Text')])),today),[])
})

// The first patient of a list, marked as a consult as the button leaves it.
const consulted = () => {
  const document = list(), heading = document.child(1)
  return document.copy(document.content.replaceChild(1,heading.type.create({...heading.attrs,consult:true},heading.content)))
}
test('roomRanges reports consults',() => {
  assert.deepEqual(roomRanges(consulted()).map(r => r.consult),[true,false])
})
test('carryForward keeps the consult mark',() => {
  const marks = [], marked = consulted()
  assert.equal(marked.child(1).attrs.consult,true)
  const tr = {doc:marked,setNodeAttribute(pos,name,value) { marks.push([pos,name,value]); return this }}
  carryForward(tr,today)
  assert.ok(marks.length && marks.every(m => m[1]!=='consult'))
})
test('withoutAnnotations removes the consult mark',() => {
  const document = note(patient('04','Example',null,[]))
  const heading = document.child(0)
  const marked = document.copy(document.content.replaceChild(0,heading.type.create({...heading.attrs,consult:true},heading.content)))
  assert.equal(marked.child(0).attrs.consult,true)
  assert.equal(withoutAnnotations(marked.slice(0,marked.content.size)).content.child(0).attrs.consult,false)
})

test('lostIds finds the headings that undo left without their ID, and never guesses',() => {
  const at = (document,n) => roomRanges(document)[n].pos
  const old = note(patient('04','Early','a'),patient('09','Nine','b'),patient('12','Twelve',null))
  const back = note(patient('09','Nine',null),patient('12','Twelve',null))
  assert.deepEqual(lostIds(old,back),[{pos:at(back,0),id:'b'}])
  // The same problem in another bed can be another patient.
  assert.deepEqual(lostIds(old,note(patient('07','Nine',null),patient('12','Twelve',null))),[])
  // Nothing was lost, or the patient is gone.
  assert.deepEqual(lostIds(old,old),[])
  assert.deepEqual(lostIds(old,note(patient('12','Twelve',null))),[])
  // The same bed and name twice is never told apart.
  assert.deepEqual(lostIds(note(patient('09','Nine','a'),patient('09','Nine',null)),note(patient('09','Nine',null),patient('09','Nine',null))),[])
  // An ID that is still in the note is not given out again.
  assert.deepEqual(lostIds(old,note(patient('09','Nine',null),patient('20','Other','b'))),[])
})
