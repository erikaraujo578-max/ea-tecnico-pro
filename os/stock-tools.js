'use strict';
function stockMinimum(p){return Number(p.minimo??3)}
function stockLow(p){return Number(p.quantidade||0)<=stockMinimum(p)}
const stockLabels={entrada:'Entrada',saida:'Saída',ajuste:'Ajuste',minimo:'Estoque mínimo'};
let stockDialog=null;
function stockModal(productId=''){
 if(!isAdmin()||centerOfflineActive()||stockDialog?.open)return;
 const d=document.createElement('dialog');stockDialog=d;d.className='codeScanner stockDialog';
 d.innerHTML='<header class="catalogScreenHead"><h2>Movimentações de estoque</h2><button type="button" id="stockClose" aria-label="Fechar">×</button></header><div class="catalogScreenBody"><form id="stockMoveForm" class="clientform"><label>Produto<select name="productId" required><option value="">Selecione</option>'+(ws.estoque||[]).map(p=>'<option value="'+esc(p.id)+'" '+(p.id===productId?'selected':'')+'>'+esc(p.nome)+' · '+esc(qtyText(Number(p.quantidade||0))+' '+unitShort(p.unidade))+'</option>').join('')+'</select></label><p id="stockCurrent" class="hint"></p><label>Operação<select name="kind"><option value="entrada">Entrada de mercadoria</option><option value="saida">Saída de mercadoria</option><option value="ajuste">Ajustar saldo contado</option><option value="minimo">Definir estoque mínimo</option></select></label><label><span id="stockQuantityLabel">Quantidade</span><input name="quantity" inputmode="decimal" type="number" min="0" max="999999999.999" step=".001" required></label><label>Motivo<input name="reason" maxlength="100" required placeholder="Compra, uso na OS, inventário…"></label><p id="stockPreview"></p><button type="submit" class="primary">Registrar movimento</button><p id="stockMessage" role="status"></p></form><h3>Histórico de movimentações</h3><label>Buscar histórico<input id="stockHistorySearch" placeholder="Produto, motivo ou responsável"></label><div id="stockHistory">Carregando…</div></div>';
 document.body.append(d);d.showModal();let busy=false,blocked=false,history=[],closed=false,op=null,previous='',owner=accountInfo.id;
 const f=d.querySelector('form'),msg=d.querySelector('#stockMessage'),save=f.querySelector('[type=submit]');
 d.onclose=()=>{closed=true;stockDialog=null;d.remove()};d.querySelector('#stockClose').onclick=()=>{if(!busy)d.close()};d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 const current=()=>ws.estoque.find(x=>x.id===f.elements.productId.value);
 function update(){
  const p=current(),k=f.elements.kind.value,n=Number(f.elements.quantity.value),v=Number(p?.quantidade||0);
  d.querySelector('#stockCurrent').textContent=p?'Saldo: '+qtyText(v)+' '+unitShort(p.unidade)+' · Mínimo: '+qtyText(stockMinimum(p)):'Selecione um produto';
  d.querySelector('#stockQuantityLabel').textContent=k==='ajuste'?'Novo saldo contado':k==='minimo'?'Novo mínimo':'Quantidade';
  const after=k==='entrada'?v+n:k==='saida'?v-n:n;d.querySelector('#stockPreview').textContent=p&&f.elements.quantity.value!==''&&Number.isFinite(n)?(k==='minimo'?'Novo mínimo: ':'Saldo após operação: ')+qtyText(after)+' '+unitShort(p.unidade):'';
  save.disabled=busy||blocked||!p||!f.elements.quantity.value||!Number.isFinite(n)||n<0||after<0||(['entrada','saida'].includes(k)&&n===0);
 }
 function drawHistory(){
  const q=catalogNormalize(d.querySelector('#stockHistorySearch').value),selected=f.elements.productId.value;
  const list=history.filter(m=>(!selected||m.productId===selected)&&catalogNormalize([m.name,m.reason,m.actor?.nome,m.kind].join(' ')).includes(q));
  d.querySelector('#stockHistory').innerHTML=list.length?list.slice(0,150).map(m=>'<div class="opsRow"><div><b>'+esc(m.name)+' · '+esc(stockLabels[m.kind]||m.kind)+'</b><small>'+esc(m.reason)+' · '+esc(m.actor?.nome||'')+'</small><small>'+esc(new Date(m.when).toLocaleString('pt-BR'))+'</small></div><strong>'+esc(m.kind==='minimo'?'Mín. '+qtyText(m.minimumBefore/1000)+' → '+qtyText(m.minimumAfter/1000):qtyText(m.before/1000)+' → '+qtyText(m.after/1000))+'</strong></div>').join('')+(list.length>150?'<p class="hint">Mostrando os 150 registros mais recentes desta seleção. Refine a busca.</p>':''):'<p>Nenhuma movimentação registrada.</p>';
 }
 async function refreshHistory(){try{const x=await api('estoque/movimentos');if(!closed&&owner===accountInfo.id){history=x.history;drawHistory()}}catch(e){if(!closed)d.querySelector('#stockHistory').textContent=e.message}}
 f.oninput=update;f.elements.productId.onchange=()=>{update();drawHistory()};d.querySelector('#stockHistorySearch').oninput=drawHistory;
 f.onsubmit=async e=>{
  e.preventDefault();if(busy||blocked||owner!==accountInfo.id||centerOfflineActive()||!current())return;
  const payload=Object.fromEntries(new FormData(f)),key=JSON.stringify(payload);
  if(key!==previous){op=crypto.randomUUID();previous=key}busy=true;update();
  try{const ok=await eaConfirm('Registrar '+stockLabels[payload.kind].toLowerCase()+' de estoque para '+current().nome+'?');if(!ok||closed||owner!==accountInfo.id)return;
   const res=await api('estoque/movimentos',{...payload,rev:ws.rev,requestId:op});msg.textContent='Movimento registrado. Atualizando saldo…';
   try{await reload();if(!closed&&owner===accountInfo.id){f.elements.quantity.value='';f.elements.reason.value='';previous='';op=null;msg.textContent='Movimento registrado com sucesso.';await refreshHistory()}}catch{msg.textContent='Movimento registrado. Feche e atualize o sistema antes de continuar.';blocked=true;save.disabled=true;d.querySelector('#stockClose').disabled=false;return}
  }catch(e){msg.textContent=e.message}finally{busy=false;update()}
 };
 update();refreshHistory();
}
const stockRenderPrevious=render;
render=function(){stockRenderPrevious();if(page!==4)return;const list=ws.estoque||[],low=list.filter(stockLow);const box=document.createElement('div');box.className='panel stockControlPanel';
 box.innerHTML='<h2>Controle de estoque</h2><div class="cards">'+card('Produtos',list.length,4)+card('No mínimo ou abaixo',low.length,4)+'</div><p class="hint">Mínimo padrão: 3 na unidade cadastrada. Movimentos são manuais e não alteram cobranças de OS.</p>'+(isAdmin()?'<button type="button" class="primary clientWide" id="stockOpen">Movimentar estoque / histórico</button>':'')+'<details><summary>Produtos para reposição</summary>'+ (low.length?low.map(p=>'<div class="opsRow"><div><b>'+esc(p.nome)+'</b><small>Saldo '+esc(qtyText(Number(p.quantidade||0))+' '+unitShort(p.unidade))+' · Mínimo '+esc(qtyText(stockMinimum(p)))+'</small></div>'+(isAdmin()?'<button type="button" data-stock-product="'+esc(p.id)+'">Movimentar</button>':'')+'</div>').join(''):'<p>Nenhum produto no mínimo.</p>')+'</details>';
 $('content').prepend(box);if($('stockOpen')){$('stockOpen').disabled=centerOfflineActive();$('stockOpen').onclick=()=>stockModal()}
 box.querySelectorAll('[data-stock-product]').forEach(b=>{b.disabled=centerOfflineActive();b.onclick=()=>stockModal(b.dataset.stockProduct)});
};
