// Patient images have a database of their own, as recordings do. Raising the version of the notes
// database would stop older copies of Folio from opening the notes.
const wait = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
let connection
function open() {
  connection ??= new Promise((resolve,reject) => {
    const request = indexedDB.open('folio-images',1)
    // Some browsers never answer when storage is blocked.
    const timer = setTimeout(() => reject(new Error('Storage did not respond')),8000)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('images',{keyPath:'id'})
      // The bytes are apart, so a list of images never loads them.
      request.result.createObjectStore('data')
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
  const start = async () => (await open()).transaction(['images','data'],mode)
  // A connection the browser has closed is only noticed on use.
  const tx = await start().catch(() => { connection = undefined; return start() })
  const done = new Promise((resolve,reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || new Error('Not saved'))
  })
  done.catch(() => {})
  let result
  try { result = await work({images:tx.objectStore('images'),data:tx.objectStore('data')}) }
  catch (error) {
    try { tx.abort() } catch { /* Already over. */ }
    throw error
  }
  await done
  return result
}

// An image is described in patient-images.js. Its bytes are a JPEG.
export const imageStore = {
  list:() => transact('readonly',({images}) => wait(images.getAll())),
  add:(image,bytes) => transact('readwrite',({images,data}) => {
    images.add(image)
    data.add(bytes,image.id)
  }),
  bytes:id => transact('readonly',({data}) => wait(data.get(id))),
  // An image that was deleted meanwhile stays deleted. Returns how many were moved.
  move:(ids,{patientId,docId,label}) => transact('readwrite',async ({images}) => {
    let moved = 0
    for (const id of ids) {
      const image = await wait(images.get(id))
      if (!image) continue
      images.put({...image,patientId,docId,label})
      moved++
    }
    return moved
  }),
  remove:ids => transact('readwrite',({images,data}) => {
    for (const id of ids) { images.delete(id); data.delete(id) }
  }),
  // Adds what is missing, all or nothing, and never replaces an image. Returns how many were added.
  restore:entries => transact('readwrite',async ({images,data}) => {
    const known = new Set(await wait(images.getAllKeys()))
    let added = 0
    for (const {image,bytes} of entries) {
      if (known.has(image.id)) continue
      known.add(image.id)
      images.add(image)
      data.put(bytes,image.id)
      added++
    }
    return added
  }),
}
