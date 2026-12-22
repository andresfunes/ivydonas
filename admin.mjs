import {buildPushPayload} from '@block65/webcrypto-web-push'

const origin='https://ivydonas.com'
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('')
const reply=(data={},status=200,cookie)=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',
  ...(cookie?{'Set-Cookie':'__Host-ivy='+cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict'}:{})
}})
const fail=(error,status=400)=>reply({error},status)
const mail=(env,config,subject,text)=>env.EMAIL.send({
  from:'pedidos@avisos.ivydonas.com',to:config.email,subject,text
})

async function push(config,subscription,body,tag){
  const options=await buildPushPayload({data:JSON.stringify({body,tag}),options:{ttl:3600}},subscription,config)
  const res=await fetch(subscription.endpoint,{...options,redirect:'error',signal:AbortSignal.timeout(8000)})
  if([404,410].includes(res.status))return false
  if(!res.ok)throw Error('Push pendiente')
  return true
}

// Lease each channel independently. Payment callbacks and cron can overlap.
export async function dispatch(env){
  if(!env.ADMIN_CONFIG)return
  const config=JSON.parse(env.ADMIN_CONFIG)
  const {results}=await env.DB.prepare(`UPDATE alerts SET due=unixepoch()+120, attempts=attempts+1
    WHERE rowid IN (SELECT rowid FROM alerts WHERE due<=unixepoch() AND attempts<12 ORDER BY due LIMIT 6)
    RETURNING order_id,target`).all()
  await Promise.all(results.map(async ({order_id:id,target})=>{
    try{
      const order=await env.DB.prepare("SELECT amount,quantity FROM orders WHERE id=? AND status='approved'").bind(id).first()
      if(order){
        const body='Pedido pago #'+id.slice(0,8)+' · '+order.quantity+' doc. · $'+order.amount+' UYU'
        if(target==='email')await mail(env,config,'Ivy Donas · '+body,body+'\n'+origin+'/pedidos/')
        else {
          const device=await env.DB.prepare('SELECT subscription FROM devices WHERE token=? AND expires>unixepoch()').bind(target).first()
          if(device?.subscription && !await push(config,JSON.parse(device.subscription),body,id))
            await env.DB.prepare('UPDATE devices SET subscription=NULL WHERE token=? AND subscription=?').bind(target,device.subscription).run()
        }
      }
      await env.DB.prepare('DELETE FROM alerts WHERE order_id=? AND target=?').bind(id,target).run()
    }catch{ console.error(target==='email'?'Aviso por correo pendiente':'Aviso push pendiente') }
  }))
}

export async function admin(request,env){
  const {pathname,origin:host}=new URL(request.url)
  if(host!==origin || env.PREVIEW==='true'||!env.ADMIN_CONFIG)return fail('Panel no disponible',503)
  if(request.method!=='POST'||request.headers.get('Origin')!==origin||
     request.headers.get('Content-Type')!=='application/json')return fail('Solicitud inválida',403)
  try{
    const config=JSON.parse(env.ADMIN_CONFIG)
    const sql=(statement,...args)=>env.DB.prepare(statement).bind(...args)
    const action=pathname.slice('/api/admin/'.length)
    const data=await request.json()
    if(action==='code'){
      const id=crypto.randomUUID()
      if(data.email?.trim().toLowerCase()===config.email){
        const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0')
        const hash=await digest(config.salt+id+code)
        const sent=await sql(`INSERT INTO challenges(id,digest,issued) SELECT ?,?,unixepoch()
          WHERE NOT EXISTS(SELECT 1 FROM challenges WHERE issued>unixepoch()-60)
          AND (SELECT count(*) FROM challenges WHERE issued>unixepoch()-3600)<8`,id,hash).run()
        if(!sent.meta.changes)return fail('Esperá un minuto antes de pedir otro código. Máximo 8 por hora.',429)
        await mail(env,config,'Acceso a Ivy Donas','Tu código es '+code+'. Vence en 10 minutos. Usalo solo en ivydonas.com. Si no lo pediste, ignorá este correo.')
      }
      return reply({id})
    }
    if(action==='login'){
      const hash=await digest(config.salt+data.id+data.code)
      const result=await sql(`UPDATE challenges SET attempts=CASE WHEN digest=? THEN 5 ELSE attempts+1 END
        WHERE id=? AND issued>unixepoch()-600 AND attempts<5 RETURNING digest`,hash,data.id).first()
      if(result?.digest!==hash)return fail('Código incorrecto o vencido.',401)
      const key=crypto.randomUUID()+crypto.randomUUID()
      await sql('INSERT INTO devices(token,expires) VALUES(?,unixepoch()+7776000)',await digest(key)).run()
      return reply({},200,key+'; Max-Age=7776000')
    }
    const key=request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-ivy=([^;]+)/)?.[1]
    const token=key&&await digest(key)
    if(!token||!await sql('SELECT 1 FROM devices WHERE token=? AND expires>unixepoch()',token).first())
      return fail('Ingresá para continuar.',401)
    if(action==='logout'){
      await sql('DELETE FROM devices WHERE token=?',token).run()
      return reply({},200,'; Max-Age=0')
    }
    if(action==='revoke'){
      await sql('DELETE FROM devices WHERE token<>?',token).run()
      return reply()
    }
    if(action==='subscribe'){
      const {endpoint,keys}=data
      if(typeof endpoint!=='string'||endpoint.length>2048||!/^https:\/\/(?:[a-z0-9-]+\.)*push\.apple\.com\//i.test(endpoint)||
         !/^[\w-]{87}$/.test(keys?.p256dh)||!/^[\w-]{22}$/.test(keys?.auth))return fail('Suscripción inválida. Usá el iPhone.')
      const sub=JSON.stringify({endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth}})
      const result=await sql(`UPDATE OR REPLACE devices SET subscription=? WHERE token=? AND
        (SELECT count(*) FROM devices WHERE token<>? AND expires>unixepoch() AND subscription IS NOT NULL AND subscription<>?)<2`,sub,token,token,sub).run()
      if(!result.meta.changes)return fail('Ya hay dos celulares. Cerrá las otras sesiones para reemplazarlos.')
      return reply()
    }
    if(action==='test'){
      const {results}=await env.DB.prepare('SELECT subscription FROM devices WHERE expires>unixepoch() AND subscription IS NOT NULL').all()
      const body='Prueba de avisos de Ivy Donas. No hay que preparar ningún pedido.'
      const sent=await Promise.allSettled([mail(env,config,'Ivy Donas · Prueba',body),...results.map(d=>push(config,JSON.parse(d.subscription),body,'prueba'))])
      return reply({message:'Correo '+(sent[0].status==='fulfilled'?'aceptado':'fallido')+' · Push aceptadas '+sent.slice(1).filter(r=>r.value).length+' de '+results.length})
    }
    if(action==='stage'&&Number.isInteger(data.stage)&&data.stage>=0&&data.stage<=3){
      const result=await sql(`UPDATE fulfillment SET stage=? WHERE id=? AND stage=? AND EXISTS
        (SELECT 1 FROM orders WHERE id=fulfillment.id AND status='approved')`,data.stage,data.id,data.previous).run()
      return result.meta.changes?reply():fail('El pedido cambió. Actualizá el panel.',409)
    }
    if(action==='list'){
      const {results}=await env.DB.prepare(`SELECT o.id,created_at,buyer,phone,notes,product,quantity,amount,destination,address,shipping_fee,stage
        FROM fulfillment f JOIN orders o ON o.id=f.id WHERE status='approved'
        ORDER BY stage=3,created_at DESC LIMIT 100`).all()
      const devices=await sql('SELECT count(*) AS total,max(token=?) AS active FROM devices WHERE expires>unixepoch() AND subscription IS NOT NULL',token).first()
      return reply({orders:results,devices,publicKey:config.publicKey})
    }
    return fail('Acción inválida')
  }catch{return fail('No se pudo completar la operación. Intentá de nuevo en un minuto.',503)}
}
