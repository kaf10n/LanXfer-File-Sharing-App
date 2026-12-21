import {Peer} from 'peerjs'
import QRCode from 'qrcode'
import {$,message,show,element,size,icon,selected,lock,busy} from './ui.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => alphabet[b % 32]).join('')
const code = random()
const prefix = 'lanxfer1-'
const invite = location.origin + location.pathname + '#' + code
const target = location.hash.slice(1)
if (target) history.replaceState(null,'',location.pathname)
const format = value => value.match(/.{1,4}/g).join(' ')
const limit = 128 * 1024 * 1024
const chunk = 16384
const files = []
let conn, paired = false, transfer, timeout, queuedTarget = target, hiddenCount = 0
const peer = new Peer(prefix + code,{secure:true})

function status(text) {
  $('#network').textContent = $('#status').textContent = text
  $('#connect').disabled = $('#copy').disabled = !!conn || !peer.open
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
function control(type,id) { conn.send(JSON.stringify({type,id})) }
function reset(text) {
  const old = conn
  conn = null
  paired = false
  clearTimeout(timeout)
  $('#prompt').hidden = true
  if (transfer) finish()
  old?.close()
  status(peer.open ? 'Ready' : 'Offline')
  notice(text)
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
  timeout = setTimeout(()=>reset('Pairing timed out. Try again on the same Wi-Fi.'),60000)
  channel.on('close',()=>{ if (conn === channel) reset('Device disconnected.') })
  channel.on('error',()=>{ if (conn === channel) reset('Connection failed. Try again.') })
  channel.on('open',()=>{
    if (conn !== channel) return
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
  value = value.toUpperCase().replace(/[\s-]/g,'')
  if (!/^[A-Z2-9]{12}$/.test(value) || value === code) return notice('Enter the 12 characters shown on the other device.')
  if (conn || !peer.open) return
  notice('')
  attach(peer.connect(prefix+value,{serialization:'raw',reliable:true}),false)
}
peer.on('open',async ()=>{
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
peer.on('disconnected',()=>{
  if (!conn) status('Reconnecting…')
  setTimeout(()=>{ if (peer.disconnected && !peer.destroyed) peer.reconnect() },3000)
})
$('form').onsubmit = e=>{ e.preventDefault(); join($('#code').value) }
$('#copy').onclick = async ()=>{
  try {
    await navigator.clipboard.writeText(invite)
    $('#copy').textContent = 'Copied'
    setTimeout(()=>$('#copy').textContent='Copy invite link',1800)
  } catch { window.prompt('Copy this private invite',invite) }
}
$('#disconnect').onclick = ()=>reset('Disconnected.')
$('#stop').onclick = ()=>{ if (confirm('Discard unsaved transfers and get a new pairing code?')) location.reload() }
$('#expiry').textContent = 'Up to 128 MiB received per tab. Save files and reset to free space.'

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
function render() {
  const inbox = files.filter(f=>f.url)
  $('#new').hidden = !inbox.length
  $('#new').replaceChildren(icon('incoming'),'Incoming ('+inbox.length+')')
  list('#inbox',inbox,'No incoming files yet')
  list('#files',files,'No completed transfers yet')
  list('#records',files.slice(0,files.length-hiddenCount),'No transfers recorded yet')
  $('#clearHistory').disabled = files.length === hiddenCount
}
$('#clearHistory').onclick = ()=>{ hiddenCount = files.length; render() }
function progress(label) {
  $('#activity').hidden = false
  $('#progress').textContent = label+' • '+transfer.name+' • '+size(transfer.size)
  $('progress').value = transfer.bytes / (transfer.size || 1)
}
function finish(text='') {
  transfer = null
  $('#activity').hidden = $('#prompt').hidden = true
  lock(false)
  notice(text)
}
function record(url) {
  files.unshift({name:transfer.name,size:transfer.size,url,time:new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})})
  render()
}
function offer() {
  const file = selected[0]
  if (file.size > limit) return finish('Choose a file up to 128 MiB.')
  transfer = {id:random(),name:file.name,size:file.size,bytes:0,state:'offered'}
  lock(true)
  show('transfers')
  progress('Waiting for approval')
  conn.send(JSON.stringify({type:'offer',id:transfer.id,name:file.name,size:file.size}))
}
async function stream(t) {
  t.state = 'sending'
  try {
    while (t.bytes < t.size) {
      if (transfer !== t) return
      if (conn.dataChannel.bufferedAmount > 512 * 1024) {
        await new Promise(resolve=>setTimeout(resolve,20))
        continue
      }
      const data = await selected[0].slice(t.bytes,t.bytes+chunk).arrayBuffer()
      if (transfer !== t) return
      if (!data.byteLength) throw Error()
      conn.send(data)
      t.bytes += data.byteLength
      progress('Sending')
    }
    t.state = 'sent'
    control('end',t.id)
  } catch { if (transfer === t) reset('Transfer interrupted. Pair again and retry.') }
}
function receiveBytes(data) {
  const t = transfer
  if (!paired || t?.state !== 'receiving') return
  if (!(data instanceof ArrayBuffer) || data.byteLength !== Math.min(chunk,t.size-t.bytes) || !data.byteLength) throw Error()
  t.parts.push(data)
  t.bytes += data.byteLength
  progress('Receiving')
}
function handle(msg) {
  const {type,id} = msg
  if (type === 'offer') {
    if (typeof id !== 'string' || !/^[A-Z2-9]{12}$/.test(id) ||
        typeof msg.name !== 'string' || !msg.name || msg.name.length > 255 || /[\\/\x00-\x1f]/.test(msg.name) ||
        !Number.isSafeInteger(msg.size) || msg.size < 0) throw Error()
    if (busy) return control('busy',id)
    if (files.filter(f=>f.url).reduce((sum,f)=>sum+f.size,0)+msg.size > limit) return control('full',id)
    transfer = {state:'pending',id,name:msg.name,size:msg.size,bytes:0,parts:[]}
    lock(true)
    promptUser('Incoming file',msg.name+' • '+size(msg.size),ok=>{
      if (!ok) { control('declined',id); return finish('Declined.') }
      transfer.state = 'receiving'
      show('transfers')
      progress('Receiving')
      control('accept',id)
    })
    return
  }
  const t = transfer
  if (!t || id !== t.id) return
  if (type === 'cancel') return finish('Transfer cancelled by peer.')
  if (t.state === 'offered') {
    if (type === 'accept') return void stream(t)
    if (type === 'busy') return finish('The other device is busy. Try again.')
    if (type === 'full') return finish('The receiver needs to save files and reset the session.')
    if (type === 'declined') return finish('File declined.')
  }
  if (type === 'end' && t.state === 'receiving' && t.bytes === t.size) {
    record(URL.createObjectURL(new Blob(t.parts,{type:'application/octet-stream'})))
    control('saved',id)
    return finish()
  }
  if (type === 'saved' && t.state === 'sent') {
    record()
    selected.shift()
    finish()
    if (selected.length) offer()
    return
  }
  throw Error()
}
$('#cancel').onclick = ()=>{ if (transfer) { control('cancel',transfer.id); finish('Transfer cancelled.') } }
$('#submit').onclick = ()=>{
  if (!paired) return show('home')
  if (!busy && selected.length) offer()
}
show('home')
status('Connecting…')
render()
