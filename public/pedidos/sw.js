self.addEventListener('push',event=>{
  const {body,tag}=event.data.json()
  event.waitUntil(self.registration.showNotification('Ivy Donas',{body,tag,icon:'/pedidos/apple-touch-icon.png'}))
})
self.addEventListener('notificationclick',event=>{
  event.notification.close()
  event.waitUntil((async()=>{
    const tabs=await clients.matchAll({type:'window',includeUncontrolled:true})
    const panel=tabs.find(t=>new URL(t.url).pathname==='/pedidos/')
    if(!panel)return clients.openWindow('/pedidos/')
    panel.postMessage('refresh')
    return panel.focus()
  })())
})
