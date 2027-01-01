import test from 'node:test'
import assert from 'node:assert/strict'
import { note, patient, section } from './helpers.js'
import { outline, compareNotes, bandName, dispoText, suggestMatches } from '../../compare.js'

const earlier = () => note(patient('04','Postoperative monitoring','p4',[section('Neuro','1','No acute events overnight.')]),
  patient('07','Seizure monitoring','p7',[section('Neuro','1','Awake and conversant.')]))
const later = () => note(patient('04','Postoperative monitoring','p4',[section('Neuro','1','No acute events. One seizure overnight.')]),
  patient('09','Stroke observation','p9',[section('Neuro','1','Alert.')]))
const twin = (id,text) => note(patient('04','Example',id,[section('Neuro','1',text)]),patient('04','Example',id+'2',[section('Neuro','1',text)]))

test('outline splits a note into patients and their sections, with the text before the first patient',() => {
  const groups = outline(earlier())
  assert.deepEqual(groups.map(g => [g.bed,g.label,g.id]),[[undefined,'',undefined],['04','Postoperative monitoring','p4'],['07','Seizure monitoring','p7']])
  assert.equal(groups[0].parts[0].name,'Text')
  assert.deepEqual(groups[1].parts.map(p => [p.key,p.band,p.name]),[['patient:1','patient','Summary'],['1:1','1','Neuro']])
  assert.equal(groups[2].parts[1].name,'Neuro')
  assert.equal(groups[1].to,groups[2].pos)
  assert.deepEqual([bandName('patient'),bandName('0'),bandName('dispo'),bandName('flags'),bandName('other')],['Summary','Interval history','Dispo','Review flags','Section'])
})

test('notes pair on room and heading together, and on an ID only with the same heading',() => {
  const rows = compareNotes(earlier(),later())
  // Bed and name alike pair at once, even when the text changed.
  const [four,seven,nine] = ['04','07','09'].map(bed => rows.find(r => r.bed===bed))
  assert.equal(four.status,'changed')
  assert.equal(nine.status,'unmatched')
  assert.deepEqual(nine.candidates,[])
  // A patient missing from the newer note is listed, never removed.
  assert.equal(seven.status,'missing')
  assert.equal(seven.possible,false)
  assert.deepEqual(rows.filter(r => r.status==='missing').map(r => r.bed),['07'])
  // The same text compares as the same.
  assert.deepEqual(compareNotes(earlier(),earlier()).filter(r => r.bed).map(r => [r.bed,r.status]),[['04','same'],['07','same']])
  // A retyped heading with the same ID is the reader's choice.
  const retyped = note(patient('04','Postoperative monitoring renamed','p4',[section('Neuro','1','No acute events overnight.')]))
  const [asked] = compareNotes(earlier(),retyped).filter(r => r.bed==='04' && r.status==='unmatched')
  assert.deepEqual(asked.candidates.map(c => [c.bed,c.sameBed,c.sameLabel,c.entry]),[['04',true,false,0]])
  // Once the reader confirms the pair, the retyped heading itself shows as a change.
  const [confirmed] = compareNotes(earlier(),retyped,new Map([[1,1]])).filter(r => r.bed==='04')
  assert.equal(confirmed.status,'changed')
  assert.deepEqual(compareNotes(earlier(),retyped,new Map([[1,1]])).filter(r => r.status==='missing').map(r => r.bed),['07'])
  // A room number alone never pairs two notes.
  const other = note(patient('04','Different person','p9',[section('Neuro','1','Text.')]))
  const [alone] = compareNotes(earlier(),other).filter(r => r.bed==='04')
  assert.equal(alone.status,'unmatched')
  assert.deepEqual(alone.candidates.map(c => [c.bed,c.sameBed,c.sameLabel]),[['04',true,false]])
  // Repeated beds and names must be confirmed one by one.
  const repeated = compareNotes(twin('a','First text.'),twin('c','First text.'))
  assert.equal(repeated.filter(r => r.status==='unmatched').length,2)
  assert.equal(repeated.filter(r => r.status==='missing').length,2)
  const settled = compareNotes(twin('a','First text.'),twin('c','First text.'),new Map([[1,1],[2,2]]))
  assert.deepEqual(settled.filter(r => r.bed).map(r => r.status),['same','same'])
  assert.deepEqual(settled.filter(r => r.status==='missing'),[])
})

test('a dispo line compares by its value, and a leading dash may be a minus sign',() => {
  assert.equal(dispoText('DISPO: Continue current plan.'),'Continue current plan.')
  assert.equal(dispoText('Disposition   Neuro ICU'),'Neuro ICU')
  assert.equal(dispoText('DISPO - fever'),'- fever')
  assert.equal(dispoText('DISPO'), '')
})

test('match suggestions need the room and the name together, and mark what a person must decide',() => {
  const existing = [{bed:'04',issue:'Example'},{bed:'07',issue:'Sample'}]
  assert.deepEqual(suggestMatches(existing,[{bed:'04',issue:'Example'},{bed:'09',issue:'Nobody'},{bed:'07',issue:'Other name'}]),
    [{match:0},{match:-1},{reason:'Bed was Sample'}])
  // A room alone is not a match, and a similar name is a hint to look, never enough to carry a note.
  assert.deepEqual(suggestMatches(existing,[{bed:'04',issue:'Different'}]),[{reason:'Bed was Example'}])
  assert.deepEqual(suggestMatches(existing,[{bed:'09',issue:'Sample junior'}]),[{reason:'Similar name in bed 07'}])
  // Repeated beds are the reader's choice, on either side.
  assert.deepEqual(suggestMatches(existing,[{bed:'04',issue:'Example'},{bed:'04',issue:'Example'}]),[{reason:'Repeated bed'},{reason:'Repeated bed'}])
  assert.deepEqual(suggestMatches([...existing,{bed:'04',issue:'Example'}],[{bed:'04',issue:'Example'}]),[{reason:'Repeated bed'}])
  assert.deepEqual(suggestMatches([],[{bed:'04',issue:'Example'}]),[{match:-1}])
})
