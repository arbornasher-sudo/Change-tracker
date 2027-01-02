import { packHistory, htmlOf, readDoc, mergeDocs } from './workspace.js'
import { samples } from './samples.js'

const legacyKey = 'folio.workspace.1', movedKey = 'folio.moved', draftPrefix = 'folio.draft.'
const day = 86400000
const stores = ['heads','docs','meta']

// Pages can be blocked from localStorage entirely, so every access may fail.
export const local = {
  get(key) { try { return localStorage.getItem(key) } catch { return null } },
  set(key,value) { try { localStorage.setItem(key,value); return true } catch { return false } },
  remove(key) { try { localStorage.removeItem(key) } catch { /* Nothing to remove. */ } },
  keys() { try { return Object.keys(localStorage) } catch { return [] } },
}
// Figures for the Backup window. The browser's numbers are rough, so they are rounded.
export const sizeText = bytes => {
  const units = ['B','KB','MB','GB','TB']
  let size = Math.max(0,bytes), unit = 0
  while (size>=1024 && unit<units.length-1) { size /= 1024; unit++ }
  return (unit && size<10 ? size.toFixed(1) : Math.round(size))+' '+units[unit]
}
export function storageText({usage,quota,persisted},limited=false) {
  if (limited) return 'Space in this browser is limited. Download backups often.'
  if (!Number.isFinite(usage)) return 'This browser cannot report its storage use.'
  const room = Number.isFinite(quota) && quota>0 ? ' of '+sizeText(quota)+' available' : ''
  return 'About '+sizeText(usage)+room+' in use. '+(persisted ?
    'The browser will not clear it to save space.' : 'The browser may clear it to save space, so download backups.')
}
export function backupLine({at,changed=0,images=0,leftOut=false},limited=false,now=Date.now()) {
  if (limited) return 'Not kept in this browser.'
  if (!at) return 'No backup yet.'
  const days = Math.round((new Date(now).setHours(0,0,0,0)-new Date(at).setHours(0,0,0,0))/86400000)
  const when = days<1 ? 'Today' : days===1 ? 'Yesterday' : days+' days ago'
  const counted = [[changed,'document'],[images,'image']].filter(([n]) => n).map(([n,word]) => n+' '+word+(n===1 ? '' : 's'))
  const since = (counted.join(' and ') || 'nothing')+' changed since'
  return when+(leftOut ? ', without images' : '')+' · '+since
}
const wait = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
function finished(tx) {
  const done = new Promise((resolve,reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || new Error('Not saved'))
  })
  done.catch(() => {})
  return done
}
// Detects a changed value without keeping a second copy of it.
function digest(text) {
  if (text === null) return null
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i=0;i<text.length;i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a^c,2654435761)
    b = Math.imul(b^c,1597334677)
  }
  return text.length+':'+(a>>>0)+':'+(b>>>0)
}
// Remembers the old workspace as it was moved, so only later changes to it are brought in.
function legacyMark(text) {
  const seen = {}
  try { for (const doc of JSON.parse(text)?.docs ?? []) seen[doc.id] = doc.versions[0].at } catch { /* Not readable. */ }
  return {digest:digest(text),seen,at:Date.now()}
}

// Notes live in IndexedDB. `heads` holds a small revision record for each entry in `docs`.
// Without IndexedDB, the whole workspace is kept in one localStorage value as before.
export function createStore({documents,onStatus,onRemote}) {
  const tab = crypto.randomUUID()
  const known = new Map(), stored = new Map(), orders = new Map(), dirty = new Map(), conflicts = new Set(), uncounted = new Set(), drafted = new Set()
  let connection, storeId, limited = false, legacyText = null, backup = {}, moved = null
  let edits = 0, quiet, latest, retry, running, failed = false, release, refreshing, again = false
  let channel
  try {
    if ('BroadcastChannel' in window) channel = new BroadcastChannel('folio')
  } catch { /* Some browsers block messaging in local files. */ }

  // WebKit can share file-based IndexedDB while isolating BroadcastChannel.
  // This signal only asks another tab to check committed revisions.
  const signalKey = 'folio.saved'
  const signalLocally = location.protocol==='file:' || !channel
  let lastSignal = local.get(signalKey)
  function announceSave() {
    try { channel?.postMessage('saved') } catch { /* A notification failure does not undo a commit. */ }
    if (signalLocally) {
      const marker = crypto.randomUUID()
      if (local.set(signalKey,marker)) lastSignal = marker
    }
  }
  if (signalLocally) {
    function checkSignal() {
      const signal = local.get(signalKey)
      if (!signal || signal===lastSignal) return
      lastSignal = signal
      refresh()
    }
    // Some file tabs stop receiving storage events after a reload.
    window.addEventListener('storage',event=>{ if (event.key===signalKey) checkSignal() })
    setInterval(checkSignal,1500)
  }

  function open() {
    connection ??= new Promise((resolve,reject) => {
      const request = indexedDB.open('folio',1)
      // Some browsers never answer when storage is blocked.
      const timer = setTimeout(() => reject(new Error('Storage did not respond')),8000)
      request.onupgradeneeded = () => stores.forEach(name => request.result.createObjectStore(name))
      request.onerror = () => { clearTimeout(timer); reject(request.error) }
      request.onsuccess = () => {
        clearTimeout(timer)
        const db = request.result
        db.onclose = () => connection = undefined
        db.onversionchange = () => { db.close(); connection = undefined }
        resolve(db)
      }
    }).catch(error => { connection = undefined; throw error })
    return connection
  }
  // Runs `work` in one transaction. A failure anywhere undoes all of it.
  async function transact(mode,work) {
    const start = async () => (await open()).transaction(stores,mode,{durability:'strict'})
    // A connection the browser has closed is only noticed on use.
    const tx = await start().catch(() => { connection = undefined; return start() })
    const done = finished(tx), [heads,docs,meta] = stores.map(name => tx.objectStore(name))
    let result
    try { result = await work({heads,docs,meta}) }
    catch (error) {
      try { tx.abort() } catch { /* Already over. */ }
      throw error
    }
    await done
    return result
  }

  // What the last confirmed save held. Versions are only added in front, so counting from the end finds them again.
  const snapshot = doc => {
    const {title,at,label} = doc.versions[0]
    return {count:doc.versions.length,title,at,label,html:htmlOf(doc,doc.versions[0])}
  }
  function settled(doc) {
    const last = stored.get(doc.id), top = last && doc.versions.at(-last.count)
    if (!top) return 0
    // The newest stored version may have been typed in or marked since.
    const same = ['title','at','label'].every(key => top[key]===last[key]) && htmlOf(doc,top)===last.html
    return same ? last.count : last.count-1
  }
  // A draft holds every version that is not stored yet, not only the newest.
  function writeDraft(doc) {
    const {folder,created,rounds,timed,pinned,layout,versions} = doc
    const write = count => local.set(draftKey(doc.id),JSON.stringify({id:doc.id,tab,base:known.get(doc.id) ?? null,
      previous:versions[count]?.at ?? null,doc:{folder,created,rounds,timed,pinned,layout},
      versions:versions.slice(0,count).map(version => ({...version,html:htmlOf(doc,version),parts:undefined}))}))
    const count = Math.max(1,versions.length-settled(doc))
    // If there is no room for all of them, the newest text matters most.
    if (write(count) || (count>1 && write(1))) drafted.add(doc.id)
    else drafted.delete(doc.id)
  }
  const draftKey = id => draftPrefix+tab+'.'+id
  const status = () => conflicts.size ? 'conflict' : failed ? 'failed' : dirty.size ? 'saving' : 'saved'
  const report = () => onStatus(status())

  // Position new documents beside their neighbours, so every tab lists them alike.
  function orderOf(doc) {
    if (orders.has(doc.id)) return orders.get(doc.id)
    const list = documents(), at = list.indexOf(doc)
    const before = list.slice(0,at).findLast(d => orders.has(d.id)), after = list.slice(at+1).find(d => orders.has(d.id))
    const high = before && orders.get(before.id), low = after && orders.get(after.id)
    const order = high===undefined ? (low ?? 0)+list.length-at : low===undefined ? high-1 : (high+low)/2
    orders.set(doc.id,order)
    return order
  }
  function saveWhole() {
    if (local.get(legacyKey) !== legacyText) {
      dirty.forEach((edit,id) => conflicts.add(id))
      return
    }
    const list = documents()
    list.forEach(packHistory)
    const text = JSON.stringify({docs:list,active:list.active})
    if (!local.set(legacyKey,text)) throw new Error('Not saved')
    legacyText = text
    dirty.clear()
  }
  async function write() {
    if (limited) return saveWhole()
    const written = [], clashes = []
    let batch, info
    await transact('readwrite',async ({heads,docs,meta}) => {
      const id = await wait(meta.get('id'))
      if (id !== storeId) {
        // The browser cleared its storage while this tab was open. Put every note back.
        known.clear()
        stored.clear()
        for (const doc of documents()) if (!dirty.has(doc.id)) dirty.set(doc.id,++edits)
        if (id) storeId = id
        else {
          meta.put(storeId,'id')
          if (moved) meta.put(moved,'legacy')
        }
      }
      batch = [...dirty].filter(([docId]) => !conflicts.has(docId))
      for (const [docId,edit] of batch) {
        const doc = documents().find(d => d.id===docId)
        if (!doc) { dirty.delete(docId); continue }
        const head = await wait(heads.get(docId))
        if (head?.rev !== known.get(docId)) { clashes.push(docId); continue }
        packHistory(doc)
        const rev = crypto.randomUUID()
        heads.put({rev,tab,order:orderOf(doc)},docId)
        docs.put(doc,docId)
        // An edit made after this line is not in the stored copy.
        written.push([docId,dirty.get(docId) ?? edit,rev,snapshot(doc)])
      }
      info = await wait(meta.get('backup')) || {}
      if (!info.since && written.some(([docId]) => !uncounted.has(docId))) {
        info.since = Date.now()
        meta.put(info,'backup')
      }
    })
    backup = info
    for (const docId of clashes) conflicts.add(docId)
    for (const [docId,edit,rev,copy] of written) {
      known.set(docId,rev)
      stored.set(docId,copy)
      if (dirty.get(docId) !== edit) continue
      dirty.delete(docId)
      uncounted.delete(docId)
      drafted.delete(docId)
      local.remove(draftKey(docId))
    }
    if (written.length) announceSave()
  }
  function schedule() {
    clearTimeout(quiet)
    quiet = setTimeout(flush,limited || [...dirty.keys()].every(id => drafted.has(id)) ? 300 : 0)
    latest ??= setTimeout(flush,2000)
  }
  // Resolves true once the given documents, or all of them, are safely stored.
  async function flush(docs) {
    clearTimeout(quiet)
    clearTimeout(latest)
    clearTimeout(retry)
    latest = undefined
    while (running) await running
    const pending = () => [...dirty.keys()].some(id => !conflicts.has(id))
    if (pending()) {
      running = write().then(() => { failed = false },() => { failed = true })
      await running
      running = undefined
      if (failed) retry = setTimeout(flush,5000)
      else if (pending()) schedule()
      report()
    }
    return Array.isArray(docs) ? docs.every(doc => !dirty.has(doc.id)) : !dirty.size
  }
  // `text` keeps a draft until the save is confirmed. `quietly` leaves backup reminders alone.
  function touch(doc,{text=false,quietly=false}={}) {
    if (quietly && !dirty.has(doc.id)) uncounted.add(doc.id)
    if (!quietly) uncounted.delete(doc.id)
    dirty.set(doc.id,++edits)
    if (!limited) {
      if (text || drafted.has(doc.id)) writeDraft(doc)
      if (!text) drafted.delete(doc.id)
    }
    report()
    schedule()
  }

  // Other tabs' finished saves. A document with unsaved changes here is never replaced.
  function refresh() {
    if (limited || !storeId) return
    again = true
    return refreshing ??= (async () => {
      while (again) { again = false; await adoptSaved() }
    })().finally(() => refreshing = undefined)
  }
  async function adoptSaved() {
    try {
      const {id,changes,gone,info} = await transact('readonly',async ({heads,docs,meta}) => {
        const id = await wait(meta.get('id')), changes = []
        const [keys,values,info] = await Promise.all([wait(heads.getAllKeys()),wait(heads.getAll()),wait(meta.get('backup'))])
        if (id !== storeId) return {id}
        for (const [i,key] of keys.entries()) if (values[i].rev !== known.get(key) && !dirty.has(key)) {
          changes.push({id:key,head:values[i],doc:await wait(docs.get(key))})
        }
        return {id,changes,info,gone:[...known.keys()].filter(key => !keys.includes(key) && !dirty.has(key))}
      })
      if (id !== storeId) {
        documents().forEach(doc => touch(doc,{quietly:true}))
        return
      }
      const oldBackup = backup
      backup = info || {}
      if (oldBackup.at!==backup.at || oldBackup.since!==backup.since || oldBackup.snooze!==backup.snooze) report()
      for (const {id:docId,head,doc} of changes) {
        if (dirty.has(docId) || known.get(docId)===head.rev) continue
        if (doc?.id!==docId) continue
        try { readDoc(doc) } catch { continue }
        const before = orders.get(docId)
        orders.set(docId,head.order)
        if (onRemote(docId,doc,orders)) {
          known.set(docId,head.rev)
          stored.set(docId,snapshot(doc))
        } else if (before === undefined) orders.delete(docId)
      }
      for (const docId of gone) if (!dirty.has(docId) && onRemote(docId,null,orders)) {
        known.delete(docId)
        stored.delete(docId)
      }
    } catch { /* The next save reports storage problems. */ }
  }
  channel?.addEventListener('message',refresh)

  // Copy the old workspace, read it back and compare before the transaction may commit.
  async function begin(text) {
    const old = text === null ? {docs:samples()} : JSON.parse(text)
    if (!Array.isArray(old?.docs)) throw new Error('Unreadable workspace')
    const pages = doc => doc.versions.map(v => [v.title,v.at,v.label,v.location,htmlOf(doc,v)])
    const expected = old.docs.map(doc => { try { return JSON.stringify(pages(doc)) } catch { return null } })
    old.docs.forEach((doc,i) => { if (expected[i] !== null) packHistory(doc) })
    await transact('readwrite',async ({heads,docs,meta}) => {
      if (await wait(meta.get('id'))) return // Another tab was first.
      for (const [i,doc] of old.docs.entries()) {
        heads.put({rev:crypto.randomUUID(),tab,order:old.docs.length-i},doc.id)
        docs.put(doc,doc.id)
      }
      for (const [i,doc] of old.docs.entries()) {
        const copy = await wait(docs.get(doc.id))
        if (JSON.stringify(copy) !== JSON.stringify(doc) || (expected[i] !== null && JSON.stringify(pages(copy)) !== expected[i])) {
          throw new Error('Copy does not match')
        }
      }
      if (await wait(docs.count()) !== old.docs.length) throw new Error('Copy does not match')
      meta.put(crypto.randomUUID(),'id')
      meta.put(legacyMark(text),'legacy')
      if (old.active) meta.put(old.active,'active')
      if (text !== null) meta.put({since:Date.now()},'backup')
    })
  }
  // An older copy of Folio still writes the old value. Bring in what it changed.
  function importOlder(docs,text) {
    const untouched = new Set(samples().map(doc => doc.versions[0].html))
    const old = JSON.parse(text).docs.filter(doc => {
      try { readDoc(doc) } catch { return false }
      if (moved.seen?.[doc.id] === doc.versions[0].at) return false
      return doc.versions.length>1 || !untouched.has(doc.versions[0].html)
    })
    old.forEach(packHistory)
    return mergeDocs(docs,old)
  }
  // Drafts belong to the tab that wrote them until it closes and lets go of its lock.
  async function abandonedDrafts() {
    const found = [], tabs = new Map()
    for (const key of local.keys()) if (key.startsWith(draftPrefix)) {
      try {
        const draft = JSON.parse(local.get(key)), {folder,created,rounds,timed,pinned,layout} = draft.doc
        // Folio used to keep only the newest version in a draft.
        const checked = readDoc({id:draft.id,folder,created,rounds,timed,pinned,layout,versions:draft.versions ?? [draft.version]})
        found.push({...draft,key,doc:checked})
      } catch { /* Leave it. It may come from a newer version. */ }
    }
    const free = async id => {
      const letGo = await hold('folio.tab.'+id,1000)
      letGo?.()
      return !!letGo
    }
    for (const {tab:owner} of found) if (!tabs.has(owner)) tabs.set(owner,free(owner))
    const result = []
    for (const draft of found) {
      // Without locks, a very recent draft may still be in use.
      const recent = !navigator.locks && Date.now()-draft.doc.versions[0].at<10000
      if (!recent && await tabs.get(draft.tab)) result.push(draft)
    }
    return result
  }
  // Waits for an exclusive lock. Returns its release function, or null if it stays taken.
  function hold(name,ms) {
    if (!navigator.locks) return Promise.resolve(() => {})
    const limit = new AbortController(), timer = setTimeout(() => limit.abort(),ms)
    return new Promise(resolve => {
      navigator.locks.request(name,{signal:limit.signal},() => new Promise(free => {
        clearTimeout(timer)
        resolve(free)
      })).catch(() => resolve(null))
    })
  }
  // Tabs that open together take turns, so unsaved text is recovered once.
  async function load() {
    const turn = await hold('folio.recovery',5000), done = () => turn?.()
    try {
      const result = await read(!!turn)
      const settle = result.settle
      return {...result,settle:async () => { try { await settle?.() } finally { done() } }}
    } catch (error) { done(); throw error }
  }
  async function read(recover) {
    release = await hold('folio.tab.'+tab,1000)
    const text = local.get(legacyKey), wasMoved = !!local.get(movedKey)
    let missing = false, fresh = false
    try {
      const id = await transact('readonly',({meta}) => wait(meta.get('id')))
      if (!id) {
        missing = wasMoved
        fresh = text === null
        await begin(text)
      }
    } catch (error) {
      // The old value may be long out of date after a move, so it must not pass for current notes.
      if (wasMoved) throw new Error('Notes unavailable',{cause:error})
      limited = true
      legacyText = text
      const old = text === null ? {docs:samples()} : JSON.parse(text)
      if (!Array.isArray(old?.docs)) throw new Error('Notes unavailable',{cause:error})
      return {docs:old.docs,active:old.active,damaged:[],fresh:text===null}
    }
    local.set(movedKey,'1')
    const loaded = await transact('readonly',async ({heads,docs,meta}) => {
      const [id,active,info,legacy,keys,values] = await Promise.all([wait(meta.get('id')),wait(meta.get('active')),
        wait(meta.get('backup')),wait(meta.get('legacy')),wait(heads.getAllKeys()),wait(heads.getAll())])
      const rows = await Promise.all(keys.map(async (key,i) => {
        const request = docs.get(key)
        // One unreadable record must not end the transaction.
        request.addEventListener('error',event => { event.preventDefault(); event.stopPropagation() })
        return {key,head:values[i],doc:await wait(request).catch(() => null)}
      }))
      return {id,active,info,legacy,rows}
    }).catch(error => { throw new Error('Notes unavailable',{cause:error}) })
    storeId = loaded.id
    backup = loaded.info || {}
    moved = loaded.legacy
    const docs = [], damaged = []
    for (const {key,head,doc} of loaded.rows.sort((a,b) => b.head.order-a.head.order)) {
      try {
        if (doc?.id!==key) throw new Error('Mismatched document')
        readDoc(doc)
        known.set(key,head.rev)
        stored.set(key,snapshot(doc))
        orders.set(key,head.order)
        docs.push(doc)
      } catch { damaged.push(typeof doc?.versions?.[0]?.title==='string' ? doc.versions[0].title : 'Untitled document') }
    }
    const added = [], changed = []
    let recovered = 0, separate = 0, imported = 0
    const drafts = recover ? await abandonedDrafts() : []
    // Two tabs can close with independent edits to the same saved revision.
    // Continue at most one branch. Preserve the others as separate notes.
    const continued = new Set()
    drafts.sort((a,b) => b.doc.versions[0].at-a.doc.versions[0].at)
    for (const {id,tab:owner,base,previous,doc:shell} of drafts) {
      const doc = docs.find(d => d.id===id), [version,...earlier] = shell.versions, top = doc?.versions[0]
      const head = loaded.rows.find(row => row.key===id)?.head
      if (doc && shell.versions.every((v,i) => {
        const old = doc.versions[i]
        return old && old.title===v.title && htmlOf(doc,old)===v.html &&
          (old.at===v.at || !earlier.length) && (!v.label || old.label===v.label)
      })) continue
      if (doc && !continued.has(id) && version.at>=top.at && (head.rev===base || head.tab===owner)) {
        continued.add(id)
        // The draft replaces what followed the last version it does not hold.
        const {length} = doc.versions, after = previous===null ? length : doc.versions.findIndex(v => v.at===previous)
        // Never replace more versions than the draft brings.
        doc.versions.splice(0,after>0 && after<=shell.versions.length ? after : 0,...shell.versions)
        // The same typing burst continues its version. Anything else is a new one.
        if (doc.versions.length>length) version.label ??= 'Recovered text'
        changed.push(doc)
      } else {
        added.push({...shell,id:head || base || added.some(d => d.id===id) ? crypto.randomUUID() : id,source:id,
          versions:[{...version,title:(version.title.trim() || 'Untitled document')+' (recovered)',label:'Recovered text'},...earlier]})
        separate++
      }
      recovered++
    }
    if (recover && text !== null && moved && digest(text) !== moved.digest) {
      try {
        const older = importOlder([...docs,...added],text)
        imported = older.length
        added.push(...older)
        moved = {...legacyMark(text),at:moved.at}
      } catch { /* Not readable. The value stays where it is. */ }
    }
    docs.unshift(...added)
    return {docs,active:loaded.active,damaged,fresh,missing,recovered,separate,imported,
      // Stored only once the workspace is in place. Drafts go last.
      async settle() {
        for (const doc of [...added,...changed]) touch(doc)
        if (await flush([...added,...changed])) {
          for (const {key} of drafts) local.remove(key)
          if (moved !== loaded.legacy) await transact('readwrite',async ({meta}) => { meta.put(moved,'legacy') }).catch(() => {})
        }
      }}
  }

  // Restore is insert-only. A collision with a record we cannot see (e.g. a
  // damaged note or a concurrent tab's save) must roll back the entire import.
  async function restoreMissing(added,conflictId) {
    if (!added.length) return
    added.forEach(packHistory)
    if (limited) {
      const list = documents()
      if (local.get(legacyKey) !== legacyText) throw new Error('Workspace changed')
      const text = JSON.stringify({docs:[...added,...list],active:list.active})
      if (!local.set(legacyKey,text)) throw new Error('Not saved')
      legacyText = text
      return
    }
    const records = added.map(doc => ({doc,rev:crypto.randomUUID(),copy:snapshot(doc)}))
    let other, head
    const info = await transact('readwrite',async ({heads,docs,meta}) => {
      if (await wait(meta.get('id')) !== storeId) throw new Error('Workspace changed')
      // Keep both reads the other version and commits the separate copy
      // together. A failed write leaves the conflict and its draft intact.
      if (conflictId!==undefined) {
        head = await wait(heads.get(conflictId))
        other = await wait(docs.get(conflictId))
        if (head || other) {
          if (!head || other?.id!==conflictId) throw new Error('Unreadable original')
          readDoc(other)
        }
      }
      const rows = await wait(heads.getAll())
      const highest = rows.reduce((n,h) => Math.max(n,h.order),0)
      for (const [i,record] of records.entries()) {
        const {doc,rev} = record
        record.order = highest + records.length - i
        heads.add({rev,tab,order:record.order},doc.id)
        docs.add(doc,doc.id)
      }
      const info = await wait(meta.get('backup')) || {}
      info.since ??= Date.now()
      meta.put(info,'backup')
      return info
    })
    for (const {doc,rev,copy,order} of records) {
      known.set(doc.id,rev)
      stored.set(doc.id,copy)
      orders.set(doc.id,order)
    }
    backup = info
    announceSave()
    if (conflictId!==undefined) {
      if (other) {
        known.set(conflictId,head.rev)
        stored.set(conflictId,snapshot(other))
        orders.set(conflictId,head.order)
      } else {
        known.delete(conflictId)
        stored.delete(conflictId)
        orders.delete(conflictId)
      }
      return other
    }
  }

  async function updateBackup(change) {
    if (limited) return
    try {
      backup = await transact('readwrite',async ({meta,heads}) => {
        const info = await change(await wait(meta.get('backup')) || {},heads)
        meta.put(info,'backup')
        return info
      })
      announceSave()
    } catch { /* The reminder returns. */ }
  }
  addEventListener('pagehide',() => { flush(); release?.() })
  // Another tab may have recovered this one's drafts in the meantime.
  addEventListener('pageshow',event => { if (event.persisted) location.reload() })
  document.addEventListener('visibilitychange',() => { if (document.hidden) flush() })

  return {
    load,touch,flush,refresh,restoreMissing,
    get status() { return status() },
    get limited() { return limited },
    get conflicts() { return [...conflicts] },
    // Unsaved text that would be lost if the page closed now.
    get atRisk() { return failed || conflicts.size>0 || [...dirty.keys()].some(id => !drafted.has(id) && !uncounted.has(id)) },
    get lastBackup() { return backup.at },
    // The images it held, null if they were left out, or undefined if that was not kept.
    get backedImages() { return backup.images },
    get backupDue() { return !!backup.since && Date.now()-backup.since >= 3*day && !(backup.snooze > Date.now()) },
    // The old copy can go once a backup has been made since the move.
    get oldCopy() {
      if (limited || !moved || local.get(legacyKey) === null) return null
      return backup.at > moved.at ? 'removable' : 'kept'
    },
    async removeOldCopy() {
      moved = {...moved,digest:null}
      await transact('readwrite',async ({meta}) => { meta.put(moved,'legacy') })
      local.remove(legacyKey)
    },
    async backedUp(images) {
      if (!await flush()) return
      // A backup made from this tab cannot cover a newer revision in another.
      const revisions = new Map(known)
      await updateBackup(async (info,heads) => {
        const [keys,rows] = await Promise.all([wait(heads.getAllKeys()),wait(heads.getAll())])
        if (keys.some((id,i) => revisions.get(id)!==rows[i].rev)) return info
        return {at:Date.now(),images}
      })
    },
    snooze:() => updateBackup(info => ({...info,snooze:Date.now()+day})),
    setActive(id) {
      if (limited) return
      transact('readwrite',async ({meta}) => { meta.put(id,'active') }).catch(() => {})
    },
    async keepBoth(id,copy) {
      if (!conflicts.has(id)) throw new Error('Conflict already resolved')
      const edit = dirty.get(id)
      const other = await restoreMissing([copy],id)
      const changed = dirty.get(id)!==edit
      dirty.delete(id)
      conflicts.delete(id)
      drafted.delete(id)
      uncounted.delete(id)
      if (!changed) local.remove(draftKey(id))
      return {other,changed}
    },
    finishFork(id,doc,changed) {
      // If typing continued during the transaction, retain a draft for
      // those newer edits and schedule the new copy for another save.
      if (changed) {
        touch(doc,{text:true})
        if (drafted.has(doc.id)) local.remove(draftKey(id))
      } else report()
    },
    // Returns 'removed', 'changed' if another tab has newer text, or 'failed'.
    async remove(doc) {
      await flush()
      if (limited) return 'removed'
      let changed = false
      try {
        await transact('readwrite',async ({heads,docs}) => {
          const head = await wait(heads.get(doc.id))
          changed = !!head && head.rev !== known.get(doc.id)
          if (changed) return
          heads.delete(doc.id)
          docs.delete(doc.id)
        })
      } catch { return 'failed' }
      if (changed) return 'changed'
      known.delete(doc.id)
      stored.delete(doc.id)
      orders.delete(doc.id)
      dirty.delete(doc.id)
      drafted.delete(doc.id)
      conflicts.delete(doc.id)
      uncounted.delete(doc.id)
      local.remove(draftKey(doc.id))
      report()
      announceSave()
      return 'removed'
    },
    // Without IndexedDB, another tab's save is picked up by reloading.
    changedElsewhere() { return limited && !dirty.size && local.get(legacyKey) !== legacyText },
  }
}
