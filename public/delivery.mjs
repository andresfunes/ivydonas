import {quote} from './catalog.mjs'

// Puntos trazados sobre la captura de Montevideo (2884 × 1604).
// Referencias: Mercado del Puerto (525, 951) y Montevideo Shopping (1954, 890).
const polygon = pixels => pixels.map(([x,y])=>[
  +(-34.90567-(y-951)*0.00004318).toFixed(6),
  +(-56.21178+(x-525)*0.00005271).toFixed(6)
])
export const coverage=polygon([
  [547,264],[620,244],[704,210],[842,199],[951,172],[1073,184],[1198,170],
  [1412,138],[1463,114],[1520,158],[1617,264],[1774,399],[1810,440],
  [1850,464],[1921,548],[2196,537],[2266,549],[2370,534],[2510,539],
  [2648,518],[2785,712],[2780,770],[2690,797],[2550,780],[2460,748],
  [2330,770],[2200,825],[2160,943],[2090,980],[2010,961],[1975,1070],
  [1830,1100],[1720,1190],[1670,1360],[1490,1530],[1290,1460],[1280,1200],
  [1060,1220],[780,1100],[565,1130],[303,1160],[250,1050],[311,900],
  [597,662],[611,483],[588,409],[587,352]
])
export const destinations=[
  {name:'Zona cercana',fee:100,freeFrom:900,color:'#007c60',area:polygon([
    [1430,918],[1660,914],[1845,838],[1910,900],[1980,1090],
    [1680,1380],[1490,1530],[1290,1460],[1280,1200],[1445,1190]
  ])},
  {name:'Zona intermedia',fee:150,freeFrom:1350,color:'#995600',area:polygon([
    [1020,829],[1200,681],[1380,573],[1500,620],[1750,560],[1920,548],
    [2240,545],[2275,813],[2170,966],[2090,990],[2010,961],[1980,1090],
    [1680,1380],[1490,1530],[1290,1460],[1280,1200],[1130,1210]
  ])},
  {name:'Zona extendida',fee:200,freeFrom:1800,color:'#ba2050',area:coverage},
  {name:'Retiro en Pocitos',fee:0,pickup:true}
]

// Cruces de una semirrecta horizontal con el perímetro.
function inside([lat,lng],area){
  let hit=false
  for(let i=0,j=area.length-1;i<area.length;j=i++){
    const [y,x]=area[i], [v,u]=area[j]
    if((y>lat)!==(v>lat) && lng<x+(u-x)*(lat-y)/(v-y))hit=!hit
  }
  return hit
}

export function zoneAt(point){
  if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)||!inside(point,coverage))return null
  return destinations.find(zone=>zone.area && inside(point,zone.area))
}

export function deliveryQuote(quantity, destination, point) {
  const subtotal=quote(quantity)
  const zone=destinations.find(item=>item.name===destination)
  if(!zone || (!zone.pickup && zoneAt(point)!==zone))return null
  const remaining=zone.pickup?null:Math.max(0,zone.freeFrom-subtotal)
  const fee=remaining===0?0:zone.fee
  return {subtotal,fee,total:subtotal+fee,remaining,pickup:!!zone.pickup}
}
