import jsQR from 'jsqr'

const codePattern = /^[A-HJ-NP-Z2-9]{12}$/
const invites = new Set([
  'https://kaf10n.github.io/LanXfer-File-Sharing-App/',
  'https://lanxfer.elizabeth-mi-8970.chatgpt.site/'
])
const normalize = path => path.replace(/\/index\.html$/, '/')
const invalidHint = 'That QR is not a LanXfer invite. Open Pair on the other device and scan the QR shown there.'
const deniedHint = 'Camera access is blocked. Allow camera for LanXfer in Safari settings, then try again.'

function readInvite(text) {
  let url
  try { url = new URL(String(text).trim()) } catch { return '' }
  if (url.username || url.password || url.search) return ''
  const page = url.origin + normalize(url.pathname)
  if (page !== location.origin + normalize(location.pathname) && !invites.has(page)) return ''
  const code = url.hash.slice(1)
  return codePattern.test(code) ? code : ''
}

export function setupScanner(onCode) {
  const scan = document.getElementById('scan')
  const panel = document.getElementById('scanner')
  const video = document.getElementById('preview')
  const hint = document.getElementById('scanHint')
  const cancel = document.getElementById('cancelScan')
  const canvas = document.createElement('canvas')
  let context = null
  let stream = null, token = 0, timer = 0, active = false

  const say = text => { if (hint.textContent !== text) hint.textContent = text }

  function release() {
    token++
    active = false
    clearTimeout(timer)
    timer = 0
    if (stream) for (const track of stream.getTracks()) track.stop()
    stream = null
    video.hidden = true
    scan.hidden = false
    video.pause()
    video.srcObject = null
  }
  function stop() {
    release()
    panel.hidden = true
    say('')
  }
  function fail(text) {
    release()
    say(text)
  }
  function tick(mine) {
    if (mine !== token) return
    try {
      const width = video.videoWidth, height = video.videoHeight
      if (!width || !height) {
        timer = setTimeout(() => tick(mine), 120)
        return
      }
      context ||= canvas.getContext('2d', {willReadFrequently: true})
      if (!context) return fail('The camera preview is unavailable here. Enter the code or open the invite link instead.')
      const scale = Math.min(1, 640 / Math.max(width, height))
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
      context.drawImage(video, 0, 0, w, h)
      const found = jsQR(context.getImageData(0, 0, w, h).data, w, h)
      if (found) {
        const code = readInvite(found.data)
        if (code) {
          stop()
          onCode(code)
          return
        }
        say(invalidHint)
      }
      timer = setTimeout(() => tick(mine), 240)
    } catch {
      if (mine === token) fail('The camera stopped unexpectedly. Close other camera apps and try again.')
    }
  }
  async function start() {
    if (active) return
    release()
    const mine = token
    active = true
    scan.hidden = true
    video.hidden = false
    panel.hidden = false
    panel.scrollIntoView({block:'nearest'})
    if (!navigator.mediaDevices?.getUserMedia) {
      return fail('This browser cannot use the camera. Enter the code or open the invite link instead.')
    }
    say('Point the camera at the pairing QR code.')
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}
      })
      if (mine !== token) {
        for (const track of media.getTracks()) track.stop()
        return
      }
      stream = media
      media.getVideoTracks()[0]?.addEventListener('ended',()=>{
        if (mine === token) fail('Camera stopped. Tap Scan QR code to retry.')
      })
      video.muted = true
      video.playsInline = true
      video.setAttribute('playsinline', '')
      video.srcObject = media
      await video.play()
      if (mine !== token) return
      tick(mine)
    } catch (err) {
      if (mine !== token) return
      const name = err?.name
      fail(name === 'NotAllowedError' || name === 'SecurityError' ? deniedHint :
        name === 'NotFoundError' || name === 'OverconstrainedError' ?
          'No usable camera was found. Enter the code or open the invite link instead.' :
          'Could not start the camera. Close other camera apps and try again.')
    }
  }

  const visibility = () => { if (document.hidden && !panel.hidden) stop() }
  const pagehide = () => { if (!panel.hidden) stop() }
  scan.addEventListener('click', start)
  cancel.addEventListener('click', stop)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', pagehide)
  return stop
}
