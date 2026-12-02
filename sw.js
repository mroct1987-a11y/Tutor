const C="hesaty-v46";
const PRE=["index.html","parent.html","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon.png","parent.webmanifest","parent-icon-192.png","parent-icon-512.png"];
const isPage=r=>r.mode==="navigate"||/\/(index|parent)\.html$/.test(new URL(r.url).pathname);
const keyOf=r=>/\/parent\.html$/.test(new URL(r.url).pathname)?"parent.html":"index.html";
self.addEventListener("install",e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(PRE).catch(()=>{})).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
function revalidate(cache,key,req){
  return cache.match(key).then(function(hit){
    var h={};
    if(hit){var et=hit.headers.get("ETag"),lm=hit.headers.get("Last-Modified");
      if(et)h["If-None-Match"]=et;else if(lm)h["If-Modified-Since"]=lm}
    return fetch(req,{cache:"no-store",headers:h}).then(function(res){
      if(res&&res.status===304)return;
      if(res&&res.ok)return cache.put(key,res.clone());
    }).catch(function(){});
  });
}
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET")return;
  if(isPage(e.request)){
    var key=keyOf(e.request);
    e.respondWith(caches.open(C).then(function(c){
      return c.match(key).then(function(hit){
        if(hit){e.waitUntil(revalidate(c,key,e.request));return hit}
        return fetch(e.request,{cache:"no-store"}).then(function(res){
          if(res&&res.ok)c.put(key,res.clone());return res;
        }).catch(function(){return c.match(key).then(function(r){return r||new Response("",{status:503,headers:{"Content-Type":"text/html; charset=utf-8"}})})});
      });
    }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function(r){
    return r||fetch(e.request).then(function(res){
      if(res&&res.ok){var cp=res.clone();caches.open(C).then(function(c){c.put(e.request,cp)})}
      return res;
    });
  }));
});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(cs=>cs.length?cs[0].focus():self.clients.openWindow("./")))}) 