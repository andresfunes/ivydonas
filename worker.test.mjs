import {lookup} from './public/addresses.mjs'
import {createHmac} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from './worker.mjs'
import {deliveryQuote} from './public/delivery.mjs'
import {deadline} from './public/catalog.mjs'

function fixture(t){
  t.mock.method(Date,'now',()=>deadline-1000)
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync('schema.sql','utf8'))
  const DB={prepare:sql=>({bind:(...args)=>({
    run:()=>({meta:db.prepare(sql).run(...args)}),
    first:()=>db.prepare(sql).get(...args)
  })})}
  const env={DB,CARD_MODE:'sandbox',MP_WEBHOOK_SECRET:'example',MP_PUBLIC_KEY:'public',MP_ACCESS_TOKEN:'fake'}
  const send=(path,body,headers={})=>worker.fetch(new Request('http://127.0.0.1:4174/api/'+path,{
    method:'POST',headers:{...headers,Origin:'http://127.0.0.1:4174','Content-Type':'application/json'},body:JSON.stringify(body)
  }),env)
  return {send,db}
}
const order={destination:'Retiro en Pocitos',quantity:2,amount:1,buyer:'Test',phone:'098123456'}
const card={type:'credit_card',token:'testtoken',payment_method_id:'visa',payer:{email:'test@example.org'}}
test('totals, limits, expiry, disabled checkout',async t=>{
  const {send}=fixture(t)
  assert.equal((await (await send('order',order)).json()).amount,900)
  for(const quantity of [-1,0,1.5,13,'2']) assert.equal((await send('order',{...order,quantity})).status,400)
  t.mock.method(Date,'now',()=>deadline)
  assert.equal((await send('order',order)).status,400)
  const config=await worker.fetch(new Request('http://127.0.0.1:4174/api/config'),{})
  assert.equal((await config.json()).key,null)
})
test('payment idempotency and reconciliation using provider status',async t=>{
  const {send,db}=fixture(t)
  const {id}=await (await send('order',order)).json()
  let calls=0
  const receipt={external_reference:id,id:'ORD42',country_code:'URY',status:'processing',total_amount:'900.00'}
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(init.method==='POST'){
      calls++
      assert.equal(init.headers['X-Idempotency-Key'],id)
      assert.equal(url,'https://api.mercadopago.com/v1/orders')
      const payload=JSON.parse(init.body)
      assert.equal(payload.total_amount,'900.00')
      assert.equal(payload.transactions.payments[0].payment_method.type,'credit_card')
    }
    return Response.json(receipt)
  })
  for(let i=0;i<2;i++)assert.equal((await (await send('pay',{id,card})).json()).status,'pending')
  assert.equal(calls,1)
  const result={status:'processed',status_detail:'accredited'}
  Object.assign(receipt,result,{total_paid_amount:'900.00',transactions:{payments:[{...result,amount:'900.00',paid_amount:'900.00'}]}})
  const path='notify?data.id=ORD42'
  assert.equal((await send(path,{})).status,400)
  const ts=Date.now()
  const mac=createHmac('sha256','example').update('id:ord42;request-id:req;ts:'+ts+';').digest('hex')
  const headers={'x-signature':'ts='+ts+',v1='+mac,'x-request-id':'req'}
  assert.equal((await send(path,{status:'rejected'},headers)).status,200)
  const saved=db.prepare('SELECT * FROM orders').get()
  assert.equal(saved.status,'approved')
  assert.ok(!JSON.stringify(saved).includes(card.token))
})
test('an outage never marks an order as paid',async t=>{
  const {send,db}=fixture(t)
  const {id}=await (await send('order',order)).json()
  t.mock.method(globalThis,'fetch',async()=>{throw Error()})
  assert.equal((await send('pay',{id,card})).status,503)
  assert.equal(db.prepare('SELECT status FROM orders').get().status,'created')
})
test('production redirects www to HTTPS preserving the path and query',async()=>{
  const response=await worker.fetch(new Request('https://www.ivydonas.com/donas?ref=ig'),{})
  assert.equal(response.status,308)
  assert.equal(response.headers.get('location'),'https://ivydonas.com/donas?ref=ig')
})

test('production without a database serves the store and cannot take payments',async()=>{
  const env={ASSETS:{fetch:()=>new Response('store')}}
  const get=path=>worker.fetch(new Request('https://ivydonas.com'+path),env)
  assert.equal(await (await get('/')).text(),'store')
  assert.deepEqual(await (await get('/api/config')).json(),{key:null})
  assert.equal((await worker.fetch(new Request('https://ivydonas.com/api/pay',{method:'POST'}),env)).status,400)
})

test('sandbox credentials never enable public checkout or the preview',async()=>{
  const env={DB:{},CARD_MODE:'sandbox',MP_PUBLIC_KEY:'public',MP_ACCESS_TOKEN:'fake'}
  for(const host of ['ivydonas.com','ivy-donas-prueba.ivydonas.workers.dev']){
    const response=await worker.fetch(new Request('https://'+host+'/api/config'),env)
    assert.deepEqual(await response.json(),{key:null})
  }
})
test('failed order reports rejection and never accepts a client supplied total',async t=>{
  const {send}=fixture(t)
  const {id}=await (await send('order',order)).json()
  t.mock.method(globalThis,'fetch',async()=>Response.json({id:'ORD123',external_reference:id,total_amount:'900.00',status:'failed'}))
  assert.deepEqual(await (await send('pay',{id,card,amount:1})).json(),{status:'rejected'})
})

test('HTTP failure with matching failed order allows retry',async t=>{
  const {send}=fixture(t)
  const {id}=await (await send('order',order)).json()
  const data={id:'ORD456',external_reference:id,total_amount:'900.00',status:'failed'}
  t.mock.method(globalThis,'fetch',async()=>Response.json({data},{status:402}))
  assert.equal((await (await send('pay',{id,card})).json()).status,'rejected')
})
test('ambiguous response is resolved by reference without charging again',async t=>{
  const {send}=fixture(t)
  const {id}=await (await send('order',order)).json()
  const receipt={id:'ORD789',external_reference:id,total_amount:'900.00',status:'failed'}
  let posts=0
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(init.method==='POST'){posts++;throw Error('timeout')}
    if(url.endsWith('/ORD789'))return Response.json(receipt)
    assert.equal(new URL(url).searchParams.get('external_reference'),id)
    return Response.json({data:[receipt]})
  })
  assert.equal((await (await send('pay',{id,card})).json()).status,'rejected')
  assert.equal(posts,1)
})

test('public checkout requires explicit activation and complete production settings',async t=>{
  t.mock.method(Date,'now',()=>deadline-1000)
  const env={CARD_MODE:'live',DB:{},MP_PUBLIC_KEY:'APP_USR-'+'a'.repeat(36),
    MP_ACCESS_TOKEN:'APP_USR-fake',MP_SELLER_ID:'123',MP_WEBHOOK_SECRET:'example',
    CHECKOUT_LIMIT:{limit:async()=>({success:false})}}
  const origin='https://ivydonas.com'
  const config=async settings=>(await worker.fetch(new Request(origin+'/api/config'),settings)).json()
  for(const key of Object.keys(env)){
    assert.deepEqual(await config({...env,[key]:undefined}),{key:null})
  }
  assert.deepEqual(await config({...env,CARD_MODE:'off'}),{key:null})
  assert.deepEqual(await config({...env,PREVIEW:'true'}),{key:null})
  assert.deepEqual(await config(env),{key:env.MP_PUBLIC_KEY,sandbox:false})
  const response=await worker.fetch(new Request(origin+'/api/order',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},
    body:JSON.stringify(order)}),env)
  assert.equal(response.status,429)
})
test('production config has no keys, uses a separate DB and enables live payments',()=>{
  const config=JSON.parse(readFileSync('wrangler.production.jsonc','utf8'))
  const preview=JSON.parse(readFileSync('wrangler.jsonc','utf8'))
  assert.deepEqual(config.vars,{CARD_MODE:'live'})
  assert.notEqual(config.d1_databases[0].database_id,preview.d1_databases[0].database_id)
})

test('signed production check verifies only the seller while checkout stays off',async t=>{
  const env={DB:{},CARD_MODE:'off',MP_SELLER_ID:'123',MP_ACCESS_TOKEN:'fake',MP_PUBLIC_KEY:'public',MP_WEBHOOK_SECRET:'example'}
  let reads=0
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    reads++
    assert.equal(url,'https://api.mercadopago.com/users/me')
    assert.equal(options.method??'GET','GET')
    return Response.json({id:123,site_id:'MLU',tags:[]})
  })
  const ts=Date.now()
  const mac=createHmac('sha256','example').update('id:ordivyconfigcheck;request-id:verify;ts:'+ts+';').digest('hex')
  const call=signature=>worker.fetch(new Request('https://ivydonas.com/api/notify?data.id=ORDIVYCONFIGCHECK&type=order',
    {method:'POST',headers:{'x-signature':'ts='+ts+',v1='+signature,'x-request-id':'verify'}}),env)
  assert.equal((await call('0'.repeat(64))).status,400)
  assert.equal(reads,0)
  assert.deepEqual(await (await call(mac)).json(),{verified:true,charges:false})
  assert.equal(reads,1)
  const original=createHmac('sha256','example').update('id:ORDIVYCONFIGCHECK;request-id:verify;ts:'+ts+';').digest('hex')
  assert.deepEqual(await (await call(original)).json(),{verified:true,charges:false})
  const different=createHmac('sha256','example').update('id:ORDOTHER;request-id:verify;ts:'+ts+';').digest('hex')
  assert.equal((await call(different)).status,400)
  assert.equal(reads,2)
  assert.equal((await worker.fetch(new Request('https://ivydonas.com/api/pay',{method:'POST'}),env)).status,400)
})

const near=[-34.91,-56.15], middle=[-34.90,-56.17], far=[-34.90567,-56.21178]
test('delivery rejects missing, out-of-area or mismatched pins and blank addresses',async t=>{
  const {send,db}=fixture(t)
  const data={...order,destination:'Zona cercana',point:near,address:'Calle 123',fee:0}
  for(const invalid of [{destination:'Fuera'},{destination:null},{point:null},{point:far},
    {point:[-34.87,-56.14]},{point:['-34.91',-56.15]},{address:''},{address:'     '}]){
    assert.equal((await send('order',{...data,...invalid})).status,400)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,0)
})
test('shipping thresholds apply to the product subtotal only',async t=>{
  const {send,db}=fixture(t)
  for(const [destination,point,minimum,rate] of [
    ['Zona cercana',near,2,100],['Zona intermedia',middle,3,150],['Zona extendida',far,4,200]
  ]){
    for(const quantity of [minimum-1,minimum,minimum+1]){
      const fee=quantity<minimum?rate:0
      assert.equal(deliveryQuote(quantity,destination,point).remaining,fee?450:0)
      const {amount,id}=await (await send('order',{...order,destination,quantity,point,address:'Calle 123',fee:0})).json()
      assert.equal(amount,quantity*450+fee)
      const row=db.prepare('SELECT * FROM orders WHERE id=?').get(id)
      assert.equal(row.shipping_fee,fee)
      assert.equal(row.address,'Calle 123')
      assert.equal(row.destination,destination)
      assert.deepEqual(JSON.parse(row.delivery_point),point)
    }
  }
})
test('card payments include the server-calculated delivery fee',async t=>{
  const {send}=fixture(t)
  const {id}=await (await send('order',{...order,destination:'Zona intermedia',point:middle,address:'Calle 123'})).json()
  let payload
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    payload=JSON.parse(init.body)
    return Response.json({id:'ORD456',external_reference:id,total_amount:'1050.00',status:'failed'})
  })
  await send('pay',{id,card,amount:900})
  assert.equal(payload.total_amount,'1050.00')
  assert.equal(payload.transactions.payments[0].amount,'1050.00')
})

test('delivery migration preserves previous orders and adds nullable fields',()=>{
  const db=new DatabaseSync(':memory:')
  db.exec("CREATE TABLE orders (id TEXT PRIMARY KEY, amount INTEGER); INSERT INTO orders VALUES ('old',450)")
  db.exec(readFileSync('migrations/0001_delivery.sql','utf8'))
  const row=db.prepare('SELECT * FROM orders').get()
  assert.equal(row.amount,450)
  for(const field of ['destination','address','shipping_fee','delivery_point'])assert.equal(row[field],null)
  db.close()
})

test('IDE receives only the street and door and returns matching Montevideo addresses',async t=>{
  const result={type:'CALLEyPORTAL',localidad:'MONTEVIDEO',departamento:'MONTEVIDEO',
    nomVia:'AVENIDA 18 DE JULIO',portalNumber:1360,lat:-34.90569,lng:-56.18617}
  let url
  t.mock.method(globalThis,'fetch',async path=>{
    url=path
    return Response.json([result,result,{...result,portalNumber:1361},{...result,localidad:'OTRA'},
      {...result,lng:0,nomVia:'SIN UBICACIÓN'},{...result,type:'CALLE'}])
  })
  const response=await lookup('18 de Julio 1360 apto 123')
  assert.equal(url.hostname,'direcciones.ide.uy')
  assert.equal(url.searchParams.get('q'),'18 de Julio 1360, Montevideo')
  assert.deepEqual(response,[{label:'AVENIDA 18 DE JULIO 1360',point:[result.lat,result.lng]}])
  assert.deepEqual(await lookup('18 de jul'),[{label:result.nomVia}])
})
test('IDE failures leave manual checkout available',async t=>{
  const {send}=fixture(t)
  t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')})
  await assert.rejects(lookup('18 de Julio 1360'))
  assert.equal((await send('order',{...order,destination:'Zona cercana',point:near,address:'Calle 123'})).status,201)
})
