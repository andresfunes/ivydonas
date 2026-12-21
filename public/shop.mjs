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

function update(n){
  const available=active()
  document.querySelectorAll('.seasonal').forEach(node=>node.hidden=!available)
  quantity=available && Number.isInteger(n)?Math.min(12,Math.max(0,n)):0
  try {localStorage.setItem(storageKey,String(quantity))} catch {}
  $('count').textContent=$('units').textContent=quantity
  $('total').textContent='$'+quantity*price+' UYU'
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
}).catch(()=>{})
function details(){
  const fields=Object.fromEntries(new FormData(form))
  return {...fields,phone:fields.phone.replaceAll(' ',''),quantity}
}
function whatsapp(){
  if(!active()||!quantity)return update(0)
  const {buyer,phone,notes}=details()
  const text=`Hola Ivy Donas, soy ${buyer} (${phone}). Quiero pedir ${quantity} × docena navideña. Total: $${quantity*price} UYU, sin envío. ${notes}\n¿Me confirmás disponibilidad y cómo pagar?`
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
  if(!key)return whatsapp()
  $('message').textContent=''
  const data=details()
  form.hidden=true
  $('payment').hidden=false
  $('summary').textContent='Preparando el pago…'
  $('back').disabled=true
  try{
    await loadSDK()
    const {id,amount}=await api('order',data)
    if(!id || amount!==data.quantity*price)throw Error()
    $('summary').textContent=`Docena navideña × ${data.quantity} · $${amount} UYU`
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
