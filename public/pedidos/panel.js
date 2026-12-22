const $=id=>document.getElementById(id)
const say=text=>$('notice').textContent=text
const stages=['Nuevo','En preparación','Listo','Entregado']
const actions=['Empezar preparación','Marcar listo','Marcar entregado']
let orders=[],publicKey,registration,version=0

function lock(){
  version++
  orders=[]
  $('orders').replaceChildren()
  $('panel').hidden=true
  $('auth').hidden=false
}
async function api(action,data={}){
  const response=await fetch('/api/admin/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'})
  const result=await response.json()
  if(response.status===401&&action!=='login')lock()
  if(!response.ok)throw Error(result.error||'No se pudo actualizar.')
  return result
}
function on(element,fn){
  element.addEventListener(element.tagName==='FORM'?'submit':'click',async event=>{
    event.preventDefault()
    const button=element.querySelector('button')||element
    button.disabled=true
    say('')
    try{await fn()}catch(error){say(error.message)}
    finally{button.disabled=false}
  })
}
function reset(){
  $('send').hidden=false
  $('login').hidden=true
  $('code').value=''
  sessionStorage.removeItem('challenge')
}
function challenge(id){
  sessionStorage.setItem('challenge',id)
  $('send').hidden=true
  $('login').hidden=false
  say('Si el correo está autorizado, vas a recibir un código válido por 10 minutos.')
  $('code').focus()
}
on($('send'),async()=>challenge((await api('code',{email:$('email').value})).id))
on($('back'),reset)
on($('login'),async()=>{
  await api('login',{id:sessionStorage.getItem('challenge'),code:$('code').value})
  reset()
  await refresh()
})
on($('logout'),async()=>{await api('logout');location.reload()})
on($('revoke'),async()=>{
  if(confirm('¿Cerrar todas las otras sesiones y desactivar sus avisos?')){
    await api('revoke')
    await refresh()
  }
})
on($('test'),async()=>say((await api('test')).message))
on($('subscribe'),async()=>{
  if(await Notification.requestPermission()!=='granted')return say('Permití las notificaciones en Ajustes del iPhone.')
  const manager=registration.pushManager
  const bytes=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0))
  const sub=await manager.getSubscription()||await manager.subscribe({userVisibleOnly:true,applicationServerKey:bytes})
  await api('subscribe',sub.toJSON())
  await refresh()
  say('Avisos activados. Tocá Probar avisos y correo para verificar la recepción.')
})
function node(tag,text,parent){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
function render(){
  const root=$('orders')
  root.replaceChildren()
  const finished=$('filter').selectedIndex===1
  const visible=orders.filter(o=>(o.stage===3)===finished)
  if(!visible.length)node('section',finished?'Todavía no hay entregas.':'No hay pedidos pagos en curso.',root)
  for(const o of visible){
    const card=node('article','',root)
    const date=new Date(o.created_at.replace(' ','T')+'Z').toLocaleString('es-UY',{timeZone:'America/Montevideo',dateStyle:'short',timeStyle:'short'})
    node('p','#'+o.id.slice(0,8)+' · '+date+' · '+stages[o.stage],card)
    node('h2',o.buyer,card)
    node('p',o.quantity+' doc. · '+o.product+'\nPago confirmado · $'+o.amount+' UYU',card)
    node('p',o.destination+(o.address?' · Envío $'+o.shipping_fee+'\n'+o.address:''),card)
    if(o.notes)node('p',o.notes,card)
    node('a','Llamar al '+o.phone,card).href='tel:'+o.phone
    const row=node('div','',card)
    function change(step,label){
      const button=node('button',label,row)
      if(step<0)button.className='light'
      on(button,async()=>{
        try{await api('stage',{id:o.id,stage:o.stage+step,previous:o.stage})}
        finally{await refresh()}
      })
    }
    if(o.stage<3)change(1,actions[o.stage])
    if(o.stage>0)change(-1,'Volver a '+stages[o.stage-1].toLowerCase())
  }
}
async function refresh(){
  const n=++version
  const list=await api('list')
  if(n!==version)return
  publicKey=list.publicKey
  $('auth').hidden=true
  $('panel').hidden=false
  $('devices').textContent='Avisos y acceso · '+list.devices.total+'/2 celulares'
  $('help').textContent=!registration?'Para activar avisos, abrí el panel desde el ícono de inicio del iPhone.':list.devices.active?'Avisos activos en este dispositivo.':'Activá los avisos en este iPhone.'
  $('subscribe').hidden=!!list.devices.active||!registration
  $('subscribe').disabled=!registration
  $('updated').textContent='Pagos con tarjeta · Actualizado '+new Date().toLocaleTimeString('es-UY')
  if(JSON.stringify(orders)!==JSON.stringify(list.orders)||!$('orders').childElementCount){
    orders=list.orders
    render()
  }
}
$('filter').onchange=render
on($('refresh'),refresh)
function sync(){
  if(!document.hidden&&!$('panel').hidden)refresh().catch(e=>say(e.message))
}
if('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window){
  navigator.serviceWorker.addEventListener('message',sync)
  navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).then(r=>{registration=r;sync()}).catch(()=>say('No se pudieron iniciar los avisos.'))
}
document.addEventListener('visibilitychange',sync)
window.addEventListener('pageshow',sync)
setInterval(sync,60000)
try{await refresh()}catch(error){
  lock()
  if(sessionStorage.getItem('challenge'))challenge(sessionStorage.getItem('challenge'))
  else if(error.message!=='Ingresá para continuar.')say(error.message)
}
