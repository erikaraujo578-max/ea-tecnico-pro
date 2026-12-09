'use strict';
const SCOPE=new URL(self.registration.scope).pathname;
const PREFIX='eatech-os'+':'+SCOPE+':static-';
const CACHE=PREFIX+'v80';
const STATIC=['index.html','offline.html','scope.js?v=80','app.js?v=80','upgrade.js?v=80','clientes.js?v=80','billing.js?v=80','reports.js?v=80','storage.js?v=80','offline.js?v=80','signatures.js?v=80','updates.js?v=80','zxing.js?v=80','catalog-tools.js?v=80','label-tools.js?v=80','pwa.js?v=80','style.css?v=80','logo.svg?v=80','manifest.webmanifest?v=80','icon-180.png?v=80','icon-192.png?v=80','icon-512.png?v=80','icon-maskable-512.png?v=80','icon-192.png'].map(p=>SCOPE+p);
const allowed=new Set(STATIC);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(STATIC.map(u=>new Request(u,{cache:'reload',credentials:'omit'}))))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const n of await caches.keys())if(n.startsWith(PREFIX)&&n!==CACHE)await caches.delete(n);await self.clients.claim()})()));
self.addEventListener('message',e=>{if(e.data?.type==='EA_ACTIVATE_UPDATE')self.skipWaiting()});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(SCOPE)||r.headers.has('Authorization'))return;
 if(r.mode==='navigate'&&[SCOPE,SCOPE+'index.html'].includes(u.pathname)){e.respondWith((async()=>{try{return await fetch(r,{cache:'no-store'})}catch{return (await caches.match(SCOPE+'index.html',{cacheName:CACHE}))||Response.error()}})());return}
 if(allowed.has(u.pathname+u.search))e.respondWith((async()=>{const cached=await caches.match(r.url,{cacheName:CACHE});return cached||fetch(r)})());
});
