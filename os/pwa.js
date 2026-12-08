'use strict';
(()=>{
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const buttons=[...document.querySelectorAll('[data-pwa-install]')];
 const help=document.getElementById('pwaHelp'),helpText=document.getElementById('pwaHelpText');
 const banner=document.getElementById('pwaBanner'),bannerText=document.getElementById('pwaBannerText'),updateButton=document.getElementById('pwaUpdate');
 let pending=null,registration=null,waiting=null,reloading=false;
 const check=document.getElementById("checkAppUpdate");
 const native=!!window.EATecnico;
 const apple=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 function sync(){for(const b of buttons)b.hidden=standalone()}
 function status(){if(check)check.textContent=waiting?'Atualizar para a nova versão':'Verificar atualização';banner.hidden=navigator.onLine&&!waiting;bannerText.textContent=!navigator.onLine?'Sem internet — consulte o modo offline. Cobranças exigem conexão.':waiting?'Nova versão disponível. Salve seu trabalho antes de atualizar.':'';updateButton.hidden=!waiting||!navigator.onLine}
 function openHelp(){helpText.textContent=native?'Abra o endereço do seu sistema no navegador do celular para instalar o aplicativo web.':apple?'No Safari, toque em Compartilhar → Adicionar à Tela de Início. Se aparecer a opção Abrir como App da Web, mantenha-a ativada. Depois toque em Adicionar.':'No Chrome, abra o menu ⋮ e escolha Instalar aplicativo ou Adicionar à tela inicial → Instalar. Se não aparecer, abra o endereço do sistema em uma aba normal, fora do modo anônimo.';help.showModal()}
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();pending=e;sync()});
 window.addEventListener('appinstalled',()=>{pending=null;for(const b of buttons)b.hidden=true});
 for(const b of buttons)b.addEventListener('click',async()=>{
  if(native){openHelp();return}
  if(!location.pathname.startsWith(OS_SCOPE)){location.href=OS_SCOPE;return}
  if(!pending){openHelp();return}
  const p=pending;pending=null;try{await p.prompt();const choice=await p.userChoice;if(choice?.outcome==='accepted')for(const b of buttons)b.hidden=true}catch{openHelp()}sync()
 });
 document.getElementById('pwaHelpClose').onclick=()=>help.close();
 document.getElementById('pwaHelpOK').onclick=()=>help.close();
 window.addEventListener('online',status);window.addEventListener('offline',status);
 matchMedia('(display-mode: standalone)').addEventListener('change',sync);
 sync();status();
 if(!('serviceWorker'in navigator)||!isSecureContext||native||!location.pathname.startsWith(OS_SCOPE))return;
 function offer(){if(registration?.waiting&&navigator.serviceWorker.controller){waiting=registration.waiting;status()}}
 updateButton.onclick=async()=>{if(document.querySelector('dialog[open]')||document.querySelector('form :focus')){if(!await eaConfirm('Você salvou as alterações? Atualizar agora recarrega o aplicativo.'))return}if(waiting){reloading=true;waiting.postMessage({type:'EA_ACTIVATE_UPDATE'})}};
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloading)location.reload()});
 if(check)check.onclick=async()=>{
  if(!navigator.onLine){await eaNotice('Conecte-se à internet para verificar atualizações.');return}
  if(document.querySelector('dialog[open]')){await eaNotice('Salve ou feche o pedido antes de atualizar.');return}
  if(registration){try{await registration.update();offer()}catch{}}
  if(waiting){reloading=true;waiting.postMessage({type:'EA_ACTIVATE_UPDATE'});return}
  location.reload();
 };

 navigator.serviceWorker.register(OS_SCOPE+'sw.js',{scope:OS_SCOPE,updateViaCache:'none'}).then(r=>{
  registration=r;offer();
  r.addEventListener('updatefound',()=>{const w=r.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed')offer()})});
  r.update().catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine){r.update().then(offer).catch(()=>{});offer()}})
 }).catch(()=>{});
})();
