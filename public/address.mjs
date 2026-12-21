export function addressSearch({search,locate,reset}){
  const input=document.getElementById('address')
  const list=document.getElementById('matches')
  const status=document.getElementById('searchStatus')
  let timer, sequence=0, selected=-1, results=[]
  function close(){
    clearTimeout(timer)
    sequence++
    selected=-1
    results=[]
    list.replaceChildren()
    list.hidden=true
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
    status.textContent=''
  }
  function validate(){
    input.setCustomValidity(input.value.trim().length<5?'Ingresá la calle y el número.':'')
  }
  function choose({label,point}){
    close()
    input.value=label+(point?'':' ')
    validate()
    if(point){
      locate(point)
      status.textContent='Verificá la ubicación y mové el pin si hace falta.'
    }else{
      input.focus()
      status.textContent='Agregá el número de puerta.'
    }
  }
  input.addEventListener('input',()=>{
    close()
    validate()
    reset()
    const query=input.value.trim()
    if(query.length<4)return
    const current=sequence
    timer=setTimeout(async()=>{
      status.textContent='Buscando direcciones…'
      try{
        const items=await search(query)
        if(current!==sequence)return
        results=items
        status.textContent=items.length?'Elegí una dirección de la lista.':'Sin coincidencias. Revisá la dirección o marcala en el mapa.'
        if(!items.length)return
        for(const [i,item] of items.entries()){
          const option=document.createElement('div')
          option.id='address-option-'+i
          option.setAttribute('role','option')
          option.textContent=item.label
          option.onmousedown=e=>e.preventDefault()
          option.onclick=()=>choose(item)
          list.append(option)
        }
        list.hidden=false
        input.setAttribute('aria-expanded','true')
      }catch{
        if(current===sequence)status.textContent='No pudimos buscar la dirección. Marcala en el mapa.'
      }
    },450)
  })
  input.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !list.hidden){e.preventDefault();close();return}
    if(!results.length)return
    if(e.key==='Enter'){e.preventDefault();choose(results[Math.max(0,selected)]);return}
    if(!['ArrowDown','ArrowUp'].includes(e.key))return
    e.preventDefault()
    const n=results.length
    selected=e.key==='ArrowDown'?(selected+1)%n:selected<=0?n-1:selected-1
    for(const [i,node] of [...list.children].entries())node.setAttribute('aria-selected',String(selected===i))
    input.setAttribute('aria-activedescendant',list.children[selected].id)
  })
  input.addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement!==input)close()},180))
  return close
}
