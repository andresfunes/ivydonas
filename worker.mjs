import {admin,dispatch} from './admin.mjs'
import { deliveryQuote } from './public/delivery.mjs'
import { active, quote } from './public/catalog.mjs'

const json = (obj,status=200)=>Response.json(obj,{status,headers:{'cache-control':'no-store'}})
const unavailable = ()=>json({error:'No pudimos completar el pedido.'},400)
const mp = 'https://api.mercadopago.com/v1/orders'

async function verifyNotification(request,id,secret) {
  const requestId=request.headers.get('x-request-id')
  const signature=request.headers.get('x-signature') || ''
  const parts=Object.fromEntries(signature.split(',').map(pair=>pair.trim().split('=')))
  if(!requestId || !secret || !/^\d{10,13}$/.test(parts.ts) || !/^[a-f0-9]{64}$/i.test(parts.v1))return false
  const timestamp=Number(parts.ts)*(parts.ts.length===10?1000:1)
  if(Math.abs(Date.now()-timestamp)>300000)return false
  const encoder=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  const bytes=Uint8Array.from(parts.v1.match(/../g),x=>parseInt(x,16))
  // Orders sends uppercase IDs. Some senders normalize the signed ID to lowercase.
  for(const value of [id,id.toLowerCase()]){
    const manifest='id:'+value+';request-id:'+requestId+';ts:'+parts.ts+';'
    if(await crypto.subtle.verify('HMAC',key,bytes,encoder.encode(manifest)))return true
  }
  return false
}

async function reconcile(env, receipt,ctx) {
  const {id,external_reference:ref,total_amount,transactions}=receipt
  const amount=Number(total_amount)
  if(env.MP_SELLER_ID && String(receipt.user_id)!==String(env.MP_SELLER_ID))throw Error('Wrong seller')
  const payment=transactions?.payments?.[0]
  if(!/^ORD[A-Z0-9]+$/.test(id) || !ref || !Number.isSafeInteger(amount) ||
     (receipt.country_code && !['URY','UY'].includes(receipt.country_code)) ||
     (receipt.currency_id && receipt.currency_id!=='UYU'))throw Error('Invalid order')
  let status='pending'
  if(receipt.status==='processed' && receipt.status_detail==='accredited' &&
     transactions?.payments?.length===1 && payment?.status==='processed' &&
     payment.status_detail==='accredited' && Number(payment.amount)===amount &&
     Number(receipt.total_paid_amount)===amount && Number(payment.paid_amount)===amount)status='approved'
  if(['failed','canceled','expired'].includes(receipt.status))status='rejected'
  if(['refunded','charged_back'].includes(receipt.status))status=receipt.status
  const update = await env.DB.prepare(`UPDATE orders SET payment_id=?, status=?
    WHERE id=? AND amount=? AND (payment_id IS NULL OR payment_id=?)
    AND (status NOT IN ('approved','refunded','charged_back') OR ? IN ('refunded','charged_back'))`)
    .bind(String(id),status,ref,amount,String(id),status).run()
  if (!update.meta.changes) {
    const existing=await env.DB.prepare('SELECT status FROM orders WHERE id=? AND payment_id=? AND amount=?').bind(ref,String(id),amount).first()
    if(!existing) throw Error('Unmatched payment')
    return existing.status
  }
  if(status==='approved' && env.ADMIN_CONFIG)ctx?.waitUntil(dispatch(env).catch(()=>console.error('Avisos pendientes')))
  return status
}

// A failed HTTP response may still correspond to an order. Never create
// another transaction to determine what happened to the first one.
async function recoverOrder(order,headers) {
  const now=Date.now()
  const params=new URLSearchParams({
    begin_date:new Date(now-86400000).toISOString(),
    end_date:new Date(now).toISOString(),
    external_reference:order.id
  })
  const response=await fetch(mp+'?'+params,{headers})
  if(!response.ok)return null
  const {data}=await response.json()
  if(!Array.isArray(data) || data.length!==1)return null
  const candidate=data[0]
  if(candidate.external_reference!==order.id || !/^ORD[A-Z0-9]{1,60}$/.test(candidate.id))return null
  const detail=await fetch(mp+'/'+candidate.id,{headers})
  if(!detail.ok)return null
  const result=await detail.json()
  return result.id===candidate.id?result:null
}

export default {
 async scheduled(event,env) {
  await dispatch(env)
  await env.DB.prepare('DELETE FROM devices WHERE expires<=unixepoch()').run()
  await env.DB.prepare('DELETE FROM challenges WHERE issued<=unixepoch()-3600').run()
 },
 async fetch(request,env,ctx) {
  const url=new URL(request.url)
  if (url.hostname==='www.ivydonas.com' || (url.hostname==='ivydonas.com' && url.protocol==='http:')) {
    url.hostname='ivydonas.com'
    url.protocol='https:'
    return Response.redirect(url.href,308)
  }
  if(url.pathname.startsWith('/api/admin/'))return admin(request,env)
  if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
  const local=env.CARD_MODE==='sandbox' && url.hostname==='127.0.0.1'
  const production=url.origin==='https://ivydonas.com'
  const live=production && env.CARD_MODE==='live' && env.CHECKOUT_LIMIT &&
    env.MP_WEBHOOK_SECRET && /^\d+$/.test(env.MP_SELLER_ID) &&
    /^APP_USR-[a-f0-9-]{36}$/i.test(env.MP_PUBLIC_KEY) &&
    env.MP_ACCESS_TOKEN?.startsWith('APP_USR-')
  const enabled=Boolean(env.PREVIEW!=='true' && (local || live) && env.DB &&
    env.MP_PUBLIC_KEY && env.MP_ACCESS_TOKEN && env.MP_PUBLIC_KEY!==env.MP_ACCESS_TOKEN)
  if(url.pathname==='/api/config'){
    return json(enabled && active()?{key:env.MP_PUBLIC_KEY,sandbox:local}:{key:null})
  }
  // Keep reconciling existing payments if new orders are paused.
  const notify=url.pathname==='/api/notify'
  const canNotify=(local || (production && /^\d+$/.test(env.MP_SELLER_ID))) && env.DB && env.MP_ACCESS_TOKEN && env.MP_WEBHOOK_SECRET && env.PREVIEW!=='true'
  if(request.method!=='POST' || !(notify?canNotify:enabled))return unavailable()
  const headers={Authorization:'Bearer '+env.MP_ACCESS_TOKEN,'Content-Type':'application/json'}
  try {
    if(notify){
      // Treat callbacks as hints only. Retrieve the authoritative payment directly.
      const pid=url.searchParams.get('data.id')
      if(!/^ORD[A-Z0-9]{1,60}$/.test(pid) || !await verifyNotification(request,pid,env.MP_WEBHOOK_SECRET))return unavailable()
      // Reserved, non-order ID. Verify the deployed seller token without posting a payment.
      if(production && env.CARD_MODE==='off' && pid==='ORDIVYCONFIGCHECK'){
        const check=await fetch('https://api.mercadopago.com/users/me',{headers,redirect:'manual'})
        if(!check.ok)return json({},502)
        const seller=await check.json()
        if(String(seller.id)!==env.MP_SELLER_ID || seller.site_id!=='MLU' ||
           !Array.isArray(seller.tags) || seller.tags.includes('test_user') ||
           !env.MP_PUBLIC_KEY || env.MP_PUBLIC_KEY===env.MP_ACCESS_TOKEN)return unavailable()
        return json({verified:true,charges:false})
      }
      const response=await fetch(mp+'/'+pid,{headers})
      if(!response.ok) return json({},502)
      const payment=await response.json()
      if(String(payment.id)!==pid) return unavailable()
      await reconcile(env,payment,ctx)
      return json({})
    }
    if(request.headers.get('Origin')!==url.origin || !request.headers.get('Content-Type')?.startsWith('application/json')) return unavailable()
    if(live){
      const ip=request.headers.get('CF-Connecting-IP')
      if(!ip || !(await env.CHECKOUT_LIMIT.limit({key:ip})).success)return json({error:'Esperá un minuto.'},429)
    }
    if(Number(request.headers.get('content-length'))>12000)return unavailable()
    const raw=await request.text()
    if(raw.length>12000) return unavailable()
    const {buyer,phone,notes='',quantity,id,card,destination,point,address=''}=JSON.parse(raw)
    if(url.pathname==='/api/order'){
      if(!active() || !Number.isInteger(quantity) || quantity<1 || quantity>12 ||
        typeof buyer!=='string'|| !buyer.trim() || buyer.length>80 ||
        typeof phone!=='string'|| !/^\+?\d{8,15}$/.test(phone) ||
        typeof notes!=='string'||notes.length>300) return unavailable()
      const delivery=deliveryQuote(quantity,destination,point)
      if(!delivery || typeof address!=='string' || address.length>180 ||
         (!delivery.pickup && address.trim().length<5))return unavailable()
      const amount=delivery.total
      const ref=crypto.randomUUID()
      await env.DB.prepare('INSERT INTO orders (id,buyer,phone,notes,product,quantity,amount,destination,address,shipping_fee,delivery_point) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .bind(ref,buyer.trim(),phone,notes,'Navidad 2026',quantity,amount,destination,
          delivery.pickup ? null : address.trim(),delivery.fee,delivery.pickup?null:JSON.stringify(point)).run()
      return json({id:ref,amount},201)
    }
    if(url.pathname!=='/api/pay'||typeof id!=='string') return unavailable()
    const order=await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(id).first()
    if(!order) return unavailable()
    if(order.payment_id) return json({status:order.status})
    if(!active())return unavailable()
    // Los pedidos anteriores a la migración ya se cotizaron sin envío.
    const expected=order.destination===null ? quote(order.quantity) : deliveryQuote(order.quantity,order.destination,JSON.parse(order.delivery_point))?.total
    if(order.amount!==expected || !card?.token || !card.payer?.email || !card.payment_method_id) return unavailable()
    if(!['credit_card','debit_card'].includes(card.type) || typeof card.token!=='string' ||
       typeof card.payer.email!=='string' || typeof card.payment_method_id!=='string' ||
       !Number.isInteger(Number(card.installments??1)) || Number(card.installments??1)<1)return unavailable()
    const amount=order.amount.toFixed(2)
    const body={
      type:'online',processing_mode:'automatic',total_amount:amount,external_reference:id,
      transactions:{payments:[{amount,payment_method:{
        id:card.payment_method_id,type:card.type,token:card.token,
        installments:Number(card.installments)||1
      }}]},
      payer:{email:card.payer.email,identification:card.payer.identification}
    }
    let payment, providerStatus
    try {
      const response=await fetch(mp,{method:'POST',headers:{...headers,'X-Idempotency-Key':id},body:JSON.stringify(body)})
      providerStatus=response.status
      const result=await response.json()
      if(response.ok)payment=result
      else {
        const failure=result.data ?? result
        if(failure?.status==='failed' && failure.id && failure.external_reference===id &&
           Number(failure.total_amount)===order.amount)payment=failure
      }
    } catch {
      // A connection failure is ambiguous. Query the original reference below.
    }
    if(!payment)payment=await recoverOrder(order,headers)
    if(!payment && env.CARD_MODE==='sandbox' && providerStatus)
      return json({status:'unknown',providerStatus})
    if(!payment)return json({error:'No se pudo verificar el pago.'},502)
    if(payment.external_reference!==id || Number(payment.total_amount)!==order.amount) return unavailable()
    return json({status:await reconcile(env,payment,ctx)})
  } catch {return json({error:'No se pudo verificar la operación.'},503)}
 }
}
