import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createECDH,randomBytes} from 'node:crypto'
import {admin,dispatch} from './admin.mjs'

function keys(){
  const key=createECDH('prime256v1')
  key.generateKeys()
  return {privateKey:key.getPrivateKey().toString('base64url'),publicKey:key.getPublicKey().toString('base64url')}
}

test('Private access, two Apple devices, paid orders, retries and concurrent edits',async t=>{
  const db=new DatabaseSync(':memory:')
  for(const file of ['schema.sql','migrations/0002_admin.sql'])db.exec(readFileSync(file,'utf8'))
  const DB={prepare(sql){
    const stmt=db.prepare(sql)
    const bind=(...args)=>({run:()=>({meta:stmt.run(...args)}),first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})})
    return {...bind(),bind}
  }}
  const email='test@example.org',messages=[]
  const env={DB,ADMIN_CONFIG:JSON.stringify({...keys(),email,salt:'test',subject:'https://ivydonas.com/'}),EMAIL:{send:m=>messages.push(m)}}
  let cookie=''
  const api=(action,data={},origin='https://ivydonas.com')=>admin(new Request('https://ivydonas.com/api/admin/'+action,{
    method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(data)
  }),env)
  assert.equal((await api('list')).status,401)
  assert.equal((await api('code',{email},'https://example.com')).status,403)
  for(let i=0;i<2;i++){
    db.exec('UPDATE challenges SET issued=issued-61')
    const {id}=await (await api('code',{email})).json()
    assert.equal((await api('code',{email})).status,429)
    const code=messages.pop().text.match(/\d{8}/)[0]
    const res=await api('login',{id,code})
    cookie=res.headers.get('set-cookie').split(';')[0]
    assert.equal((await api('login',{id,code})).status,401)
    assert.equal((await api('subscribe',{endpoint:'https://example.com'})).status,400)
    assert.equal((await api('subscribe',{endpoint:'https://web.push.apple.com/'+i,keys:{p256dh:keys().publicKey,auth:randomBytes(16).toString('base64url')}})).status,200)
  }
  let calls=0
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.ok(opts.body)
    return new Response(null,{status:++calls===1?503:201})
  })
  db.exec("INSERT INTO orders(id,buyer,phone,notes,product,quantity,amount) VALUES('a','Privado','123','','Donas',1,450)")
  await dispatch(env)
  assert.equal(messages.length,0)
  db.exec("UPDATE orders SET status='approved'; UPDATE orders SET status='approved'")
  await Promise.all([dispatch(env),dispatch(env)])
  assert.equal(calls,2)
  assert.equal(messages.length,1)
  assert.ok(!messages[0].text.includes('Privado'))
  db.exec('UPDATE alerts SET due=0')
  await dispatch(env)
  assert.equal(calls,3)
  assert.equal((await (await api('list')).json()).orders.length,1)
  const change={stage:1,previous:0,id:'a'}
  assert.equal((await api('stage',change)).status,200)
  assert.equal((await api('stage',change)).status,409)
  db.exec("UPDATE orders SET status='refunded'")
  assert.equal((await (await api('list')).json()).orders.length,0)
  await api('logout')
  assert.equal((await api('list')).status,401)
})
