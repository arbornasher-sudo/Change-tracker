// Recordings have a database of their own. Raising the version of the notes database
// would stop older copies of Folio from opening the notes.
const wait = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
let connection
function open() {
  connection ??= new Promise((resolve,reject) => {
    const request = indexedDB.open('folio-audio',1)
    // Some browsers never answer when storage is blocked.
    const timer = setTimeout(() => reject(new Error('Storage did not respond')),8000)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('clips',{keyPath:'id'})
      request.result.createObjectStore('chunks')
    }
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
async function transact(mode,work) {
  const start = async () => (await open()).transaction(['clips','chunks'],mode)
  // A connection the browser has closed is only noticed on use.
  const tx = await start().catch(() => { connection = undefined; return start() })
  const done = new Promise((resolve,reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || new Error('Not saved'))
  })
  done.catch(() => {})
  let result
  try { result = await work({clips:tx.objectStore('clips'),chunks:tx.objectStore('chunks')}) }
  catch (error) {
    try { tx.abort() } catch { /* Already over. */ }
    throw error
  }
  await done
  return result
}
// Every part of one recording. An array sorts after any number.
const partsOf = id => IDBKeyRange.bound([id],[id,[]])

// A clip is {id, docId, patientId, label, type, at, ms, state:'recording'|'saved', interrupted?, text?, rows?, unsorted?, flags?}.
export const clipStore = {
  list:() => transact('readonly',async ({clips}) => (await wait(clips.getAll())).sort((a,b) => a.at-b.at)),
  begin:clip => transact('readwrite',({clips}) => { clips.add(clip) }),
  append:(id,n,bytes,ms) => transact('readwrite',async ({clips,chunks}) => {
    const clip = await wait(clips.get(id))
    if (!clip) throw new Error('Recording was deleted')
    chunks.put(bytes,[id,n])
    clips.put({...clip,ms})
  }),
  // A clip that was deleted meanwhile stays deleted.
  update:(id,fields) => transact('readwrite',async ({clips}) => {
    const clip = await wait(clips.get(id))
    if (clip) clips.put({...clip,...fields})
    return !!clip
  }),
  audio:({id,type}) => transact('readonly',async ({chunks}) => new Blob(await wait(chunks.getAll(partsOf(id))),{type})),
  remove:id => transact('readwrite',({clips,chunks}) => { clips.delete(id); chunks.delete(partsOf(id)) }),
}
