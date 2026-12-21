const test = require('node:test')
const assert = require('node:assert/strict')
const {once} = require('node:events')
const createRoom = require('./server')

test('two devices share files only after pairing', async t => {
  const room = createRoom('127.0.0.2', 18787)
  t.after(room.close)
  await Promise.all(room.servers.map(server => once(server, 'listening')))
  assert.equal((await fetch(room.url + '/pairing')).status, 401)
  assert.equal((await fetch(room.url + '/files')).status, 401)
  const {code} = await (await fetch(room.pc + '/pairing')).json()
  const headers = {'X-LanXfer':'1','X-Code':code}
  const login = await fetch(room.url + '/join', {method:'POST', headers})
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const phone = {cookie}
  for (const [source, dest, auth] of [[room.url,room.pc,phone],[room.pc,room.url,{}]]) {
    const name = 'Testing 你好.txt'
    const file = Buffer.from('bytes from ' + source)
    const result = await fetch(source + '/upload',{method:'POST',body:file,
      headers:{...auth,...headers,'X-Name':encodeURIComponent(name)}})
    assert.equal(result.status,201)
    const list = await (await fetch(dest + '/files',{headers:phone})).json()
    assert.equal(list.files[0].name,name)
    const url = dest + '/file/' + list.files[0].id
    assert.deepEqual(Buffer.from(await (await fetch(url,{headers:phone})).arrayBuffer()),file)
  }
  assert.equal((await fetch(room.pc + '/stop',{method:'POST',headers:{...headers,Origin:'http://other.example'}})).status,403)
})
