import test from 'node:test'
import assert from 'node:assert/strict'
import { maxSide, maxFile, fitSize, idsIn, unlinked, packImage, readImages, onlyNames, heldImages, changedImages } from '../../patient-images.js'
import { packHistory } from '../../workspace.js'

const at = Date.UTC(2027,0,2,8)
const jpeg = (size=64) => {
  const bytes = Uint8Array.from({length:size},(_,i) => i*7%256)
  bytes.set([0xff,0xd8,0xff])
  return bytes
}
const image = {id:'image-1',patientId:'patient-1',docId:'doc-1',label:'Bed 07 · Seizure monitoring',at,width:640,height:480,size:64}
const base64 = bytes => Buffer.from(bytes).toString('base64')
const heading = (id,bed='07') => `<h1 data-band="patient" data-patient-id="${id}">Bed ${bed} Example</h1><p>Stable.</p>`
const doc = (id,versions,more={}) => ({id,created:at,rounds:true,versions:versions.map((html,i) => ({title:'Rounds',at:at-i,html})),...more})

test('limits are the agreed ones',() => {
  assert.equal(maxSide,2000)
  assert.equal(maxFile,30*1024*1024)
})
test('fitSize reduces the longer side and never enlarges',() => {
  assert.deepEqual(fitSize(4000,3000),{width:2000,height:1500})
  assert.deepEqual(fitSize(3000,4000),{width:1500,height:2000})
  assert.deepEqual(fitSize(800,600),{width:800,height:600})
  assert.deepEqual(fitSize(10000,2),{width:2000,height:1})
})
test('idsIn finds patients of older versions unless only the newest is asked for',() => {
  const note = doc('doc-1',[heading('new'),heading('old','04')])
  packHistory(note)
  assert.equal(note.versions[1].html,undefined)
  assert.deepEqual([...idsIn([note])].sort(),['new','old'])
  assert.deepEqual([...idsIn([note],{current:true})],['new'])
  // Restyled as Heading 2 it no longer starts a patient, so its images must be listed elsewhere. They are still not deleted with another note.
  const restyled = doc('doc-2',['<h2 data-band="patient" data-patient-id="small">Bed 04 Example</h2><h1 data-attested="04 Na > 130" data-patient-id="big">Bed 05 Example</h1>'])
  assert.deepEqual([...idsIn([restyled],{current:true})],['big'])
  assert.deepEqual([...idsIn([restyled])].sort(),['big','small'])
})
test('changedImages compares what is stored with what the last backup held',() => {
  const one = {...image,id:'1',patientId:'a',at:10}, two = {...image,id:'2',patientId:'a',at:20}
  const held = heldImages([one,two])
  assert.equal(changedImages([two,one],held,30),0)
  // Added, moved and deleted.
  assert.equal(changedImages([one,two,{...one,id:'3'}],held,30),1)
  assert.equal(changedImages([one,{...two,patientId:'b'}],held,30),1)
  assert.equal(changedImages([two],held,30),1)
  assert.equal(changedImages([],[],30),0)
  // A backup from before this was recorded can only tell what was added. One without images holds none to compare.
  assert.equal(changedImages([one,two],undefined,15),1)
  assert.equal(changedImages([one,two],null,15),0)
  assert.equal(changedImages([one],undefined,undefined),0)
})
test('unlinked lists images whose patient is in no newest version',() => {
  const docs = [doc('doc-1',[heading('here'),heading('gone','04')]),doc('doc-2',[heading('binned')],{trashed:true})]
  const images = ['here','gone','binned','never'].map(patientId => ({...image,patientId}))
  assert.deepEqual(unlinked(images,docs).map(i => i.patientId),['gone','never'])
})
test('an image comes back from a backup as it was',() => {
  const bytes = jpeg(200000), whole = {...image,size:bytes.length}
  const packed = JSON.parse(JSON.stringify(packImage(whole,bytes)))
  assert.equal(packed.data,base64(bytes))
  const {images:[entry,...rest],damaged} = readImages([packed])
  assert.equal(damaged,0)
  assert.equal(rest.length,0)
  assert.deepEqual(entry.image,whole)
  assert.ok(entry.bytes instanceof Uint8Array)
  assert.deepEqual(entry.bytes,bytes)
})
test('a backup without images is not damaged, and a wrong kind of list is',() => {
  assert.deepEqual(readImages(undefined),{images:[],damaged:0})
  assert.deepEqual(readImages({}),{images:[],damaged:1})
  assert.deepEqual(readImages(null),{images:[],damaged:1})
})
test('an image that cannot be read is skipped and counted',() => {
  const good = packImage(image,jpeg())
  const bad = {
    'no id':{id:undefined},'long id':{id:'x'.repeat(65)},'no patient':{patientId:''},'bad time':{at:'x'},
    'too wide':{width:2001},'no height':{height:0},'part of a pixel':{width:10.5},
    'not a JPEG':{data:base64(new Uint8Array(64))},'not base64':{data:'/9j/*'},'no data':{data:undefined},
    'too large':{data:base64(jpeg(8*1024*1024+1))},
  }
  for (const [name,fields] of Object.entries(bad)) {
    const read = readImages([{...good,...fields},good])
    assert.equal(read.damaged,1,name)
    assert.deepEqual(read.images.map(e => e.image.id),['image-1'],name)
  }
  assert.equal(readImages([null,'x',good]).damaged,2)
})
test('only known fields are kept, and the size is measured',() => {
  const {images:[entry]} = readImages([{...packImage(image,jpeg()),size:5,label:'x'.repeat(400),note:'extra'}])
  assert.deepEqual(Object.keys(entry.image).sort(),Object.keys(image).sort())
  assert.equal(entry.image.size,64)
  assert.equal(entry.image.label.length,300)
})

test('onlyNames tells a copied file from copied text',() => {
  assert.ok(onlyNames('',['scan.png']))
  assert.ok(onlyNames('scan.png',['scan.png']))
  assert.ok(onlyNames('a scan.png\r\nb.jpg\n',['a scan.png','b.jpg']))
  assert.ok(onlyNames('/Users/example/scan.png',['scan.png']))
  // Cells from a spreadsheet, and a sentence that mentions the file.
  assert.ok(!onlyNames('Na\t138',['image.png']))
  assert.ok(!onlyNames('See scan.png',['scan.png']))
  assert.ok(!onlyNames('scan.png\n138',['scan.png']))
})
