import test from 'node:test'
import assert from 'node:assert/strict'
import { schema, clipboard, patient } from './helpers.js'
import { parseRounds, settleRounds, buildRounds, byRoom, headingRoom, section, splitLabels } from '../../rounds-paste.js'

const parse = (text,{inRounds=false,listField=false}={}) => parseRounds(schema,clipboard(text),null,true,inRounds,listField)
const nodes = fragment => [...fragment.content]
const beds = fragment => nodes(fragment).filter(n => n.attrs.band==='patient').map(n => n.textContent)
// [type, band, level, text] for each block of a built list.
const blocks = fragment => nodes(fragment).map(n => [n.type.name,n.attrs.band ?? null,n.attrs.level ?? null,n.textContent])
const words = fragment => nodes(fragment).map(n => n.textContent).join(' ')

test('a plain list becomes patient notes with their sections in order',() => {
  const {content,count,firstBed,subsectionCount,template} = parse('1234 Example\nNeuro: No acute events overnight.\n- No fever\nResp: Comfortable.\n1235 Sample\nNeuro: Awake.')
  assert.deepEqual([count,firstBed,subsectionCount,template],[2,'1234',3,false])
  assert.deepEqual(blocks(content),[
    ['heading','patient',1,'Bed 1234 Example'],['heading','1',2,'Neuro'],['paragraph',null,null,'No acute events overnight.'],
    ['paragraph',null,null,'- No fever'],['heading','3',2,'Resp'],['paragraph',null,null,'Comfortable.'],
    ['heading','patient',1,'Bed 1235 Sample'],['heading','1',2,'Neuro'],['paragraph',null,null,'Awake.']])
  // The issue in a heading is bold, as the editor writes it.
  const bold = nodes(content).filter(n => n.attrs.band==='patient').map(n => n.lastChild.marks.map(m => m.type.name))
  assert.deepEqual(bold,[['bold'],['bold']])
})

test('room and section names are read from tabs, codes and one-line notes',() => {
  const roster = parse('Bed\tPatient\n1234\tExample\nNeuro: a\n1235\tSample\nNeuro: b')
  assert.deepEqual([roster.count,...beds(roster.content)],[2,'Bed 1234 Example','Bed 1235 Sample'])
  // H22 and G20 codes follow the numbered rooms, and a short bed needs the word Bed before it.
  const coded = parse('H22-3 West\nNeuro: z\n1100 North\nNeuro: x\nBed 04 South\nNeuro: y')
  assert.deepEqual(beds(coded.content),['Bed 04 South','Bed 1100 North','Bed H22-3 West'])
  assert.equal(coded.firstBed,'04')
  // "1234 Example. Neuro: … CV: …" is several lines written as one.
  const single = parse('1234 Example. Neuro: stable. CV: sinus rhythm.')
  assert.deepEqual([single.count,...blocks(single.content)],[
    1,['heading','patient',1,'Bed 1234 Example'],['heading','1',2,'Neuro'],['paragraph',null,null,'stable.'],
    ['heading','2',2,'Cardio/Vasc'],['paragraph',null,null,'sinus rhythm.']])
})

test('measurements, doses and results are not rooms, and a repeated bed never merges two notes',() => {
  const {count,content} = parse('1234 Example\nNeuro: Keppra 1500 mg.\nCK 5200 today.\nEcho (2024).\n1400 5 m walk.')
  assert.equal(count,1)
  assert.ok(['Keppra 1500 mg.','CK 5200 today.','Echo (2024).','1400 5 m walk.'].every(line => words(content).includes(line)),words(content))
  const repeated = parse('1234 Example\nNeuro: first note\n1234 Sample\nNeuro: second note')
  assert.deepEqual([repeated.count,...beds(repeated.content)],[2,'Bed 1234 Example','Bed 1234 Sample'])
  assert.ok(words(repeated.content).includes('first note') && words(repeated.content).includes('second note'))
})

test('a line that may start a patient is a question, never a silent choice',() => {
  // Outside a rounds note the same text is left to ordinary pasting.
  assert.equal(parse('Smith 1234\nNeuro: stable.'),undefined)
  const {count,check} = parse('Smith 1234\nNeuro: stable.',{inRounds:true})
  assert.equal(count,0)
  assert.equal(check.notes.length,1)
  assert.deepEqual([check.notes[0].bed,check.notes[0].issue,check.notes[0].reason],['1234','Smith','The room comes after the name'])
  // Confirmed, it becomes that patient's note.
  const kept = buildRounds(schema,settleRounds(check,[{bed:'1234',issue:'Smith'}]))
  assert.deepEqual([kept.count,...blocks(kept.content)],[
    1,['heading','patient',1,'Bed 1234 Smith'],['heading','1',2,'Neuro'],['paragraph',null,null,'stable.']])
  // Chosen as note text, it returns to the text above and no patient is added.
  const returned = buildRounds(schema,settleRounds(check,[{keep:true}]))
  assert.deepEqual([returned.count,...blocks(returned.content).map(b => b[3])],
    [0,'Smith 1234','Neuro','stable.'])
  // A corrected room and name are used as given.
  const fixed = buildRounds(schema,settleRounds(check,[{bed:'5678',issue:'Fictional'}]))
  assert.equal(beds(fixed.content)[0],'Bed 5678 Fictional')
})

test('helpers read headings, labels and one-line notes the same way',() => {
  const heading = schema.node('heading',{level:1,band:'patient'},[schema.text('Bed 04 Postoperative monitoring')])
  assert.deepEqual([headingRoom(heading).bed,headingRoom(heading).issue],['04','Postoperative monitoring'])
  assert.equal(headingRoom(schema.node('heading',{level:2,band:'1'},[schema.text('Neuro')])),undefined)
  assert.deepEqual(byRoom({bed:'H22-10'},{bed:'H22-2'}),1)
  assert.deepEqual(byRoom({bed:'1100'},{bed:'04'}),1)
  assert.deepEqual(splitLabels({text:'1234 Example. Neuro: stable. CV: sinus.'}).map(l => l.text),
    ['1234 Example.','Neuro: stable.','CV: sinus.'])
  // A label in the middle of an ordinary sentence does not divide it.
  assert.deepEqual(splitLabels({text:'Discussed the plan: continue current care.'}).map(l => l.text),['Discussed the plan: continue current care.'])
  assert.deepEqual(section('Neuro:'),{band:'1',skip:6})
  // A typed dash after a section name is kept, since it can carry meaning.
  assert.deepEqual(section('Neuro: - fever'),{band:'1',skip:7})
  assert.equal(section('Neuroscience'),undefined)
})
