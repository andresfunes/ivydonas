import {destinations} from './public/delivery.mjs'
import assert from 'node:assert/strict'

assert(destinations.length>0,'Configurá la cobertura de entrega antes de publicar')
const names=new Set()
for(const {name,fee,freeFrom,pickup} of destinations){
  assert(name?.trim() && !names.has(name),'Destino vacío o duplicado')
  names.add(name)
  assert(Number.isSafeInteger(fee) && fee>=0,'Tarifa inválida')
  if(pickup)assert(fee===0 && !freeFrom,'El retiro debe ser gratuito')
  if(freeFrom!=null)assert(Number.isSafeInteger(freeFrom) && freeFrom>0,'Mínimo inválido')
}
