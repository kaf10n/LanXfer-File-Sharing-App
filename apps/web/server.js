const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs')
const { randomBytes, randomInt } = require('node:crypto')
const { pipeline } = require('node:stream/promises')
const QR = require('qrcode')

const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript'],
  '/icons.js': ['icons.js', 'text/javascript'],
  '/zip.js': ['../node_modules/fflate/umd/index.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.png': ['icon.png', 'image/png']
}

function createRoom(ip, port = 8787) {
  const pc = 'http://127.0.0.1:' + port
  const url = 'http://' + ip + ':' + port
  const code = String(randomInt(10000000, 100000000))
  const key = randomBytes(24).toString('hex')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lanxfer-'))
  const items = new Map()
  const phones = new Map()
  const expires = Date.now() + 2 * 60 * 60 * 1000
  let bytes = 0, attempts = 0, reset = 0, active = 0
  const limit = 2 ** 31

  async function route(req, res) {
    const local = req.socket.localAddress === '127.0.0.1'
    const origin = local ? pc : url
    const p = req.url
    const reply = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json'})
      res.end(JSON.stringify(data))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
    if ('http://' + req.headers.host !== origin ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.method === 'POST' && req.headers['x-lanxfer'] !== '1')) return reply(403, 'Forbidden')
    if (req.method === 'GET' && Object.hasOwn(assets, p)) {
      const [file, type] = assets[p]
      const content = await fs.promises.readFile(path.join(__dirname, 'public', file))
      res.writeHead(200, {'Content-Type':type})
      return res.end(content)
    }
    if (local && req.method === 'GET' && p === '/pairing') {
      return reply(200, {url, code, qr:await QR.toDataURL(url + '/#' + code, {width:300, margin:2})})
    }
    if (!local && req.method === 'POST' && p === '/join') {
      if (Date.now() > reset) { attempts = 0; reset = Date.now() + 60000 }
      if (++attempts > 10) return reply(429, 'Wait a minute before trying again.')
      if (req.headers['x-code'] !== code) return reply(401, 'Check the code on your PC.')
      res.setHeader('Set-Cookie', 'lx=' + key + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=7200')
      return reply(200, true)
    }
    if (!local && !(req.headers.cookie || '').split(/;\s*/).includes('lx=' + key)) return reply(401, 'Enter the PC code.')
    if (req.method === 'GET' && p === '/files') {
      const now = Date.now()
      if (!local) phones.set(req.socket.remoteAddress, now)
      for (const [addr, seen] of phones) if (now - seen > 15000) phones.delete(addr)
      return reply(200, {local, expires, phones:phones.size, files:[...items.values()].reverse()})
    }
    if (req.method === 'GET' && p.startsWith('/file/')) {
      const item = items.get(p.slice(6))
      if (!item) return reply(404, 'Unavailable')
      res.writeHead(200, {'Content-Type':'application/octet-stream','Content-Length':item.size,
        'Content-Disposition':"attachment; filename*=UTF-8''" + encodeURIComponent(item.name).replace(/'/g,'%27')})
      return pipeline(fs.createReadStream(path.join(root, item.id)), res)
    }
    if (req.method === 'POST' && local && p === '/stop') {
      reply(200, true)
      return setTimeout(close, 250)
    }
    if (req.method !== 'POST' || p !== '/upload') return reply(404, 'Unavailable')
    let name
    try { name = decodeURIComponent(req.headers['x-name'] || '') } catch {}
    if (!name || /[\\/\x00-\x1f]/.test(name) || name.length > 255) return reply(400, 'Invalid file name.')
    const size = Number(req.headers['content-length'])
    if (!Number.isSafeInteger(size) || size < 0 || size + bytes > limit || active + items.size >= 200)
      return reply(413, 'Room limit reached. Start a new session.')
    const id = randomBytes(16).toString('hex')
    const dest = path.join(root, id)
    bytes += size
    active++
    try {
      await pipeline(req, fs.createWriteStream(dest, {flags:'wx', mode:0o600}))
      items.set(id, {id, size, name, time:Date.now(), from:local ? 'PC' : 'Phone'})
      reply(201, true)
    } catch (err) {
      bytes -= size
      fs.rmSync(dest, {force:true})
      throw err
    } finally { active-- }
  }

  const servers = [ip, '127.0.0.1'].map(host => {
    const server = http.createServer({requestTimeout:1800000}, (req, res) => {
      route(req,res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end() })
    })
    return server.listen(port, host)
  })
  const timer = setTimeout(close, expires - Date.now())
  function close() {
    clearTimeout(timer)
    for (const server of servers) { server.close(); server.closeAllConnections() }
    fs.rm(root, {recursive:true, force:true, maxRetries:5}, err => { if (err) console.error(err.message) })
  }
  return {pc, url, servers, close}
}

module.exports = createRoom
if (require.main === module) {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter(i => i.family === 'IPv4' && !i.internal && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
    .map(i => i.address)
  const ip = process.env.LANXFER_IP || ips.find(a => a.startsWith('192.168.')) || ips[0]
  if (!ips.includes(ip)) throw Error('Connect to the same private network as your phone.')
  const room = createRoom(ip)
  console.log('PC dashboard', room.pc, '\nPhone', room.url, '\nClose with Ctrl+C')
  process.on('SIGINT', room.close)
  process.on('SIGTERM', room.close)
}
