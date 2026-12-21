import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHmac, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const config='wrangler.production.jsonc'
const target=JSON.parse(readFileSync(config,'utf8'))
const shop='https://ivydonas.com'
const report='.wrangler/resultado-conexion.json'
mkdirSync('.wrangler',{recursive:true})
function progress(stage){
  console.log(stage)
  writeFileSync(report,JSON.stringify({at:new Date().toISOString(),stage}),{mode:0o600})
}
function fail(message){
  progress(message)
  process.exit(1)
}
async function request(url,opts={}){
  return fetch(url,{...opts,redirect:'error',signal:AbortSignal.timeout(15000)})
}
async function checkOff(){
  const res=await request(shop+'/api/config')
  if(!res.ok || (await res.json()).key!==null)fail('No se pudo confirmar que los cobros estén apagados.')
}
async function main(){
  if(target.name!=='ivy-donas' || target.vars.CARD_MODE!=='off')fail('Revisar configuración del Worker.')
  const [pk,token,secret]=readFileSync(0,'utf8').split('\n').map(x=>x.trim())
  if(!/^APP_USR-[a-f0-9-]{36}$/i.test(pk))fail('Revisá la Public Key de producción.')
  if(!token?.startsWith('APP_USR-') || token===pk)fail('Revisá el Access Token de producción.')
  if(!secret || secret.length<16 || /\s|^APP_USR-|^TEST-/.test(secret))fail('Revisá la firma secreta de Webhooks.')
  await checkOff()
  progress('Comprobando la cuenta de Mercado Pago Uruguay.')
  const response=await request('https://api.mercadopago.com/users/me',{headers:{Authorization:'Bearer '+token}})
  if(!response.ok)fail('Mercado Pago no pudo validar el Access Token de producción.')
  const user=await response.json()
  if(user.site_id!=='MLU' || !Array.isArray(user.tags) || user.tags.includes('test_user') ||
    !/^\d+$/.test(String(user.id)))fail('La cuenta no es una cuenta de producción de Uruguay verificada.')
  progress('Guardando cuatro secretos en Cloudflare.')
  const result=spawnSync('./node_modules/.bin/wrangler',['secret','bulk','-c',config],{
    input:JSON.stringify({MP_PUBLIC_KEY:pk,MP_ACCESS_TOKEN:token,MP_SELLER_ID:String(user.id),MP_WEBHOOK_SECRET:secret}),
    stdio:['pipe','ignore','ignore'],timeout:90000,
    env:{...process.env,WRANGLER_LOG:'error',WRANGLER_SEND_METRICS:'false'}
  })
  if(result.status!==0)fail('Wrangler no confirmó la carga. Revisá la sesión de Cloudflare.')
  progress('Verificando la firma por HTTPS. No se genera una venta.')
  const probe=async(valid)=>{
    const requestId=randomUUID()
    const ts=Date.now()
    const signature=createHmac('sha256',valid?secret:randomUUID()).update('id:ORDIVYCONFIGCHECK;request-id:'+requestId+';ts:'+ts+';').digest('hex')
    return request(shop+'/api/notify?type=order&data.id=ORDIVYCONFIGCHECK',{method:'POST',
      headers:{'x-request-id':requestId,'x-signature':'ts='+ts+',v1='+signature,'content-type':'application/json'},
      body:'{}'})
  }
  for(let attempt=0;attempt<10;attempt++){
    await new Promise(resolve=>setTimeout(resolve,4000))
    const res=await probe(true)
    if(!res.ok)continue
    const data=await res.json()
    if(data.verified!==true || data.charges!==false)break
    if((await probe(false)).status!==400)fail('Revisar la validación de firmas inválidas.')
    await checkOff()
    progress('Vendedor verificado. Firma válida aceptada e inválida rechazada. Cobros desactivados.')
    return
  }
  fail('Se cargaron los secretos pero no se confirmó la prueba firmada.')
}
main().catch(()=>fail('No se completó la conexión. Revisá la red y la configuración sin compartir claves.'))
