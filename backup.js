// Binary .folio v1: authenticated header, 16-byte salt, 12-byte IV and AES-GCM
// ciphertext (including its 128-bit tag). The version fixes all KDF parameters.
// The encrypted payload is an ordinary UTF-8 Folio JSON backup.
const encoder = new TextEncoder()
const header = encoder.encode('Folio encrypted backup v1\n')
const saltEnd = header.length + 16, ivEnd = saltEnd + 12

export function isProtected(bytes) {
  return header.every((value,i) => bytes[i] === value)
}

async function derive(password,salt,usage) {
  const base = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},
    base,{name:'AES-GCM',length:256},false,[usage])
}
const params = iv => ({name:'AES-GCM',iv,additionalData:header,tagLength:128})

export async function protect(text,password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(password,salt,'encrypt')
  const data = await crypto.subtle.encrypt(params(iv),key,encoder.encode(text))
  return new Blob([header,salt,iv,data],{type:'application/octet-stream'})
}

export async function unlock(bytes,password) {
  if (!isProtected(bytes) || bytes.length <= ivEnd+16) throw new Error('Incomplete backup')
  const key = await derive(password,bytes.subarray(header.length,saltEnd),'decrypt')
  const data = await crypto.subtle.decrypt(params(bytes.subarray(saltEnd,ivEnd)),key,bytes.subarray(ivEnd))
  return new TextDecoder('utf-8',{fatal:true}).decode(data)
}
