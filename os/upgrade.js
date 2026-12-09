'use strict';
const legacyStatus={'Aberta':'Pendente','Em execução':'Em andamento','Aguardando cliente':'Aguardando aprovação','Concluída':'Concluído','Cancelada':'Cancelado'};
const statusOf=s=>legacyStatus[s]||s;
const statusColor=s=>['Pendente','Aguardando aprovação','Agendada'].includes(statusOf(s))?'orange':['Concluído','Garantia'].includes(statusOf(s))?'green':statusOf(s)==='Cancelado'?'red':'blue';
const orderNumber=r=>String(r.id)+'-'+String(r.criado||r.data||today()).slice(0,4);
const section=(name,inside,open=true)=>'<details class="ordersection" '+(open?'open':'')+'><summary>'+esc(name)+'<span class="collapseMark">⌃</span></summary><div class="sectionbody">'+inside+'</div></details>';
let orderTab='status',items=[],checks=[],orderDraft=false,orderPriceMode='vista';
const oldRender=render,oldEdit=edit,oldSwitch=switchPage,oldAction=action;
function setTheme(light){document.body.classList.toggle('dark',!light);document.querySelector('meta[name="theme-color"]').setAttribute('content',light?'#f4f6fa':'#202226');localStorage.setItem(OS_NAMESPACE+'theme',light?'light':'dark')}
setTheme(localStorage.getItem(OS_NAMESPACE+'theme')==='light');
$('themeToggle').onclick=()=>setTheme(document.body.classList.contains('dark'));
function menuOpen(value){document.querySelector('aside').classList.toggle('open',value);$('shade').hidden=!value}
$('menu').onclick=()=>menuOpen(true);$('closeMenu').onclick=$('shade').onclick=()=>menuOpen(false);
$('nav').innerHTML=[0,1,8,5,2,4,7,3,9,6].map(i=>'<button data-page="'+i+'">'+svg(i<8?i:1)+esc(({4:'Peças e estoque',8:'Documentos',9:'Checklists'})[i]||pages[i])+'<span class="chevron">›</span></button>').join('');
pages[8]='Documentos';pages[9]='Checklists';
$('bottom').innerHTML=[0,1,2,3,5].map(i=>'<button data-page="'+i+'">'+svg(i)+'<span>'+({0:'Início',1:'Pedidos',2:'Agenda',3:'Clientes',5:'Gestão'})[i]+'</span></button>').join('');
$('quickOrder').onclick=()=>edit('os',{data:today(),situacao:'Pendente',prioridade:'Normal'});
switchPage=function(i){menuOpen(false);orderTab='status';oldSwitch(i)};
function statusRows(){return '<div class="statuslist">'+stages.map(s=>'<button data-action="group" data-id="'+esc(s)+'"><span class="dot '+statusColor(s)+'"></span><b>'+esc(s)+'</b><span class="count">'+rows.filter(r=>statusOf(r.situacao)===s).length+'</span><span class="chevron">›</span></button>').join('')+'</div>'}
function orderContactData(r){
 const registered=knownClient(r),endereco=(String(r.endereco||'').trim()||String(registered?.endereco||'').trim());
 const c={nome:r.cliente,clienteId:r.clienteId||registered?.id||'',contato:r.contato||registered?.contato||'',telefone:registered?.telefone||'',endereco};
 // Explicit saved OS coordinates take priority, even without a street.
 const gps=validSavedGPS(r.localizacao)||validSavedGPS(getLocation(c));
 return {c,gps};
}
function orderQuickLinks(r,contact=orderContactData(r)){
 const {c,gps}=contact,maps=directions(c,gps),tel=phone(c.contato)||clientPhone(c);
 const shortcut=(label,icon,url,cls)=>'<button type="button" class="'+cls+'" aria-label="'+esc(label)+'" title="'+esc(url?label:'Telefone não cadastrado')+'" '+(url?'data-external="'+esc(url)+'"':'disabled aria-disabled="true"')+'>'+icon+'</button>';
 return '<div class="orderQuickLinks'+(maps?'':' noRoute')+'">'+(maps?shortcut('Maps',pin,maps,'orderMaps'):'')+shortcut('WhatsApp',chatIcon,tel?'https://wa.me/'+tel:'','orderWhatsApp')+'</div>';
}
function orderCards(list){return list.length?'<div class="ordercards">'+list.map(r=>{
 const contact=orderContactData(r),{c,gps}=contact,open='data-action="os" data-id="'+esc(r.id)+'"';
 return '<article class="orderCardWrap compactOrder"><button type="button" class="ordercard" '+open+'><span class="orderNameRow"><b>'+esc(r.cliente)+'</b><strong>'+br(r.valor)+'</strong></span><span class="orderMetaRow"><span class="statusline"><span class="dot '+statusColor(r.situacao)+'"></span>'+esc(statusOf(r.situacao))+'</span><small>Pedido n. '+esc(r.id<0?'Local (a sincronizar)':orderNumber(r))+'</small></span><small class="orderCreated">Criado em '+esc(date(r.criado||r.data))+'</small>'+(r.offlinePending?'<small class="offlinePending">Alteração local pendente</small>':'')+'<span class="orderService">'+esc(r.servico||r.nota||r.referencia||r.equipamento||'Sem descrição do serviço')+'</span></button><div class="orderContactRow"><button type="button" class="orderAddress" '+open+'>'+pin+'<span>'+esc(c.endereco||(gps?'Localização GPS cadastrada':'Endereço não cadastrado'))+'</span></button>'+orderQuickLinks(r,contact)+'</div></article>';
 }).join('')+'</div>':'<div class="empty">Nenhum pedido encontrado.</div>'}
drawOrders=function(){if(!$('orderList'))return;const list=rows.filter(r=>(!day||r.data===day)&&(!filter||statusOf(r.situacao)===filter)&&catalogNormalize([r.id,r.cliente,r.servico,r.tecnico,r.equipamento,r.referencia,r.contato,orderContactData(r).c.endereco].join(' ')).includes(catalogNormalize(query))).sort((a,b)=>page===2?((a.data||'9999')+' '+(a.inicio||'')).localeCompare((b.data||'9999')+' '+(b.inicio||'')):b.id-a.id);$('orderList').innerHTML=orderCards(list)};
render=function(){
 if(page!==1&&page!==8&&page!==9)oldRender();
 $('pageTitle').textContent=page===1&&orderTab==='group'?'Pedidos · '+filter:pages[page];
 $('companyMenu').textContent=ws.empresa.nome||'Minha empresa';
 $('fixedAction').hidden=page!==1;
 document.body.classList.toggle('homeClean',page===0);
 $('quickOrder').textContent=page===1?'Novo pedido':'Criar novo pedido';
 $('bottom').hidden=false;
 document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',+b.dataset.page===page));
 if(page===0){
 const t=totals(),active=rows.filter(r=>!['Concluído','Cancelado'].includes(statusOf(r.situacao)));
 $('content').innerHTML='<div class="welcome"><div><small>EATECH OS</small><h2>'+esc(ws.empresa.nome||'Sua assistência técnica')+'</h2><p>'+active.filter(r=>r.data===today()).length+' atendimentos para hoje · '+active.length+' pedidos ativos</p></div>'+svg(2)+'</div><div class="quickgrid mainTiles">'+shortcut('Pedidos','',1,'page1','purple')+shortcut('Agenda','',2,'page2','blue')+shortcut('Financeiro','',5,'page5','green')+shortcut('Clientes','',3,'page3','amber')+shortcut('Peças & estoque','',4,'page4','blue')+shortcut('Serviços','',7,'page7','blue')+'</div><h2 class="sectiontitle">ATALHOS</h2><div class="shortcutsStrip">'+shortcut('Criar novo pedido','',1,'new','purple')+shortcut('Novo recebimento','',5,'receive','green')+shortcut('Novo compromisso','',2,'schedule','blue')+shortcut('Novo custo','',5,'expense','green')+'</div><h2 class="sectiontitle">RESUMO</h2><div class="cards">'+card('Em andamento',active.length,1)+card('Recebido',br(t.income),5)+card('A receber',br(t.pending),5)+card('Saldo',br(t.income-t.cost),5)+'</div>'+panel('Últimos pedidos',orderCards([...rows].sort((a,b)=>b.id-a.id).slice(0,5)));
 }
 if(page===1){
 const tabs='<div class="ordertabs"><button class="'+(orderTab==='all'?'selected':'')+'" data-action="allorders">Todos os pedidos</button><button class="'+(orderTab==='status'?'selected':'')+'" data-action="bystatus">Pedidos por status</button></div>';
 $('content').innerHTML=(orderTab==='group'?'<div class="toolbar">'+button('‹ Voltar aos status','bystatus')+'</div>':tabs)+(orderTab==='status'?statusRows():'<div class="searchbox"><input id="search" placeholder="Buscar '+esc(filter||'pedidos')+'" value="'+esc(query)+'"></div><div id="orderList"></div>');
 if(orderTab!=='status'){drawOrders();$('search').oninput=e=>{query=e.target.value;drawOrders()}}
 }
 if(page===8)$('content').innerHTML=panel('Documentos de pedidos',orderCards([...rows].sort((a,b)=>b.id-a.id)));
 if(page===9)$('content').innerHTML=panel('Checklists dos pedidos',orderCards(rows.filter(r=>r.checklist?.length)))+panel('Criar checklist','<p>Abra ou crie um pedido para adicionar e marcar itens do checklist.</p>'+button('Novo pedido','new'));
};
forms.os.push(f('referencia','Referência'),f('condicoes','Condições de pagamento'),f('informacoes','Informações adicionais','textarea'),f('relatorio','Relatório técnico','textarea'));
function itemPrice(i,mode){return mode==='prazo'?(i.precoPrazoCentavos??i.precoVistaCentavos??i.precoCentavos):(i.precoVistaCentavos??i.precoCentavos)}
function priceTotal(mode){return items.length?items.reduce((s,i)=>s+Math.round(i.quantidade*itemPrice(i,mode)),0):Math.round(Number($('editor').elements.valor.value||0)*100)}
function applyPriceMode(mode){orderPriceMode=mode;for(const i of items)i.precoCentavos=itemPrice(i,mode);refreshItems()}
function itemLine(i,index){return '<div class="itemrow unitItem"><div><b>'+esc(i.nome)+'</b><small>À vista: '+br(itemPrice(i,'vista')/100)+' / '+esc(unitShort(i.unidade))+' · A prazo: '+br(itemPrice(i,'prazo')/100)+' / '+esc(unitShort(i.unidade))+'</small><label class="unitQtyLabel">Quantidade ('+esc(unitShort(i.unidade))+')<input type="number" min=".001" max="100000" step=".001" value="'+esc(i.quantidade)+'" data-item-qty="'+index+'" aria-label="Quantidade de '+esc(i.nome)+'"></label></div><strong>'+br(Math.round(i.quantidade*i.precoCentavos)/100)+'</strong><button type="button" data-order="removeitem" data-index="'+index+'" aria-label="Remover item">×</button></div>'}
function refreshItems(){for(const type of ['Serviços','Peças','Frete','Outras taxas']){const el=$('items'+type);if(el)el.innerHTML=items.map((i,n)=>i.tipo===type?itemLine(i,n):'').join('')}const total=priceTotal(orderPriceMode);$('orderTotal').textContent=br(total/100);$('editor').elements.valor.readOnly=items.length>0;if(items.length)$('editor').elements.valor.value=(total/100).toFixed(2);if($('priceComparison'))$('priceComparison').textContent='À vista: '+br(priceTotal('vista')/100)+' · A prazo: '+br(priceTotal('prazo')/100)}
function refreshChecks(){$('checkList').innerHTML=checks.map((i,n)=>'<div class="checkrow"><label><input type="checkbox" data-check="'+n+'" '+(i.feito?'checked':'')+'>'+esc(i.texto)+'</label><button type="button" data-order="removecheck" data-index="'+n+'">×</button></div>').join('')}
function catalogNormalize(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
function catalogType(type){return type==='Serviços'?'servicos':type==='Peças'?'estoque':null}
function catalogLabel(type){return type==='Serviços'?'serviço':'produto'}
let catalogSelection=null;
function addItemEditor(type){
 const entry=$('itemEntry');entry.hidden=true;entry.dataset.type=type;entry.dataset.catalogId='';
 if(catalogType(type)){openCatalogPicker(type);return}
 entry.hidden=false;showItemDetails(type);entry.scrollIntoView({block:'nearest'});
}
function openCatalogPicker(type){
 let d=$('catalogPicker');
 if(!d){d=document.createElement('dialog');d.id='catalogPicker';d.setAttribute('aria-labelledby','catalogPickerTitle');document.body.append(d)}
 const key=catalogType(type),source=ws[key]||[],known=new Set(source.map(r=>r.id)),selected=new Map();
 for(const i of items)if(i.tipo===type&&known.has(i.catalogId))selected.set(i.catalogId,true);
 catalogSelection={type,key,selected,draft:editing};
 showCatalogList(type);if(!d.open)d.showModal();
}
function catalogApply(){
 const c=catalogSelection;if(!c||c.draft!==editing||!$('dialog').open)return;
 const source=ws[c.key]||[],known=new Set(source.map(r=>r.id)),existing=new Set();
 const next=items.filter(i=>{if(i.tipo!==c.type||!known.has(i.catalogId))return true;if(!c.selected.has(i.catalogId))return false;existing.add(i.catalogId);return true});
 for(const r of source)if(c.selected.has(r.id)&&!existing.has(r.id)){
  const v=Math.round(Number(r.preco||0)*100),p=Math.round(Number(r.precoPrazo??r.preco??0)*100);
  next.push({tipo:c.type,nome:r.nome,quantidade:1,unidade:unitName(r.unidade),precoVistaCentavos:v,precoPrazoCentavos:p,precoCentavos:orderPriceMode==='prazo'?p:v,catalogId:r.id});
 }
 if(next.length>40){$('catalogNotice').textContent='Máximo de 40 itens por OS.';return}
 items=next;if(!items.length)$('editor').elements.valor.value='0';refreshItems();$('catalogPicker').close();catalogSelection=null;
}
function showCatalogList(type,query=''){
 const d=$('catalogPicker'),c=catalogSelection,key=catalogType(type),label=catalogLabel(type);
 d.innerHTML='<div class="catalogScreenHead"><button type="button" id="catalogClose" aria-label="Voltar">‹</button><h2 id="catalogPickerTitle">'+(type==='Peças'?'Selecionar produtos':'Selecionar serviços')+'</h2></div><div id="catalogBody" class="catalogScreenBody"><label>Pesquisar '+label+'<input id="catalogSearch" placeholder="Nome, código ou descrição" autocomplete="off"></label><button type="button" id="catalogNew" class="primary catalogWide">+ Cadastrar '+label+'</button><p id="catalogNotice" class="hint" role="status"></p><div id="catalogResults" class="catalogPickerList"></div><button type="button" id="catalogManual" class="catalogWide">Adicionar item avulso</button></div><div class="catalogScreenFoot"><small id="catalogCount"></small><button type="button" id="catalogApply" class="primary">Adicionar selecionados à O.S</button></div>';
 $('catalogSearch').value=query;
 if(key==='estoque'){
 const scan=document.createElement('button');scan.type='button';scan.textContent='Ler código de barras / QR';scan.className='catalogWide';$('catalogSearch').closest('label').after(scan);
 scan.onclick=async()=>{const code=await scanProductCode();if(code===null||catalogSelection!==c||!d.open)return;const found=catalogCodeMatches(code,ws[key]||[]);$('catalogSearch').value=code;
 if(found.length===1){c.selected.set(found[0].id,true);$('catalogNotice').textContent='Produto selecionado: '+found[0].nome}
 else $('catalogNotice').textContent=found.length?'Código duplicado. Selecione o produto correto na lista.':'Código não cadastrado. Cadastre o produto ou pesquise pelo nome.';
 $('catalogSearch').dispatchEvent(new Event('input'))};
 }

 const canCreate=isAdmin()&&!centerOfflineActive();$('catalogNew').disabled=!canCreate;
 if(!canCreate)$('catalogNotice').textContent=!isAdmin()?'Somente administradores podem cadastrar no catálogo.':'Conecte-se para cadastrar novos itens.';
 const count=()=>{$('catalogCount').textContent=c.selected.size+' selecionado(s) · ajuste a quantidade na OS'};
 const draw=()=>{const source=ws[key]||[],q=catalogNormalize($('catalogSearch').value),matches=source.filter(r=>catalogNormalize([r.nome,r.codigo,r.descricao,r.unidade].join(' ')).includes(q));
 $('catalogResults').innerHTML=matches.map(r=>'<label class="catalogChoice"><input type="checkbox" data-catalog-id="'+esc(r.id)+'" '+(c.selected.has(r.id)?'checked':'')+'><span><b>'+esc(r.nome)+'</b><small>'+esc(r.codigo||r.descricao||'')+'</small><small>'+esc(unitName(r.unidade))+' ('+esc(unitShort(r.unidade))+')</small><small>À vista '+br(r.preco)+' / '+esc(unitShort(r.unidade))+' · A prazo '+br(r.precoPrazo??r.preco)+' / '+esc(unitShort(r.unidade))+'</small>'+(key==='estoque'?'<small>Estoque: '+esc(qtyText(r.quantidade??0)+' '+unitShort(r.unidade))+'</small>':'')+'</span></label>').join('')+(!matches.length?'<p class="catalogEmpty">'+(source.length?'Nenhum resultado encontrado.':'Nenhum '+label+' cadastrado ainda.')+'</p>':'');
 count()};
 $('catalogSearch').oninput=draw;
 $('catalogResults').onchange=e=>{const id=e.target.dataset.catalogId;if(!id)return;if(e.target.checked)c.selected.set(id,true);else c.selected.delete(id);count()};
 $('catalogClose').onclick=()=>{d.close();catalogSelection=null};
 $('catalogApply').onclick=catalogApply;
 $('catalogNew').onclick=()=>showCatalogCreate(type);
 $('catalogManual').onclick=()=>{d.close();catalogSelection=null;const entry=$('itemEntry');entry.hidden=false;showItemDetails(type);entry.scrollIntoView({block:'nearest'})};
 draw();
}
function showItemDetails(type,r=null){
 const entry=$('itemEntry');entry.dataset.type=type;entry.dataset.catalogId=r?.id||'';
 entry.innerHTML='<h3>Adicionar '+esc(catalogType(type)?catalogLabel(type):type.toLowerCase())+'</h3>'+(catalogType(type)?'<button type="button" id="catalogBack" class="catalogWide">‹ Voltar ao catálogo</button>':'')+'<label>Descrição<input id="itemName" maxlength="160"></label><div class="formgrid"><label>Unidade de medida<select id="itemUnit">'+unitOptions(r?.unidade)+'</select></label><label>Quantidade<input id="itemQty" type="number" min=".001" step=".001" value="1"></label><label>Preço à vista<input id="itemPrice" type="number" min="0" step=".01" value="0"></label><label>Preço a prazo<input id="itemPriceTerm" type="number" min="0" step=".01" placeholder="Igual ao preço à vista"></label></div><div class="toolbar"><button type="button" data-order="cancelitem">Cancelar</button><button type="button" class="primary" data-order="saveitem">Adicionar à OS</button></div><p id="itemError" role="status"></p>';
 if(r){$('itemName').value=r.nome;$('itemPrice').value=r.preco??0;$('itemPriceTerm').value=r.precoPrazo??r.preco??0}
 if($('catalogBack'))$('catalogBack').onclick=()=>{entry.hidden=true;openCatalogPicker(type)};
}
function showCatalogCreate(type){
 if(!isAdmin()||centerOfflineActive())return;
 const entry=$('catalogBody'),key=catalogType(type),label=catalogLabel(type),selection=catalogSelection;
 $('catalogApply').disabled=true;
 entry.innerHTML='<h3>Cadastrar '+label+'</h3><label>Nome<input id="catName" maxlength="160" autocomplete="off"></label>'+(key==='estoque'?'<label>Código<input id="catCode" maxlength="160"></label><div class="formgrid"><label>Quantidade em estoque<input id="catStock" type="number" min="0" step=".001" value="0"></label><label>Custo unitário<input id="catCost" type="number" min="0" step=".01" value="0"></label></div>':'')+'<label>Unidade de medida<select id="catUnit">'+unitOptions()+'</select></label><label>Descrição<textarea id="catDesc" maxlength="600"></textarea></label><div class="formgrid"><label>Preço à vista (R$)<input id="catCash" type="number" min="0" step=".01" placeholder="0,00"></label><label>Preço a prazo (R$)<input id="catTerm" type="number" min="0" step=".01" placeholder="Igual ao preço à vista"></label></div><div class="toolbar"><button type="button" id="catBack">Voltar</button><button type="button" class="primary" id="catSave">Salvar e selecionar</button></div><p id="catError" role="status"></p>';
 const save=$('catSave'),back=$('catBack'),error=$('catError');
 if(key==='estoque'){const input=$('catCode'),scan=document.createElement('button');scan.type='button';scan.className='catalogWide';scan.textContent='Ler código de barras / QR';input.after(scan);scan.onclick=async()=>{const code=await scanProductCode();if(code!==null&&input.isConnected)input.value=code};}
 if(key==='estoque')installLabelButton($('catCode'),{nome:$('catName'),codigo:$('catCode'),preco:$('catCash'),precoPrazo:$('catTerm')},()=>catalogSelection===selection);
 back.onclick=()=>showCatalogList(type);
 save.onclick=async()=>{
  if(save.disabled)return;
  const name=$('catName').value.trim(),cash=$('catCash').value,term=$('catTerm').value;
  const valid=v=>v!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=999999.99;
  if(!name||!valid(cash)||(term!==''&&!valid(term))){error.textContent='Informe o nome e preços válidos.';return}
  const item={nome:name,unidade:unitName($('catUnit').value),descricao:$('catDesc').value.trim(),preco:Number(cash).toFixed(2),precoPrazo:Number(term===''?cash:term).toFixed(2)};
  if(key==='estoque'){const stock=$('catStock').value,cost=$('catCost').value;if(!valid(stock)||!valid(cost)){error.textContent='Confira quantidade e custo.';return}Object.assign(item,{codigo:$('catCode').value.trim(),quantidade:stock,custo:cost})}
  save.disabled=back.disabled=true;error.textContent='Salvando no catálogo…';
  const previous=new Set((ws[key]||[]).map(r=>r.id)),draft=editing,owner=accountInfo.id;
  try{
   const result=await api('workspace',{rev:ws.rev,tipo:key,item});
   if(!result||!Array.isArray(result[key]))throw Error('Resposta inválida do catálogo.');
   if(accountInfo.id!==owner)return;
   ws=result;
   const added=result[key].find(r=>!previous.has(r.id));
   // Update the local snapshot without clearing the order draft or pending queue.
   try{await centerSerial(async()=>{const current=await centerRead();if(current?.profile?.id===owner&&accountInfo.id===owner){centerState=await centerWrite({...current,ws:{...result,empresa:{...result.empresa,pix:''}}},current.version)}})}catch{}
   if(editing!==draft||$('catSave')!==save||!$('dialog').open||!$('catalogPicker').open||catalogSelection!==selection)return;
   if(added)selection.selected.set(added.id,true);showCatalogList(type);
  }catch(e){if($('catError')===error)error.textContent=e.status===409?'Catálogo alterado por outro usuário. Volte e sincronize antes de tentar novamente.':e.message}
  finally{save.disabled=back.disabled=false}
 };
}
function orderPayload(){if(!orderDraft)return {};return {itens:items,checklist:checks,precoModo:orderPriceMode}}
edit=function(k,r={}){
 if(!r)return;
 orderDraft=k==='os';if(orderDraft)r={...r,situacao:statusOf(r.situacao)||'Pendente'};
 oldEdit(k,r);
 $('dialog').classList.toggle('orderEditor',orderDraft);
 $('save').textContent=orderDraft?'Salvar pedido':'Salvar';
 $('editor').noValidate=false;
 if(!orderDraft){$('fields').className='formgrid';return;}
 orderPriceMode=r.precoModo||'vista';items=JSON.parse(JSON.stringify(r.itens||[]));checks=JSON.parse(JSON.stringify(r.checklist||[]));
 $('formTitle').textContent='Pedido';
 const labels={};for(const el of $('fields').querySelectorAll('label')){const field=el.querySelector('[name]');labels[field.name]=el.outerHTML}
 const fields=(...names)=>'<div class="formgrid">'+names.map(n=>labels[n]||'').join('')+'</div>';
 const add=(label,type,i)=>'<button type="button" class="addrow" data-order="additem" data-type="'+esc(type)+'">'+svg(i)+'<span>'+esc(label)+'</span><span class="plus">+</span></button><div id="items'+esc(type)+'"></div>';
 $('fields').className='orderfields';
 $('fields').innerHTML='<div class="orderHeading"><strong>'+(r.id?'Pedido n. '+esc(orderNumber(r)):'Novo pedido')+'</strong><small>'+date(r.criado||today())+'</small></div><label>Selecione um cliente do cadastro<select id="selectClient"><option value="">Selecionar / digitar novo cliente</option>'+ws.clientes.map((c,i)=>'<option value="'+i+'">'+esc(c.nome)+'</option>').join('')+'</select></label>'+fields('cliente','contato','endereco','referencia')+section('Informações básicas',fields('servico','tipo','situacao','nota','prioridade'))+section('Compromissos',fields('tecnico','data','inicio','fim'),false)+section('Checklists','<div id="checkList"></div><div class="toolbar"><input id="checkText" placeholder="Novo item do checklist" maxlength="160"><button type="button" data-order="addcheck">Adicionar</button></div>',false)+section('Pedido',add('Serviços','Serviços',7)+add('Produtos / peças','Peças',4)+add('Frete','Frete',2)+add('Outras taxas','Outras taxas',5)+'<div id="itemEntry" hidden></div>'+fields('valor')+'<div class="orderTotal">Total <strong id="orderTotal"></strong></div><p class="hint" id="priceComparison"></p>')+section('Detalhes',fields('custo','informacoes','garantia','relatorio'),false)+'<input type="hidden" name="condicoes" value="'+esc(r.condicoes||'')+'"><input type="hidden" name="pagamento" value="'+esc(r.pagamento||'')+'"><input type="hidden" name="recebido" value="'+esc(r.recebido||'')+'">'+section('Equipamento e diagnóstico',fields('equipamento','marca','modelo','serie','defeito','diagnostico','pecas'),false);
 $('editor').elements.servico.required=false;
 $('selectClient').onchange=e=>{if(e.target.value==='')return;const c=ws.clientes[+e.target.value];for(const n of ['cliente','contato','endereco'])$('editor').elements[n].value=c[n==='cliente'?'nome':n]||''};
 $('editor').elements.valor.oninput=refreshItems;
 refreshItems();refreshChecks();
};
$('fields').onclick=e=>{const b=e.target.closest('[data-order]');if(!b)return;const a=b.dataset.order,index=+b.dataset.index;if(a==='additem')addItemEditor(b.dataset.type);else if(a==='cancelitem')$('itemEntry').hidden=true;else if(a==='saveitem'){const name=$('itemName').value.trim(),q=Number($('itemQty').value),p=Number($('itemPrice').value),term=Number($('itemPriceTerm').value===''?p:$('itemPriceTerm').value);if(!Number.isFinite(term)||term<0||term>999999.99||!name||!qtyValid(q)||!Number.isFinite(p)||p<0||p>999999.99||items.length>=40){$('itemError').textContent='Confira descrição, quantidade e preço (máximo 40 itens).';return}items.push({tipo:$('itemEntry').dataset.type,nome:name,quantidade:q,unidade:unitName($('itemUnit')?.value),precoCentavos:Math.round((orderPriceMode==='prazo'?term:p)*100),precoVistaCentavos:Math.round(p*100),precoPrazoCentavos:Math.round(term*100),catalogId:$('itemEntry').dataset.catalogId||''});$('itemEntry').hidden=true;refreshItems()}else if(a==='removeitem'){items.splice(index,1);if(!items.length)$('editor').elements.valor.value='0';refreshItems()}else if(a==='addcheck'){const t=$('checkText').value.trim();if(t&&checks.length<40){checks.push({texto:t,feito:false});$('checkText').value='';refreshChecks()}}else if(a==='removecheck'){checks.splice(index,1);refreshChecks()}};
$('fields').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.hasAttribute('data-item-qty')){e.preventDefault();e.target.blur()}});
$('fields').onchange=e=>{if(e.target.hasAttribute('data-item-qty')){const i=items[+e.target.dataset.itemQty],q=Number(e.target.value);if(i&&qtyValid(q)){i.quantidade=q;refreshItems()}else if(i){e.target.value=i.quantidade;$('error').textContent='Informe uma quantidade positiva com até 3 casas decimais.'}return}if(e.target.hasAttribute('data-check'))checks[+e.target.dataset.check].feito=e.target.checked};
const oldSubmit=$('editor').onsubmit;
$('editor').onsubmit=async e=>{if(orderDraft&&!$('itemEntry').hidden){e.preventDefault();$('error').textContent='Conclua ou cancele a inclusão do item antes de salvar.';return}await oldSubmit(e)};
action=async function(e){const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action,id=b.dataset.id;
 if(['group','allorders','bystatus','receive'].includes(a)){e.preventDefault();if(a==='receive'){switchPage(5);return}orderTab=a==='group'?'group':a==='allorders'?'all':'status';filter=a==='group'?id:'';query='';render();return}
 await oldAction(e)
};
$('content').onclick=action;$('extra').onclick=action;
const oldPrint=printOrder;
printOrder=function(receipt){const r=editing,c=ws.empresa;if(receipt||!r.itens?.length)return oldPrint(receipt);$('print').innerHTML='<h1>'+esc(c.nome||'EATECH OS')+'</h1><p>'+esc(c.documento)+' · '+esc(c.contato)+'</p><h2>'+esc(r.tipo||'Ordem de serviço')+' #'+esc(orderNumber(r))+'</h2><p>Cliente: '+esc(r.cliente)+' · '+esc(r.contato)+'</p><p>Referência: '+esc(r.referencia)+'<br>Equipamento: '+esc([r.equipamento,r.marca,r.modelo].filter(Boolean).join(' '))+'</p>'+table(['Item','Quantidade','Unitário','Subtotal'],r.itens.map(i=>[esc(i.nome),esc(qtyText(i.quantidade)+' '+unitShort(i.unidade)),br(i.precoCentavos/100),br(Math.round(i.quantidade*i.precoCentavos)/100)]))+'<h3>Total: '+br(r.valor)+'</h3><p>Pagamento: '+esc(r.condicoes)+' '+esc(r.pagamento)+'</p><p>Relatório: '+esc(r.relatorio||r.diagnostico)+'</p><p>Garantia: '+esc(r.garantia||c.garantia)+'</p><p>'+esc(r.informacoes)+'</p><br>________________________________<br>Assinatura';if(window.EATecnico&&window.EATecnico.print)window.EATecnico.print();else window.print()};


let photoUrls=[],photoEpoch=0;
function clearPhotos(){photoEpoch++;for(const u of photoUrls)URL.revokeObjectURL(u);photoUrls=[]}
async function loadPhotos(id){
 clearPhotos();const epoch=photoEpoch,box=$('photoList');if(!box)return;
 try{const names=await api('fotos/'+id);if(epoch!==photoEpoch)return;box.replaceChildren();
 for(const n of names){const res=await fetch(OS_SCOPE+'prumo/api/fotos/'+id+'/'+n,{headers:{}});if(!res.ok)throw Error('Não foi possível abrir a foto.');const blob=await res.blob();if(epoch!==photoEpoch)return;const u=await new Promise((resolve,reject)=>{const fr=new FileReader();fr.onload=()=>resolve(fr.result);fr.onerror=reject;fr.readAsDataURL(blob)});if(epoch!==photoEpoch)return;const div=document.createElement('div'),img=document.createElement('img'),btn=document.createElement('button');img.src=u;img.alt='Foto do pedido';btn.type='button';btn.textContent='Excluir foto';btn.onclick=async()=>{if(!await eaConfirm('Excluir esta foto?'))return;const r=await fetch(OS_SCOPE+'prumo/api/fotos/'+id+'/'+n,{method:'DELETE',headers:{}});if(r.ok)loadPhotos(id);else $('photoError').textContent='Não foi possível excluir.'};div.append(img,btn);box.append(div)}
 if(!names.length)box.textContent='Nenhuma foto anexada.';
 }catch(e){if(epoch===photoEpoch)$('photoError').textContent=e.message}
}
async function uploadPhoto(file,id){if(!file)return;const epoch=photoEpoch,err=$('photoError'),input=$('photoInput');input.disabled=true;err.textContent='Enviando foto…';try{
 if(file.size>20*1024*1024)throw Error('Escolha uma imagem de até 20 MB.');
 const bitmap=await createImageBitmap(file),scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.8));if(!blob||blob.size>2*1024*1024)throw Error('Imagem grande demais.');
 const r=await fetch(OS_SCOPE+'prumo/api/fotos/'+id,{method:'POST',headers:{'Content-Type':'image/jpeg'},body:blob});let result={};try{result=await r.json()}catch{}if(!r.ok)throw Error(result.message||(r.status===413?'Limite de 30 fotos por pedido.':'Falha ao enviar foto ('+r.status+').'));if(epoch===photoEpoch){await loadPhotos(id);err.textContent=result.removed?'Foto salva. '+result.removed+' foto(s) antiga(s) removida(s).':'Foto salva na OS.';if(typeof storageRefresh==='function')storageRefresh()}
 }catch(e){if(epoch===photoEpoch)err.textContent=e.message}finally{input.disabled=false;input.value=''}}
const editWithItems=edit;
edit=function(k,r={}){clearPhotos();editWithItems(k,r);if(k!=='os')return;const wrap=document.createElement('div');wrap.innerHTML=section('Fotos',r.id?'<label class="photolabel">Inserir foto<input type="file" id="photoInput" accept="image/*"></label><div id="photoList" class="photogrid"></div><p id="photoError" role="status"></p>':'<p>Salve o pedido primeiro para anexar fotos.</p>');$('fields').append(wrap);if(r.id){$('photoInput').onchange=e=>uploadPhoto(e.target.files[0],r.id);if(window.EATecnico){$('photoInput').disabled=true;$('photoError').textContent='Para anexar fotos, abra o site no navegador.'}loadPhotos(r.id)}};
$('dialog').addEventListener('close',clearPhotos);

