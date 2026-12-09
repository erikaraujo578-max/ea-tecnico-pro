'use strict';
const fiscalNames={NFCe:'NFC-e · mercadorias',NFSe:'NFS-e · serviços'};
const fiscalStates={ASSINATURA_PENDENTE:'Aguardando assinatura',REVISAR_ITENS:'Revisar dados',PRONTO_REVISAO:'Pronto para revisão fiscal',TRANSMITINDO:'Transmissão iniciada',INCERTO:'Consultar SEFAZ',AUTORIZADO_TESTE:'Autorizada em homologação',REJEITADO_TESTE:'Rejeitada em homologação',OS_INELEGIVEL:'OS não elegível'};
function fiscalSignatureTerms(t){
 return '<h4>Condições da venda a prazo</h4>'+(t.entradas||[]).map(x=>'<p>Entrada '+esc(x.method)+' · '+br(x.amountCents/100)+'</p>').join('')+(t.payments||[]).map(p=>'<p>Saldo em '+esc(p.count)+' boleto(s): '+br(p.amount/100)+'</p>'+(p.parts?.length?p.parts.map(x=>'<p>Parcela '+esc(x.number)+' · '+esc(date(x.dueDate))+' · '+br(x.amount/100)+'</p>').join(''):'<p>Vencimento: '+esc(date(p.dueDate))+'</p>')).join('');
}
const fiscalRender=render;
pages[12]='Fiscal';
$('nav').insertAdjacentHTML('beforeend','<button data-page="12">'+svg(5)+'Fiscal<span class="chevron">›</span></button>');
render=function(){fiscalRender();if(page===12){$('content').innerHTML=panel('Fiscal — homologação','<p class="hint">Preparação fiscal e XML não assinado para revisão, sem valor fiscal. Transmissão, autorização e emissão real indisponíveis nesta versão. NFS-e e operações mistas ficam pendentes de integração.</p><div id="fiscalContent">Carregando…</div>');if(centerOfflineActive())$('fiscalContent').textContent='Conecte-se à internet para acessar o módulo fiscal.';else loadFiscal()}};
let fiscalLoadSerial=0;
function fiscalField(k,label,value='',extra=''){return '<label>'+esc(label)+'<input name="'+k+'" value="'+esc(value??'')+'" '+extra+' required></label>'}
async function loadFiscal(){
 const seq=++fiscalLoadSerial,owner=accountInfo.id;
 try{
  const data=await api('fiscal/lista'),cfg=isAdmin()?await api('fiscal/config'):null;
  if(page!==12||seq!==fiscalLoadSerial||owner!==accountInfo.id)return;
  const el=$('fiscalContent');
  el.innerHTML=(cfg?'<form class="clientform" id="fiscalToggle"><label><input type="checkbox" name="enabled" '+(cfg.enabled?'checked':'')+'> Preparar solicitações fiscais ao finalizar OS</label><button class="primary" type="submit">Salvar preferência</button></form><details class="ordersection"><summary>Emitente e ambiente de teste</summary><p>Biblioteca: '+(cfg.library?'instalada':'ausente')+' · A1/CSC: '+(cfg.certificateConfigured?'configurado':'integração ainda não liberada')+'</p><p>A configuração do certificado A1/CSC e a transmissão SEFAZ ainda não estão disponíveis. O rascunho não substitui o documento fiscal. Não envie certificados ou senhas por mensagem.</p><form id="fiscalIssuer" class="clientform">'+[['cnpj','CNPJ (14 dígitos)'],['ie','Inscrição estadual MG'],['razao','Razão social'],['logradouro','Logradouro'],['numero','Número'],['bairro','Bairro'],['municipio','Município'],['cMun','Código IBGE (7 dígitos)'],['cep','CEP (8 dígitos)'],['serie','Série de homologação'],['nextNumber','Próximo número de homologação'],['respCnpj','CNPJ do responsável técnico'],['respNome','Nome do responsável técnico'],['respEmail','E-mail do responsável técnico'],['respFone','Telefone do responsável técnico']].map(([k,l])=>fiscalField(k,l,cfg.issuer?.[k]??(k==='nextNumber'?'1':''))).join('')+'<p>Perfil de teste: MG, Simples Nacional CRT 1, revenda interna. Dados tributários devem ser validados pelo contador.</p><button type="submit">Salvar emitente</button></form></details><details class="ordersection"><summary>Perfil tributário dos produtos</summary><p>Preencha a classificação de cada produto com orientação contábil. Apenas CFOP 5102, CSOSN 102 e PIS/COFINS 49 sem destaque são suportados neste teste.</p><form id="fiscalProduct" class="clientform"><label>Produto<select name="catalogId" required><option value="">Selecione</option>'+(ws.estoque||[]).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.nome)+'</option>').join('')+'</select></label>'+[['ncm','NCM'],['cfop','CFOP'],['orig','Origem (0 a 8)'],['csosn','CSOSN'],['pis','CST PIS'],['cofins','CST COFINS'],['uCom','Unidade comercial/tributável'],['codigo','Código fiscal interno'],['vTotTrib','Percentual aproximado dos tributos (%)']].map(([k,l])=>fiscalField(k,l)).join('')+'<button type="submit">Salvar perfil fiscal</button></form></details>':'')+'<h3>Solicitações fiscais</h3>'+(data.jobs.length?data.jobs.map(j=>'<button type="button" class="clientWide fiscalOrder" data-fiscal-id="'+esc(j.plan.orderId)+'"><b>OS '+esc(j.plan.orderId)+' · '+br(j.plan.totalCents/100)+'</b><br><small>'+esc(fiscalStates[j.status]||j.status)+'</small></button>').join(''):'<p>Nenhuma solicitação. Ative o módulo para preparar as próximas finalizações.</p>')+'<p id="fiscalMsg" role="status"></p>';
  const save=async(form,route,payload)=>{const b=form.querySelector('button[type=submit]');b.disabled=true;try{if(accountInfo.id!==owner)throw Error('Sessão alterada.');await api(route,payload);await loadFiscal()}catch(e){if($('fiscalMsg'))$('fiscalMsg').textContent=e.message;await eaNotice(e.message)}finally{b.disabled=false}};
  if(cfg){
   $('fiscalToggle').onsubmit=e=>{e.preventDefault();save(e.target,'fiscal/config',{enabled:e.target.elements.enabled.checked})};
   $('fiscalIssuer').onsubmit=e=>{e.preventDefault();save(e.target,'fiscal/config',{enabled:cfg.enabled,issuer:Object.fromEntries(new FormData(e.target))})};
   const form=$('fiscalProduct');form.elements.catalogId.onchange=()=>{const id=form.elements.catalogId.value,p=cfg.profiles[id]||{};for(const k of ['ncm','cfop','orig','csosn','pis','cofins','uCom','codigo','vTotTrib'])form.elements[k].value=p[k]??(k==='codigo'?(ws.estoque.find(x=>x.id===id)?.codigo||''):'')};
   form.onsubmit=e=>{e.preventDefault();save(e.target,'fiscal/perfil',Object.fromEntries(new FormData(e.target)))};
  }
  el.onclick=e=>{const b=e.target.closest('[data-fiscal-id]');if(b)openFiscal(+b.dataset.fiscalId)};
 }catch(e){if(page===12&&seq===fiscalLoadSerial&&$('fiscalContent'))$('fiscalContent').textContent=e.message}
}
let fiscalDialog=null;
async function openFiscal(id,prepare=false){
 if(centerOfflineActive()||centerPending(id)||id<=0){await eaNotice('Sincronize a OS para acessar o fiscal.');return}
 if(fiscalDialog?.open)return;
 const d=document.createElement('dialog');fiscalDialog=d;d.className='codeScanner';d.innerHTML='<header class="catalogScreenHead"><h2>Fiscal · OS '+esc(id)+'</h2><button type="button" id="fiscalClose">×</button></header><div class="catalogScreenBody" id="fiscalDetail"><p>Carregando…</p></div>';document.body.append(d);
 let busy=false,closed=false,owner=accountInfo.id;d.onclose=()=>{closed=true;fiscalDialog=null;d.remove()};d.querySelector('#fiscalClose').onclick=()=>{if(!busy)d.close()};d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});d.showModal();
 const detail=d.querySelector('#fiscalDetail');
 async function load(){
  const data=await api('fiscal/'+id);if(closed||owner!==accountInfo.id)return;
  let job=data.job;if(!job&&prepare&&data.enabled&&data.eligible)job=await api('fiscal/'+id+'/preparar',{});
  if(closed)return;
  if(!job){detail.innerHTML='<p>'+esc(!data.enabled?'Ative o módulo no menu Fiscal.':!data.eligible?'Finalize a OS primeiro.':'Nenhuma solicitação fiscal preparada.')+'</p>'+(data.enabled&&data.eligible?'<button type="button" class="primary" id="fiscalPrepare">Preparar solicitação</button>':'');if($('fiscalPrepare'))$('fiscalPrepare').onclick=()=>{prepare=true;load().catch(e=>detail.textContent=e.message)};return}
  const p=job.plan,g=Object.entries(p.groups||{});
  detail.innerHTML='<p class="hint">HOMOLOGAÇÃO — SEM VALOR FISCAL</p><h3>'+esc(fiscalStates[job.status]||job.status)+'</h3><p>'+esc(p.terms.cliente)+' · '+br(p.totalCents/100)+'</p>'+g.map(([k,items])=>'<h4>'+esc(fiscalNames[k])+'</h4>'+items.map(i=>'<p>'+esc(i.nome)+' · '+br(i.amountCents/100)+'</p>').join('')).join('')+(job.draftIssues||p.problems).map(x=>'<p class="hint">'+esc(x)+'</p>').join('')+(job.reason?'<p>'+esc(job.reason)+'</p>':'')+(job.key?'<p>Chave: '+esc(job.key)+'</p>':'')+(job.protocol?'<p>Protocolo: '+esc(job.protocol)+'</p>':'')+
   (p.signatureId?'<button type="button" id="fiscalCanhoto" class="clientWide">Canhoto assinado / imprimir</button><button type="button" id="fiscalCommercial" class="clientWide">Imprimir resumo comercial e canhoto</button>':'')+
   (job.status==='ASSINATURA_PENDENTE'?'<button type="button" class="primary clientWide" id="fiscalSign">Colher assinatura do cliente</button>':'')+
   (job.draftReady&&isAdmin()?'<button type="button" class="primary clientWide" id="fiscalDraft">Baixar XML de rascunho (sem valor fiscal)</button>':'')+

   (job.status==='AUTORIZADO_TESTE'?'<button type="button" id="fiscalXml">Baixar XML autorizado (teste)</button><button type="button" id="fiscalPdf">Baixar DANFE (teste)</button>':'')+
   (g.some(([k])=>k==='NFSe')?'<p>NFS-e ou operação mista: integração de emissão ainda não disponível. Não é documento fiscal.</p>':'')+'<p id="fiscalDetailStatus" role="status"></p>';
  if($('fiscalSign'))$('fiscalSign').onclick=()=>{d.close();showSignatureCapture(id,'canhoto')};
  if($('fiscalCanhoto'))$('fiscalCanhoto').onclick=async()=>{try{const record=await api('fiscal/'+id+'/canhoto');if(closed||owner!==accountInfo.id)return;d.close();showSignedRecord(id,record)}catch(e){await eaNotice(e.message)}};
  if($('fiscalCommercial'))$('fiscalCommercial').onclick=async()=>{
   try{const rec=await api('fiscal/'+id+'/canhoto');if(closed||owner!==accountInfo.id)return;
    const print=$('print');print.innerHTML='<article class="fiscalCommercialPrint"><h1>COMPROVANTE COMERCIAL</h1><p><b>SEM VALOR FISCAL — NÃO É NFC-e, NF-e OU NFS-e</b></p>'+signatureRecordHtml(rec)+'</article>';window.print();
   }catch(e){await eaNotice(e.message)}
  };
  const run=async action=>{if(busy||owner!==accountInfo.id)return;busy=true;for(const b of d.querySelectorAll('button'))b.disabled=true;try{if(action==='enviar'&&!await eaConfirm('Transmitir NFC-e exclusivamente em homologação, sem valor fiscal?'))return;if(closed||owner!==accountInfo.id)return;await api('fiscal/'+id+'/'+action,{confirm:true});await load()}catch(e){if($('fiscalDetailStatus'))$('fiscalDetailStatus').textContent=e.message}finally{busy=false;for(const b of d.querySelectorAll('button'))b.disabled=false}};
  if($('fiscalSend'))$('fiscalSend').onclick=()=>run('enviar');if($('fiscalQuery'))$('fiscalQuery').onclick=()=>run('consultar');
  const download=async (ext)=>{try{const response=await fetch(OS_SCOPE+'prumo/api/fiscal/'+id+'/'+ext,{cache:'no-store'});if(!response.ok)throw Error((await response.json()).message||'Documento indisponível.');const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download=ext==='rascunho'?'RASCUNHO-SEM-VALOR-FISCAL-os-'+id+'.xml':'nfce-homologacao-os-'+id+'.'+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch(e){await eaNotice(e.message)}};
  if($('fiscalDraft'))$('fiscalDraft').onclick=()=>download('rascunho');if($('fiscalXml'))$('fiscalXml').onclick=()=>download('xml');if($('fiscalPdf'))$('fiscalPdf').onclick=()=>download('pdf');
 }
 try{await load()}catch(e){if(!closed)detail.textContent=e.message}
}
async function fiscalAfterCheckout(id,offerSignature=false){
 if(!id||centerOfflineActive())return;
 try{const data=await api('fiscal/'+id);if(!data.enabled||!data.eligible)return;const job=data.job||await api('fiscal/'+id+'/preparar',{});
  if(offerSignature&&job.status==='ASSINATURA_PENDENTE'&&$('chargeDialog').open&&!signatureDialog?.open){$('chargeDialog').close();showSignatureCapture(id,'canhoto')}
 }catch(e){console.warn('Solicitação fiscal disponível no menu Fiscal.')}
}
const fiscalSummaryDraw=drawSummary;
drawSummary=function(){fiscalSummaryDraw();const r=rows.find(x=>x.id===summaryId);if(r&&['Concluído','Concluída','Aguardando pagamento'].includes(r.situacao)&&r.id>0){const b=document.createElement('button');b.type='button';b.className='clientWide';b.textContent='Fiscal / canhoto';$('summaryBody').append(b);b.onclick=()=>openFiscal(r.id,true)}};
