const fs = require('node:fs')
const path = require('node:path')
const out = path.resolve(__dirname, process.env.LANXFER_BUILD_DIR || '../../../dist/site')
fs.mkdirSync(out, {recursive:true})
for (const file of ['icon.png','icons.js','style.css']) fs.copyFileSync('public/'+file,out+'/'+file)
fs.copyFileSync('online/index.html',out+'/index.html')
fs.copyFileSync('online/disk.js',out+'/disk.js')
if (!process.env.LANXFER_BUILD_DIR) fs.writeFileSync(out+'/.nojekyll','')
const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest'))
manifest.start_url = './'
manifest.scope = './'
manifest.icons[0].src = './icon.png'
fs.writeFileSync(out+'/manifest.webmanifest',JSON.stringify(manifest))
fs.appendFileSync(out+'/style.css',fs.readFileSync('online/style.css'))
require('esbuild').buildSync({
  entryPoints:['online/app.js'],bundle:true,minify:true,target:'safari15',
  outfile:out+'/app.js',legalComments:'eof'
})
const licenses = ['peerjs','qrcode','jsqr','fflate','eventemitter3','dijkstrajs','@msgpack/msgpack','peerjs-js-binarypack','webrtc-adapter','sdp']
fs.writeFileSync(out+'/licenses.txt', licenses.map(name=>{
  const dir='node_modules/'+name
  const file=fs.readdirSync(dir).find(f=>/^licen[cs]e(\.|$)/i.test(f))
  return name+'\n'+fs.readFileSync(dir+'/'+file,'utf8')
}).join('\n\n'))
