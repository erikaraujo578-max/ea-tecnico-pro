'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {digest,safeEq,read,write}=require('./auth');
const money=v=>Math.round(Number(v||0)*100);
const toMoney=v=>(v/100).toFixed(2);
const invalid=(message,status=400)=>Object.assign(new Error(message),{status});
const teamOf=f=>path.basename(f,'.json');
const validId=s=>typeof s==='string'&&/^pay_[A-Za-z0-9_-]+$/.test(s);
const envs=['sandbox','production'];
function createPayments({auth,base,workspace,dir,save,fetcher=fetch}){
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const cfgFile=t=>path.join(dir,t+'.config.json'),recFile=(t,e)=>path.join(dir,t+'.'+e+'.json');
 const getConfig=t=>read(cfgFile(t),{active:'sandbox'});
 const records=(t,e)=>read(recFile(t,e),{});
 const put=(t,e,r)=>{const all=records(t,e);all[r.orderId]=r;write(recFile(t,e),all)};
 const remove=(t,e,id)=>{const all=records(t,e);delete all[id];write(recFile(t,e),all)};
 const locks=new Set(),configLocks=new Set();
 const lockId=(t,id)=>t+':'+id;
 const asyncRoute=fn=>(req,res)=>Promise.resolve(fn(req,res)).catch(e=>res.status(e.status>=400&&e.status<=599?e.status:500).json({message:e.status?e.message:'Não foi possível concluir a operação.'}));
 const admin=(req,res,next)=>{const a=auth.findSession(req),f=auth.resolve(req);if(!a||!f)return res.status(401).json({message:'Entre com e-mail e senha para utilizar o Asaas.'});req.teamFile=f;req.team=teamOf(f);next()};
 const config=(t,e)=>{const c=getConfig(t)[e];if(!c?.token)throw invalid('Configure a chave da API do Asaas em Minha empresa.',409);return c};
 async function gateway(c,route,method='GET',body){
  const root=c.env==='production'?'https://api.asaas.com/v3':'https://api-sandbox.asaas.com/v3';
  let response;
  try{response=await fetcher(root+route,{method,headers:{'Content-Type':'application/json','User-Agent':'EA-Tecnico-Pro/3.4',access_token:c.token},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'})}catch{throw invalid('Asaas indisponível. Consulte a cobrança antes de tentar novamente.',502)}
  if(!response.ok){const e=invalid(response.status===401||response.status===403?'Chave Asaas inválida ou sem permissão.':response.status===400?'Asaas recusou os dados. Confira CPF/CNPJ, valor e vencimento.':'Não foi possível consultar o Asaas ('+response.status+').',response.status===400?422:502);e.gatewayCode=response.status;throw e}
  try{return await response.json()}catch{throw invalid('Resposta inválida do Asaas.',502)}
 }
 function info(t){const c=getConfig(t),e=c.active||'sandbox',x=c[e];return {environment:e,configured:!!x?.token,webhookToken:x?.webhookToken||null,webhookPath:x?'/prumo/api/asaas/webhook/'+t+'/'+e:null,environments:envs.map(v=>({name:v,configured:!!c[v]?.token}))}}
 function protectDelete(f,order){
  const t=teamOf(f);
  if(locks.has(lockId(t,order.id)))return 'Aguarde o processamento da cobrança.';
  if(money(order.recebido)>0)return 'Esta OS possui recebimentos. Preserve o histórico financeiro.';
  for(const e of envs){const r=records(t,e)[order.id];if(r&&(r.status!=='CANCELLED'||r.applied||!r.cancelConfirmedAt))return 'Esta OS possui uma cobrança vinculada. Cancele a cobrança pendente antes de apagar a OS.'}
  return null;
 }
 function protectOrder(f,prior,row){
  if(!prior)return null;
  const t=teamOf(f);
  if(locks.has(lockId(t,prior.id)))return 'Cobrança em processamento. Aguarde e atualize.';
  const r=records(t,'production')[prior.id];
  if(!r)return null;
  for(const k of ['cliente','clienteId','valor','recebido','situacao','pagamento'])if((['valor','recebido'].includes(k)?money(prior[k])!==money(row[k]):String(prior[k]||'')!==String(row[k]||'')))return 'Esta OS tem uma cobrança Asaas. Valores, cliente e status financeiro são controlados pelo gateway.';
  return null;
 }
 function publicRecord(r){return {id:r.id||null,orderId:r.orderId,environment:r.environment,status:r.status,amount:r.amount/100,method:r.method,dueDate:r.dueDate,invoiceUrl:r.invoiceUrl||'',bankSlipUrl:r.bankSlipUrl||'',uncertain:!r.id,applied:!!r.applied,archived:!!r.archivedAt,count:r.count||1,installment:r.installment||null,received:(r.received||0)/100,parts:(r.parts||[]).map(x=>({...x,amount:x.amount/100})),notificationChannels:r.notificationChannels||[],criadoPor:r.criadoPor||null}}
 function validUrl(v){try{const u=new URL(v);return u.protocol==='https:'&&(u.hostname==='asaas.com'||u.hostname.endsWith('.asaas.com'))?u.href:''}catch{return ''}}
 function match(p,r){return p&&validId(p.id)&&(!r.id||p.id===r.id)&&p.customer===r.customer&&p.externalReference===r.reference&&money(p.value)===r.amount&&p.billingType===r.method}
 function apply(t,r,p){
  if(!match(p,r))throw invalid('A cobrança não corresponde aos dados originais da OS. Verificação necessária.',409);
  r.id=p.id;r.status=p.deleted===true?'CANCELLED':String(p.status||'PENDING');if(r.status!=='CANCELLED')delete r.archivedAt;r.invoiceUrl=r.status==='CANCELLED'?'':validUrl(p.invoiceUrl);r.bankSlipUrl=r.status==='CANCELLED'?'':validUrl(p.bankSlipUrl);r.updatedAt=new Date().toISOString();
  if(r.environment==='production'){
   const f=path.join(base,t+'.json'),all=read(f,[]),o=all.find(x=>x.id===r.orderId);
   if(!o)throw invalid('Ordem de serviço não localizada.',409);
   const received=r.status==='RECEIVED',refund=r.status==='REFUNDED'||r.status==='REFUND_REQUESTED'||r.status==='REFUND_IN_PROGRESS'||r.status==='CHARGEBACK_REQUESTED'||r.status==='CHARGEBACK_DISPUTE'||r.status==='AWAITING_CHARGEBACK_REVERSAL';
   const next=received?toMoney(r.baseline+r.amount):refund?toMoney(r.baseline):r.applied?String(o.recebido||''):toMoney(r.baseline);
   const status=received?'Concluído':refund||r.status==='CANCELLED'?'Aguardando pagamento':r.applied?o.situacao:'Aguardando pagamento';
   if((received&&o.excluidoEm)||o.recebido!==next||o.situacao!==status||o.pagamento!==({PIX:'Pix',BOLETO:'Boleto',CREDIT_CARD:'Cartão'})[r.method]){
    if(received)delete o.excluidoEm;o.recebido=next;o.situacao=status;if(received&&r.criadoPor)o.finalizadoPor=r.criadoPor;o.pagamento=({PIX:'Pix',BOLETO:'Boleto',CREDIT_CARD:'Cartão'})[r.method];o.rev++;o.atualizado=new Date().toISOString();o.historico=[...(o.historico||[]),{quando:o.atualizado,situacao:o.situacao,nota:'Asaas: '+r.status,autor:{nome:'Asaas',role:'system'},tecnico:r.criadoPor||null}].slice(-100);save(f,all)
   }
   if(received)r.applied=true;if(refund)r.applied=false;
  }
  put(t,r.environment,r);return r;
 }
 const groupID=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(v);
 function groupMatch(p,r){return p&&validId(p.id)&&groupID(p.installment)&&p.customer===r.customer&&p.billingType==='BOLETO'&&p.externalReference===r.reference}
 async function reconcileGroup(t,r,c,seed){
  if(!r.installment){
   const ps=seed?[seed]:(await gateway(c,'/payments?externalReference='+encodeURIComponent(r.reference)+'&limit=100')).data||[];
   if(!ps.length)return r;
   if(ps.some(p=>!groupMatch(p,r))||new Set(ps.map(p=>p.installment)).size!==1)throw invalid('Parcelamento divergente ou duplicado.',409);
   r.installment=ps[0].installment;r.id=ps[0].id;put(t,r.environment,r)
  }
  const result=await gateway(c,'/installments/'+encodeURIComponent(r.installment)+'/payments?limit=100');
  if(!Array.isArray(result.data)||result.hasMore)throw invalid('As parcelas ainda não estão integralmente disponíveis. Consulte novamente.',409);
  const ps=[...result.data];
  for(const old of r.parts||[]){if(ps.some(p=>p.id===old.id))continue;if(old.status==='CANCELLED'&&old.cancelConfirmedAt){ps.push({id:old.id,installment:r.installment,customer:r.customer,billingType:'BOLETO',externalReference:r.reference,installmentNumber:old.number,value:old.amount/100,dueDate:old.dueDate,deleted:true});continue}
   try{ps.push(await gateway(c,'/payments/'+encodeURIComponent(old.id)))}catch(e){throw invalid('Parcela ausente na consulta. Concilie no Asaas antes de alterar o saldo.',409)}
  }
  if(ps.length!==r.count)throw invalid('As parcelas ainda não estão integralmente disponíveis. Consulte novamente.',409);
  const seen=new Set(),numbers=new Set(),parts=[];
  for(const p of ps){
   const amount=money(p.originalValue??p.value);
   if(!validId(p.id)||p.installment!==r.installment||p.customer!==r.customer||p.billingType!=='BOLETO'||(p.externalReference&&p.externalReference!==r.reference)||seen.has(p.id)||!Number.isInteger(p.installmentNumber)||p.installmentNumber<1||p.installmentNumber>r.count||numbers.has(p.installmentNumber)||!Number.isSafeInteger(amount)||amount<=0||!/^\d{4}-\d{2}-\d{2}$/.test(p.dueDate||''))throw invalid('Dados das parcelas divergentes.',409);
   seen.add(p.id);numbers.add(p.installmentNumber);
   parts.push({id:p.id,number:p.installmentNumber,amount,dueDate:p.dueDate,status:p.deleted?'CANCELLED':String(p.status||'PENDING'),bankSlipUrl:p.deleted?'':validUrl(p.bankSlipUrl),invoiceUrl:p.deleted?'':validUrl(p.invoiceUrl),...(r.parts?.find(x=>x.id===p.id)?.cancelConfirmedAt&&p.deleted?{cancelConfirmedAt:r.parts.find(x=>x.id===p.id).cancelConfirmedAt}:{})})
  }
  parts.sort((a,b)=>a.number-b.number);
  if(parts.reduce((a,p)=>a+p.amount,0)!==r.amount||parts[0].dueDate!==r.dueDate||r.parts&&r.parts.some(p=>!parts.some(q=>q.id===p.id&&q.amount===p.amount&&q.number===p.number)))throw invalid('Parcelas divergentes do valor original da OS.',409);
  r.parts=parts;r.received=parts.filter(p=>p.status==='RECEIVED').reduce((a,p)=>a+p.amount,0);r.applied=r.received===r.amount;
  r.status=r.applied?'RECEIVED':parts.every(p=>p.status==='CANCELLED')?'CANCELLED':parts.some(p=>p.status==='OVERDUE')?'OVERDUE':r.received?'PARTIAL':'PENDING';r.updatedAt=new Date().toISOString();if(r.status==='CANCELLED'&&parts.every(p=>p.cancelConfirmedAt))r.cancelConfirmedAt=r.updatedAt;
  if(r.environment==='production'){
   const f=path.join(base,t+'.json'),all=read(f,[]),o=all.find(x=>x.id===r.orderId);
   if(!o||money(o.valor)!==r.baseline+r.amount)throw invalid('OS diverge do parcelamento.',409);
   const received=toMoney(r.baseline+r.received),status=r.applied?'Concluído':'Aguardando pagamento';
   if(o.recebido!==received||o.situacao!==status||o.pagamento!=='A prazo'){
    o.recebido=received;o.situacao=status;o.pagamento='A prazo';o.rev++;o.atualizado=r.updatedAt;if(r.applied&&r.criadoPor)o.finalizadoPor=r.criadoPor;
    o.historico=[...(o.historico||[]),{quando:r.updatedAt,situacao:status,nota:'Asaas: '+parts.filter(p=>p.status==='RECEIVED').length+'/'+r.count+' parcelas recebidas',autor:{nome:'Asaas',role:'system'}}].slice(-100);save(f,all)
   }
  }
  put(t,r.environment,r);return r
 }
 async function reconcile(t,r,c){
  if(r.count>1)return reconcileGroup(t,r,c);
  if(r.id){try{return apply(t,r,await gateway(c,'/payments/'+encodeURIComponent(r.id)))}catch(e){if(r.status==='CANCELLED'&&r.cancelConfirmedAt&&e.gatewayCode===404)return r;throw e}}
  const result=await gateway(c,'/payments?externalReference='+encodeURIComponent(r.reference)+'&limit=10');
  const matches=(result.data||[]).filter(p=>match(p,r));
  if(matches.length>1)throw invalid('Mais de uma cobrança encontrada. Verifique no Asaas.',409);
  if(matches.length===1)return apply(t,r,matches[0]);
  if((result.data||[]).length)throw invalid('Cobrança divergente encontrada. Verifique no Asaas.',409);
  return r;
 }
 async function details(t,r,c){
  const out=publicRecord(r);
  if(r.id&&r.method==='PIX'&&['PENDING','OVERDUE'].includes(r.status)){
   try{const qr=await gateway(c,'/payments/'+encodeURIComponent(r.id)+'/pixQrCode');if(typeof qr.encodedImage==='string'&&qr.encodedImage.length<800000&&/^[A-Za-z0-9+/=\r\n]+$/.test(qr.encodedImage)&&typeof qr.payload==='string'&&qr.payload.length<3000){out.qr=qr.encodedImage;out.payload=qr.payload;out.expirationDate=qr.expirationDate}}catch{out.qrError='QR Code não disponível. Atualize ou abra a cobrança.'}
  }
  if(!(r.count>1)&&r.id&&r.method==='BOLETO'&&['PENDING','OVERDUE'].includes(r.status)){
   try{const b=await gateway(c,'/payments/'+encodeURIComponent(r.id)+'/identificationField');if(typeof b.identificationField==='string'&&/^[0-9. -]{40,80}$/.test(b.identificationField))out.identificationField=b.identificationField}catch{out.boletoError='Linha digitável ainda indisponível. Consulte novamente.'}
  }
  return out;
 }
 async function withLock(t,id,fn){const k=lockId(t,id);if(configLocks.has(t)||locks.has(k))throw invalid('Cobrança em processamento. Tente novamente.',409);locks.add(k);try{return await fn()}finally{locks.delete(k)}}
 function orderOf(t,id){const o=read(path.join(base,t+'.json'),[]).find(x=>x.id===id);if(!o||o.excluidoEm)throw invalid('Pedido não encontrado.',404);return o}
 function documentOK(s){if(!/^(?:\d{11}|\d{14})$/.test(s)||/^(\d)\1+$/.test(s))return false;const a=[...s].map(Number);if(a.length===11){const check=n=>{let sum=0;for(let i=0;i<n;i++)sum+=a[i]*(n+1-i);const x=(sum*10)%11;return x===10?0:x};return check(9)===a[9]&&check(10)===a[10]}const check=n=>{let sum=0,w=2;for(let i=n-1;i>=0;i--){sum+=a[i]*w;if(++w===10)w=2}const x=sum%11;return x<2?0:11-x};return check(12)===a[12]&&check(13)===a[13]}
 function contactData(client){
  const email=String(client.contato||'').trim();let tel=String(client.telefone||(!email.includes('@')?email:'')).replace(/\D/g,'');if((tel.length===12||tel.length===13)&&tel.startsWith('55'))tel=tel.slice(2);
  return {...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?{email}:{}),...([10,11].includes(tel.length)?{mobilePhone:tel}:{})}
 }
 async function enableNotices(c,customer,contacts){
  const route='/customers/'+encodeURIComponent(customer);
  if(!contacts.email&&!contacts.mobilePhone)throw invalid('Cadastre celular com DDD ou e-mail do cliente para enviar cobranças.');
  const result=await gateway(c,route+'/notifications'),all=result.data;
  if(!Array.isArray(all)||result.hasMore)throw invalid('Não foi possível consultar todos os avisos do cliente no Asaas.',502);
  const targets=all.filter(n=>!n.deleted&&typeof n.id==='string'&&['PAYMENT_CREATED','PAYMENT_DUEDATE_WARNING','PAYMENT_OVERDUE','SEND_LINHA_DIGITAVEL'].includes(n.event));
  if(!targets.some(n=>n.event==='PAYMENT_CREATED')||!targets.some(n=>n.event==='PAYMENT_DUEDATE_WARNING'&&Number(n.scheduleOffset)===0))throw invalid('Asaas não disponibilizou os avisos de criação e vencimento.',502);
  const notifications=targets.map(n=>({id:n.id,enabled:true,...(contacts.email?{emailEnabledForCustomer:true}:{}),...(contacts.mobilePhone?{smsEnabledForCustomer:true,whatsappEnabledForCustomer:true,...(n.event==='PAYMENT_OVERDUE'?{phoneCallEnabledForCustomer:true}:{})}:{})}));
  await gateway(c,route,'PUT',{...contacts,notificationDisabled:false});
  await gateway(c,'/notifications/batch','PUT',{customer,notifications});
  const checked=await gateway(c,route+'/notifications');
  if(!notifications.every(n=>(checked.data||[]).some(x=>x.id===n.id&&Object.entries(n).every(([k,v])=>x[k]===v))))throw invalid('Asaas não confirmou todos os canais. Confira as notificações no cadastro do cliente.',502);
  return [...(contacts.email?['email']:[]),...(contacts.mobilePhone?['sms','whatsapp',...(targets.some(n=>n.event==='PAYMENT_OVERDUE')?['voice']:[])]:[])];
 }
 async function getCustomer(c,t,client){
  const doc=String(client.documento||'').replace(/\D/g,'');if(!documentOK(doc))throw invalid('Cadastre um CPF ou CNPJ válido na ficha do cliente antes de cobrar.');
  const contacts=contactData(client);
  if(!contacts.email&&!contacts.mobilePhone)throw invalid('Cadastre celular com DDD ou e-mail do cliente para enviar cobranças.');
  const reference='ea-'+t.slice(0,16)+'-c-'+client.id;
  const found=await gateway(c,'/customers?externalReference='+encodeURIComponent(reference)+'&limit=10');
  const existing=(found.data||[]).filter(x=>x.externalReference===reference&&String(x.cpfCnpj||'').replace(/\D/g,'')===doc);
  if(existing.length!==1&&(found.data||[]).length)throw invalid('Cadastro Asaas divergente ou duplicado. Confira no gateway.',409);
  let customer=existing[0]?.id;
  if(!customer){const data={name:client.nome,cpfCnpj:doc,externalReference:reference,notificationDisabled:false,...contacts};if(client.endereco)data.address=String(client.endereco).slice(0,150);customer=(await gateway(c,'/customers','POST',data)).id}
  if(typeof customer!=='string'||!/^cus_[A-Za-z0-9_-]+$/.test(customer))throw invalid('Asaas não retornou um cliente válido.',502);
  const notificationChannels=await enableNotices(c,customer,contacts);
  return {customer,notificationChannels};
 }
 function mount(app){
  app.get('/prumo/api/asaas/config',admin,(req,res)=>{const c=info(req.team);if(auth.role(auth.findSession(req))!=='admin'){delete c.webhookToken;delete c.webhookPath}res.json(c)});
  app.post('/prumo/api/asaas/config',admin,auth.requireAdmin,asyncRoute(async(req,res)=>{
   const e=req.body?.environment,token=String(req.body?.token||'').trim();if(!envs.includes(e))throw invalid('Ambiente inválido.');
   if(configLocks.has(req.team)||[...locks].some(k=>k.startsWith(req.team+':')))throw invalid('Aguarde o processamento da cobrança ou configuração atual.',409);
   configLocks.add(req.team);try{
   const old=getConfig(req.team),prior=old[e];
   if(token){if(token.length<20||token.length>512||/\s/.test(token))throw invalid('Chave Asaas inválida.');
    if(prior?.token&&prior.token!==token&&Object.keys(records(req.team,e)).length)throw invalid('Existem cobranças neste ambiente. A troca de chave exige conciliação administrativa.',409);
    const c={env:e,token,webhookToken:prior?.webhookToken||crypto.randomBytes(32).toString('hex')};
    await gateway(c,'/customers?limit=1');old[e]=c;
   }else if(!prior?.token)throw invalid('Informe a chave de API do Asaas.');
   old.active=e;write(cfgFile(req.team),old);res.json(info(req.team))
   }finally{configLocks.delete(req.team)}
  }));
  app.post('/prumo/api/asaas/cobrar',admin,asyncRoute(async(req,res)=>{
   const t=req.team,id=req.body?.orderId,method=req.body?.method,due=req.body?.dueDate,e=req.body?.environment,count=req.body?.installmentCount??1;
   if(!Number.isInteger(count)||count<1||count>24||(count>1&&method!=='BOLETO')||!Number.isInteger(id)||id<1||!['PIX','BOLETO','CREDIT_CARD'].includes(method)||!envs.includes(e)||!(/^\d{4}-\d{2}-\d{2}$/.test(due||'')))throw invalid('Dados da cobrança inválidos.');
   const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});if(due<today)throw invalid('Vencimento não pode ser anterior a hoje.');
   const result=await withLock(t,id,async()=>{
    const c=config(t,e),old=records(t,e)[id];if(old)return details(t,await reconcile(t,old,c),c);
    const o=orderOf(t,id);if(o.rev!==req.body.rev)throw invalid('A OS foi alterada. Reabra antes de cobrar.',409);
    if(['Cancelado','Cancelada'].includes(o.situacao))throw invalid('Não é possível cobrar uma OS cancelada.');
    const baseline=money(o.recebido),amount=money(o.valor)-baseline;if(!Number.isSafeInteger(amount)||amount<=0||baseline<0)throw invalid('Informe um valor pendente positivo na OS.');
    const w=read(path.join(workspace,t+'.json'),{clientes:[]}),client=(w.clientes||[]).find(x=>x.id===o.clienteId);if(!client)throw invalid('Selecione um cliente cadastrado com CPF/CNPJ antes de cobrar.');
    if(count>1&&amount<count*100)throw invalid('Cada parcela deve ter pelo menos R$ 1,00; o Asaas pode exigir valor maior.');
    const {customer,notificationChannels}=await getCustomer(c,t,client),reference='ea-'+t.slice(0,24)+'-os-'+id+'-'+e;
    let r={orderId:id,environment:e,status:'CREATING',method,count,dueDate:due,amount,baseline,reference,customer,notificationChannels,criadoPor:auth.actor(auth.findSession(req)),createdAt:new Date().toISOString()};
    // Persist before external creation. Ambiguous network errors are reconciled, never blindly retried.
    put(t,e,r);
    let createdResponse=false;try{const p=await gateway(c,'/payments','POST',{customer,billingType:method,...(count>1?{installmentCount:count,totalValue:amount/100}:{value:amount/100}),dueDate:due,description:'EA Técnico Pro - OS '+id,externalReference:reference});createdResponse=true;r=count>1?await reconcileGroup(t,r,c,p):apply(t,r,p)}catch(err){if(err.gatewayCode===400&&!createdResponse){remove(t,e,id);throw err}throw invalid('Criação não confirmada. Não gere outra cobrança; use Consultar cobrança para conciliar.',502)}
    return details(t,r,c)
   });res.json(result)
  }));
  app.post('/prumo/api/asaas/consultar',admin,asyncRoute(async(req,res)=>{
   const t=req.team,id=req.body?.orderId,e=req.body?.environment;if(!Number.isInteger(id)||!envs.includes(e))throw invalid('Consulta inválida.');
   const r=records(t,e)[id];if(!r)return res.json({exists:false});
   const result=await withLock(t,id,async()=>details(t,await reconcile(t,records(t,e)[id],config(t,e)),config(t,e)));res.json({exists:true,...result})
  }));
  app.post('/prumo/api/asaas/cancelar',admin,asyncRoute(async(req,res)=>{
   const t=req.team,id=req.body?.orderId,e=req.body?.environment;
   if(!Number.isInteger(id)||!envs.includes(e)||req.body?.confirm!==true)throw invalid('Confirme o cancelamento da cobrança.');
   const result=await withLock(t,id,async()=>{
    const c=config(t,e),r=records(t,e)[id];if(!r||!r.id)throw invalid('Cobrança não localizada.',404);
    if(req.body.paymentId!==r.id)throw invalid('A cobrança mudou. Consulte novamente.',409);
    const current=await reconcile(t,r,c);
    if(current.count>1)throw invalid('Para cancelar parcelas, utilize o painel Asaas. Consulte depois para conciliar.',409);
    if(current.status==='CANCELLED')return publicRecord(current);
    if(!['PENDING','OVERDUE'].includes(current.status)||current.applied||!['PIX','BOLETO'].includes(current.method))throw invalid('Somente Pix ou boleto pendente ou vencido pode ser cancelado. Pagamentos recebidos exigem tratamento de estorno.',409);
    const answer=await gateway(c,'/payments/'+encodeURIComponent(current.id),'DELETE');
    if(answer?.deleted!==true||answer.id!==current.id)throw invalid('Cancelamento não confirmado pelo Asaas. Consulte antes de tentar novamente.',502);
    current.status='CANCELLED';current.invoiceUrl='';current.bankSlipUrl='';current.cancelConfirmedAt=new Date().toISOString();current.updatedAt=current.cancelConfirmedAt;
    put(t,e,current);
    if(e==='production'){
     const f=path.join(base,t+'.json'),all=read(f,[]),o=all.find(x=>x.id===id);
     if(o){o.situacao='Aguardando pagamento';o.rev++;o.atualizado=current.updatedAt;o.historico=[...(o.historico||[]),{quando:o.atualizado,situacao:o.situacao,nota:'Cobrança Asaas cancelada; saldo da OS permanece em aberto.'}].slice(-100);save(f,all)}
    }
    return publicRecord(current)
   });res.json(result)
  }));
  app.post('/prumo/api/asaas/cancelar-parcela',admin,asyncRoute(async(req,res)=>{
   const t=req.team,id=req.body?.orderId,e=req.body?.environment,paymentId=req.body?.paymentId;
   if(!Number.isInteger(id)||!envs.includes(e)||!validId(paymentId)||req.body?.confirm!==true)throw invalid('Confirme o cancelamento da parcela.');
   const out=await withLock(t,id,async()=>{
    const c=config(t,e),r=records(t,e)[id];if(!r||r.count<2)throw invalid('Parcelamento não encontrado.',404);
    const current=await reconcileGroup(t,r,c),part=current.parts?.find(x=>x.id===paymentId);
    if(!part||!['PENDING','OVERDUE'].includes(part.status))throw invalid('Somente parcelas pendentes ou vencidas podem ser canceladas.',409);
    const answer=await gateway(c,'/payments/'+encodeURIComponent(paymentId),'DELETE');
    if(answer?.deleted!==true||answer.id!==paymentId)throw invalid('Cancelamento não confirmado. Consulte novamente.',502);
    part.status='CANCELLED';part.cancelConfirmedAt=new Date().toISOString();part.bankSlipUrl='';part.invoiceUrl='';
    put(t,e,current);
    return publicRecord(await reconcileGroup(t,current,c))
   });res.json(out)
  }));
  app.post('/prumo/api/asaas/arquivar',admin,auth.requireAdmin,asyncRoute(async(req,res)=>{
   const t=req.team,id=req.body?.orderId,e=req.body?.environment;
   if(!Number.isInteger(id)||!envs.includes(e)||req.body?.confirm!==true)throw invalid('Confirme a remoção da lista.');
   const result=await withLock(t,id,async()=>{
    const r=records(t,e)[id];if(!r||!r.id)throw invalid('Cobrança não localizada.',404);
    if(req.body.paymentId!==r.id)throw invalid('A cobrança mudou. Consulte novamente.',409);
    const current=await reconcile(t,r,config(t,e));
    if(current.status!=='CANCELLED'||current.applied)throw invalid('Cancele a cobrança no Asaas antes de removê-la da lista.',409);
    current.archivedAt=new Date().toISOString();put(t,e,current);return publicRecord(current)
   });res.json(result)
  }));
  app.get('/prumo/api/asaas/carne/:env/:id',admin,asyncRoute(async(req,res)=>{
   const t=req.team,e=req.params.env,id=Number(req.params.id);if(!envs.includes(e)||!Number.isInteger(id)||id<1)throw invalid('Carnê inválido.');
   const r=records(t,e)[id];if(!r||r.count<2||!groupID(r.installment))throw invalid('Carnê ainda indisponível.',404);
   const c=config(t,e),root=c.env==='production'?'https://api.asaas.com/v3':'https://api-sandbox.asaas.com/v3';
   const remote=await fetcher(root+'/installments/'+encodeURIComponent(r.installment)+'/paymentBook',{headers:{Accept:'application/pdf',access_token:c.token,'User-Agent':'EA-Tecnico-Pro/3.4'},signal:AbortSignal.timeout(60000),redirect:'error'});
   if(!remote.ok||!remote.body)throw invalid('Asaas não disponibilizou o carnê. Confira a permissão INSTALLMENT:READ.',502);
   const rd=remote.body.getReader(),chunks=[];let n=0;
   for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>20*1024*1024){await rd.cancel();throw invalid('Carnê acima do limite.',413)}chunks.push(Buffer.from(value))}
   const pdf=Buffer.concat(chunks);if(pdf.subarray(0,5).toString()!=='%PDF-')throw invalid('Resposta do carnê não é PDF.',502);
   res.set('Cache-Control','no-store').set('Content-Disposition','attachment; filename="carne-os-'+id+'.pdf"').type('application/pdf').send(pdf)
  }));
  app.get('/prumo/api/asaas/cobrancas',admin,(req,res)=>{const t=req.team;res.json(envs.flatMap(e=>Object.values(records(t,e)).map(publicRecord)))});
  app.post('/prumo/api/asaas/webhook/:team/:env',asyncRoute(async(req,res)=>{
   const t=req.params.team,e=req.params.env;if(!/^[a-f0-9]{64}$/.test(t)||!envs.includes(e))return res.sendStatus(404);
   const c=getConfig(t)[e];if(!c?.webhookToken||typeof req.headers['asaas-access-token']!=='string'||!safeEq(req.headers['asaas-access-token'],c.webhookToken))return res.sendStatus(401);
   const p=req.body?.payment;if(!validId(p?.id))return res.json({ok:true});
   const r=Object.values(records(t,e)).find(r=>r.id===p.id||r.parts?.some(q=>q.id===p.id)||(r.installment&&r.installment===p.installment)||(!r.id&&r.reference===p.externalReference));if(!r)return res.json({ok:true});
   await withLock(t,r.orderId,async()=>{const fresh=records(t,e)[r.orderId];if(fresh.count>1){await reconcileGroup(t,fresh,c);return}const remote=await gateway(c,'/payments/'+encodeURIComponent(p.id));apply(t,fresh,remote)});res.json({ok:true})
  }));
 }
 return {mount,protectOrder,protectDelete,documentOK,match};
}
module.exports={createPayments};
