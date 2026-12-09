'use strict';
let activeScanner=null;
function scanProductCode(){
 if(activeScanner)return Promise.resolve(null);
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='codeScanner';d.innerHTML='<header class="catalogScreenHead"><h2>Ler código de barras ou QR</h2><button type="button" id="scanClose" aria-label="Fechar">×</button></header><div class="catalogScreenBody"><video id="scanVideo" autoplay muted playsinline></video><p id="scanStatus" role="status">Aponte a câmera para o código do produto.</p><label>Ou digite / cole o código<input id="scanManual" maxlength="160" autocomplete="off"></label><button type="button" class="primary catalogWide" id="scanUse">Usar código</button></div>';
  document.body.append(d);activeScanner=d;
  const video=d.querySelector('video'),status=d.querySelector('#scanStatus');let stream=null,reader=null,raf=0,closed=false,selected=null;
  const cleanup=()=>{if(closed)return;closed=true;cancelAnimationFrame(raf);try{reader?.reset()}catch{}stream?.getTracks().forEach(t=>t.stop());video.srcObject=null;document.removeEventListener('visibilitychange',onVisibility);activeScanner=null;d.remove();resolve(selected)};
  const finish=value=>{if(closed)return;const code=String(value??'').trim();if(!code||code.length>160||/[\x00-\x1f]/.test(code)){status.textContent='Código inválido ou muito longo.';return}selected=code;d.close();cleanup()};
  const onVisibility=()=>{if(document.hidden){d.close();cleanup()}};
  d.addEventListener('close',cleanup);document.addEventListener('visibilitychange',onVisibility);
  d.querySelector('#scanClose').onclick=()=>{d.close();cleanup()};
  d.querySelector('#scanUse').onclick=()=>finish(d.querySelector('#scanManual').value);
  d.showModal();
  (async()=>{
   try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Câmera indisponível. Digite o código.');
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(closed){stream.getTracks().forEach(t=>t.stop());return}
    video.srcObject=stream;await video.play();if(closed)return;
    let detector=null;
    if(typeof BarcodeDetector!=='undefined'){try{const formats=await BarcodeDetector.getSupportedFormats();const wanted=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','qr_code','data_matrix'].filter(f=>formats.includes(f));if(wanted.includes('qr_code')&&wanted.includes('ean_13'))detector=new BarcodeDetector({formats:wanted})}catch{}}
    if(closed)return;
    const fallback=async()=>{
     if(closed)return;
     if(!globalThis.ZXing?.BrowserMultiFormatReader)throw Error('Leitor indisponível. Digite o código.');
     reader=new ZXing.BrowserMultiFormatReader();
     await reader.decodeFromStream(stream,video,(result)=>{if(result&&!closed)finish(result.getText())});
     if(closed)reader.reset();
    };
    if(detector){let last=0;const frame=async t=>{if(closed)return;if(t-last>180&&video.readyState>=2){last=t;try{const hits=await detector.detect(video);if(closed)return;if(hits.length){finish(hits[0].rawValue);if(closed)return}}catch{try{await fallback()}catch{status.textContent='Não foi possível ler pela câmera. Digite o código.'}return}}if(!closed)raf=requestAnimationFrame(frame)};raf=requestAnimationFrame(frame)}
    else await fallback();
   }catch(e){if(!closed){stream?.getTracks().forEach(t=>t.stop());status.textContent='Câmera indisponível ou sem permissão. Digite o código manualmente.'}}
  })();
 });
}
function catalogCodeMatches(code,source){return source.filter(r=>String(r.codigo??'').trim()===String(code).trim())}
const csvCatalogColumns=type=>type==='estoque'?['nome','codigo','descricao','unidade','quantidade','custo','preco_vista','preco_prazo']:['nome','descricao','unidade','preco_vista','preco_prazo'];
function csvSafeCell(v){let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function catalogCsv(type,template=false){
 const cols=csvCatalogColumns(type),source=template?[]:(ws[type]||[]);
 const values=r=>cols.map(k=>k==='preco_vista'?r.preco:k==='preco_prazo'?(r.precoPrazo??r.preco):k==='unidade'?unitName(r.unidade):r[k]??'');
 return '\uFEFF'+[cols.join(';'),...source.map(r=>values(r).map(csvSafeCell).join(';'))].join('\r\n')+'\r\n';
}
function downloadCatalogCsv(type,template=false){
 const url=URL.createObjectURL(new Blob([catalogCsv(type,template)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download=(type==='estoque'?'produtos':'servicos')+(template?'-modelo':'-catalogo')+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function openCatalogCsv(type){
 if(!isAdmin()||centerOfflineActive())return;
 const d=document.createElement('dialog');d.className='codeScanner';d.innerHTML='<header class="catalogScreenHead"><h2>Importar CSV</h2><button type="button" id="csvClose">×</button></header><div class="catalogScreenBody"><p>Adiciona novos registros, sem alterar os existentes. Duplicados serão ignorados. Use o modelo, UTF-8 e até 500 linhas / 300 KB. Mantenha códigos como texto.</p><button type="button" id="csvTemplate" class="catalogWide">Baixar modelo vazio</button><label>Arquivo CSV<input type="file" id="csvFile" accept=".csv,text/csv"></label><button type="button" class="catalogWide" id="csvPreview">Conferir arquivo</button><p id="csvResult" role="status"></p><button type="button" class="primary catalogWide" id="csvCommit" disabled>Adicionar produtos/serviços</button></div>';
 document.body.append(d);const get=id=>d.querySelector('#'+id),status=get('csvResult'),commit=get('csvCommit'),preview=get('csvPreview'),file=get('csvFile'),close=get('csvClose'),owner=accountInfo.id;
 let plan=null,csv='',busy=false,closed=false;
 d.onclose=()=>{closed=true;d.remove()};close.onclick=()=>{if(!busy)d.close()};
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 get('csvTemplate').onclick=()=>downloadCatalogCsv(type,true);
 const lock=v=>{busy=v;preview.disabled=file.disabled=close.disabled=v;commit.disabled=v||!plan||!plan.added};
 file.onchange=()=>{plan=null;csv='';commit.disabled=true;status.textContent=''};
 preview.onclick=async()=>{
  if(busy||closed)return;plan=null;lock(true);
  try{const f=file.files[0];if(!f||f.size>300000)throw Error('Escolha um CSV de até 300 KB.');csv=await f.text();if(accountInfo.id!==owner)throw Error('Sessão alterada.');
   plan=await api('catalogo/importar',{tipo:type,csv,confirm:false});status.textContent=plan.added+' novos · '+plan.skipped+' duplicados ignorados. Confira e confirme.'}
  catch(e){status.textContent=e.message}finally{lock(false)}
 };
 commit.onclick=async()=>{
  if(busy||!plan||!plan.added||closed)return;lock(true);
  try{if(accountInfo.id!==owner)throw Error('Sessão alterada.');
   const r=await api('catalogo/importar',{tipo:type,csv,confirm:true,rev:plan.rev});plan=null;status.textContent=r.added+' adicionados · '+r.skipped+' ignorados.';file.value='';await reload()}
  catch(e){plan=null;status.textContent=e.message+' Confira o arquivo novamente.'}finally{lock(false)}
 };
 d.showModal();
}
const renderBeforeCatalogTools=render;
render=function(){
 renderBeforeCatalogTools();
 if(![4,7].includes(page)||!isAdmin())return;
 const type=page===4?'estoque':'servicos',box=document.createElement('div');box.className='panel catalogCsvPanel';
 box.innerHTML='<h2>Planilha CSV</h2><div class="toolbar"><button type="button" id="csvExport">Baixar catálogo atual</button><button type="button" id="csvEmpty">Baixar modelo vazio</button><button type="button" class="primary" id="csvImport">Importar / adicionar</button></div>';
 $('content').prepend(box);box.querySelector('#csvExport').onclick=()=>downloadCatalogCsv(type);box.querySelector('#csvEmpty').onclick=()=>downloadCatalogCsv(type,true);
 box.querySelector('#csvImport').disabled=centerOfflineActive();box.querySelector('#csvImport').onclick=()=>openCatalogCsv(type);
};
const editBeforeCatalogTools=edit;
edit=function(k,r={}){
 editBeforeCatalogTools(k,r);
 if(k!=='estoque'||!isAdmin())return;
 const input=$('editor').elements.codigo;if(!input)return;
 const button=document.createElement('button');button.type='button';button.textContent='Ler código de barras / QR';button.className='catalogWide';input.after(button);
 button.onclick=async()=>{const code=await scanProductCode();if(code!==null&&input.isConnected&&$('dialog').open)input.value=code};
};
