import test from 'node:test'
import assert from 'node:assert/strict'
import { sizeText, storageText, backupLine } from '../../storage.js'

const KB = 1024, MB = KB*1024, GB = MB*1024

test('storage sizes are rounded the way a person reads them',() => {
  assert.equal(sizeText(0),'0 B')
  assert.equal(sizeText(-5),'0 B')
  assert.equal(sizeText(1023),'1023 B')
  assert.equal(sizeText(KB),'1.0 KB')
  assert.equal(sizeText(1536),'1.5 KB')
  assert.equal(sizeText(24000),'23 KB')
  assert.equal(sizeText(10*KB),'10 KB')
  assert.equal(sizeText(1.5*MB),'1.5 MB')
  assert.equal(sizeText(1.2*GB),'1.2 GB')
  assert.equal(sizeText(1024*GB),'1.0 TB')
})

test('the Backup window says how much is used, and whether the browser may clear it',() => {
  assert.equal(storageText({usage:24000,quota:1.2*GB,persisted:true}),'About 23 KB of 1.2 GB available in use. The browser will not clear it to save space.')
  assert.equal(storageText({usage:24000,quota:1.2*GB,persisted:false}),'About 23 KB of 1.2 GB available in use. The browser may clear it to save space, so download backups.')
  // Without a quota figure, or when the browser cannot say, nothing is made up.
  assert.equal(storageText({usage:24000,persisted:true}),'About 23 KB in use. The browser will not clear it to save space.')
  assert.equal(storageText({usage:24000,quota:0}),'About 23 KB in use. The browser may clear it to save space, so download backups.')
  assert.equal(storageText({}),'This browser cannot report its storage use.')
  assert.equal(storageText({usage:NaN}),'This browser cannot report its storage use.')
  assert.equal(storageText({usage:24000},true),'Space in this browser is limited. Download backups often.')
})

test('the last backup is dated in whole local days, with what changed since',() => {
  const now = new Date(2026,11,31,9,30).getTime(), day = 86400000
  assert.equal(backupLine({at:now},false,now),'Today · nothing changed since')
  assert.equal(backupLine({at:now-3600000,changed:2},false,now),'Today · 2 documents changed since')
  assert.equal(backupLine({at:now-day,changed:1},false,now),'Yesterday · 1 document changed since')
  assert.equal(backupLine({at:now-5*day},false,now),'5 days ago · nothing changed since')
  assert.equal(backupLine({at:now,changed:1,images:2},false,now),'Today · 1 document and 2 images changed since')
  assert.equal(backupLine({at:now,images:1},false,now),'Today · 1 image changed since')
  assert.equal(backupLine({at:now,changed:1,leftOut:true},false,now),'Today, without images · 1 document changed since')
  assert.equal(backupLine({at:0},false,now),'No backup yet.')
  assert.equal(backupLine({at:now},true,now),'Not kept in this browser.')
  // A backup made late yesterday evening was yesterday, even a few hours ago.
  const morning = new Date(2026,11,31,0,5).getTime()
  assert.equal(backupLine({at:new Date(2026,11,30,23,50).getTime()},false,morning),'Yesterday · nothing changed since')
})
