// Dedicated worker. One exclusive OPFS writer per active receive.
// Safari only exposes synchronous access handles inside a worker.
let handle
let cursor = 0
let dirty = 0
let unit = 1 << 20

async function close() {
  const file = handle
  handle = null
  if (!file) return
  // A tab that is killed loses nothing the page cache holds, so batching
  // flushes is safe and much faster than syncing every block.
  try { if (dirty) await file.flush() } catch {}
  dirty = 0
  await file.close()
}

async function run({op, key, size, unit:step, data, offset}) {
  if (op === 'open') {
    await close()
    unit = step
    const root = await navigator.storage.getDirectory()
    const dir = await root.getDirectoryHandle('lanxfer-v2',{create:true})
    const file = await dir.getFileHandle(key,{create:true})
    const access = await file.createSyncAccessHandle()
    handle = access
    const stored = await access.getSize()
    // Resume only on whole blocks. A crash or a full disk can leave a torn one.
    cursor = stored > size ? 0 : stored - stored % unit
    if (cursor !== stored) await access.truncate(cursor)
    return cursor
  }
  if (op === 'write') {
    if (!handle) throw Error('No open file')
    if (offset !== cursor) throw Error('Unexpected offset')
    const written = handle.write(data,{at:cursor})
    if (written !== data.byteLength) {
      await handle.truncate(cursor)
      throw Error('Disk full')
    }
    cursor += written
    dirty += written
    if (dirty >= 8 * unit) {
      await handle.flush()
      dirty = 0
    }
    return cursor
  }
  await close()
  return cursor
}

// Keep one operation in flight. The page awaits every reply, so a failed write
// stops the transfer instead of silently dropping the rest of the file.
let queue = Promise.resolve()
onmessage = ({data}) => {
  queue = queue.then(async () => {
    try { postMessage({value:await run(data)}) }
    catch (err) {
      await close().catch(()=>{})
      postMessage({error:err.name,text:err.message})
    }
  })
}
