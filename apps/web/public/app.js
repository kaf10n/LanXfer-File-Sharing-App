const $ = selector => document.querySelector(selector)
const all = selector => document.querySelectorAll(selector)
const message = $('[role=alert]')
const headers = {'X-LanXfer':'1'}
const titles = {home:'Home', send:'Send', incoming:'Incoming', pair:'Pair a device',
  transfers:'Transfers', history:'History', settings:'Settings'}
let timer, busy = false, ended = false, local = false, request, cancelled
let selected = [], files = [], session, last = '', refreshing = false

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
for (const el of all('[data-icon]')) el.prepend(icon(el.dataset.icon))

function show(page) {
  $('#pc').hidden = !local
  $(page === 'home' ? '#pairSlot' : '#pair').prepend($('#pc'))
  for (const section of all('#room > section')) section.hidden = section.id !== page
  for (const button of all('nav button')) {
    const active = button.dataset.page === page ||
      (button.dataset.page === 'settings' && innerWidth < 760 && ['pair','incoming'].includes(page))
    if (active) button.setAttribute('aria-current','page')
    else button.removeAttribute('aria-current')
  }
  $('h1').textContent = titles[page]
  window.scrollTo(0,0)
}
for (const b of all('[data-page]')) b.onclick = () => show(b.dataset.page)

function settings() {
  const light = !$('#dark').checked
  document.documentElement.classList.toggle('light', light)
  document.documentElement.classList.toggle('reduce', $('#motion').checked)
  document.documentElement.style.fontSize = $('#size').value
  $('meta[name=theme-color]').content = light ? '#faf9f6' : '#121110'
  $('#theme').replaceChildren(icon(light ? 'moon':'sun'),light ? 'Dark':'Light')
  localStorage.theme = light ? 'light':'dark'
  localStorage.scale = $('#size').value
  localStorage.motion = String($('#motion').checked)
}
$('#dark').checked = localStorage.theme !== 'light'
$('#size').value = localStorage.scale || '100%'
$('#motion').checked = localStorage.motion === 'true'
$('#theme').onclick = () => { $('#dark').checked = !$('#dark').checked; settings() }
for (const field of all('#settings input,#settings select')) field.onchange = settings
settings()

function size(bytes) {
  return bytes < 1024 ? bytes + ' B' : bytes < 1048576 ?
    Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'
}
function element(tag, cls, text) {
  const el = document.createElement(tag)
  el.className = cls
  if (text) el.textContent = text
  return el
}
function list(target, entries, empty) {
  const area = $(target)
  area.replaceChildren()
  if (!entries.length) area.append(element('div','card center',empty))
  for (const file of entries) {
    const row = element('div','card row')
    const image = element('i','')
    image.append(icon(file.from === (local ? 'PC':'Phone') ? 'send':'incoming'))
    const info = element('div','grow',file.name)
    const when = file.time ? ' • ' + new Date(file.time).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}) : ''
    info.append(element('small','',file.from + ' • ' + size(file.size) + when))
    const link = element('a','primary','Save')
    link.href = '/file/' + file.id
    link.download = file.name
    row.append(image, info, link)
    area.append(row)
  }
}
function render() {
  const incoming = files.filter(f => f.from !== (local ? 'PC':'Phone'))
  $('#new').hidden = !incoming.length
  $('#new').replaceChildren(icon('incoming'),'Incoming (' + incoming.length + ')')
  list('#inbox',incoming,'No incoming files yet')
  list('#files',files,'No shared files yet')
  const history = files.filter(f => f.time > Number(localStorage.cleared || 0))
  list('#records',history,'No transfers recorded yet')
  $('#clearHistory').disabled = !history.length
}
$('#clearHistory').onclick = () => {
  localStorage.cleared = String(files[0]?.time || 0)
  render()
}

async function refresh() {
  if (ended || refreshing) return
  clearTimeout(timer)
  refreshing = true
  try {
    const response = await fetch('/files')
    if (response.status === 401) {
      $('nav').hidden = $('#room').hidden = true
      $('#join').hidden = false
      $('h1').textContent = titles.pair
      return
    }
    if (!response.ok) throw Error()
    const data = await response.json()
    if (ended) return
    local = data.local
    if (session !== data.expires) {
      if (local) {
        const info = await (await fetch('/pairing')).json()
        $('#qr').src = info.qr
        $('#address').textContent = info.url
        $('#pin').textContent = info.code
      }
      session = data.expires
      $('#paired').hidden = local
      $('#stop').hidden = !local
      $('#identity').textContent = local ? 'Windows PC' : 'Safari • ' + location.host
      $('#expiry').textContent = 'Save files before ' + new Date(session).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}) + ' when this session ends.'
      $('#join').hidden = true
      $('nav').hidden = $('#room').hidden = false
      show('home')
    }
    const peers = local ? data.phones : 1
    $('#peers').textContent = peers
    $('#device').hidden = !peers
    $('#empty').hidden = !!peers
    $('#platform').replaceChildren(icon(local ? 'phone':'desktop'))
    $('#peer').textContent = local ? (peers > 1 ? peers + ' phones' : 'Phone') : 'Windows PC'
    $('#info').replaceChildren(local ? 'Web session' : location.host, element('span','badge','● Connected'))
    $('#recipient').textContent = 'All browsers in this session • ' + (local ? $('#address').textContent : location.host)
    $('#status').textContent = local ? 'Session open' : 'Connected'
    if (last !== JSON.stringify(data.files)) {
      files = data.files
      last = JSON.stringify(files)
      render()
    }
    if (message.dataset.network) { message.textContent = ''; delete message.dataset.network }
  } catch {
    $('#status').textContent = 'Offline'
    $('#device').hidden = true
    $('#peers').textContent = '0'
    message.dataset.network = 'true'
    message.textContent = 'Connection lost. Check that LanXfer is running on your PC.'
  } finally {
    refreshing = false
    if (!ended) timer = setTimeout(refresh, 2500)
  }
}
$('#refresh').onclick = async () => {
  $('#refresh').disabled = true
  await refresh()
  $('#refresh').replaceChildren(icon('check'),'Updated')
  setTimeout(() => { $('#refresh').disabled = false; $('#refresh').replaceChildren(icon('refresh'),'Refresh') },1000)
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
    $('nav').hidden = $('#room').hidden = true
    $('h1').textContent = 'Session ended'
  }
}

function selection() {
  $('#summary').replaceChildren(icon('file'), selected.length ?
    selected.length + ' selected • ' + size(selected.reduce((n,f) => n+f.size,0)) : 'No files or folders selected')
  $('#total').textContent = 'Files (' + selected.length + ')'
  $('#submit').disabled = $('#clear').disabled = !selected.length || busy
  $('#selection').replaceChildren()
  for (const file of selected) {
    const row = element('div','row')
    const remove = element('button','ghost')
    remove.append(icon('close'))
    remove.setAttribute('aria-label','Remove ' + file.name)
    remove.disabled = busy
    remove.onclick = () => { selected.splice(selected.indexOf(file),1); selection() }
    row.append(element('span','grow',file.name),size(file.size),remove)
    $('#selection').append(row)
  }
}
$('#clear').onclick = () => { selected = []; selection() }
for (const button of all('[data-pick]')) {
  button.onclick = () => {
    show('send')
    const input = $('#' + button.dataset.pick)
    if (input.id === 'folder' && !('webkitdirectory' in input)) {
      message.textContent = 'This browser cannot choose folders. Select a ZIP file instead.'
      return
    }
    input.click()
  }
}
$('#pick').onchange = e => { selected.push(...e.target.files); e.target.value = ''; selection() }
$('#folder').onchange = async e => {
  const entries = [...e.target.files]
  e.target.value = ''
  if (!entries.length) return
  busy = true
  selection()
  message.textContent = 'Preparing folder…'
  try {
    if (entries.reduce((n,f) => n + f.size,0) > 64 * 1024 ** 2) throw Error('For folders over 64 MB, create a ZIP in Files first.')
    const contents = Object.create(null)
    for (const file of entries) contents[file.webkitRelativePath || file.name] = new Uint8Array(await file.arrayBuffer())
    const zip = fflate.zipSync(contents, {level:0})
    selected.push(new File([zip],(entries[0].webkitRelativePath.split('/')[0] || 'Folder') + '.zip'))
    message.textContent = ''
  } catch (err) { message.textContent = err.message }
  finally { busy = false; selection() }
}
selection()
document.ondragover = e => { e.preventDefault(); $('main').classList.add('drag') }
document.ondragleave = () => $('main').classList.remove('drag')
document.ondrop = e => {
  e.preventDefault()
  $('main').classList.remove('drag')
  if (busy || $('#room').hidden) return
  selected.push(...e.dataTransfer.files)
  selection()
  show('send')
}

function send(file) {
  return new Promise((resolve, reject) => {
    const xhr = request = new XMLHttpRequest()
    xhr.open('POST','/upload')
    xhr.setRequestHeader('X-Name', encodeURIComponent(file.name))
    xhr.setRequestHeader('X-LanXfer','1')
    xhr.upload.onprogress = e => { if (e.lengthComputable) $('progress').value = e.loaded / e.total }
    xhr.onload = () => xhr.status === 201 ? resolve() : reject(Error(xhr.status === 413 ?
      'Session limit reached (2 GiB or 200 files).' : 'Upload failed. Check your connection and session.'))
    xhr.onerror = () => reject(Error('Connection lost. Please try again.'))
    xhr.onabort = () => reject(Error('Transfer cancelled.'))
    xhr.send(file)
  })
}
$('#cancel').onclick = () => { cancelled = true; request?.abort() }
$('#submit').onclick = async () => {
  if (!selected.length || busy) return
  busy = true
  cancelled = false
  selection()
  show('transfers')
  message.textContent = ''
  $('#activity').hidden = false
  for (const b of all('[data-pick]')) b.disabled = true
  try {
    while (selected.length && !cancelled) {
      $('progress').value = 0
      $('#progress').textContent = 'Sending ' + selected[0].name
      await send(selected[0])
      selected.shift()
    }
  } catch (error) { message.textContent = error.message }
  finally {
    busy = false
    request = null
    for (const b of all('[data-pick]')) b.disabled = false
    $('#activity').hidden = true
    selection()
    await refresh()
  }
}
const code = location.hash.slice(1)
if (location.hash) history.replaceState(null, '', '/')
if (/^\d{8}$/.test(code)) join(code)
else refresh()
