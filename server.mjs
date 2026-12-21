import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname,resolve} from 'node:path'
import {stat} from 'node:fs/promises'
const types={'.xml':'application/xml','.txt':'text/plain','.js':'text/javascript','.html':'text/html; charset=utf-8','.mjs':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.ttf':'font/ttf','.ico':'image/x-icon'}
const ASSETS={async fetch(request){
  const path=new URL(request.url).pathname
  const file=resolve('public','.'+(path.endsWith('/')?path+'index.html':path))
  if(!file.startsWith(resolve('public')+'/'))return new Response(null,{status:404})
  return new Response(await readFile(file),{headers:{'content-type':types[extname(file)]}})
}}
const sandbox=process.argv.includes('--test-cards')
const port=sandbox?4175:4173
const host='127.0.0.1:'+port
const env={ASSETS}

if(sandbox){
  const {readFileSync}=await import('node:fs')
  const [key,token]=readFileSync(0,'utf8').split('\n').map(x=>x.trim())
  if(!key || !token || key===token || key.length>65 || !/^[a-zA-Z0-9_-]+$/.test(key)){
    throw Error('Revisá las dos credenciales de prueba.')
  }
  const check=await fetch('https://api.mercadopago.com/users/me',{
    headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)
  }).catch(()=>null)
  const user=check?.ok?await check.json():null
  if(!user?.tags?.includes('test_user') || user.site_id!=='MLU'){
    throw Error('No se pudo validar un vendedor de prueba de Uruguay. No se habilitaron los pagos.')
  }
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync('schema.sql','utf8'))
  const DB={prepare:sql=>({bind:(...args)=>({
    run:()=>({meta:db.prepare(sql).run(...args)}),
    first:()=>db.prepare(sql).get(...args)
  })})}
  Object.assign(env,{DB,MP_PUBLIC_KEY:key,MP_ACCESS_TOKEN:token,CARD_MODE:'sandbox'})
}
createServer(async(req,res)=>{
  try{
    if(req.headers.host!==host || !req.url.startsWith('/') || req.url.startsWith('//')){
      res.writeHead(403);res.end();return
    }
    const options={method:req.method,headers:req.headers}
    if(req.method==='POST'){
      let body=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        body+=chunk
        if(body.length>12000){res.writeHead(413);res.end();return}
      }
      options.body=body
    }
    const version=(await stat('worker.mjs')).mtimeMs
    const {default:worker}=await import('./worker.mjs?v='+version)
    const response=await worker.fetch(new Request('http://'+host+req.url,options),env)
    res.writeHead(response.status,Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  }catch{res.writeHead(404);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('Abrí http://'+host+' · Ctrl+C para terminar'))
