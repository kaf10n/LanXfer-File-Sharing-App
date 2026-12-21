import {Peer,util} from 'peerjs'
import QRCode from 'qrcode'
import {setupScanner} from './scanner.js'
import {$,message,show,element,size,icon,selected,lock,busy} from './ui.js'
import {block,chunk,capacity,createSink,fingerprint,remember,remove,restore,supported} from './storage.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => alphabet[b % 32]).join('')
const code = random()
const prefix = 'lanxfer1-'
const invite = location.origin + location.pathname + '#' + code
const target = location.hash.slice(1)
if (target) history.replaceState(null,'',location.pathname)
const format = value => value.match(/.{1,4}/g).join(' ')
const files = []
const partials = []
let conn, paired = false, transfer, timeout, queuedTarget = target, hiddenCount = 0
const peer = new Peer(prefix + code,{secure:true,config:{
  iceServers:[{urls:'stun:stun.cloudflare.com:3478'}, ...util.defaultConfig.iceServers]
}})
let lastTarget = '', reconnectTimer
const networkHelp = 'Could not reach the other device. Keep both browsers open on the same Wi-Fi. Check VPN or guest network isolation.'

const stopScanner = setupScanner(join)
document.addEventListener('click',e=>{
  if (e.target.closest('[data-page]')) stopScanner()
},true)
function status(text) {
  $('#network').textContent = $('#status').textContent = text
  $('#scan').disabled = $('#connect').disabled = $('#copy').disabled = !!conn || !peer.open
  if (conn || !peer.open) stopScanner()
  $('#retry').hidden = paired || (!conn && peer.open && !lastTarget)
  $('#retry').textContent = conn ? 'Cancel pairing' : peer.open ? 'Retry connection' : 'Reconnect to pairing service'
  $('#device').hidden = $('#paired').hidden = !paired
  $('#pairing').hidden = paired
  $('#recipient').textContent = paired ? 'Paired browser • ' + format(conn.peer.slice(prefix.length)) : 'Pair on Home before sending.'
  $('#submit').textContent = paired ? 'Send' : 'Pair a device'
}
function notice(text) {
  message.textContent = text
  if (text) window.scrollTo(0,0)
}
function promptUser(title, detail, answer) {
  $('#question').textContent = title
  $('#detail').textContent = detail
  $('#prompt').hidden = false
  for (const id of ['accept','decline']) $('#'+id).onclick = () => {
    $('#prompt').hidden = true
    answer(id === 'accept')
  }
  window.scrollTo(0,0)
}
function control(type,id,extra) {
  try { conn?.send(JSON.stringify({type,id,...extra})) } catch {}
}
function idle() {
  $('#activity').hidden = true
  $('#pause').textContent = 'Pause'
  lock(false)
}
function reset(text) {
  const old = conn
  conn = null
  paired = false
  clearTimeout(timeout)
  $('#prompt').hidden = true
  const active = transfer
  if (active) void interrupt(active,text)
  else { idle(); notice(text) }
  old?.close()
  status(peer.open ? 'Ready' : 'Offline')
}
function connected() {
  clearTimeout(timeout)
  paired = true
  notice('')
  status('Connected')
  show(selected.length ? 'send':'home')
}
function attach(channel, incoming) {
  if (!channel || conn || !/^lanxfer1-[A-Z2-9]{12}$/.test(channel.peer) || channel.serialization !== 'raw') {
    channel?.close()
    return
  }
  conn = channel
  status('Pairing…')
  timeout = setTimeout(()=>reset(networkHelp),25000)
  channel.on('close',()=>{ if (conn === channel) reset('Device disconnected.') })
  channel.on('error',()=>{ if (conn === channel) reset('Connection failed. Try again.') })
  channel.on('open',()=>{
    if (conn !== channel) return
    clearTimeout(timeout)
    timeout = setTimeout(()=>reset('Approval timed out. Open both screens and try again.'),90000)
    if (incoming) {
      promptUser('Pair with this device?', 'Check that the other screen shows ' + format(channel.peer.slice(prefix.length)) + '.', ok=>{
        if (!ok) return reset('Pairing declined.')
        control('paired')
        connected()
      })
    } else status('Waiting for approval')
  })
  channel.on('data',data=>{
    if (channel !== conn) return
    try {
      if (typeof data !== 'string') return receiveBytes(data)
      if (data.length > 2048) throw Error()
      const msg = JSON.parse(data)
      if (!paired) {
        if (incoming || msg.type !== 'paired') throw Error()
        return connected()
      }
      handle(msg)
    } catch { reset('Unexpected transfer data. Pair again.') }
  })
}
function join(value) {
  if (value.includes('#')) value = value.split('#').pop()
  value = value.toUpperCase().replace(/[\s-]/g,'')
  if (!/^[A-Z2-9]{12}$/.test(value) || value === code) return notice('Enter the 12 characters shown on the other device.')
  if (conn || !peer.open) return
  lastTarget = value
  notice('')
  attach(peer.connect(prefix+value,{serialization:'raw',reliable:true}),false)
}
peer.on('open',async ()=>{
  clearTimeout(reconnectTimer)
  $('#pin').textContent = format(code)
  $('#identity').textContent = 'Your code • ' + format(code)
  if (!conn) status('Ready')
  if (queuedTarget) { join(queuedTarget); queuedTarget = '' }
  $('#qr').src = await QRCode.toDataURL(invite,{width:360,margin:3})
  $('#qr').hidden = false
})
peer.on('connection',c=>attach(c,true))
peer.on('error',err=>{
  if (!paired) reset(err.type === 'peer-unavailable' ? 'Device unavailable. Check its code and keep both tabs open.' : 'Could not connect. Check your internet connection and try again.')
})
function reconnect() {
  if (peer.destroyed) return location.reload()
  if (peer.disconnected) peer.reconnect()
}
peer.on('disconnected',()=>{
  if (!conn) status('Reconnecting…')
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(()=>{ if (!peer.destroyed) reconnect() },3000)
})
window.addEventListener('online',()=>{ if (!peer.destroyed) reconnect() })
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden && !peer.destroyed) reconnect()
})
$('#retry').onclick = ()=>{
  if (conn) return reset('Pairing cancelled.')
  if (!peer.open) return reconnect()
  join(lastTarget)
}
$('form').onsubmit = e=>{ e.preventDefault(); join($('#code').value) }
$('#copy').onclick = async ()=>{
  try {
    await navigator.clipboard.writeText(invite)
    $('#copy').textContent = 'Copied'
    setTimeout(()=>$('#copy').textContent='Copy invite link',1800)
  } catch { window.prompt('Copy this private invite',invite) }
}
$('#disconnect').onclick = ()=>reset('Disconnected.')
$('#stop').onclick = ()=>{ if (confirm('Start a new session with a new pairing code? Kept and received files stay on this device.')) location.reload() }
$('#expiry').textContent = supported() ?
  'Received files stay on this device until you remove them, 24 hours pass, or the browser reclaims the space.' :
  'This browser keeps received files in memory. Save them before closing the tab.'

function list(selector, entries, empty) {
  const area = $(selector)
  area.replaceChildren()
  if (!entries.length) area.append(element('div','card center',empty))
  for (const f of entries) {
    const row = element('div','card row')
    const image = element('i','')
    image.append(icon(f.url ? 'incoming':'send'))
    const info = element('div','grow',f.name)
    info.append(element('small','',(f.url ? 'Received':'Sent')+' • '+size(f.size)+' • '+f.time))
    row.append(image,info)
    if (f.url) {
      const link = element('a','primary','Save')
      link.href = f.url
      link.download = f.name
      row.append(link)
    }
    area.append(row)
  }
}
function renderPartials() {
  $('#partial').hidden = !partials.length
  const area = $('#checkpoints')
  area.replaceChildren()
  for (const p of partials) {
    const row = element('div','card row')
    const image = element('i','')
    image.append(icon('history'))
    const info = element('div','grow',p.name)
    info.append(element('small','',size(p.bytes)+' of '+size(p.size)+' kept on this device'))
    const drop = element('button','ghost','Remove')
    drop.onclick = async ()=>{
      await remove(p.key)
      const index = partials.indexOf(p)
      if (index >= 0) { partials.splice(index,1); render() }
    }
    row.append(image,info,drop)
    area.append(row)
  }
}
function render() {
  const inbox = files.filter(f=>f.url)
  $('#new').hidden = !inbox.length
  $('#new').replaceChildren(icon('incoming'),'Incoming ('+inbox.length+')')
  list('#inbox',inbox,'No incoming files yet')
  list('#files',files,'No completed transfers yet')
  list('#records',files.slice(0,files.length-hiddenCount),'No transfers recorded yet')
  $('#clearHistory').disabled = files.length === hiddenCount
  renderPartials()
}
$('#clearHistory').onclick = ()=>{ hiddenCount = files.length; render() }
function progress(label) {
  const t = transfer
  if (!t) return
  $('#activity').hidden = false
  $('#progress').textContent = label+' • '+t.name+' • '+size(t.size)
  $('progress').value = t.bytes / (t.size || 1)
  t.shown = t.bytes
}
function finish(text='') {
  transfer = null
  $('#prompt').hidden = true
  idle()
  notice(text)
}
function record(t, url) {
  files.unshift({name:t.name,size:t.size,url,time:new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})})
  render()
}
// Stop a transfer but keep the blocks already written, so the same file can
// resume instead of starting again.
async function interrupt(t, text) {
  const sink = t.sink
  if (transfer === t) transfer = null
  $('#prompt').hidden = true
  idle()
  if (sink) {
    try { await t.chain; await sink.close() } catch {}
    t.sink = null
    if (sink.disk) {
      if (t.committed > 0 && t.committed < t.size) {
        remember({key:t.key,name:t.name,size:t.size})
        const known = partials.find(p=>p.key === t.key)
        if (known) Object.assign(known,{name:t.name,size:t.size,bytes:t.committed,updated:Date.now()})
        else partials.unshift({key:t.key,name:t.name,size:t.size,bytes:t.committed,updated:Date.now()})
        render()
      } else if (!t.committed) await remove(t.key)
    }
  }
  notice(text || 'Transfer interrupted. Send the same file again to resume it.')
  show('transfers')
}
async function discard(t) {
  const sink = t.sink
  if (transfer === t) transfer = null
  $('#prompt').hidden = true
  idle()
  t.sink = null
  if (!sink) return
  try { await sink.close() } catch {}
  if (!sink.disk) return
  await remove(t.key)
  const index = partials.findIndex(p=>p.key === t.key)
  if (index >= 0) { partials.splice(index,1); render() }
}
async function room(bytes) {
  if (!navigator.storage?.estimate) return true
  try {
    const {usage = 0, quota = 0} = await navigator.storage.estimate()
    return !quota || quota - usage > bytes + 32 * 1024 * 1024
  } catch { return true }
}
async function offer() {
  const file = selected[0]
  if (!file || !paired || busy || !conn) return
  const t = {id:random(),name:file.name,size:file.size,bytes:0,shown:0,state:'offered',paused:false,held:false,file}
  transfer = t
  lock(true)
  show('transfers')
  $('#pause').textContent = 'Pause'
  progress('Preparing')
  try {
    t.key = await fingerprint(file)
  } catch {
    if (transfer === t) finish('Could not read that file.')
    return
  }
  if (transfer !== t) return
  progress('Waiting for approval')
  control('offer',t.id,{name:t.name,size:t.size,key:t.key})
}
// The receiver reports the offset it already holds. Blocks are written in
// 1 MiB steps, so a resume always lands on a chunk boundary.
function resume(t, offset) {
  const start = Number.isSafeInteger(offset) && offset >= 0 && offset <= t.size && offset % chunk === 0 ? offset : 0
  t.bytes = t.shown = start
  progress(start ? 'Resuming at '+size(start) : 'Sending')
  void stream(t)
}
async function stream(t) {
  t.state = 'sending'
  const file = t.file
  try {
    while (t.bytes < t.size) {
      if (transfer !== t) return
      if (t.paused || t.held) {
        await new Promise(resolve=>setTimeout(resolve,50))
        continue
      }
      if (conn.dataChannel.bufferedAmount > 512 * 1024) {
        await drained(conn.dataChannel)
        continue
      }
      const data = await file.slice(t.bytes,t.bytes+chunk).arrayBuffer()
      if (transfer !== t) return
      if (!data.byteLength) throw Error()
      conn.send(data)
      t.bytes += data.byteLength
      if (t.bytes - t.shown >= block || t.bytes === t.size) progress('Sending')
    }
    t.state = 'sent'
    control('end',t.id)
  } catch {
    if (transfer === t) reset('Transfer interrupted. Pair again and retry.')
  }
}
// Wait for the data channel to drain instead of polling on a fixed timer.
function drained(channel) {
  return new Promise(resolve=>{
    channel.bufferedAmountLowThreshold = 192 * 1024
    const done = ()=>{ channel.removeEventListener('bufferedamountlow',done); resolve() }
    channel.addEventListener('bufferedamountlow',done)
    setTimeout(done,5)
  })
}
function receiveBytes(data) {
  const t = transfer
  if (!paired || t?.state !== 'receiving') return
  if (!(data instanceof ArrayBuffer) || !data.byteLength ||
      data.byteLength !== Math.min(chunk,t.size-t.bytes) || t.fill+data.byteLength > block) throw Error()
  t.pending.set(new Uint8Array(data),t.fill)
  t.fill += data.byteLength
  t.bytes += data.byteLength
  if (t.fill === block || t.bytes === t.size) commit(t)
}
// Queue one block for the worker. The chain keeps writes ordered and bounded so
// a slow disk pauses the sender instead of filling memory.
function commit(t) {
  if (!t.fill || t.error) return
  const batch = t.fill === block ? t.pending : t.pending.slice(0,t.fill)
  t.pending = new Uint8Array(block)
  t.fill = 0
  t.depth++
  t.chain = t.chain
    .then(()=>t.error ? null : t.sink.write(t.committed,batch.buffer))
    .then(n=>{
      if (n === null) return
      t.committed = n
      if (transfer === t && (t.bytes - t.shown >= block || t.committed === t.size)) progress(t.userHeld ? 'Paused' : 'Receiving')
    })
    .finally(()=>{
      t.depth--
      if (t.held && t.depth < 2) { t.held = false; if (!t.userHeld) control('go',t.id) }
    })
    .catch(err=>{
      t.error ||= err
      if (transfer === t) {
        control('cancel',t.id)
        void interrupt(t,'Storage write failed. Free space and retry.')
      }
    })
  if (t.depth > 3 && !t.held) { t.held = true; control('hold',t.id) }
}
async function accept(t) {
  try {
    let sink = createSink()
    let offset
    try { offset = await sink.open(t.key,t.size) }
    catch (err) {
      await sink.close().catch(()=>{})
      sink = createSink(false)
      offset = await sink.open(t.key,t.size)
      notice('This browser cannot keep files on disk, so the transfer stays in memory.')
    }
    const fits = sink.disk ? await room(t.size-offset) :
      files.filter(f=>f.url).reduce((sum,f)=>sum+f.size,0)+t.size <= capacity
    if (transfer !== t) return sink.close()
    if (!fits) {
      await sink.close()
      control('full',t.id)
      return finish('This browser cannot receive a file that large.')
    }
    t.sink = sink
    t.committed = t.bytes = t.shown = offset
    t.state = 'receiving'
    $('#pause').textContent = 'Pause'
    show('transfers')
    if (sink.disk) remember({key:t.key,name:t.name,size:t.size})
    progress(offset ? 'Resuming at '+size(offset) : 'Receiving')
    control('accept',t.id,{offset})
  } catch (err) {
    control('cancel',t.id)
    void interrupt(t,'Could not start the receive: '+err.message)
  }
}
async function complete(t) {
  t.state = 'finishing'
  commit(t)
  await t.chain
  if (transfer !== t) return
  const sink = t.sink
  if (t.error) return void interrupt(t,'Could not save the file: '+t.error.message)
  if (t.committed !== t.size) return void interrupt(t,'The transfer stopped early. Send the same file again to resume it.')
  try {
    await sink.close()
    if (sink.disk) remember({key:t.key,name:t.name,size:t.size},true)
    const index = partials.findIndex(p=>p.key === t.key)
    if (index >= 0) { partials.splice(index,1); render() }
    record(t,URL.createObjectURL(await sink.file()))
    control('saved',t.id)
    finish()
  } catch (err) {
    void interrupt(t,'Could not save the file: '+err.message)
  }
}
function handle(msg) {
  const {type,id} = msg
  if (type === 'offer') {
    if (!msg.key) return reset('The other device is on an older release. Reload LanXfer on both devices and pair again.')
    if (typeof id !== 'string' || !/^[A-Z2-9]{12}$/.test(id) ||
        typeof msg.key !== 'string' || !/^[a-f0-9]{64}$/.test(msg.key) ||
        typeof msg.name !== 'string' || !msg.name || msg.name.length > 255 || /[\\/\x00-\x1f]/.test(msg.name) ||
        !Number.isSafeInteger(msg.size) || msg.size < 0) throw Error()
    if (busy) return control('busy',id)
    const t = {state:'pending',id,key:msg.key,name:msg.name,size:msg.size,bytes:0,committed:0,fill:0,
      pending:new Uint8Array(block),chain:Promise.resolve(),depth:0,shown:0,error:null,held:false,userHeld:false}
    transfer = t
    lock(true)
    promptUser('Incoming file',msg.name+' • '+size(msg.size),ok=>{
      if (transfer !== t) return
      if (!ok) { control('declined',id); return finish('Declined.') }
      void accept(t)
    })
    return
  }
  const t = transfer
  if (!t || id !== t.id) return
  if (type === 'cancel') return void interrupt(t,'Transfer cancelled by the other device. Send the same file again to resume it.')
  if (t.state === 'offered') {
    if (type === 'accept') return resume(t,msg.offset)
    if (type === 'busy') return finish('The other device is busy. Try again.')
    if (type === 'full') return finish('The other device does not have room for that file.')
    if (type === 'declined') return finish('File declined.')
    throw Error()
  }
  if (type === 'hold') { t.held = true; return progress('Paused by the other device') }
  if (type === 'go') { t.held = false; return progress(t.paused ? 'Paused' : 'Sending') }
  if (type === 'saved' && ['sending','sent'].includes(t.state)) {
    record(t)
    selected.shift()
    finish()
    if (selected.length) offer()
    return
  }
  if (type === 'end' && t.state === 'receiving' && t.bytes === t.size) return void complete(t)
  throw Error()
}
$('#pause').onclick = ()=>{
  const t = transfer
  if (!t) return
  if (t.state === 'sending') {
    t.paused = !t.paused
    $('#pause').textContent = t.paused ? 'Resume' : 'Pause'
    return progress(t.paused ? 'Paused' : 'Sending')
  }
  if (t.state === 'receiving' && paired) {
    t.userHeld = !t.userHeld
    $('#pause').textContent = t.userHeld ? 'Resume' : 'Pause'
    if (!t.userHeld) t.held = false
    control(t.userHeld ? 'hold' : 'go',t.id)
    return progress(t.userHeld ? 'Paused' : 'Receiving')
  }
}
$('#cancel').onclick = ()=>{
  const t = transfer
  if (!t) return
  if (paired) control('cancel',t.id)
  void discard(t)
  finish('Transfer cancelled.')
  if (selected.length) show('send')
}
$('#submit').onclick = ()=>{
  if (!paired) return show('home')
  if (!busy && selected.length) void offer()
}
show('home')
status('Connecting…')
render()
void restore().then(entries=>{
  for (const entry of entries) {
    if (entry.complete && entry.url) files.push({name:entry.name,size:entry.size,url:entry.url,time:'Earlier'})
    else if (entry.bytes < entry.size) partials.push(entry)
  }
  render()
}).catch(()=>{})
if (navigator.storage?.persist) navigator.storage.persist().catch(()=>{})
