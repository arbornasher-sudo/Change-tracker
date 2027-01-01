import test from 'node:test'
import assert from 'node:assert/strict'
import { packHistory, htmlOf, readBackup, readDoc, readLibrary, mergeDocs } from '../../workspace.js'

const version = (title,at,html,extra={}) => ({title,at,html,...extra})
const document = (over={}) => ({id:'d1',folder:'NICU',created:5,rounds:true,
  versions:[version('Rounds',10,'<p>one</p>'),version('Rounds',9,'<p>one</p><p>two</p>'),version('Rounds',8,'<p>one</p>')],...over})

test('older versions share one pool of blocks and read back unchanged',() => {
  const doc = document()
  packHistory(doc)
  assert.equal(doc.versions[0].html,'<p>one</p>')
  assert.equal(doc.versions[0].parts,undefined,'the current version keeps its HTML')
  assert.deepEqual(doc.pool,['<p>one</p>','<p>two</p>'])
  assert.deepEqual(doc.versions.slice(1).map(v => v.parts),[[0,1],[0]])
  assert.deepEqual(doc.versions.map(v => htmlOf(doc,v)),['<p>one</p>','<p>one</p><p>two</p>','<p>one</p>'])
  // A later save only appends to the pool, since older versions point into it by position.
  const before = doc.versions[1].parts.slice()
  doc.versions.unshift(version('Rounds',11,'<p>one</p><p>three</p>'))
  packHistory(doc)
  assert.deepEqual(doc.pool.slice(0,2),['<p>one</p>','<p>two</p>'])
  assert.deepEqual(doc.versions[2].parts,before)
  assert.equal(htmlOf(doc,doc.versions[2]),'<p>one</p><p>two</p>')
})

// Every field the app keeps on a document. A new one must be added to readDoc() and here,
// or a backup would silently drop it.
const persisted = ['id','folder','created','rounds','versions','pool','roomsScanned','trashed','pinned','layout','timed']
const full = () => ({id:'d1',folder:'Personal',created:1700000000000,rounds:true,roomsScanned:true,trashed:true,pinned:true,
  layout:[1,0,2],timed:{since:1700000001000,color:'#245abb',bold:true,italic:false},
  versions:[version('Rounds',1700000002000,'<p>one</p>',{location:'Bed 04 · Neuro',label:'Saved by hand'}),
    {title:'Rounds',at:1700000000500,parts:[0,1],location:'Title'}],
  pool:['<p>one</p>','<p>two</p>']})

test('readDoc keeps every persisted field of a document and nothing else',() => {
  const stored = {...full(),secret:'not a document field',source:'d0',extra:{nested:true}}
  const copy = readDoc(stored)
  for (const key of persisted) assert.deepEqual(copy[key],stored[key],key)
  assert.deepEqual(Object.keys(copy).sort(),[...persisted].sort())
  // The source of a copy kept in this tab is not a stored field.
  assert.equal(copy.source,undefined)
})

test('readDoc repairs and refuses what it can',() => {
  const base = full()
  // A first version stored as parts is read back with its HTML.
  const split = {...base,versions:[{title:'Rounds',at:1700000002000,parts:[1,0]},{title:'Earlier',at:1,html:'<p>one</p>'}]}
  assert.equal(readDoc(split).versions[0].html,'<p>two</p><p>one</p>')
  assert.equal(readDoc(split).versions[0].parts,undefined)
  // Personal is the only other folder. A layout that is not all section indexes makes the
  // document unreadable, since the note could then be shown in the wrong order.
  assert.equal(readDoc({...base,folder:'OTHER'}).folder,'Personal')
  assert.throws(() => readDoc({...base,layout:[2,2,9,'x']}))
  assert.throws(() => readDoc({...base,layout:[]}))
  assert.equal(readDoc({...base,timed:{since:'x',color:'#245abb'}}).timed,undefined)
  assert.equal(readDoc({...base,timed:{since:1,color:'red'}}).timed,undefined)
  // A missing or extra layout entry keeps only valid indexes, once each.
  assert.deepEqual(readDoc({...base,layout:[2,2,0]}).layout,[2,0])
  // A pin is kept only when written as true. The flags are read as true or false.
  assert.equal(readDoc({...base,pinned:'yes'}).pinned,undefined)
  assert.equal(readDoc({...base,trashed:1}).trashed,true)
  assert.equal(readDoc({...base,trashed:undefined}).trashed,false)
  // A version index into the pool that does not exist makes the document unreadable.
  const stray = {...base,versions:[{title:'Rounds',at:2,parts:[0,7]}]}
  assert.throws(() => readDoc(stray))
  for (const broken of [null,{}, {...base,created:'today'}, {...base,versions:[]}, {...base,pool:'x'},
    {...base,versions:[{title:5,at:1,html:'<p></p>'}]}]) assert.throws(() => readDoc(broken))
})

test('readBackup copies known fields, skips an entry it cannot read and counts it',() => {
  const good = full(), backup = JSON.stringify({folio:1,docs:[good,{...document(),id:'broken',versions:[{title:'x'}]}],
    library:[{name:'Plan',kind:'rounds',layout:[0,1]},{name:'Bad',kind:'rounds',layout:[99]},{name:'Words',kind:'snippet',text:'Hello ',extra:1}],
    skills:[{id:'s1',name:'Condense',instructions:'Be brief.',result:'sections'}],unknown:'ignored'})
  const read = readBackup(backup)
  assert.equal(read.docs.length,1)
  assert.equal(read.docs[0].id,'d1')
  assert.deepEqual(read.unreadable,{docs:1,library:1})
  assert.deepEqual(read.library,[{name:'Plan',kind:'rounds',layout:[0,1]},{name:'Words',kind:'snippet',text:'Hello '}])
  assert.deepEqual(read.skills,{skills:[{id:'s1',name:'Condense',instructions:'Be brief.',result:'sections',updated:0}],damaged:0})
  for (const bad of ['not json',JSON.stringify({folio:2,docs:[]}),JSON.stringify({folio:1}),JSON.stringify({folio:1,docs:{}}),
    JSON.stringify({folio:1,docs:[{id:'x'}]})]) assert.throws(() => readBackup(bad))
  // Every readable document survives a second pass through the same reader.
  assert.deepEqual(readBackup(JSON.stringify({folio:1,docs:read.docs})).docs,read.docs)
})

test('readLibrary keeps known fields and refuses an entry it cannot read',() => {
  assert.deepEqual(readLibrary([{name:'A',kind:'writing',text:'x',extra:1},{name:'B',kind:'snippet',text:'  y '},{name:'C',kind:'rounds',layout:[3,3,1]}]),
    [{name:'A',kind:'writing',text:'x'},{name:'B',kind:'snippet',text:'  y '},{name:'C',kind:'rounds',layout:[3,1]}])
  assert.deepEqual(readLibrary(),[])
  // readBackup is what skips such an entry and counts it.
  for (const bad of [{name:'D',kind:'skill'},{name:' ',kind:'writing',text:'x'},{name:'E',kind:'writing',text:'   '},
    {name:'F',kind:'writing',text:'x'.repeat(8001)},{name:'G',kind:'rounds',layout:[10]},null]) assert.throws(() => readLibrary([bad]))
  assert.throws(() => readLibrary('x'))
})

test('mergeDocs adds what is missing and never replaces or drops a local document',() => {
  const local = [document(),document({id:'d2',versions:[version('Other',1,'<p>two</p>')]})]
  const frozen = JSON.stringify(local)
  // The same newest version is already here, even with the older history packed differently.
  const same = document({pool:['<p>one</p>'],versions:[version('Rounds',10,'<p>one</p>'),version('Rounds',9,'<p>old</p>',{parts:[0]})]})
  const missing = document({id:'d3',versions:[version('Third',1,'<p>three</p>')]})
  const added = mergeDocs(local,[same,missing])
  assert.equal(added.length,1)
  assert.equal(added[0].id,'d3')
  assert.equal(JSON.stringify(local),frozen)
  // A backed-up state that is not in local history arrives as a separate copy that remembers where it came from.
  const diverged = document({versions:[version('Rounds',11,'<p>changed</p>')]})
  const [copy] = mergeDocs(local,[diverged])
  assert.notEqual(copy.id,'d1')
  assert.equal(copy.source,'d1')
  // Beside a copy that came from this note, a changed backup of it arrives as another copy, not over the first.
  const fork = document({id:'f1',source:'d1'})
  const [again] = mergeDocs([fork],[diverged])
  assert.notEqual(again.id,'d1')
  assert.equal(again.source,'d1')
  assert.equal(mergeDocs([fork],[same]).length,0)
})
