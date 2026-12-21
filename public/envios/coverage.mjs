import {createMap} from '../map.mjs'
import {zoneAt} from '../delivery.mjs'
if(window.L){
  createMap(point=>{
    const zone=zoneAt(point)
    document.getElementById('coverage').textContent=zone
      ? zone.name+' · Envío $'+zone.fee+' · Gratis desde $'+zone.freeFrom.toLocaleString('es-UY')
      : 'Fuera de cobertura. Podés retirar sin costo en Pocitos.'
  })
}else document.getElementById('mapError').hidden=false
