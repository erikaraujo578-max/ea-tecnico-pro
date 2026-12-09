'use strict';
let labelModal=null;
function scanPrintedLabel(){
 if(labelModal)return Promise.resolve(null);
 return new Promise(resolve=>{
 const d=document.createElement('dialog');d.className='codeScanner';labelModal=d;
 d.innerHTML='<header class="catalogScreenHead"><h2>Ler etiqueta de preço</h2><button type="button" id="labelClose">×</button></header><div class="catalogScreenBody"><p>Fotografe uma única etiqueta. Se necessário, arraste sobre a foto para recortar somente o nome, código e preços.</p><label>Fotografar ou escolher imagem<input type="file" id="labelPhoto" accept="image/*" capture="environment"></label><canvas id="labelPreview" hidden aria-label="Recorte da etiqueta"></canvas><button type="button" id="labelReset" hidden>Usar foto inteira</button><button type="button" id="labelRead" class="primary catalogWide" disabled>Ler etiqueta</button><p id="labelStatus" role="status"></p><div id="labelReview" hidden><p>Confira e corrija os dados lidos. Campos em branco não serão preenchidos.</p><label>Nome<input id="labelName" maxlength="160"></label><label>Código interno<input id="labelCode" maxlength="160"></label><label>Preço à vista (R$)<input id="labelCash" inputmode="decimal"></label><label>Preço a prazo (R$)<input id="labelTerm" inputmode="decimal"></label><button type="button" class="primary catalogWide" id="labelApply">Usar dados no cadastro</button></div></div>';
 document.body.append(d);const g=id=>d.querySelector('#'+id),preview=g('labelPreview'),ctx=preview.getContext('2d'),source=document.createElement('canvas'),status=g('labelStatus'),owner=accountInfo.id;
 let rect=null,start=null,busy=false,closed=false,result=null,version=0;
 const cleanup=()=>{closed=true;labelModal=null;source.width=preview.width=1;d.remove();resolve(result)};
 d.onclose=cleanup;g('labelClose').onclick=()=>{if(!busy)d.close()};d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 const paint=()=>{ctx.clearRect(0,0,preview.width,preview.height);ctx.drawImage(source,0,0,preview.width,preview.height);if(rect){ctx.fillStyle='rgba(0,0,0,.45)';ctx.fillRect(0,0,preview.width,rect.y);ctx.fillRect(0,rect.y+rect.h,preview.width,preview.height-rect.y-rect.h);ctx.fillRect(0,rect.y,rect.x,rect.h);ctx.fillRect(rect.x+rect.w,rect.y,preview.width-rect.x-rect.w,rect.h);ctx.strokeStyle='#00b875';ctx.lineWidth=3;ctx.strokeRect(rect.x,rect.y,rect.w,rect.h)}};
 const xy=e=>{const b=preview.getBoundingClientRect();return {x:Math.max(0,Math.min(preview.width,(e.clientX-b.left)*preview.width/b.width)),y:Math.max(0,Math.min(preview.height,(e.clientY-b.top)*preview.height/b.height))}};
 preview.onpointerdown=e=>{if(busy||!source.width)return;e.preventDefault();start=xy(e);preview.setPointerCapture(e.pointerId)};
 preview.onpointermove=e=>{if(!start)return;const end=xy(e);rect={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(start.x-end.x),h:Math.abs(start.y-end.y)};paint()};
 preview.onpointerup=preview.onpointercancel=()=>{start=null;if(rect&&(rect.w<20||rect.h<20))rect=null;paint();g('labelReview').hidden=true};
 g('labelReset').onclick=()=>{rect=null;paint();g('labelReview').hidden=true};
 g('labelPhoto').onchange=async()=>{
  const token=++version,f=g('labelPhoto').files[0];g('labelRead').disabled=true;g('labelReview').hidden=true;
  if(!f)return;if(f.size>20000000){status.textContent='Escolha uma imagem de até 20 MB.';return}
  const url=URL.createObjectURL(f);
  try{const img=new Image();img.src=url;await img.decode();if(closed||token!==version)return;const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));source.width=Math.round(img.naturalWidth*scale);source.height=Math.round(img.naturalHeight*scale);source.getContext('2d').drawImage(img,0,0,source.width,source.height);const v=Math.min(1,850/Math.max(source.width,source.height));preview.width=Math.round(source.width*v);preview.height=Math.round(source.height*v);rect=null;preview.hidden=false;g('labelReset').hidden=false;paint();g('labelRead').disabled=false;status.textContent='Recorte a etiqueta e toque em Ler etiqueta.'}
  catch{status.textContent='Não foi possível abrir esta foto.'}finally{URL.revokeObjectURL(url)}
 };
 g('labelRead').onclick=async()=>{
  if(busy||closed||centerOfflineActive()||accountInfo.id!==owner)return;
  busy=true;g('labelRead').disabled=g('labelPhoto').disabled=g('labelClose').disabled=g('labelReset').disabled=true;g('labelReview').hidden=true;status.textContent='Lendo a etiqueta…';
  try{const r=rect||{x:0,y:0,w:preview.width,h:preview.height},sx=source.width/preview.width,sy=source.height/preview.height,c=document.createElement('canvas');const w=Math.round(r.w*sx),h=Math.round(r.h*sy),scale=Math.min(1,1500/Math.max(w,h));if(w<40||h<40)throw Error('Recorte maior, incluindo toda a etiqueta.');c.width=Math.round(w*scale);c.height=Math.round(h*scale);c.getContext('2d').drawImage(source,r.x*sx,r.y*sy,w,h,0,0,c.width,c.height);
   const jpeg=c.toDataURL('image/jpeg',.88).split(',')[1];c.width=c.height=1;
   const res=await api('catalogo/etiqueta',{jpeg});if(closed||accountInfo.id!==owner)return;
   const f=res.fields||{};g('labelName').value=f.nome||'';g('labelCode').value=f.codigo||'';g('labelCash').value=f.preco||'';g('labelTerm').value=f.precoPrazo||'';g('labelReview').hidden=false;
   status.textContent=Object.values(f).filter(Boolean).length===4?'Confira os quatro campos antes de usar.':'Leitura parcial. Preencha os campos que faltaram ou tente outra foto.';
  }catch(e){status.textContent=e.message}finally{busy=false;g('labelRead').disabled=g('labelPhoto').disabled=g('labelClose').disabled=g('labelReset').disabled=false}
 };
 g('labelApply').onclick=()=>{if(busy)return;const vals={nome:g('labelName').value.trim(),codigo:g('labelCode').value.trim(),preco:g('labelCash').value.trim().replace(',','.'),precoPrazo:g('labelTerm').value.trim().replace(',','.')};if(['preco','precoPrazo'].some(k=>vals[k]&&!/^\d{1,7}(?:\.\d{1,2})?$/.test(vals[k]))){status.textContent='Confira os preços.';return}result=vals;d.close()};
 d.showModal();
 });
}
function installLabelButton(anchor,fields,valid){
 if(!anchor||!isAdmin()||centerOfflineActive())return;
 const b=document.createElement('button');b.type='button';b.className='catalogWide';b.textContent='Fotografar etiqueta e preencher produto';anchor.after(b);
 b.onclick=async()=>{const data=await scanPrintedLabel();if(!data||!anchor.isConnected||!valid())return;for(const k of Object.keys(fields))if(data[k]&&fields[k])fields[k].value=data[k]};
}
const editBeforeLabel=edit;
edit=function(k,r={}){editBeforeLabel(k,r);if(k==='estoque'){const f=$('editor');installLabelButton(f.elements.codigo,{nome:f.elements.nome,codigo:f.elements.codigo,preco:f.elements.preco,precoPrazo:f.elements.precoPrazo},()=>$('dialog').open)}};
