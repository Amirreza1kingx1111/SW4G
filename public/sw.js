const CACHE_NAME="sw4g-shell-v7";
const APP_SHELL=["/","/theme.css","/miniapp.css","/motion.css","/app.js","/manifest.webmanifest","/icon.svg","/pva-icons.svg","/terms.html","/arcade.html","/arcade.css","/arcade.js","/arcade-entry.css","/card-engine.js","/card-games.js","/anime-arena.html","/anime-arena.css","/anime-arena.js"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)));self.skipWaiting()});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE_NAME).map(key=>caches.delete(key)))));self.clients.claim()});
self.addEventListener("fetch",event=>{
 const request=event.request;
 if(request.method!=="GET")return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin||url.pathname.startsWith("/api/"))return;
 event.respondWith(caches.match(request).then(cached=>{
  if(cached)return cached;
  return fetch(request).then(response=>{
   if(response.ok){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy))}
   return response;
  }).catch(()=>caches.match("/"));
 }));
});