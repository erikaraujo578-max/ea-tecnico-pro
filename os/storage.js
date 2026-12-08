'use strict';
let storageRequest=0;
function storageSize(n){return n>=1e9?(n/1e9).toLocaleString('pt-BR',{maximumFractionDigits:2})+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':Math.round(n/1000)+' KB'}
async function storageRefresh(){
 const serial=++storageRequest,area=$('storageArea'),alert=$('storageAlert');
 if(centerOfflineActive()){if(area)area.textContent='Conecte-se para consultar o armazenamento.';return}
 try{const s=await api('storage');if(serial!==storageRequest)return;
 if(alert){alert.hidden=!s.warning;alert.textContent=s.full?'Limite de armazenamento atingido.':'Atenção: mais de 80% do armazenamento utilizado.'}
 if(!$('storageArea'))return;
 const percent=Math.min(100,s.usedBytes/s.limitBytes*100);
 $('storageArea').innerHTML='<div class="storageMeter"><b>'+storageSize(s.usedBytes)+' de '+storageSize(s.limitBytes)+'</b><progress max="100" value="'+percent+'"></progress><small>'+s.photoCount+' fotos · '+storageSize(s.photoBytes)+' | Registros: '+storageSize(s.recordBytes)+'</small><small>Disco livre informado pelo servidor: '+storageSize(s.diskAvailableBytes)+'</small></div>'+(isAdmin()?'<form id="storageForm" class="clientform"><label>Limite de armazenamento (GB)<input name="limitGB" type="number" min="0.001" max="10000" step="0.001" value="'+s.limitBytes/1e9+'" required></label><label class="storageToggle"><input type="checkbox" name="autoDelete" '+(s.autoDelete?'checked':'')+'> Apagar fotos antigas automaticamente</label><p class="hint">Exclusão definitiva apenas de fotos antigas quando faltar espaço para novo envio. OS e financeiro preservados.</p><button type="submit" class="primary">Salvar configuração</button></form>':'');
 if($('storageForm'))$('storageForm').onsubmit=async e=>{e.preventDefault();const f=e.target,autoDelete=f.elements.autoDelete.checked;if(autoDelete&&!await eaConfirm('Ativar exclusão definitiva das fotos antigas quando faltar espaço? Faça backup.'))return;try{await api('storage',{limitGB:Number(f.elements.limitGB.value),autoDelete,confirm:autoDelete});await storageRefresh();await eaNotice('Configuração salva.')}catch(err){await eaNotice(err.message)}};
 }catch(e){if(area&&serial===storageRequest)area.textContent=e.message}
}
const renderBeforeStorage=render;
render=function(){renderBeforeStorage();if(page===6&&isAdmin())$('content').insertAdjacentHTML('beforeend',panel('Armazenamento da empresa','<div id="storageArea">Consultando espaço...</div>'));if([0,6].includes(page))storageRefresh()};
const editBeforeCamera=edit;
edit=function(k,r={}){editBeforeCamera(k,r);if(k!=='os'||!r.id||r.id<0||!$('photoInput'))return;const label=document.createElement('label');label.className='photolabel';label.textContent='Tirar foto agora';const input=document.createElement('input');input.type='file';input.accept='image/*';input.setAttribute('capture','environment');input.onchange=()=>uploadPhoto(input.files[0],r.id).finally(()=>{input.value=''});label.append(input);$('photoInput').closest('label').after(label)};
