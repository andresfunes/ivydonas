// Solo se consulta calle y puerta. Nunca enviar el formulario completo a IDE.
export async function lookup(query) {
  const street=query.split(/[,;#\/\n]|\b(?:apto|apartamento|depto|unidad|piso|torre|block|bloque|interior)\b/i)[0]
    .trim().replace(/\s+/g,' ')
  if(street.length<4 || street.length>100 || !/^[\p{L}\p{M}\d .'’-]+$/u.test(street))return []
  const door=street.match(/\s(\d{1,5})$/)?.[1]
  const url=new URL('https://direcciones.ide.uy/api/v1/geocode/direcUnica')
  url.searchParams.set('q',street+', Montevideo')
  url.searchParams.set('limit','8')
  const response=await fetch(url,{signal:AbortSignal.timeout(5000),redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'})
  if(!response.ok)throw Error('IDE no disponible')
  const results=new Map()
  for(const item of await response.json()){
    const {localidad,departamento,type,portalNumber,lat,lng,nomVia}=item
    if(localidad!=='MONTEVIDEO'||departamento!=='MONTEVIDEO'||!nomVia)continue
    if(!door && type==='CALLE')results.set(nomVia,{label:nomVia})
    if(door && type==='CALLEyPORTAL' && String(portalNumber)===door &&
      Number.isFinite(lat)&&Number.isFinite(lng)&&lat>-35&&lat< -34.7&&lng> -56.5&&lng< -55.9){
      const label=nomVia+' '+door+(item.letra||'')
      results.set(label,{label,point:[lat,lng]})
    }
  }
  return [...results.values()].slice(0,5)
}
