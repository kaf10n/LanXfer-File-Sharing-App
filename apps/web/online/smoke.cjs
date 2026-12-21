const {chromium}=require('playwright-core'),fs=require('fs')
process.chdir(require('node:path').resolve(__dirname,'../../..'))
const server=require('http').createServer((req,res)=>{
const file=req.url==='/'?'index.html':req.url.slice(1)
if(!/^[\w.-]+$/.test(file)||!fs.existsSync('dist/site/'+file)){res.writeHead(404);return res.end()}
res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':file.endsWith('.png')?'image/png':'application/json')
res.end(fs.readFileSync('dist/site/'+file))})
const url=process.env.APP_URL||'http://127.0.0.1:17878/'
if(!process.env.APP_URL)server.listen(17878,'127.0.0.1')
// Total bytes kept by the private file system's lanxfer-v2 directory.
const stored=page=>page.evaluate(async()=>{
 const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('lanxfer-v2')
 let total=0
 for await(const [,handle] of dir.entries())total+=(await handle.getFile()).size
 return total})
;(async()=>{
const b=await chromium.launch({channel:'msedge'})
try{
const a=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
const p=await b.newPage()
for(const x of [a,p]){
 x.setDefaultTimeout(20000)
 x.on('pageerror',e=>console.log('ERROR',e.message))
 x.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150))})
}
await a.goto(url);await a.waitForSelector('#qr:visible')
if(!process.env.APP_URL) await a.screenshot({path:'dist/online.png'})
const pin=(await a.innerText('#pin')).replaceAll(' ','')
console.log('first device ready')
if(process.env.TEST_SCANNER){
 await p.goto(process.env.SECOND_APP_URL || url)
 await p.waitForSelector('#qr:visible')
 const before=a.url()
 await a.evaluate(()=>{
   navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}
 })
 await a.click('#scan')
 await a.waitForFunction(()=>/permission|denied|allow|access|unavailable/i.test(document.querySelector('#scanHint').textContent))
 await a.click('#cancelScan')
 const invalid=await require('qrcode').toDataURL('https://example.org/#ABCDEFGHJKLM')
 await a.evaluate(async src=>{
   const canvas=document.createElement('canvas')
   canvas.width=canvas.height=480
   const ctx=canvas.getContext('2d')
   ctx.imageSmoothingEnabled=false
   window.drawQR=async url=>{
     const img=new Image()
     img.src=url
     await img.decode()
     clearInterval(window.framesTimer)
     window.framesTimer=setInterval(()=>ctx.drawImage(img,0,0,480,480),100)
   }
   await window.drawQR(src)
   navigator.mediaDevices.getUserMedia=async()=>{
     const stream=canvas.captureStream(10)
     window.track=stream.getVideoTracks()[0]
     return stream
   }
 },invalid)
 await a.click('#scan')
 await a.waitForFunction(()=>document.querySelector('#scanHint').textContent.includes('not a LanXfer invite'),null,{timeout:7000}).catch(async err=>{
   console.log(await a.innerText('#scanHint'),await a.evaluate(()=>document.querySelector('#preview').videoWidth))
   throw err
 })
 await a.click('#cancelScan')
 await a.waitForFunction(()=>window.track.readyState==='ended')
 await a.click('#scan')
 await a.waitForFunction(()=>window.track.readyState==='live')
 await a.evaluate(src=>window.drawQR(src),await p.getAttribute('#qr','src'))
 await p.click('#accept')
 await a.waitForSelector('#device:visible')
 if(a.url()!==before || await a.evaluate(()=>window.track.readyState!=='ended'))throw Error('Scanner navigation or camera leak')
 console.log('In-app QR pairing, invalid code, permission denial and camera cleanup verified')
 if(process.env.TEST_SCANNER==='only')return
}else{
 await p.goto((process.env.SECOND_APP_URL || url)+'#'+pin)
 await a.click('#accept')
}
await p.waitForSelector('#device:visible')
console.log('paired')
for(const [sender,receiver,len] of [[p,a,2100111],[a,p,0]]){
 const name='lanxfer-test'+len+'.bin'
 await sender.click('nav [data-page=send]')
 const buffer=Buffer.alloc(len,42)
 await sender.setInputFiles('#pick',{name,mimeType:'application/octet-stream',buffer})
 await sender.click('#submit')
 await receiver.click('#accept')
 await receiver.waitForSelector(`#files .row:has-text("${name}") a`)
 const download=receiver.waitForEvent('download')
 await receiver.locator(`#files .row:has-text("${name}") a`).click()
 const data=fs.readFileSync(await (await download).path())
 if(!data.equals(buffer))throw Error('mismatch')
 console.log('verified',data.length)
}
// Above the old 128 MiB ceiling, cancelled part way and resumed from disk.
// Playwright cannot pass buffers over 50 MiB, so this one comes from a file.
const big=Buffer.alloc(140*1024*1024,7)
const bigPath=require('node:path').join(require('node:os').tmpdir(),'lanxfer-big.bin')
fs.writeFileSync(bigPath,big)
await a.click('nav [data-page=send]')
await a.setInputFiles('#pick',bigPath)
await a.click('#submit')
await p.click('#accept')
await p.waitForFunction(()=>document.querySelector('progress').value>0.05)
await a.click('#cancel')
await p.waitForSelector('#partial:visible')
const kept=await stored(p)
if(!(kept>0&&kept<big.length))throw Error('no checkpoint kept: '+kept)
console.log('interrupted with',kept,'bytes on disk')
await p.evaluate(()=>{
 window.seen=[]
 new MutationObserver(()=>window.seen.push(document.querySelector('#progress').textContent))
  .observe(document.querySelector('#progress'),{childList:true,subtree:true})
})
await a.click('nav [data-page=send]')
await a.click('#submit')
await p.click('#accept')
await p.waitForSelector('#files .row:has-text("lanxfer-big.bin") a',{timeout:180000})
const download=p.waitForEvent('download')
await p.locator('#files .row:has-text("lanxfer-big.bin") a').click()
const data=fs.readFileSync(await (await download).path())
if(!data.equals(big))throw Error('resumed file mismatch '+data.length+' first diff '+data.findIndex((v,i)=>v!==big[i]))
const seen=await p.evaluate(()=>window.seen)
if(!seen.some(t=>t.includes('Resuming at')))throw Error('resume not used: '+seen.slice(0,4))
if(await p.isVisible('#partial'))throw Error('checkpoint not cleared')
console.log('resumed and verified',data.length)
await a.click('nav [data-page=send]')
await a.setInputFiles('#pick',{name:'decline.txt',mimeType:'text/plain',buffer:Buffer.from('decline')})
await a.click('#submit');await p.click('#decline')
await a.waitForSelector('text=File declined.')
console.log('declined')
await a.click('nav [data-page=home]')
await a.click('#disconnect')
await p.click('nav [data-page=home]')
await p.fill('#code',pin)
await p.click('#connect')
await a.click('#accept')
await p.waitForSelector('#device:visible')
console.log('manual pairing verified')
await p.reload()
await p.waitForSelector('#inbox a',{state:'attached'})
await p.click('nav [data-page=incoming]')
await p.waitForSelector('#inbox .row:has-text("lanxfer-big.bin") a')
const saved=p.waitForEvent('download')
await p.locator('#inbox .row:has-text("lanxfer-big.bin") a').click()
const again=fs.readFileSync(await (await saved).path())
if(!again.equals(big))throw Error('stored file damaged: '+again.length)
const kept2=await stored(p)
if(kept2<big.length)throw Error('received file lost after reload: '+kept2)
console.log('received file survived reload')
fs.rmSync(bigPath,{force:true})
}finally{await b.close();server.close()}
})()
