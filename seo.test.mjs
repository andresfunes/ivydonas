import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {destinations} from './public/delivery.mjs'
const read=path=>readFileSync('public'+path,'utf8')
const origin='https://ivydonas.com'
const pages=['/','/envios/','/eventos/']
test('sitemap, canonical URLs and crawlable internal links agree',()=>{
  assert.match(read('/robots.txt'),/^Sitemap: https:\/\/ivydonas\.com\/sitemap\.xml$/m)
  const locations=[...read('/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])
  assert.deepEqual(locations,pages.map(p=>origin+p))
  const titles=new Set()
  for(const path of pages){
    const html=read(path+'index.html')
    assert.equal(html.match(/<h1>/g)?.length,1)
    assert.ok(!html.includes('noindex'))
    assert.ok(html.includes('<link rel="canonical" href="'+origin+path+'">'))
    assert.ok(html.includes('<meta property="og:url" content="'+origin+path+'">'))
    const graph=JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
    const page=graph.find(node=>node['@type']==='WebPage')
    assert.equal(page.url,origin+path)
    assert.ok(html.includes('<title>'+page.name+'</title>'))
    assert.ok(html.includes('<meta name="description" content="'+page.description+'">'))
    titles.add(page.name)
    if(path!=='/')assert.ok(read('/index.html').includes('href="'+path+'"'))
    for(const [,href] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
      const url=new URL(href,origin+path)
      if(url.origin!==origin)continue
      const file=url.pathname+(url.pathname.endsWith('/')?'index.html':'')
      assert.ok(existsSync('public'+file),file)
      if(url.hash)assert.ok(read(file).includes('id="'+url.hash.slice(1)+'"'),href)
    }
  }
  assert.equal(titles.size,pages.length)
})
test('published delivery prices match checkout',()=>{
  for(const zone of destinations.filter(z=>!z.pickup)){
    const name=zone.name.replace('Zona ','')
    const label=name[0].toUpperCase()+name.slice(1)
    assert.ok(read('/envios/index.html').includes('<th>'+label+'</th><td>$'+zone.fee+'</td><td>$'+zone.freeFrom.toLocaleString('es-UY')+'</td>'))
  }
})
