import {coverage,destinations} from './delivery.mjs'

export function createMap(select){
  const L=window.L
  const map=L.map('map',{minZoom:11,maxZoom:19,scrollWheelZoom:false,attributionControl:false,
    maxBounds:[[-35,-56.5],[-34.70,-55.90]]})
  L.control.attribution({prefix:false}).addTo(map)
  const bounds=L.latLngBounds(coverage)
  map.fitBounds(bounds,{padding:[4,4]})
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(map)
  const error=document.getElementById('mapError')
  tiles.on('tileerror',()=>error.hidden=false)
  tiles.on('tileload',()=>error.hidden=true)
  for(const zone of destinations.filter(z=>z.area).reverse()){
    L.polygon(zone.area,{color:zone.color,weight:2,fillOpacity:0.09,interactive:false}).addTo(map)
  }
  let marker
  function mark({lat,lng}){
    const point=[+lat.toFixed(6),+lng.toFixed(6)]
    if(!marker){
      marker=L.marker(point,{draggable:true,title:'Entrega',icon:L.divIcon({
        className:'pin',iconSize:[24,24],iconAnchor:[12,26]
      })}).addTo(map)
      marker.on('dragend',()=>mark(marker.getLatLng()))
    }
    marker.setLatLng(point)
    select(point)
  }
  map.on('click',e=>{
    mark(e.latlng)
    if(map.getZoom()<15)map.setView(e.latlng,16)
  })
  document.getElementById('centerPin').onclick=()=>mark(map.getCenter())
  document.getElementById('overview').onclick=()=>map.fitBounds(bounds,{padding:[4,4]})
  return {
    invalidateSize:()=>map.invalidateSize(),
    locate([lat,lng]){
      map.setView([lat,lng],17,{animate:false})
      mark({lat,lng})
    },
    clear(){marker?.remove();marker=null}
  }
}
