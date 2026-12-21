export const block = 1024 * 1024
export const chunk = 65536
// Browsers without a private file system keep received files in memory.
export const capacity = 128 * 1024 * 1024
const prefix = 'lanxfer-v2:'
const lifetime = 24 * 3600 * 1000
const edge = 64 * 1024

export function supported() {
  return typeof navigator !== 'undefined' && !!navigator.storage?.getDirectory && typeof Worker === 'function'
}

// Cheap identity for resume. Reading every block would take minutes on a large
// video, so the first and last 64 KiB stand in for the rest: a different file
// has to match name, size, modification time and both edges to collide.
export async function fingerprint(file) {
  const head = new Uint8Array(await file.slice(0,edge).arrayBuffer())
  const tail = new Uint8Array(await file.slice(Math.max(edge,file.size-edge)).arrayBuffer())
  const name = new TextEncoder().encode(`v2|${file.size}|${file.lastModified || 0}|${file.name}`)
  const bytes = new Uint8Array(name.byteLength + head.byteLength + tail.byteLength)
  bytes.set(name,0)
  bytes.set(head,name.byteLength)
  bytes.set(tail,name.byteLength + head.byteLength)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
}

function writer() {
  const worker = new Worker('./disk.js')
  const replies = []
  let broken = false
  worker.onerror = () => {
    broken = true
    for (const {reject} of replies.splice(0)) reject(Error('Storage unavailable'))
  }
  worker.onmessage = ({data})=>{
    const task = replies.shift()
    if (!task) return
    if (data.error) task.reject(Error(data.text || data.error))
    else task.resolve(data.value)
  }
  function call(op,args={}) {
    if (broken) return Promise.reject(Error('Storage unavailable'))
    return new Promise((resolve,reject)=>{
      replies.push({resolve,reject})
      worker.postMessage({op,...args},args.data ? [args.data] : [])
    })
  }
  let closing
  return {
    open: (key,size)=>call('open',{key,size,unit:block}),
    write: (offset,data)=>call('write',{offset,data}),
    close: ()=> closing ||= call('close').finally(()=>worker.terminate())
  }
}

// A sink writes committed blocks in order and hands back a file at the end.
// open() returns the offset the next block belongs at, so an interrupted
// transfer continues where the disk left off.
export function createSink(disk = supported()) {
  if (disk) {
    try {
      const handle = writer()
      let key
      return {
        disk: true,
        open: (name,size)=>{ key = name; return handle.open(name,size) },
        write: (offset,data)=>handle.write(offset,data),
        close: ()=>handle.close(),
        file: ()=>storedFile(key)
      }
    } catch { /* fall through to memory */ }
  }
  const parts = []
  return {
    disk: false,
    open: async ()=>0,
    async write(offset,data) {
      parts.push(new Uint8Array(data))
      return offset + data.byteLength
    },
    async close() {},
    async file() { return new Blob(parts,{type:'application/octet-stream'}) }
  }
}

export async function directory() {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle('lanxfer-v2',{create:true})
}
export async function storedFile(key) {
  const dir = await directory()
  const handle = await dir.getFileHandle(key)
  return handle.getFile()
}
export function remember({key,name,size},complete=false) {
  try {
    localStorage.setItem(prefix+key,JSON.stringify({key,name,size,complete,updated:Date.now()}))
  } catch { /* private mode: the file still receives, resume metadata is lost */ }
}
export async function remove(key) {
  try {
    const dir = await directory()
    try { await dir.removeEntry(key) }
    catch (e) { if (e.name !== 'NotFoundError') throw e }
  } catch { /* no private file system */ }
  localStorage.removeItem(prefix+key)
}
export async function restore() {
  const entries = []
  for (const id of Object.keys(localStorage).filter(k=>k.startsWith(prefix))) {
    try {
      const meta = JSON.parse(localStorage.getItem(id))
      if (!meta || !/^[a-f0-9]{64}$/.test(meta.key) || id !== prefix+meta.key) continue
      if (Date.now()-meta.updated > lifetime) { await remove(meta.key); continue }
      const file = await storedFile(meta.key)
      const complete = !!meta.complete && file.size === meta.size
      // Torn tail blocks are dropped by the worker when the next offer arrives.
      entries.push({...meta,complete,bytes:complete ? file.size : file.size - file.size % block,
        url:complete ? URL.createObjectURL(file) : null})
    } catch (err) {
      if (err.name === 'NotFoundError') localStorage.removeItem(id)
    }
  }
  return entries.sort((a,b)=>b.updated-a.updated)
}
