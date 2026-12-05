const C="hesaty-v47";
const PRE=["index.html","parent.html","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon.png","parent.webmanifest","parent-icon-192.png","parent-icon-512.png"];
const isPage=r=>r.mode==="navigate"||/\/(index|parent)\.html$/.test(new URL(r.url).pathname);
const keyOf=r=>/\/parent\.html$/.test(new URL(r.url).pathname)?"parent.html":"index.html";
self.addEventListener("install",e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(PRE).catch(()=>{})).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
function netFirst(c,key,req){
  const net=fetch(req,{cache:"no-store"}).then(function(res){
    if(res&&res.ok)c.put(key,res.clone()).catch(function(){});
    return res;
  });
  const slow=new Promise(function(_,rej){setTimeout(function(){rej(new Error("slow"))},2500)});
  return Promise.race([net,slow]).catch(function(){
    return c.match(key).then(function(hit){
      if(hit)return hit;
      return net.catch(function(){return new Response("",{status:503,headers:{"Content-Type":"text/html; charset=utf-8"}})});
    });
  });
}
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET")return;
  if(isPage(e.request)){
    var key=keyOf(e.request);
    e.respondWith(caches.open(C).then(function(c){return netFirst(c,key,e.request)}));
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
