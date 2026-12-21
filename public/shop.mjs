import {lookup} from './addresses.mjs'
import {addressSearch} from './address.mjs'
import {createMap} from './map.mjs'
import {destinations,deliveryQuote,zoneAt} from './delivery.mjs'
import {active,price,deadline} from './catalog.mjs'
const $=id=>document.getElementById(id)
const dialog=document.querySelector('dialog')
if(location.hostname.endsWith(".workers.dev") && location.hostname.includes("ivy-donas-prueba.")){
  const banner=document.createElement("div")
  banner.textContent="Tienda de prueba · Sin cobros reales · Los enlaces a WhatsApp e Instagram son reales"
  banner.style.cssText="text-align:center;font-size:14px;padding:6px;background:#ffe4a6"
  document.body.prepend(banner)
}
// El formulario de Mercado Pago puede volver a renderizar sus títulos.
const brick=$('brick')
new MutationObserver(()=>{
  for(const heading of brick.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')){
    if(/^complet[aá] tu información$/i.test(heading.textContent.trim())) heading.hidden=true
  }
}).observe(brick,{childList:true,subtree:true,characterData:true})

const form=$('order')
const storageKey='ivy-navidad-2026'
const chat='https://wa.me/59898177739?text='
let quantity=0, key, controller, processing=false, sandbox=false
try {quantity=Number(localStorage.getItem(storageKey))} catch {}

const destination=$('destination')
const money=value=>'$'+value.toLocaleString('es-UY')+' UYU'
let point=null,map
const currentZone=()=>destination.value==='pickup'?destinations.find(z=>z.pickup):
  destination.value==='delivery'?zoneAt(point):null
for(const zone of destinations){
  const label=zone.name+' · '+(zone.fee?'$'+zone.fee:'Gratis')+(zone.freeFrom?' · Gratis desde $'+zone.freeFrom.toLocaleString('es-UY'):'')
  const row=document.createElement('p')
  row.textContent=label
  $('zones').append(row)
  if(!zone.pickup){
    const item=document.createElement('div')
    item.style.setProperty('--zone',zone.color)
    item.textContent=label
    $('legend').append(item)
  }
}
function updateDelivery(){
  const zone=currentZone()
  const delivery=quantity && active()?deliveryQuote(quantity,zone?.name,point):null
  const shipping=destination.value==='delivery'
  $('mapPanel').hidden=!shipping
  $('coverage').textContent=zone?zone.name:point?'Fuera de cobertura. Marcá otra dirección o elegí retiro en Pocitos.':'Marcá la entrega para calcular el envío.'
  $('pinHint').hidden=!shipping || !zone
  $('address').disabled=$('unit').disabled=!shipping
  $('subtotal').textContent=money(quantity*price)
  $('fee').textContent=!delivery?'Por definir':delivery.pickup?'Retiro sin costo':delivery.fee?money(delivery.fee):'Gratis'
  $('total').textContent=delivery?money(delivery.total):'—'
  $('benefit').hidden=delivery?.remaining==null
  const extra=Math.ceil((delivery?.remaining||0)/price)
  const boxes=extra===1?'1 caja':extra+' cajas'
  $('benefit').textContent=extra?'¡Agregá '+boxes+' más y conseguí envío gratis!':'¡Tu pedido tiene envío gratis!'
  $('upgrade').hidden=!extra || quantity+extra>12
  $('upgrade').textContent='Agregar '+boxes+' por '+money(extra*price)
  $('upgrade').onclick=()=>update(quantity+extra)
  $('submit').disabled=!delivery
  const alt=form.querySelector('.plain')
  if(alt)alt.disabled=!delivery
}
let pinnedAddress=''
const closeSearch=addressSearch({
  search:lookup,
  locate:coords=>map?.locate(coords),
  reset(){
    if(!point || !pinnedAddress)return
    point=null
    map?.clear()
    updateDelivery()
  }
})
destination.onchange=()=>{
  closeSearch()
  updateDelivery()
  if(destination.value!=='delivery')return
  if(!window.L){$('mapError').hidden=false;return}
  map??=createMap(value=>{
    closeSearch()
    pinnedAddress=$('address').value.trim()
    point=value
    updateDelivery()
  })
  map.invalidateSize()
}
function summary(data){
  const {subtotal,fee,total,pickup}=deliveryQuote(data.quantity,data.destination,data.point)
  const method=pickup?data.destination+' sin costo':'Envío a '+data.destination+' · '+(fee?money(fee):'Gratis')+'\n'+data.address.trim()
  return 'Docena navideña × '+data.quantity+' · '+money(subtotal)+'\n'+method+'\nTotal '+money(total)
}

function update(n){
  const available=active()
  document.querySelectorAll('.seasonal').forEach(node=>node.hidden=!available)
  quantity=available && Number.isInteger(n)?Math.min(12,Math.max(0,n)):0
  try {localStorage.setItem(storageKey,String(quantity))} catch {}
  $('count').textContent=$('units').textContent=quantity
  updateDelivery()
  $('plus').disabled=quantity>=12
  $('empty').hidden=!!quantity
  form.hidden=!quantity
  $('payment').hidden=true
  $('message').textContent=''
}
update(quantity)
if(active() && deadline-Date.now()<2147483647) setTimeout(()=>{if(!processing)update(0)},deadline-Date.now()+50)
$('cart').onclick=()=>dialog.showModal()
$('close').onclick=$('browse').onclick=()=>dialog.close()
$('add').onclick=()=>{update(quantity+1);dialog.showModal()}
$('minus').onclick=()=>update(quantity-1)
$('plus').onclick=()=>update(quantity+1)
$('toggle').onclick=()=>$('toggle').setAttribute('aria-expanded',$('nav').classList.toggle('open'))
$('nav').onclick=()=>{$('nav').classList.remove('open');$('toggle').setAttribute('aria-expanded','false')}

async function api(path,body) {
  const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  if(!r.ok) throw Error()
  return r.json()
}
const alternative=document.createElement('button')
alternative.type='button'
alternative.className='plain'
alternative.textContent='Coordinar otro medio por WhatsApp ↗'
alternative.onclick=()=>{if(form.reportValidity())whatsapp()}
api('config').then(config=>{
  if(!config.key)return
  key=config.key
  sandbox=config.sandbox===true
  const notice=document.createElement('p')
  notice.textContent=sandbox?'Prueba local de Mercado Pago. Usá solo tarjetas y datos de prueba.':
    'Confirmá disponibilidad y entrega con Ivy Donas antes de pagar. Mercado Pago procesa los datos de la tarjeta.'
  form.prepend(notice)
  $('submit').textContent=sandbox?'Probar pago con tarjeta':'Pagar con tarjeta'
  form.append(alternative)
  updateDelivery()
}).catch(()=>{})
function details(){
  const fields=Object.fromEntries(new FormData(form))
  if(fields.address && $('unit').value.trim())fields.address+=', '+$('unit').value.trim()
  return {...fields,destination:currentZone()?.name,point:destination.value==='delivery'?point:null,phone:fields.phone.replaceAll(' ',''),quantity}
}
function whatsapp(){
  if(!active()||!quantity)return update(0)
  const data=details()
  const {buyer,phone,notes}=data
  const location=data.point?'\nhttps://www.openstreetmap.org/?mlat='+data.point[0]+'&mlon='+data.point[1]:''
  const text=`Hola Ivy Donas, soy ${buyer} (${phone}). Quiero pedir\n${summary(data)}${location}\n${notes}\n¿Me confirmás disponibilidad y cómo pagar?`
  $('message').textContent='Para solicitar el pedido, enviá el mensaje en WhatsApp. La confirmación queda pendiente.'
  window.open(chat+encodeURIComponent(text),'_blank','noopener')
}
async function loadSDK(){
  if(window.MercadoPago)return
  await new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://sdk.mercadopago.com/js/v2'
    script.onload=resolve
    script.onerror=reject
    document.head.append(script)
  })
}
$('back').onclick=async()=>{
  if(processing)return
  await controller?.unmount()
  controller=null
  update(quantity)
}
form.onsubmit=async event=>{
  event.preventDefault()
  if(!quantity || !active())return update(0)
  if(!currentZone())return updateDelivery()
  if(!key)return whatsapp()
  $('message').textContent=''
  const data=details()
  form.hidden=true
  $('payment').hidden=false
  dialog.scrollTop=0
  $('summary').textContent='Preparando el pago…'
  $('back').disabled=true
  try{
    await loadSDK()
    const {id,amount}=await api('order',data)
    if(!id || amount!==deliveryQuote(data.quantity,data.destination,data.point)?.total)throw Error()
    $('summary').textContent=summary(data)
    const mp=new window.MercadoPago(key,{locale:'es-UY'})
    controller=await mp.bricks().create('cardPayment','brick',{
      initialization:{amount},
      callbacks:{
        onReady:()=>{},
        onError:()=>{$('message').textContent='Revisá los datos o volvé al pedido para coordinar por WhatsApp.'},
        onSubmit:async(formData,additionalData)=>{
          if(processing)return
          processing=true
          $('back').disabled=true
          $('message').textContent='Consultando el pago…'
          let status,providerStatus
          try {({status,providerStatus}=await api('pay',{id,card:{...formData,type:additionalData.paymentTypeId}}))}catch{}
          processing=false
          await controller?.unmount()
          controller=null
          const rejected=status==='rejected'
          update(rejected?data.quantity:0)
          const message=status==='approved'?
            (sandbox?'Pago de prueba aprobado. No se generó un pedido real.':'Pago aprobado. Guardá tu referencia para coordinar la entrega con Ivy Donas.'):
            rejected?'Tarjeta rechazada. Podés volver a intentarlo.':
            (sandbox?'Prueba sin confirmar. Revisá el estado antes de repetirla.':'Pago pendiente de confirmación. No vuelvas a pagar. Consultá a Ivy Donas con tu referencia.')
          $('message').textContent=message+' Referencia: '+id+' '
          if(providerStatus)$('message').textContent+=' (HTTP '+providerStatus+')'
          if(!rejected)$('empty').hidden=true
          if(!sandbox && !rejected){
            const contact=document.createElement('a')
            contact.href=chat+encodeURIComponent('Hola Ivy Donas, consulto por mi pedido '+id)
            contact.textContent='Contactar a Ivy Donas'
            contact.className='link'
            $('message').append(contact)
          }
        }
      }
    })
  }catch{
    update(quantity)
    $('message').textContent='No pudimos abrir el pago. Podés coordinar por WhatsApp.'
  }finally{$('back').disabled=false}
}
