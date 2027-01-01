import test from 'node:test'
import assert from 'node:assert/strict'
import { protect, unlock, isProtected } from '../../backup.js'

const bytes = async blob => new Uint8Array(await blob.arrayBuffer())
const text = JSON.stringify({folio:1,docs:[{id:'fictional',versions:[{title:'Fictional note',html:'<p>Fictional sentence.</p>'}]}]})
const password = 'fictional passphrase'
const incomplete = /Incomplete backup/

test('an encrypted backup opens with its password and with nothing else',async () => {
  const file = await bytes(await protect(text,password))
  assert.ok(isProtected(file))
  assert.equal(await unlock(file,password),text)
  await assert.rejects(unlock(file,'wrong passphrase'))
  await assert.rejects(unlock(file,''))
})

test('the file carries no readable note text, and each one has its own salt and IV',async () => {
  const first = await bytes(await protect(text,password)), second = await bytes(await protect(text,password))
  // The whole file, header included, as a byte string.
  const whole = Buffer.from(first).toString('latin1')
  for (const word of ['Fictional','fictional','docs','title','<p>']) assert.equal(whole.includes(word),false,word)
  assert.equal(first.length,second.length)
  assert.notDeepEqual([...first.slice(26,54)],[...second.slice(26,54)])
})

test('a damaged, shortened or unencrypted file is refused',async () => {
  const file = await bytes(await protect(text,password))
  const flipped = file.slice()
  flipped[flipped.length-1] ^= 1
  await assert.rejects(unlock(flipped,password))
  // One byte short of the tag still reaches the cipher, which refuses it.
  await assert.rejects(unlock(file.slice(0,file.length-1),password))
  await assert.rejects(unlock(file.slice(0,40),password),incomplete)
  const plain = new TextEncoder().encode(text)
  assert.equal(isProtected(plain),false)
  await assert.rejects(unlock(plain,password),incomplete)
})
