const {chromium}=require('playwright-core'),fs=require('fs')
process.chdir(require('node:path').resolve(__dirname,'../../..'))
const server=require('http').createServer((req,res)=>{
const file=req.url==='/'?'index.html':req.url.slice(1)
if(!/^[\w.-]+$/.test(file)||!fs.existsSync('dist/site/'+file)){res.writeHead(404);return res.end()}
res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':file.endsWith('.png')?'image/png':'application/json')
res.end(fs.readFileSync('dist/site/'+file))})
const url=process.env.APP_URL||'http://127.0.0.1:17878/'
if(!process.env.APP_URL)server.listen(17878,'127.0.0.1')
;(async()=>{
const b=await chromium.launch({channel:'msedge'})
try{
const a=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
const p=await b.newPage()
for(const x of [a,p]){
 x.setDefaultTimeout(14000)
 x.on('pageerror',e=>console.log('ERROR',e.message))
 x.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150))})
}
await a.goto(url);await a.waitForSelector('#qr:visible')
if(!process.env.APP_URL) await a.screenshot({path:'dist/online.png'})
const pin=(await a.innerText('#pin')).replaceAll(' ','')
console.log('first device ready')
await p.goto(url+'#'+pin)
await a.click('#accept')
await p.waitForSelector('#device:visible')
console.log('paired')
for(const [sender,receiver,len] of [[p,a,2100111],[a,p,0]]){
 await sender.click('nav [data-page=send]')
 const buffer=Buffer.alloc(len,42)
 await sender.setInputFiles('#pick',{name:'lanxfer-test'+len+'.bin',mimeType:'application/octet-stream',buffer})
 await sender.click('#submit')
 await receiver.click('#accept')
 const download=receiver.waitForEvent('download')
 await receiver.locator('#files a').first().click()
 const data=fs.readFileSync(await (await download).path())
 if(!data.equals(buffer))throw Error('mismatch')
 console.log('verified',data.length)
}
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
}finally{await b.close();server.close()}
})()
