const $ = selector => document.querySelector(selector)
const message = $('[role=alert]')
let timer, busy = false, last = '', ended = false
const headers = {'X-LanXfer':'1'}

function render(files) {
  if (last === JSON.stringify(files)) return
  last = JSON.stringify(files)
  $('#count').textContent = files.length
  const list = $('#files')
  list.replaceChildren()
  if (!files.length) {
    const p = document.createElement('p')
    p.textContent = 'Files from both devices will appear here.'
    list.append(p)
  }
  for (const file of files) {
    const link = document.createElement('a')
    link.href = '/file/' + file.id
    link.download = file.name
    const name = document.createElement('div')
    name.textContent = file.name
    const meta = document.createElement('span')
    meta.textContent = file.from + ' · ' + (file.size < 1024 ? file.size + ' B' :
      file.size < 1048576 ? Math.ceil(file.size / 1024) + ' KB' : (file.size / 1048576).toFixed(1) + ' MB')
    name.append(meta)
    const save = document.createElement('b')
    save.textContent = 'Save'
    link.append(name, save)
    list.append(link)
  }
}

async function refresh() {
  clearTimeout(timer)
  if (ended) return
  try {
    const response = await fetch('/files')
    if (response.status === 401) {
      $('#state').textContent = 'Pair device'
      $('#room').hidden = true
      $('#join').hidden = false
      return
    }
    if (!response.ok) throw Error()
    const {local, files, expires} = await response.json()
    if (ended) return
    if (local && $('#pc').hidden) {
      const info = await (await fetch('/pairing')).json()
      $('#qr').src = info.qr
      $('#address').textContent = info.url
      $('#pin').textContent = info.code
      $('#pc').hidden = false
    }
    $('#title').textContent = local ? 'Send to iPhone' : 'Send to PC'
    $('#help').textContent = local ? 'Drop files here or select them from your PC.' : 'Choose photos, videos or documents.'
    $('#state').textContent = local ? 'Session open' : 'Connected'
    $('#expiry').textContent = 'Save files before ' + new Date(expires).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}) + ' when this session ends.'
    $('#join').hidden = true
    $('#room').hidden = false
    render(files)
  } catch {
    $('#state').textContent = 'Offline'
  }
  if (!ended) timer = setTimeout(refresh, 2500)
}

async function join(code) {
  try {
    const res = await fetch('/join', {method:'POST', headers:{...headers,'X-Code':code}})
    message.textContent = res.ok ? '' : await res.json()
  } catch { message.textContent = 'Open LanXfer on your PC and try again.' }
  await refresh()
}
$('form').onsubmit = e => { e.preventDefault(); join($('#code').value) }
$('#stop').onclick = async () => {
  if (!confirm('End sharing and clear all temporary copies? Save files you need first.')) return
  const res = await fetch('/stop', {method:'POST', headers})
  if (res.ok) {
    ended = true
    clearTimeout(timer)
    $('main').hidden = true
    $('#state').textContent = 'Session ended'
  }
}

function send(file) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST','/upload')
    xhr.setRequestHeader('X-Name', encodeURIComponent(file.name))
    xhr.setRequestHeader('X-LanXfer','1')
    xhr.upload.onprogress = e => { if (e.lengthComputable) $('progress').value = e.loaded / e.total }
    xhr.onload = () => xhr.status === 201 ? resolve() : reject(Error(xhr.status === 413 ?
      'Session limit reached (2 GiB or 200 files).' : 'Upload failed. Check your connection and session.'))
    xhr.onerror = () => reject(Error('Connection lost. Please try again.'))
    xhr.send(file)
  })
}
async function upload(files) {
  if (!files.length || busy) return
  busy = true
  message.textContent = ''
  $('#choose').disabled = true
  $('progress').hidden = false
  try {
    for (const file of files) {
      $('progress').value = 0
      $('#progress').textContent = 'Sending ' + file.name
      await send(file)
    }
    $('#progress').textContent = 'Ready to save on the other device.'
  } catch (error) {
    message.textContent = error.message
    $('#progress').textContent = ''
  } finally {
    busy = false
    $('#choose').disabled = false
    $('progress').hidden = true
    $('#pick').value = ''
    await refresh()
  }
}
$('#choose').onclick = () => $('#pick').click()
$('#pick').onchange = e => upload([...e.target.files])
$('#drop').ondragover = e => { e.preventDefault(); $('#drop').classList.add('drag') }
$('#drop').ondragleave = () => $('#drop').classList.remove('drag')
$('#drop').ondrop = e => {
  e.preventDefault()
  $('#drop').classList.remove('drag')
  upload([...e.dataTransfer.files])
}
const code = location.hash.slice(1)
if (location.hash) history.replaceState(null, '', '/')
if (/^\d{8}$/.test(code)) join(code)
else refresh()
