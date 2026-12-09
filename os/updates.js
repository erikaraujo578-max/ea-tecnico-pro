'use strict';
const updateRender=render;
render=function(){
 updateRender();if(page!==6||!isAdmin())return;
 $('content').insertAdjacentHTML('beforeend',panel('Atualização do sistema por ZIP','<p id="updateState" role="status">Consultando…</p><form id="updateZipForm" class="clientform"><label>Pacote oficial de atualização (.zip)<input name="package" type="file" accept=".zip,application/zip" required></label><label>Senha de atualização da hospedagem<input name="password" type="password" autocomplete="off" required></label><p class="hint">Somente pacotes oficiais assinados, da mesma edição. O atualizador preserva banco, fotos e configurações. Sincronize os pedidos pendentes antes de atualizar.</p><button type="submit" class="primary" disabled>Enviar atualização</button></form><button type="button" id="updateCheck" class="clientWide">Consultar situação</button>'));
 const f=$('updateZipForm'),btn=f.querySelector('button'),msg=$('updateState');
 async function status(){try{const s=await api('updates/status');if($('updateZipForm')!==f)return;msg.textContent='Versão '+s.version+' · '+(!s.enabled?'Ativação pelo proprietário da hospedagem necessária.':s.pending?'Pacote aguardando processamento.':s.status?.message||'Pronto para receber atualização.');btn.disabled=!s.enabled||s.pending||s.status?.state==='applying'}catch(e){msg.textContent=e.message;btn.disabled=true}}
 $('updateCheck').onclick=status;status();
 f.onsubmit=async e=>{e.preventDefault();if(btn.disabled)return;if(centerOfflineActive()||!!centerState?.queue?.length){msg.textContent='Sincronize todas as OS antes de atualizar.';return}const file=f.elements.package.files[0],pass=f.elements.password.value;if(!file||file.size>1400000){msg.textContent='Selecione o ZIP oficial de até 1,4 MB.';return}
 if(!await eaConfirm('Enviar este pacote para atualizar toda a instalação? Sincronize também os demais dispositivos.'))return;
 btn.disabled=true;try{const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));const result=await api('updates/submit',{package:btoa(binary),password:pass});f.reset();msg.textContent=result.message;await status()}catch(err){msg.textContent=err.message;btn.disabled=false}finally{f.elements.password.value=''}
 };
};
