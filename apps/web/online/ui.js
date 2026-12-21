import {zipSync} from 'fflate'
const $ = selector => document.querySelector(selector)
const all = selector => document.querySelectorAll(selector)
const message = $('[role=alert]')
const titles = {home:'LanXfer', send:'Send', incoming:'Incoming', pair:'Pair a device',
  transfers:'Transfers', history:'History', settings:'Settings'}
let busy = false
let selected = []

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
  $(page === 'home' ? '#pairSlot' : '#pair').prepend($('#pairing'))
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
  if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(2) + ' GiB'
  return bytes < 1024 ? bytes + ' B' : bytes < 1048576 ?
    Math.ceil(bytes / 1024) + ' KiB' : (bytes / 1048576).toFixed(1) + ' MiB'
}
function element(tag, cls, text) {
  const el = document.createElement(tag)
  el.className = cls
  if (text) el.textContent = text
  return el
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
$('#clear').onclick = () => { selected.length = 0; selection() }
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
    const zip = zipSync(contents, {level:0})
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

function lock(value) {
  busy = value
  for (const button of all('[data-pick]')) button.disabled = value
  selection()
}
export { $,message,show,element,size,icon,selected,lock,busy }
