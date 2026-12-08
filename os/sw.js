'use strict';
const CACHE='eatech-os-static-v65';
const STATIC=['/os/index.html','/os/offline.html','/os/app.js?v=65','/os/upgrade.js?v=65','/os/clientes.js?v=65','/os/billing.js?v=65','/os/reports.js?v=65','/os/storage.js?v=65','/os/offline.js?v=65','/os/pwa.js?v=65','/os/style.css?v=65','/os/logo.svg?v=65','/os/manifest.webmanifest?v=65','/os/icon-180.png?v=65','/os/icon-192.png?v=65','/os/icon-512.png?v=65','/os/icon-maskable-512.png?v=65','/os/icon-192.png'];
const allowed=new Set(STATIC);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(STATIC.map(u=>new Request(u,{cache:'reload',credentials:'omit'}))))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const n of await caches.keys())if((n.startsWith('eatech-os-static-')||n.startsWith('ea-tecnico-os-static-'))&&n!==CACHE)await caches.delete(n);await self.clients.claim()})()));
self.addEventListener('message',e=>{if(e.data?.type==='EA_ACTIVATE_UPDATE')self.skipWaiting()});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith('/os/')||r.headers.has('Authorization'))return;
 if(r.mode==='navigate'&&['/os/','/os/index.html'].includes(u.pathname)){e.respondWith((async()=>{try{return await fetch(r,{cache:'no-store'})}catch{return (await caches.match('/os/index.html',{cacheName:CACHE}))||Response.error()}})());return}
 if(allowed.has(u.pathname+u.search))e.respondWith((async()=>{const cached=await caches.match(r.url,{cacheName:CACHE});return cached||fetch(r)})());
});
