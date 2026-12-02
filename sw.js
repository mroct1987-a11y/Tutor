const C="hesaty-v43";
const isPage=r=>r.mode==="navigate"||new URL(r.url).pathname.endsWith("/index.html");
/* Free hosts can answer with a browser-check page (aes.js) instead of the real file. Never cache that. */
const isHtml=res=>(res.headers.get("content-type")||"").includes("text/html");
const okBody=(res,html)=>res&&res.ok?res.text().then(t=>!/aes\.js/.test(t.slice(0,3000))&&(html||!isHtml(res))):Promise.resolve(false);
const keep=(res,html,keys)=>{if(!res||!res.ok)return;const a=res.clone(),b=res.clone();okBody(a,html).then(g=>{if(g)caches.open(C).then(c=>keys.forEach(k=>c.put(k,b.clone())))}).catch(()=>{})};
self.addEventListener("install",e=>{e.waitUntil(caches.open(C).then(c=>Promise.all(["./","index.html","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","favicon.png","theme.css"].map(u=>fetch(u,{credentials:"same-origin",cache:"reload"}).then(r=>okBody(r.clone(),u==="./"||u==="index.html").then(g=>g&&c.put(u,r))).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{if(e.request.method!=="GET")return;
if(new URL(e.request.url).pathname.endsWith("/theme.css")){e.respondWith(fetch(e.request,{cache:"no-store"}).then(res=>{keep(res,false,[e.request]);return res}).catch(()=>caches.match(e.request)));return}
if(isPage(e.request)){e.respondWith(fetch(e.request,{cache:"no-store"}).then(res=>{keep(res,true,["index.html","./"]);return res}).catch(()=>caches.match("index.html").then(r=>r||caches.match("./"))));return}
e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{keep(res,false,[e.request]);return res}).catch(()=>caches.match("./"))))});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(cs=>cs.length?cs[0].focus():self.clients.openWindow("./")))})
