'use strict';
function signedPaymentBreakdown(t){
 if(!t||(!t.entradas?.length&&!t.payments?.length))return '';
 return '<h4>Condições da venda a prazo</h4>'+(t.entradas||[]).map(x=>'<p>Entrada '+esc(x.method)+' · '+br(x.amountCents/100)+'</p>').join('')+(t.payments||[]).map(p=>'<p>Saldo em '+esc(p.count)+' boleto(s): '+br(p.amount/100)+'</p>'+(p.parts?.length?p.parts.map(x=>'<p>Parcela '+esc(x.number)+' · '+esc(date(x.dueDate))+' · '+br(x.amount/100)+'</p>').join(''):'<p>Vencimento: '+esc(date(p.dueDate))+'</p>')).join('');
}
function signedDocumentHtml(d){
 const r=d.order,c=d.company,items=r.itens||[],fields=(obj,labels)=>Object.entries(labels).filter(([k])=>obj[k]!=null&&String(obj[k]).trim()!=='').map(([k,v])=>'<p><b>'+esc(v)+':</b> '+esc(obj[k])+'</p>').join('');
 return '<article class="signedPaper"><h2>'+esc(d.kind==='orcamento'?'Orçamento — aceite do cliente':'Canhoto — confirmação de atendimento')+'</h2>'+fields(c,{nome:'Empresa',documento:'CPF/CNPJ',contato:'Contato',endereco:'Endereço'})+'<h3>OS '+esc(orderNumber(r))+'</h3>'+fields(r,{cliente:'Cliente',contato:'Contato',endereco:'Endereço',tecnico:'Técnico',data:'Data',servico:'Serviço',equipamento:'Equipamento',marca:'Marca',modelo:'Modelo',serie:'Série',defeito:'Defeito',diagnostico:'Diagnóstico',relatorio:'Relatório',nota:'Observações',informacoes:'Informações',condicoes:'Condições',garantia:'Garantia'})+items.map(i=>'<div class="signedItem"><b>'+esc(i.nome)+'</b><p>'+esc(qtyText(i.quantidade)+' '+unitShort(i.unidade))+' × '+br(i.precoCentavos/100)+' = '+br(Math.round(i.quantidade*i.precoCentavos)/100)+'</p><small>À vista '+br((i.precoVistaCentavos??i.precoCentavos)/100)+' / '+esc(unitShort(i.unidade))+' · A prazo '+br((i.precoPrazoCentavos??i.precoCentavos)/100)+' / '+esc(unitShort(i.unidade))+'</small></div>').join('')+'<h3>Total: '+br(r.valor)+'</h3><p>Tabela: '+(r.precoModo==='prazo'?'A prazo':'À vista / valor registrado')+'</p><p>Recebido registrado: '+br(r.recebido||0)+' · Saldo: '+br(Math.max(0,Number(r.valor||0)-Number(r.recebido||0)))+'</p>'+fields(r,{pagamento:'Forma de pagamento'})+((r.checklist||[]).length?'<h4>Checklist</h4>'+r.checklist.map(i=>'<p>'+(i.feito?'✓ ':'○ ')+esc(i.nome||i.texto||i.label||'Item')+'</p>').join(''):'')+(d.payments.length?'<h4>Cobranças no momento da assinatura</h4>'+d.payments.map(p=>'<p>'+esc(p.method)+' · '+esc(p.count||1)+' parcela(s) · '+br(p.amount/100)+' · '+esc(p.dueDate||'')+' · '+esc(p.status)+' · '+esc(p.environment==='sandbox'?'Teste':'Produção')+'</p>').join(''):'')+signedPaymentBreakdown(d.paymentTerms||d.fiscalTerms)+'<p class="signatureTerms">'+esc(d.terms)+'</p></article>';
}
function signatureInk(strokes){return '<svg class="signatureInk" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 400" role="img" aria-label="Assinatura manuscrita" fill="none" stroke="#172033" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">'+strokes.map(line=>'<polyline points="'+line.map(p=>Number(p[0])+','+Number(p[1])).join(' ')+'"/>').join('')+'</svg>'}
function signatureRecordHtml(r){return signedDocumentHtml(r.document)+'<div class="signedProof"><h3>Assinatura do cliente</h3>'+signatureInk(r.strokes)+'<p><b>'+esc(r.name)+'</b></p><p>Data e hora: '+esc(new Date(r.signedAt).toLocaleString('pt-BR'))+'</p><p>Coletada por: '+esc(r.operator.nome)+'</p><p>Revisão: '+esc(r.revision)+' · Registro: '+esc(r.id)+'</p><small>Integridade SHA-256: '+esc(r.integrity)+'</small></div>'}
let signatureOrientationOwned=false,signatureFullscreenOwned=false,signatureRotationGeneration=0;
function signatureReleaseRotation(){
 signatureRotationGeneration++;
 if(signatureOrientationOwned){try{screen.orientation?.unlock()}catch{}signatureOrientationOwned=false}
 if(signatureFullscreenOwned){signatureFullscreenOwned=false;if(document.fullscreenElement===document.documentElement)document.exitFullscreen?.().catch(()=>{})}
}
async function signatureLandscape(){
 const generation=++signatureRotationGeneration;
 try{
  if(!document.fullscreenElement&&document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen();signatureFullscreenOwned=true}
  if(generation!==signatureRotationGeneration||!signatureDialog.open||!signatureDialog.classList.contains('signatureFull')){signatureReleaseRotation();return}
  if(screen.orientation?.lock){await screen.orientation.lock('landscape');signatureOrientationOwned=true}
 }catch{}
 if(generation!==signatureRotationGeneration){signatureReleaseRotation();return}
 if($('signRotateHint'))$('signRotateHint').textContent=matchMedia('(orientation: portrait)').matches?'Se a tela não girar, ative a rotação automática e vire o celular.':'';
}
let signatureDialog=null,signatureSerial=0;
document.addEventListener('fullscreenchange',()=>{if(signatureFullscreenOwned&&!document.fullscreenElement){signatureFullscreenOwned=false;signatureReleaseRotation();signatureDialog?.classList.remove('signatureFull')}});
function signatureModal(title){
 if(!signatureDialog){signatureDialog=document.createElement('dialog');signatureDialog.id='signatureDialog';document.body.append(signatureDialog);signatureDialog.addEventListener('close',()=>{signatureReleaseRotation();signatureSerial++;signatureDialog.replaceChildren()})}
 signatureReleaseRotation();signatureDialog.classList.remove('signatureFull');signatureDialog.innerHTML='<header class="catalogScreenHead"><button type="button" id="signatureClose" aria-label="Fechar">‹</button><h2>'+esc(title)+'</h2></header><div class="catalogScreenBody" id="signatureBody"><p>Carregando…</p></div>';
 $('signatureClose').onclick=()=>signatureDialog.close();if(!signatureDialog.open)signatureDialog.showModal();return ++signatureSerial;
}
async function showSignatureList(id){
 const generation=signatureModal('Documentos e assinaturas');
 try{
  if(centerOfflineActive()||centerPending(id)||id<=0)throw Error('Conecte-se e sincronize a OS antes de acessar as assinaturas.');
  const data=await api('assinaturas/'+id);if(generation!==signatureSerial)return;
  const names={orcamento:'Orçamento aprovado',canhoto:'Canhoto assinado'};
  $('signatureBody').innerHTML='<p>O cliente assina com o dedo após conferir o documento salvo.</p><button type="button" class="primary catalogWide" id="signQuote">Assinar aprovação do orçamento</button><button type="button" class="primary catalogWide" id="signDelivery">Assinar canhoto do atendimento</button><h3>Documentos assinados</h3>'+(data.records.length?data.records.map((r,i)=>'<button type="button" class="catalogWide" data-signed="'+i+'">'+esc(names[r.document.kind])+' — '+esc(r.name)+'<br><small>'+esc(new Date(r.signedAt).toLocaleString('pt-BR'))+'</small></button>').join(''):'<p>Nenhum documento assinado.</p>')+'<h3>Cobranças vinculadas à OS</h3>'+(data.payments.length?data.payments.map((p,i)=>'<button type="button" class="catalogWide" data-sign-payment="'+i+'">'+esc(p.method==='BOLETO'?'Boleto / carnê':p.method)+' · '+br(p.amount/100)+' · '+esc(p.status)+' ('+esc(p.environment)+')</button>').join(''):'<p>Nenhuma cobrança emitida. Boletos futuros aparecem aqui.</p>');
  $('signQuote').onclick=()=>showSignatureCapture(id,'orcamento');$('signDelivery').onclick=()=>showSignatureCapture(id,'canhoto');
  $('signatureBody').onclick=e=>{const b=e.target.closest('[data-signed]');if(b)showSignedRecord(id,data.records[+b.dataset.signed]);const p=e.target.closest('[data-sign-payment]');if(p){signatureDialog.close();consultCharge(id,data.payments[+p.dataset.signPayment].environment)}};
 }catch(e){if(generation===signatureSerial)$('signatureBody').textContent=e.message}
}
function showSignedRecord(id,r){
 signatureModal('Documento assinado');$('signatureBody').innerHTML=signatureRecordHtml(r)+'<button type="button" class="primary catalogWide" id="printSigned">Imprimir / salvar PDF</button><button type="button" class="catalogWide" id="backSigned">Voltar</button>';
 $('printSigned').onclick=()=>{$('print').innerHTML=signatureRecordHtml(r);window.print()};$('backSigned').onclick=()=>showSignatureList(id);
}
async function showSignatureCapture(id,kind){
 const gen=signatureModal(kind==='orcamento'?'Aprovação do orçamento':'Assinar canhoto'),owner=accountInfo.id;
 try{
  const p=await api('assinaturas/'+id+'/'+kind);if(gen!==signatureSerial)return;
  $('signatureBody').innerHTML=signedDocumentHtml(p.document)+'<section id="signPad"><h3>Identificação e assinatura</h3><label>Nome de quem assina<input id="signName" maxlength="160" autocomplete="off"></label><div class="signTools"><button type="button" id="signFull" aria-label="Abrir assinatura em tela cheia">⛶ Assinar na horizontal</button></div><p class="signHint">Assine acima da linha. <span id="signRotateHint"></span></p><div class="signBoard"><canvas id="signCanvas" width="1000" height="400" aria-label="Área para assinatura manuscrita"></canvas></div><div id="signFullActions"><button type="button" id="signFullClose">Fechar</button><button type="button" id="signFullClear">Apagar</button><button type="button" class="primary" id="signFullSave">Salvar</button></div><label class="signatureAccept"><input id="signAccept" type="checkbox"> Li o documento e confirmo o aceite acima. Concordo com o armazenamento da assinatura junto à OS.</label><div class="signActions"><button type="button" id="signClear">Limpar</button><button type="button" class="primary" id="signSave">Salvar assinatura</button></div><p id="signStatus" role="status"></p></section>';
  const canvas=$('signCanvas'),ctx=canvas.getContext('2d'),strokes=[];let active=null,line=null,count=0,busy=false,requestId=null,lastPayload=null;
  function draw(){ctx.clearRect(0,0,1000,400);ctx.save();ctx.strokeStyle='#a3aab5';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(50,310);ctx.lineTo(950,310);ctx.stroke();ctx.restore();ctx.strokeStyle='#172033';ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round';for(const l of strokes){ctx.beginPath();ctx.moveTo(...l[0]);for(const pt of l.slice(1))ctx.lineTo(...pt);ctx.stroke()}}
  function point(e){const b=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1000,Math.round((e.clientX-b.left)*1000/b.width))),Math.max(0,Math.min(400,Math.round((e.clientY-b.top)*400/b.height)))]}
  function end(e){if(active!==e.pointerId)return;if(line.length<2){strokes.pop();count--}active=null;line=null;draw()}
  canvas.onpointerdown=e=>{if(busy||active!==null||strokes.length>=100||count>=2400||e.button!==0)return;e.preventDefault();active=e.pointerId;line=[point(e)];strokes.push(line);count++;canvas.setPointerCapture(active)};
  canvas.onpointermove=e=>{if(active!==e.pointerId||count>=2400)return;e.preventDefault();const pt=point(e),last=line[line.length-1];if(Math.hypot(pt[0]-last[0],pt[1]-last[1])<2)return;line.push(pt);count++;draw()};
  const full=$('signFull');
  const exitPad=()=>{signatureDialog.classList.remove('signatureFull');signatureReleaseRotation();full.setAttribute('aria-expanded','false');$('signRotateHint').textContent='';draw()};
  full.onclick=()=>{if(busy||active!==null)return;signatureDialog.classList.add('signatureFull');full.setAttribute('aria-expanded','true');signatureLandscape();draw()};
  $('signFullClose').onclick=()=>{if(!busy&&active===null)exitPad()};
  $('signFullClear').onclick=()=>$('signClear').click();
  $('signFullSave').onclick=()=>{if(busy||active!==null)return;exitPad();if(!$('signName').value.trim()||!$('signAccept').checked){$('signStatus').textContent='Assinatura capturada. Confira o nome e confirme o aceite para concluir.';$('signName').scrollIntoView({block:'center'});return}$('signSave').click()};

  draw();
  canvas.onpointerup=end;canvas.onpointercancel=end;canvas.onlostpointercapture=end;
  $('signClear').onclick=()=>{if(busy)return;strokes.length=0;count=0;active=null;line=null;draw()};
  $('signSave').onclick=async()=>{
   if(busy||active!==null)return;const name=$('signName').value.trim(),accepted=$('signAccept').checked,status=$('signStatus');
   if(name.length<2||!accepted||!strokes.length){status.textContent='Informe o nome, assine e confirme o aceite.';return}
   if(accountInfo.id!==owner||centerOfflineActive()||centerPending(id)){status.textContent='Conecte-se e sincronize a OS antes de salvar.';return}
   busy=true;const save=$('signSave');save.disabled=true;full.disabled=true;$('signClear').disabled=true;$('signatureClose').disabled=true;$('signName').disabled=true;$('signAccept').disabled=true;
   const onCancel=e=>e.preventDefault();signatureDialog.addEventListener('cancel',onCancel);
   status.textContent='Salvando documento…';
   try{const payload=JSON.stringify({name,strokes});if(payload!==lastPayload){requestId=crypto.randomUUID();lastPayload=payload}const record=await api('assinaturas/'+id,{kind,name,accepted,rev:p.rev,documentHash:p.documentHash,strokes,requestId});if(gen!==signatureSerial)return;try{await reload();if($('summaryDialog').open)drawSummary()}catch{}if(gen===signatureSerial)showSignedRecord(id,record)}
   catch(e){if(gen===signatureSerial){status.textContent=e.message;if(e.status===409)status.textContent+=' Volte e confira o documento novamente.'}}
   finally{signatureDialog.removeEventListener('cancel',onCancel);busy=false;if(gen===signatureSerial){save.disabled=false;full.disabled=false;$('signClear').disabled=false;$('signatureClose').disabled=false;$('signName').disabled=false;$('signAccept').disabled=false}}
  };
 }catch(e){if(gen===signatureSerial)$('signatureBody').textContent=e.message}
}
