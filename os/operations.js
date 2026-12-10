'use strict';
function opsAddDays(iso,days){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
function opsDay(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)}
function opsBuckets(list,stock,day,limit=3){
 const end=opsAddDays(day,30),week=opsAddDays(day,7);
 const live=list.filter(r=>!['Cancelado','Cancelada'].includes(r.situacao)&&!r.excluidoEm);
 const service=live.filter(r=>['Pendente','Aguardando aprovação','Aprovado','Em andamento','Agendada','Aberta','Em execução','Aguardando cliente'].includes(r.situacao));
 const returns=live.filter(r=>opsDay(r.followup?.returnDate)&&r.followup.returnDate<=week).sort((a,b)=>a.followup.returnDate.localeCompare(b.followup.returnDate));
 const warranty=live.filter(r=>opsDay(r.followup?.warrantyUntil)&&r.followup.warrantyUntil>=day&&r.followup.warrantyUntil<=end).sort((a,b)=>a.followup.warrantyUntil.localeCompare(b.followup.warrantyUntil));
 return {today:service.filter(r=>r.data===day),late:service.filter(r=>opsDay(r.data)&&r.data<day).sort((a,b)=>a.data.localeCompare(b.data)),returns,warranty,approval:service.filter(r=>['Aguardando aprovação','Aguardando cliente'].includes(r.situacao)),stock:stock.filter(p=>p.quantidade!==''&&p.quantidade!=null&&Number.isFinite(+p.quantidade)&&+p.quantidade<=limit).sort((a,b)=>+a.quantidade-+b.quantidade)};
}
const opsLabels={today:'Atendimentos de hoje',late:'Agendamentos atrasados',returns:'Retornos até 7 dias',warranty:'Garantias a vencer em 30 dias',approval:'Orçamentos aguardando aprovação',stock:'Estoque baixo'};
let opsSelected='today',opsSearch='',opsLimit=3,opsDialog=null;
const opsIcon='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="17" rx="3"/><path d="M9 3v3m6-3v3M4 10h16m-11 5 2 2 4-4"/></svg>';
function opsCounts(b){return Object.keys(opsLabels).map(k=>'<button type="button" class="opsTile'+(opsSelected===k?' selected':'')+'" data-ops-tab="'+k+'"><span>'+esc(opsLabels[k])+'</span><strong>'+b[k].length+'</strong></button>').join('')}
function opsMatches(r,q){return catalogNormalize([r.id,r.cliente,r.nome,r.codigo,r.servico,r.tecnico,r.equipamento,r.followup?.note].join(' ')).includes(catalogNormalize(q))}
function opsDraw(){
 const el=$('opsPanel');if(!el)return;
 const b=opsBuckets(rows,ws.estoque||[],today(),opsLimit),list=b[opsSelected].filter(r=>opsMatches(r,opsSearch));
 $('opsTiles').innerHTML=opsCounts(b);
 $('opsList').innerHTML='<h3>'+esc(opsLabels[opsSelected])+'</h3>'+(opsSelected==='stock'?'<p class="hint">Quantidade cadastrada no estoque. Ajuste o limite abaixo.</p><label>Limite de alerta (por unidade cadastrada)<input type="number" id="opsStockLimit" min="0" max="100000" step=".001" value="'+esc(opsLimit)+'"></label>':'')+
 (list.length?list.map(r=>opsSelected==='stock'?'<div class="opsRow"><div><b>'+esc(r.nome)+'</b><small>'+esc(r.codigo||'Sem código')+' · '+esc(qtyText(+r.quantidade))+' '+esc(unitShort(r.unidade))+'</small></div>'+(isAdmin()?'<button type="button" data-ops-stock="'+esc(r.id)+'">Editar</button>':'')+'</div>':
 '<div class="opsRow"><div><b>'+esc(r.cliente)+'</b><small>OS '+esc(r.id<0?'local':orderNumber(r))+' · '+esc(statusOf(r.situacao))+'</small><small>'+esc(r.servico||r.equipamento||'Sem descrição')+'</small>'+((opsSelected==='returns'||opsSelected==='warranty')?'<small>'+esc(date(opsSelected==='returns'?r.followup.returnDate:r.followup.warrantyUntil))+'</small>':'<small>'+esc(date(r.data))+'</small>')+'</div><div class="opsActions"><button type="button" data-action="os" data-id="'+esc(r.id)+'">Abrir</button><button type="button" data-ops-edit="'+esc(r.id)+'">Acompanhar</button></div></div>').join(''):'<p class="empty">Nenhum registro nesta categoria.</p>');
 if($('opsStockLimit'))$('opsStockLimit').onchange=e=>{const v=Number(e.target.value);if(Number.isFinite(v)&&v>=0&&v<=100000){opsLimit=v;opsDraw()}};
}
function opsPage(){
 const el=$('content');el.innerHTML=panel('Central de atendimento','<div id="opsPanel"><p class="hint">Organize a rotina de serviços e pós-venda. Datas de retorno e garantia são informadas manualmente; nenhum aviso é disparado sozinho.</p>'+(centerOfflineActive()?'<p class="hint">Dados locais: sincronize antes de alterar.</p>':'')+'<div class="opsTiles" id="opsTiles"></div><label>Pesquisar<input id="opsSearch" value="'+esc(opsSearch)+'" placeholder="Cliente, pedido, produto ou técnico"></label><div id="opsList"></div></div>');
 $('opsSearch').oninput=e=>{opsSearch=e.target.value;opsDraw()};opsDraw();
}
function opsOpen(id){
 const r=rows.find(x=>x.id===id);if(!r||opsDialog?.open)return;
 const local=centerOfflineActive()||centerPending(id)||id<1,cancelled=['Cancelado','Cancelada'].includes(r.situacao),f=r.followup||{};
 const d=document.createElement('dialog');opsDialog=d;d.className='codeScanner opsDialog';d.innerHTML='<header class="catalogScreenHead"><h2>Acompanhamento · OS '+esc(id<0?'local':orderNumber(r))+'</h2><button type="button" id="opsClose" aria-label="Fechar">×</button></header><form id="opsForm" class="catalogScreenBody clientform"><p>'+esc(r.cliente)+'</p><p class="hint">O retorno é um lembrete operacional, não um agendamento de técnico. Informe a garantia conforme o serviço contratado.</p><label>Data de retorno<input name="returnDate" type="date" value="'+esc(f.returnDate||'')+'"></label><label>Garantia até<input name="warrantyUntil" type="date" value="'+esc(f.warrantyUntil||'')+'"></label><label>Observação do acompanhamento<textarea name="note" maxlength="400" rows="3">'+esc(f.note||'')+'</textarea></label><button type="submit" class="primary">Salvar acompanhamento</button><button type="button" id="opsWhatsApp">'+chatIcon+' Abrir WhatsApp com mensagem</button><p id="opsMessage" role="status"></p></form>';
 document.body.append(d);let busy=false;const owner=accountInfo.id;d.onclose=()=>{d.remove();opsDialog=null};d.querySelector('#opsClose').onclick=()=>{if(!busy)d.close()};d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});d.showModal();
 const form=d.querySelector('form'),msg=d.querySelector('#opsMessage'),save=form.querySelector('[type=submit]'),wa=d.querySelector('#opsWhatsApp');
 if(local||cancelled){for(const el of form.elements)el.disabled=true;msg.textContent=cancelled?'OS cancelada.':'Conecte-se e sincronize a OS para alterar.'}
 const tel=clientPhone(orderContactData(r).c);wa.disabled=!tel||cancelled;
 wa.onclick=()=>{const text='Olá, '+r.cliente+'! Aqui é da '+(ws.empresa.nome||'assistência técnica')+'. Gostaríamos de acompanhar o atendimento da OS '+orderNumber(r)+'. Está tudo funcionando corretamente?';external('https://wa.me/'+tel+'?text='+encodeURIComponent(text))};
 form.onsubmit=async e=>{e.preventDefault();if(busy||local||cancelled||accountInfo.id!==owner)return;busy=true;save.disabled=true;msg.textContent='Salvando…';try{await api('ordens/acompanhamento',{id:r.id,rev:r.rev,...Object.fromEntries(new FormData(form))});await reload();d.close();if($('summaryDialog').open)drawSummary()}catch(x){msg.textContent=x.message}finally{busy=false;save.disabled=false}};
}
pages[12]='Central de atendimento';
$('nav').insertAdjacentHTML('beforeend','<button data-page="12">'+opsIcon+'Central de atendimento<span class="chevron">›</span></button>');
const opsPreviousRender=render;
render=function(){opsPreviousRender();if(page===12){opsPage();return}if(page===0){const b=opsBuckets(rows,ws.estoque||[],today(),opsLimit);$('content').insertAdjacentHTML('afterbegin','<button type="button" class="opsHome" data-ops-home>'+opsIcon+'<span><b>Central de atendimento</b><small>'+b.late.length+' agendamentos atrasados · '+b.returns.length+' retornos até 7 dias</small></span><span>›</span></button>')}};
const opsPreviousSummary=drawSummary;
drawSummary=function(){opsPreviousSummary();const r=rows.find(x=>x.id===summaryId);if(!r||summaryTab==='finance')return;const f=r.followup||{};$('summaryBody').insertAdjacentHTML('beforeend','<div class="opsFollowup">'+(f.returnDate?summaryField('Retorno',date(f.returnDate)):'')+(f.warrantyUntil?summaryField('Garantia até',date(f.warrantyUntil)):'')+(f.note?summaryField('Acompanhamento',f.note):'')+'<button type="button" class="clientWide" data-ops-edit="'+esc(r.id)+'">'+opsIcon+' Acompanhamento e garantia</button></div>')};
document.addEventListener('click',e=>{const h=e.target.closest('[data-ops-home]');if(h){switchPage(12);return}const t=e.target.closest('[data-ops-tab]');if(t){opsSelected=t.dataset.opsTab;opsDraw();return}const b=e.target.closest('[data-ops-edit]');if(b){opsOpen(+b.dataset.opsEdit);return}const p=e.target.closest('[data-ops-stock]');if(p&&isAdmin()&&!centerOfflineActive()){const item=ws.estoque.find(x=>x.id===p.dataset.opsStock);if(item)edit('estoque',item)}});
