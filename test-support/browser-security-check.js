// Optional local Chrome smoke test. No external requests are allowed.
import {createServer} from 'node:http'
import {readFileSync,mkdirSync} from 'node:fs'
import {readFile as read} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'

const [chrome,dist,profile]=process.argv.slice(2)
if(!chrome||!dist||!profile)throw Error('Provide Chrome, dist and isolated profile paths')
const root=resolve(dist),types={'.html':'text/html','.js':'text/javascript','.css':'text/css',
  '.png':'image/png','.gz':'application/gzip','.wasm':'application/wasm'}
const served=[]
const server=createServer(async(req,res)=>{
  try{
    served.push(req.url)
    const path=new URL(req.url,'http://localhost').pathname.replace(/^\/follow-scope\//,'')||'index.html'
    const file=resolve(root,path)
    if(!file.startsWith(root+sep))throw Error()
    res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream')
    res.end(await read(file))
  }catch{res.writeHead(404);res.end()}
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const origin='http://127.0.0.1:'+server.address().port
mkdirSync(profile,{recursive:true})
const child=spawn(chrome,['--headless=new','--disable-background-networking','--no-first-run',
  '--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
  {windowsHide:true,stdio:['ignore','ignore','pipe']})
let diagnostics=''
child.stderr?.on('data',data=>{diagnostics=(diagnostics+data).slice(-2000)})
child.on('error',error=>{diagnostics=error.message})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
let ws
try{
  let port
  for(let i=0;i<100&&!port;i++){
    try{port=Number(readFileSync(resolve(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0])}catch{}
    if(!port)await sleep(100)
  }
  if(!port)throw Error('Chrome did not start: '+diagnostics)
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl)
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
  let id=0
  const pending=new Map(),external=[]
  function call(method,params={}){
    return new Promise((resolve,reject)=>{
      const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))
    })
  }
  ws.onmessage=e=>{
    const m=JSON.parse(e.data)
    if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p.reject(m.error);else p.resolve(m.result)}
    if(m.method==='Fetch.requestPaused'){
      const {requestId,request}=m.params
      if(request.url.startsWith(origin+'/')||/^(data:|blob:)/.test(request.url))call('Fetch.continueRequest',{requestId})
      else {external.push(request.url);call('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'})}
    }
  }
  const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value
  const until=async (expression,attempts=100)=>{
    for(let i=0;i<attempts;i++){if(await evaluate(expression))return;await sleep(100)}
    throw Error('Timed out: '+expression)
  }
  await call('Page.enable');await call('Runtime.enable')
  await call('Fetch.enable',{patterns:[{urlPattern:'*'}]})
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    if(location.hostname==='127.0.0.1'&&!sessionStorage.getItem('seeded')){
      localStorage.setItem('places-data',JSON.stringify([{id:88,name:'Legacy test',
        lat:52,lng:21,screenshot:'https://evil.invalid/tracker'}]))
      sessionStorage.setItem('seeded','1')
    }`})
  await call('Page.navigate',{url:origin+'/follow-scope/'})
  await until("document.body?.innerText.includes('Старая копия сохранена')")
  assert.ok(await evaluate("!!document.querySelector('meta[http-equiv=Content-Security-Policy]')"))
  assert.equal(external.some(url=>url.includes('evil.invalid')),false)
  const recovery=await evaluate("new Promise((resolve,reject)=>{const r=indexedDB.open('followscope-places');r.onsuccess=()=>{const q=r.result.transaction('data').objectStore('data').get('recovery');q.onsuccess=()=>resolve(q.result?.[0]?.screenshot);q.onerror=reject};r.onerror=reject})")
  assert.equal(recovery,'https://evil.invalid/tracker')
  await evaluate(`(()=>{
    const input=document.querySelector('input[type=file][accept=".json"]'),dt=new DataTransfer()
    dt.items.add(new File(['[]'],'empty.json',{type:'application/json'}))
    input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true
  })()`)
  await until("document.body.innerText.includes('Файл мест повреждён')")
  const saved=await evaluate("new Promise((resolve,reject)=>{const r=indexedDB.open('followscope-places');r.onsuccess=()=>{const q=r.result.transaction('data').objectStore('data').get('places');q.onsuccess=()=>resolve(q.result?.[0]?.name);q.onerror=reject};r.onerror=reject})")
  assert.equal(saved,'Legacy test')
  // Exercise the real bundled OCR worker under the production CSP.
  await evaluate("document.querySelector('button:has(svg.lucide-plus)').click();true")
  await until("!!document.querySelector('input[type=file][accept=\"image/*\"]')")
  await evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=800;canvas.height=500
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,800,500)
    ctx.fillStyle='black';ctx.font='bold 42px Arial';ctx.fillText('Morskie Oko',40,100)
    ctx.font='28px Arial';ctx.fillText('Dolina Rybiego Potoku, 34-500 Zakopane',40,170)
    const blob=await new Promise(r=>canvas.toBlob(r,'image/png'))
    const input=document.querySelector('input[type=file][accept="image/*"]'),dt=new DataTransfer()
    dt.items.add(new File([blob],'test.png',{type:'image/png'}))
    input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true
  })()`)
  for(let i=0;i<600&&!served.some(url=>url.includes('.traineddata.gz'));i++)await sleep(100)
  assert.ok(served.some(url=>url.includes('worker.min-')),'Bundled OCR worker was not requested')
  assert.ok(served.some(url=>url.includes('.traineddata.gz')),'Bundled OCR language was not requested')
  await until("!document.querySelector('input[type=file][accept=\"image/*\"]') || document.body.innerText.includes('Выбрать скриншот')",600)
  const pageText=await evaluate('document.body.innerText')
  assert.ok(!pageText.includes('Ошибка распознавания'),'OCR reported an error')
  const ocrError=await evaluate("document.querySelector('p.bg-red-50')?.textContent||''")
  assert.equal(ocrError,'','OCR error: '+ocrError)
  assert.ok(pageText.includes('Morskie Oko'),'OCR did not show the synthetic landmark')
  assert.equal(external.some(url=>/jsdelivr|unpkg/i.test(url)),false)
  console.log('Chromium security smoke test passed')
}finally{
  if(ws)ws.close()
  child.kill()
  await new Promise(r=>server.close(r))
}
