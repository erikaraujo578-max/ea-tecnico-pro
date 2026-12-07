'use strict';
const CACHE='ea-tecnico-os-static-v54';
const STATIC=['/os/offline.html','/os/icon-192.png','/os/icon-512.png','/os/icon-180.png','/os/logo.svg','/os/style.css?v=54'];
const allowed=new Set(STATIC);
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(STATIC.map(url=>new Request(url,{cache:'reload',credentials:'omit'})))));
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('ea-tecnico-os-static-')&&name!==CACHE)await caches.delete(name);await self.clients.claim()})());
});
self.addEventListener('message',event=>{if(event.data?.type==='EA_ACTIVATE_UPDATE')self.skipWaiting()});
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith('/os/')||req.headers.has('Authorization'))return;
 if(req.mode==='navigate'&&(u.pathname==='/os/'||u.pathname==='/os/index.html')){
  event.respondWith((async()=>{try{return await fetch(req,{cache:'no-store'})}catch{return (await caches.match('/os/offline.html',{cacheName:CACHE}))||new Response('Sem conexão. Abra novamente quando a internet voltar.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}})());return;
 }
 if(allowed.has(u.pathname+u.search)){
  event.respondWith((async()=>{try{return await fetch(req)}catch{return (await caches.match(req.url,{cacheName:CACHE}))||Response.error()}})());
 }
});
// API, login, tokens, photos, cobrança and POST requests are never cached or queued.
