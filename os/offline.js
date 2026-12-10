'use strict';
const centerNetApi=api;
let centerState=null,centerOffline=false,centerBusy=false,centerDbPromise,centerTask=Promise.resolve(),centerNewLogin=false;
const centerMaxAge=7*86400000;
let centerCacheError='';
const centerOptKey=id=>OS_NAMESPACE+'offline-disabled:'+id;
function centerDB(){
 if(!centerDbPromise)centerDbPromise=new Promise((resolve,reject)=>{
  const r=indexedDB.open(OS_NAMESPACE+'offline-v1',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('state');
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
 });
 return centerDbPromise
}
async function centerRead(){const db=await centerDB();return new Promise((resolve,reject)=>{const tx=db.transaction('state','readonly'),r=tx.objectStore('state').get('device');r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)})}
async function centerWrite(next,expected){
 const db=await centerDB();return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),r=store.get('device');let conflict=false,output=null;
  r.onsuccess=()=>{if((r.result?.version||0)!==expected){conflict=true;tx.abort();return}
   if(next){output={...next,version:expected+1};store.put(output,'device')}else store.delete('device')
  };
  tx.oncomplete=()=>resolve(output);tx.onabort=()=>reject(Error(conflict?'Outra aba modificou os dados locais. Tente novamente.':'Não foi possível gravar os dados locais.'));tx.onerror=()=>reject(tx.error)
 })
}
async function centerClear(){const db=await centerDB();await new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});centerState=null}
function centerSerial(fn){const run=()=>navigator.locks?.request?navigator.locks.request(OS_NAMESPACE+'sync',fn):fn();const p=centerTask.then(run,run);centerTask=p.catch(()=>{});return p}
function centerOfflineActive(){return centerOffline||!navigator.onLine}
function centerPending(id){return !!centerState?.queue.some(q=>q.localId===id)}
function centerNetworkError(e){return !e.status&&['TypeError','AbortError','TimeoutError'].includes(e.name)||[502,503,504].includes(e.status)}
async function centerFetch(route,body){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
 try{
  const r=await fetch(OS_SCOPE+'prumo/api/'+route,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:ctrl.signal});
  let d=null;try{d=await r.json()}catch{}
  if(!r.ok)throw Object.assign(Error(d?.message||({401:'Entre novamente.',403:'Acesso não autorizado.',409:'A OS foi alterada no servidor.',422:'Conflito de agenda ou dados inválidos.',400:'Confira os dados preenchidos.'})[r.status]||'Erro HTTP '+r.status),{status:r.status});
  return d
 }finally{clearTimeout(timer)}
}
function centerProfile(p){return {id:p.id,email:p.email,name:p.name,role:p.role,activated:true}}
function centerUsable(s){return !!s?.profile?.id&&Date.now()-s.syncedAt<=centerMaxAge}
function centerOverlay(){
 if(!centerState)return;
 rows=centerState.rows.map(r=>({...r}));ws=centerState.ws;
 for(const q of centerState.queue){
  const index=rows.findIndex(r=>r.id===q.localId),base=index>=0?rows[index]:{};
  const actor={id:centerState.profile.id,nome:centerState.profile.name,role:centerState.profile.role};
  const {offlineMutation,...data}=q.body;
  const row={...base,...data,id:q.localId,rev:base.rev||0,tecnico:data.tecnico||actor.nome,criado:base.criado||q.createdAt,atualizado:q.createdAt,criadoPor:base.criadoPor||actor,atualizadoPor:actor,offlinePending:true};
  if(index>=0)rows[index]=row;else rows.push(row)
 }
}
async function centerSnapshot(profile){
 const [r,w]=await Promise.all([centerFetch('ordens'),centerFetch('workspace')]);
 if(!Array.isArray(r)||!w)throw Error('Resposta inválida do servidor.');
 rows=r;ws=w;
 if(centerState&&centerState.profile.id===profile.id||!localStorage.getItem(centerOptKey(profile.id))){
  try{const previous=centerState;
   centerState=await centerWrite({profile:centerProfile(profile),rows:r,ws:{...w,empresa:{...w.empresa,pix:''}},queue:previous?.queue||[],syncedAt:Date.now()},previous?.version||0);
   centerCacheError='';centerOverlay();if(!centerState.queue.length){rows=r;ws=w}
  }catch(e){centerCacheError='Não foi possível atualizar a cópia local: '+e.message;if(centerState?.queue.length)centerOverlay()}
 }

}
async function centerDrain(){
 if(!centerState||!navigator.onLine)return;
 centerBusy=true;centerBar();
 try{
  for(const original of [...centerState.queue]){
   let q=centerState.queue.find(x=>x.body.offlineMutation===original.body.offlineMutation);if(!q||q.blocked)continue;
   q={...q,attempted:true,error:''};
   centerState=await centerWrite({...centerState,queue:centerState.queue.map(x=>x.body.offlineMutation===q.body.offlineMutation?q:x)},centerState.version);
   let saved;
   try{saved=await centerFetch('ordens',q.body)}catch(e){
    if(e.status===401||centerNetworkError(e))throw e;
    const blocked=e.status>=400&&e.status<500&&e.status!==429;
    centerState=await centerWrite({...centerState,queue:centerState.queue.map(x=>x.body.offlineMutation===q.body.offlineMutation?{...x,blocked,error:e.message}:x)},centerState.version);
    if(!blocked)break;continue
   }
   if(!Number.isInteger(saved?.id)||!Number.isInteger(saved.rev))throw Error('Resposta de sincronização inválida.');
   const previous=centerState.rows.find(x=>x.id===q.localId)||{};
   const {offlineMutation,...payload}=q.body;
   const confirmed={...previous,...payload,...saved,id:saved.id,rev:saved.rev};delete confirmed.offlinePending;
   centerState=await centerWrite({...centerState,rows:[...centerState.rows.filter(x=>x.id!==q.localId&&x.id!==saved.id),confirmed],queue:centerState.queue.filter(x=>x.body.offlineMutation!==q.body.offlineMutation)},centerState.version);
  }
 }finally{centerBusy=false;centerBar()}
}
function centerBar(){
 const el=$('centerOfflineBar');if(!el)return;
 const q=centerState?.queue||[],offline=centerOfflineActive();el.hidden=$('app').hidden;
 el.innerHTML='<div class="centerOfflineStatus"><b>'+ (offline?'Modo offline':centerBusy?'Sincronizando…':'Sincronização offline')+'</b><small>'+ (centerState?'Última sincronização: '+esc(new Date(centerState.syncedAt).toLocaleString('pt-BR')):(centerCacheError||'Cópia local ainda não disponível.'))+'</small><small>'+ (q.length?q.length+' alteração(ões) pendente(s). ':'')+(offline?'Dados locais; pagamentos e fotos precisam de conexão.':'')+'</small></div><div class="centerOfflineActions">'+(centerState?'<button type="button" id="centerSync" '+(centerBusy||!navigator.onLine?'disabled':'')+'>Sincronizar</button><button type="button" id="centerDisable">Desativar offline</button>':'<button type="button" id="centerEnable" '+(offline?'disabled':'')+'>Ativar offline</button>')+'</div>'+ (q.length?'<details><summary>Alterações pendentes</summary>'+q.map(x=>'<div class="centerQueue"><b>'+esc(x.localId<0?'Nova OS':'OS #'+x.localId)+' · '+esc(x.body.cliente)+'</b><small>'+esc(x.body.servico||'')+'</small><small>'+esc(x.error||(x.attempted?'Aguardando confirmação':'Salva neste aparelho'))+'</small><button type="button" data-center-discard="'+esc(x.body.offlineMutation)+'" '+(centerBusy?'disabled':'')+'>Descartar alteração local</button></div>').join('')+'</details>':'');
 if($('centerEnable'))$('centerEnable').onclick=centerEnable;
 if($('centerDisable'))$('centerDisable').onclick=centerDisable;
 if($('centerSync'))$('centerSync').onclick=()=>reload().catch(e=>eaNotice(e.message));
}
const centerRender=render;
render=function(){centerRender();centerBar();if(page===6)$('content').insertAdjacentHTML('beforeend',panel('Sobre o aplicativo','<p><b>EATECH OS · versão 87 PHP</b></p><p>Aplicativo criado por Erik Araujo.</p><p>Modo offline: dados locais neste aparelho por até 7 dias após a última sincronização.</p>'));if(centerOfflineActive()&&page===6)$('content').querySelectorAll('button').forEach(b=>b.disabled=true)};
function centerShow(){pages[6]=accountInfo.role==='admin'?'Administração':'Minha conta';const nav=$('nav').querySelector('[data-page="6"]');if(nav)nav.innerHTML=svg(6)+esc(pages[6])+'<span class="chevron">›</span>';$('loginView').hidden=true;$('app').hidden=false;render()}
function centerLockView(message){rows=[];ws={rev:0,empresa:{},clientes:[],estoque:[],despesas:[],servicos:[]};accountInfo={email:null,activated:false};editing=null;for(const d of document.querySelectorAll('dialog[open]'))d.close();$('app').hidden=true;$('loginView').hidden=false;$('loginMsg').textContent=message;$('content').innerHTML='';$('fields').innerHTML='';$('extra').innerHTML='';$('summaryBody').innerHTML='';$('clientDialogBody').innerHTML='';$('chargeBody').innerHTML=''}
async function centerRestore(e){
 if(centerNewLogin||!centerNetworkError(e)&&navigator.onLine)throw e;
 if(!centerUsable(centerState)){centerLockView('Cópia offline indisponível ou expirada. Conecte-se para entrar.');throw Error('Conecte-se para entrar e preparar o modo offline.')}
 centerOffline=true;accountInfo=centerState.profile;billingConfig=null;centerOverlay();centerShow()
}
async function centerRefresh(){
 if(localStorage.getItem(OS_NAMESPACE+'logout-pending')){centerLockView('Sessão encerrada neste aparelho.');return}
 centerState=await centerRead().catch(()=>null);
 try{
  if(!navigator.onLine)throw new TypeError('Sem internet');
  const p=await centerFetch('auth/status');
  if(localStorage.getItem(OS_NAMESPACE+'logout-pending')){centerLockView('Sessão encerrada neste aparelho.');return}
  if(centerState&&centerState.profile.id!==p.id)await centerClear();
  accountInfo=p;centerNewLogin=false;centerOffline=false;billingConfig=null;
  await centerDrain();await centerSnapshot(p);centerShow()
 }catch(e){
  if(e.status===401){await centerClear().catch(()=>{});centerLockView('Sessão encerrada. Entre novamente.');throw e}
  if(centerNetworkError(e)||!navigator.onLine){await centerRestore(e);return}
  throw e
 }
}
reload=()=>centerSerial(centerRefresh);
enter=()=>reload();
api=async function(route,body){
 if(route==='auth/login'||route==='auth/register'){if(localStorage.getItem(OS_NAMESPACE+'logout-pending')){await centerNetApi('auth/logout',{});localStorage.removeItem(OS_NAMESPACE+'logout-pending')}const result=await centerNetApi(route,body);centerNewLogin=true;return result}
 if(centerOfflineActive())throw Error('Esta operação exige internet.');
 return centerNetApi(route,body)
};
async function centerEnable(){
 if(!await eaConfirm('Salvar dados de clientes e OS neste aparelho? Use somente um dispositivo pessoal protegido por senha. Os dados ficam disponíveis por até 7 dias sem conexão.'))return;
 try{await centerSerial(async()=>{
  if(!navigator.serviceWorker?.controller||!await caches.match(OS_SCOPE+'index.html',{cacheName:OS_CACHE}))throw Error('A instalação offline ainda não terminou. Atualize o aplicativo online e tente novamente.');
  const p=await centerFetch('auth/status'),[r,w]=await Promise.all([centerFetch('ordens'),centerFetch('workspace')]);
  const current=await centerRead();if(current&&current.profile.id!==p.id)await centerClear();
  const old=await centerRead();
  centerState=await centerWrite({profile:centerProfile(p),rows:r,ws:{...w,empresa:{...w.empresa,pix:''}},queue:old?.queue||[],syncedAt:Date.now()},old?.version||0);
  localStorage.removeItem(centerOptKey(p.id));navigator.storage?.persist?.().catch(()=>{});centerBar()
 });await eaNotice('Modo offline ativado. Aguarde a instalação do cache do PWA antes de sair da internet.')}catch(e){await eaNotice(e.message)}
}
async function centerDisable(){
 if(!await eaConfirm(centerState?.queue.length?'Desativar o modo offline e descartar todas as alterações ainda não sincronizadas?':'Desativar o modo offline e apagar a cópia local?'))return;
 await centerSerial(async()=>{localStorage.setItem(centerOptKey(accountInfo.id),'1');await centerClear();if(centerOfflineActive())centerLockView('Modo offline desativado. Conecte-se para entrar.');else await centerRefresh()}).catch(e=>eaNotice(e.message))
}
async function centerSaveOrder(b){
 const original=rows.find(r=>r.id===b.id);
 const financial=Number(b.recebido||0)!==Number(original?.recebido||0)||String(b.pagamento||'')!==String(original?.pagamento||'');
 if(financial){if(centerOfflineActive()||centerPending(b.id))throw Error('Recebimentos exigem conexão e OS sincronizada.');return api('ordens',b)}
 if(!centerState){if(centerOfflineActive())throw Error('Ative o modo offline com internet antes de salvar.');return api('ordens',b)}
 return centerSerial(async()=>{
  centerState=await centerRead();
  if(!centerUsable(centerState)||centerState.profile.id!==accountInfo.id)throw Error('Cópia offline expirada. Conecte-se para sincronizar.');
  const old=centerState.queue.find(q=>q.localId===b.id);
  if(old?.attempted)throw Error('Esta alteração aguarda confirmação ou resolução. Consulte as alterações pendentes.');
  if(!old&&centerState.queue.length>=200)throw Error('Limite de 200 alterações pendentes atingido.');
  const localId=old?.localId||b.id||-(Date.now()*1000+Math.floor(Math.random()*1000));
  const body={...b,offlineMutation:crypto.randomUUID()};
  if(localId<0){delete body.id;delete body.rev}
  const q={localId,body,createdAt:new Date().toISOString(),attempted:false};
  centerState=await centerWrite({...centerState,queue:[...centerState.queue.filter(x=>x.localId!==localId),q]},centerState.version);
  centerOverlay();centerBar();
  if(navigator.onLine&&!centerOffline){try{const p=await centerFetch('auth/status');if(p.id!==centerState.profile.id)throw Object.assign(Error('Conta alterada.'),{status:401});await centerDrain()}catch(e){if(e.status===401){await centerClear();centerLockView('Sessão encerrada. Entre novamente.');throw e}if(centerNetworkError(e))centerOffline=true;else throw e}}
  centerOverlay();return rows.find(x=>x.id===localId)||{id:localId,offlinePending:true}
 })
}
const centerChannel=typeof BroadcastChannel==='function'?new BroadcastChannel(OS_NAMESPACE+'session'):null;
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-center-discard]');if(!b)return;
 if(!await eaConfirm('Descartar somente esta alteração local? Se já foi enviada, o servidor pode ter salvado a OS. Nenhum pedido do servidor será apagado.'))return;
 try{await centerSerial(async()=>{centerState=await centerRead();if(!centerState)return;centerState=await centerWrite({...centerState,queue:centerState.queue.filter(q=>q.body.offlineMutation!==b.dataset.centerDiscard)},centerState.version);centerOverlay();render()});if(navigator.onLine)await reload()}catch(err){await eaNotice(err.message)}
});
$('logout').onclick=async()=>{
 if(centerState?.queue.length&&!await eaConfirm('Sair e descartar as alterações pendentes deste aparelho?'))return;
 try{localStorage.setItem(OS_NAMESPACE+'logout-pending','1');await centerSerial(centerClear);centerChannel?.postMessage('logout');centerLockView('Você saiu da conta.');if(navigator.onLine){await centerNetApi('auth/logout',{});localStorage.removeItem(OS_NAMESPACE+'logout-pending')}}catch(e){$('loginMsg').textContent='Não foi possível concluir a saída. Conecte-se e tente novamente.'}
};
centerChannel?.addEventListener('message',e=>{if(e.data==='logout'){centerState=null;centerLockView('Sessão encerrada neste aparelho.')}});
window.addEventListener('offline',()=>{centerOffline=true;if(centerState&&!centerUsable(centerState))centerLockView('Cópia offline expirada. Conecte-se para entrar.');centerBar()});
window.addEventListener('online',()=>{if(localStorage.getItem(OS_NAMESPACE+'logout-pending')){centerNetApi('auth/logout',{}).then(()=>localStorage.removeItem(OS_NAMESPACE+'logout-pending')).catch(()=>{});return}if(!$('app').hidden&&!$('dialog').open&&!$('chargeDialog').open)reload().catch(e=>{if(e.status!==401)fail(e)})});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!$('app').hidden){if(!navigator.onLine&&centerState&&!centerUsable(centerState))centerLockView('Cópia offline expirada. Conecte-se para entrar.');else if(navigator.onLine&&!$('dialog').open)reload().catch(()=>{})}});
(async()=>{
 try{
  if(localStorage.getItem(OS_NAMESPACE+'logout-pending')){if(navigator.onLine){await centerNetApi('auth/logout',{});localStorage.removeItem(OS_NAMESPACE+'logout-pending')}return}
  if(!inviteToken)await enter()
 }catch(e){if(e.status!==401)$('loginMsg').textContent=e.message||'Conecte-se para entrar.'}
})();

/* Management reports and document templates, using the same authenticated data. */
const centerReportFilters={from:'',to:'',technician:'',status:''};
let centerTechFilter='';
pages[10]='Relatórios';
$('nav').insertAdjacentHTML('beforeend','<button data-page="10">'+svg(5)+'Relatórios<span class="chevron">›</span></button>');
function centerTechOptions(value){return '<option value="">Todos os técnicos</option>'+[...new Set(rows.map(r=>r.tecnico).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(n=>'<option value="'+esc(n)+'" '+(n===value?'selected':'')+'>'+esc(n)+'</option>').join('')}
const centerDrawOrders=drawOrders;
drawOrders=function(){
 if(!centerTechFilter||!$('orderList')||![1,2].includes(page)){centerDrawOrders();return}
 const selected=rows.filter(r=>r.tecnico===centerTechFilter&&(!day||r.data===day)&&(!filter||statusOf(r.situacao)===filter)&&catalogNormalize([r.id,r.cliente,r.servico,r.tecnico,r.equipamento,r.referencia,r.contato,orderContactData(r).c.endereco].join(' ')).includes(catalogNormalize(query))).sort((a,b)=>page===2?((a.data||'9999')+' '+(a.inicio||'')).localeCompare((b.data||'9999')+' '+(b.inicio||'')):b.id-a.id);
 $('orderList').innerHTML=orderCards(selected)
};
function centerExportReport(list){
 const clean=x=>{let s=String(x??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const fields=['id','cliente','tecnico','criado','data','situacao','valor','recebido','custo','offlinePending'];
 const blob=new Blob(['\ufeff'+fields.join(';')+'\r\n'+list.map(r=>fields.map(k=>clean(r[k])).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='eatech-os-relatorio.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)
}
function centerReport(){
 const c=$('content'),f=centerReportFilters;
 c.innerHTML=panel('Relatório de pedidos','<p class="hint">Período pela data de criação da OS. Valores recebidos são acumulados por pedido, não fluxo de caixa no período. Dados locais pendentes podem aparecer.</p><div class="centerReportFilters"><label>De<input type="date" id="repFrom" value="'+esc(f.from)+'"></label><label>Até<input type="date" id="repTo" value="'+esc(f.to)+'"></label><label>Técnico<select id="repTech">'+centerTechOptions(f.technician)+'</select></label><label>Status<select id="repStatus"><option value="">Todos</option>'+stages.map(s=>'<option '+(f.status===s?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label></div><div class="toolbar"><button type="button" id="repExport">Exportar CSV</button><button type="button" id="repReset">Limpar filtros</button></div><div id="repResult"></div>');
 function update(){
  Object.assign(f,{from:$('repFrom').value,to:$('repTo').value,technician:$('repTech').value,status:$('repStatus').value});
  if(f.from&&f.to&&f.from>f.to){$('repResult').textContent='A data inicial deve ser anterior à final.';$('repExport').disabled=true;return}
  const list=CenterReports.reportOrders(rows,f),s=CenterReports.reportStats(list),groups=[...new Set(list.map(r=>r.tecnico||'Não atribuído'))].map(n=>({n,s:CenterReports.reportStats(list.filter(r=>(r.tecnico||'Não atribuído')===n))})).sort((a,b)=>b.s.count-a.s.count);
  $('repResult').innerHTML='<div class="cards">'+card('Pedidos',s.count,1)+card('Concluídos',s.completed,0)+card('Total dos pedidos',br(s.quoted/100),5)+card('Recebido',br(s.received/100),5)+card('A receber',br(s.pending/100),5)+card('Custos das OS',br(s.cost/100),4)+card('Recebido menos custos OS',br(s.margin/100),5)+'</div>'+panel('Por técnico',table(['Técnico','OS','Concluídas','A receber'],groups.map(g=>[esc(g.n),g.s.count,g.s.completed,br(g.s.pending/100)])))+panel('Pedidos selecionados',orderCards(list));
  $('repExport').disabled=false;$('repExport').onclick=()=>centerExportReport(list)
 }
 for(const id of ['repFrom','repTo','repTech','repStatus'])$(id).onchange=update;
 $('repReset').onclick=()=>{Object.assign(f,{from:'',to:'',technician:'',status:''});centerReport()};update()
}
const centerRenderReports=render;
render=function(){centerRenderReports();if(page===10){centerReport();return}if([1,2].includes(page)&&$('orderList')){const box=document.createElement('div');box.className='centerReportFilters';box.innerHTML='<label>Filtrar técnico<select id="centerTechFilter">'+centerTechOptions(centerTechFilter)+'</select></label>';$('orderList').before(box);$('centerTechFilter').onchange=e=>{centerTechFilter=e.target.value;drawOrders()};drawOrders()}if(page===5)$('content').insertAdjacentHTML('afterbegin','<div class="toolbar"><button type="button" data-center-report>Relatórios e filtros</button></div>')};
document.addEventListener('click',e=>{if(e.target.closest('[data-center-report]'))switchPage(10)});
function centerDocDialog(r){
 const d=document.createElement('dialog');d.className='centerDocumentDialog';d.innerHTML='<header class="dialoghead"><h2>Gerar documento</h2><button type="button" data-doc-close aria-label="Fechar">×</button></header><div class="clientform"><p>Pedido '+esc(r.id<0?'local':orderNumber(r))+' · '+esc(r.cliente)+'</p>'+[['os','Ordem de serviço'],['quote','Orçamento'],['report','Laudo técnico'],['receipt','Recibo de valor recebido'],['financial','Resumo financeiro']].map(([v,n])=>'<button type="button" data-doc-type="'+v+'" '+(v==='receipt'&&!(Number(r.recebido)>0)?'disabled':'')+'>'+n+'</button>').join('')+'<p class="hint">Imprima ou escolha Salvar como PDF. O recibo usa somente valores registrados como recebidos.</p></div>';
 document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});
 d.onclick=e=>{if(e.target.closest('[data-doc-close]'))d.close();const b=e.target.closest('[data-doc-type]');if(b){d.close();centerPrintDoc(r,b.dataset.docType)}};d.showModal()
}
function centerPrintDoc(r,type){
 const c=ws.empresa||{},labels={os:'ORDEM DE SERVIÇO',quote:'ORÇAMENTO',report:'LAUDO TÉCNICO',receipt:'RECIBO',financial:'RESUMO FINANCEIRO'};
 const text=(label,value)=>value?'<p><b>'+label+':</b> '+esc(value)+'</p>':'';
 const paid=Number(r.recebido||0),total=Number(r.valor||0);
 $('print').innerHTML='<div style="display:flex;align-items:center;gap:20px;border-bottom:2px solid #16894a;padding-bottom:16px"><img src="logo.svg?v=87" style="width:110px;height:auto"><div><h1>'+esc(c.nome||'EATECH OS')+'</h1>'+text('Documento',c.documento)+text('Contato',c.contato)+text('Endereço',c.endereco)+'</div></div><h2>'+labels[type]+' · '+esc(r.id<0?'RASCUNHO LOCAL':orderNumber(r))+'</h2>'+text('Emissão',date(today()))+text('Cliente',r.cliente)+text('Endereço',r.endereco)+text('Técnico',r.tecnico)+(r.offlinePending?'<p><b>Rascunho local — sincronização pendente.</b></p>':'')+(type==='receipt'?'<h3>Valor registrado como recebido: '+br(paid)+'</h3>'+text('Forma de pagamento',r.pagamento):text('Serviço',r.servico)+text('Equipamento',[r.equipamento,r.marca,r.modelo].filter(Boolean).join(' / '))+text('Defeito',r.defeito)+text('Diagnóstico',r.diagnostico)+text('Relatório técnico',r.relatorio)+((r.itens||[]).length?table(['Item','Quantidade','Unitário','Total'],r.itens.map(i=>[esc(i.nome),esc(qtyText(i.quantidade)+' '+unitShort(i.unidade)),br(i.precoCentavos/100),br(Math.round(i.quantidade*i.precoCentavos)/100)])):'')+'<h3>Total: '+br(total)+'</h3>')+(type==='financial'?'<p>Recebido: '+br(paid)+' · Saldo: '+br(Math.max(0,total-paid))+'</p>':'')+text('Garantia',r.garantia||c.garantia)+text('Observações',r.nota)+'<p style="margin-top:56px">______________________________________<br>Assinatura / aceite do cliente</p><small>Gerado pelo EATECH OS</small>';window.print()
}
$('summaryDialog').addEventListener('click',e=>{if(!e.target.closest('[data-summary="print"]'))return;e.preventDefault();e.stopImmediatePropagation();const r=rows.find(x=>x.id===summaryId);if(r)centerDocDialog(r)},true);

pages[11]='Offline';
$('nav').insertAdjacentHTML('beforeend','<button data-page="11"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 8a14 14 0 0 1 18 0M6 12a9 9 0 0 1 12 0M9 16a4 4 0 0 1 6 0"/><circle cx="12" cy="20" r="1"/></svg>Offline<span class="chevron">›</span></button>');
const renderBeforeOfflinePage=render;
render=function(){
 renderBeforeOfflinePage();
 if(page!==11)return;
 $('content').innerHTML=panel('Sincronização offline','<p>Consulte seus dados sem internet e envie as alterações quando a conexão voltar.</p><div id="centerOfflineBar" role="status"></div><p class="hint">Ativado automaticamente após o login, salvo se você desativar. Use somente aparelho pessoal protegido por senha. Dados locais disponíveis por até 7 dias após a sincronização. Cobranças e fotos exigem conexão.</p>');
 centerBar();
};
