<?php
declare(strict_types=1);
function gateway($c,string $p,string $method='GET',?array $b=null,bool $pdf=false){
 if(!extension_loaded('curl'))err('Ative a extensão PHP cURL.',503);
 $url=($c['env']==='production'?'https://api.asaas.com/v3':'https://api-sandbox.asaas.com/v3').$p;
 $h=curl_init($url);curl_setopt_array($h,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_CUSTOMREQUEST=>$method,CURLOPT_HTTPHEADER=>['Content-Type: application/json','User-Agent: EATECH-OS-PHP/1.0','access_token: '.$c['token']],CURLOPT_TIMEOUT=>20,CURLOPT_CONNECTTIMEOUT=>8,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2]);
 if($b!==null)curl_setopt($h,CURLOPT_POSTFIELDS,json_encode($b,JSON_THROW_ON_ERROR));
 $r=curl_exec($h);$status=(int)curl_getinfo($h,CURLINFO_RESPONSE_CODE);curl_close($h);
 if($r===false||$status<200||$status>=300)err('Asaas não confirmou a operação (HTTP '.$status.'). Consulte antes de tentar novamente.',$status===400?422:502);
 if($pdf){if(strlen($r)>20*1024*1024||!str_starts_with($r,'%PDF-'))err('Carnê indisponível.',502);return $r;}
 return json_decode($r,true,512,JSON_THROW_ON_ERROR);
}
function pcfg($s,$e){if(!in_array($e,['sandbox','production'],true)||empty($s['config'][$e]['token']))err('Configure o Asaas em Administração.',409);return $s['config'][$e];}
function configView($s,$u){$e=$s['config']['active']??'sandbox';$c=$s['config'][$e]??[];return ['environment'=>$e,'configured'=>!empty($c['token']),'environments'=>array_map(fn($v)=>['name'=>$v,'configured'=>!empty($s['config'][$v]['token'])],['sandbox','production']),'webhookToken'=>$u['role']==='admin'?($c['webhookToken']??null):null,'webhookPath'=>$u['role']==='admin'&&isset($c['token'])?appBase().'/prumo/api/asaas/webhook/'.$u['team'].'/'.$e:null];}
function pview($p){$o=$p;unset($o['customer'],$o['reference'],$o['baseline']);$o['amount']=$p['amount']/100;$o['received']=($p['received']??0)/100;$o['parts']=array_map(function($x){$x['amount']/=100;return $x;},$p['parts']??[]);$o['uncertain']=empty($p['id']);$o['archived']=!empty($p['archivedAt']);return $o;}
function safePayUrl($v):string{$a=parse_url((string)$v);$h=$a['host']??'';return ($a['scheme']??'')==='https'&&($h==='asaas.com'||str_ends_with($h,'.asaas.com'))?(string)$v:'';}
function customer($c,$t,$client,$method){
 $doc=preg_replace('/\D/','',$client['documento']??'');if(!in_array(strlen($doc),[11,14]))err('Cadastre CPF/CNPJ válido.');
 $ref=strlen($t)===64?'ea-'.substr($t,0,16).'-c-'.$client['id']:'eatech-'.$t.'-'.$client['id'];$contact=[];$email=$client['contato']??'';$phone=preg_replace('/\D/','',$client['telefone']??'');
 if(filter_var($email,FILTER_VALIDATE_EMAIL))$contact['email']=$email;
 if(in_array(strlen($phone),[12,13])&&str_starts_with($phone,'55'))$phone=substr($phone,2);
 if(in_array(strlen($phone),[10,11]))$contact['mobilePhone']=$phone;
 if($method==='BOLETO'&&!$contact)err('Cadastre celular com DDD ou e-mail antes de cobrar.');
 $a=gateway($c,'/customers?externalReference='.rawurlencode($ref).'&limit=10');$list=$a['data']??[];
 if(count($list)>1)err('Cadastro Asaas duplicado.',409);
 if($list){$p=$list[0];if(($p['externalReference']??'')!==$ref||preg_replace('/\D/','',$p['cpfCnpj']??'')!==$doc)err('Cadastro Asaas divergente.',409);}
 else $p=gateway($c,'/customers','POST',array_merge(['name'=>$client['nome'],'cpfCnpj'=>$doc,'externalReference'=>$ref,'notificationDisabled'=>$method!=='BOLETO'],$contact));
 $id=$p['id']??'';if(!preg_match('/^cus_[a-zA-Z0-9_-]+$/D',$id))err('Cliente Asaas inválido.',502);$channels=[];
 if($method==='BOLETO'){
  $route='/customers/'.rawurlencode($id);gateway($c,$route,'PUT',array_merge($contact,['notificationDisabled'=>false]));
  $a=gateway($c,$route.'/notifications');if(!empty($a['hasMore']))err('Lista de avisos incompleta.',502);$expected=[];$created=false;$due=false;
  foreach($a['data']??[] as $n){$event=$n['event']??'';if(!in_array($event,['PAYMENT_CREATED','PAYMENT_DUEDATE_WARNING','PAYMENT_OVERDUE','SEND_LINHA_DIGITAVEL'],true)||!empty($n['deleted']))continue;
   $v=['enabled'=>true];if(isset($contact['email']))$v['emailEnabledForCustomer']=true;
   if(isset($contact['mobilePhone'])){$v['smsEnabledForCustomer']=true;if($event!=='SEND_LINHA_DIGITAVEL')$v['whatsappEnabledForCustomer']=true;if($event==='PAYMENT_OVERDUE')$v['phoneCallEnabledForCustomer']=true;}
   gateway($c,'/notifications/'.rawurlencode($n['id']),'PUT',$v);$expected[$n['id']]=$v;$created=$created||$event==='PAYMENT_CREATED';$due=$due||($event==='PAYMENT_DUEDATE_WARNING'&&(int)($n['scheduleOffset']??-1)===0);
  }
  if(!$created||!$due)err('Avisos necessários indisponíveis.',502);
  $check=gateway($c,$route.'/notifications');foreach($check['data']??[] as $n)if(isset($expected[$n['id']])){foreach($expected[$n['id']] as $k=>$v)if(($n[$k]??null)!==$v)err('Canal de aviso não confirmado.',502);unset($expected[$n['id']]);}
  if($expected||gateway($c,$route)['notificationDisabled']!==false)err('Notificações não confirmadas.',502);
  $channels=array_merge(isset($contact['email'])?['email']:[],isset($contact['mobilePhone'])?['sms','whatsapp','voice']:[]);
 }
 return [$id,$channels];
}
function reconcilePayment(&$s,$key,$c,$seed=null){
 $p=&$s['payments'][$key];
 if(empty($p['id'])){
  $list=$seed?[$seed]:(gateway($c,'/payments?externalReference='.rawurlencode($p['reference']).'&limit=100')['data']??[]);
  if(!$list)return $p;if($p['count']===1&&count($list)!==1)err('Cobrança divergente.',409);
  foreach($list as $x)if(($x['externalReference']??'')!==$p['reference']||($x['customer']??'')!==$p['customer'])err('Cobrança divergente.',409);
  $p['id']=$list[0]['id'];$p['installment']=$list[0]['installment']??null;
 }
 if($p['count']>1){
  if(!preg_match('/^[a-zA-Z0-9_-]+$/D',$p['installment']??''))err('Parcelamento não confirmado.',409);
  $data=gateway($c,'/installments/'.rawurlencode($p['installment']).'/payments?limit=100');
  $list=$data['data']??[];if(!empty($data['hasMore']))err('Lista de parcelas incompleta.',409);
  foreach($p['parts']??[] as $old)if(!in_array($old['id'],array_column($list,'id'),true)&&$old['status']==='CANCELLED'&&!empty($old['cancelConfirmedAt']))$list[]=['id'=>$old['id'],'customer'=>$p['customer'],'installment'=>$p['installment'],'billingType'=>'BOLETO','value'=>$old['amount']/100,'installmentNumber'=>$old['number'],'dueDate'=>$old['dueDate'],'deleted'=>true];
  if(count($list)!==$p['count'])err('Parcelas incompletas. Consulte novamente.',409);$parts=[];$received=0;$sum=0;
  foreach($list as $x){if(($x['customer']??'')!==$p['customer']||($x['billingType']??'')!=='BOLETO'||($x['installment']??'')!==$p['installment']||(!empty($x['externalReference'])&&$x['externalReference']!==$p['reference']))err('Parcela divergente.',409);
   $v=money($x['originalValue']??$x['value']);$n=(int)$x['installmentNumber'];if($n<1||$n>$p['count']||isset($parts[$n]))err('Parcela inválida.',409);
   $status=!empty($x['deleted'])?'CANCELLED':$x['status'];$parts[$n]=['id'=>$x['id'],'number'=>$n,'amount'=>$v,'dueDate'=>$x['dueDate'],'status'=>$status,'bankSlipUrl'=>safePayUrl($x['bankSlipUrl']??''),'invoiceUrl'=>safePayUrl($x['invoiceUrl']??'')];if($status==='CANCELLED')$parts[$n]['cancelConfirmedAt']=now();if($status==='RECEIVED')$received+=$v;$sum+=$v;
  }
  ksort($parts);if($sum!==$p['amount'])err('Valor de parcelas divergente.',409);$p['parts']=array_values($parts);$p['received']=$received;$statuses=array_column($parts,'status');$p['status']=$received===$sum?'RECEIVED':(count(array_filter($statuses,fn($v)=>$v==='CANCELLED'))===count($statuses)?'CANCELLED':(in_array('OVERDUE',$statuses,true)?'OVERDUE':($received?'PARTIAL':'PENDING')));
 }else{
  if($p['status']==='CANCELLED'&&!empty($p['cancelConfirmedAt']))return $p;
  $x=$seed??gateway($c,'/payments/'.rawurlencode($p['id']));
  if(($x['id']??'')!==$p['id']||($x['customer']??'')!==$p['customer']||($x['externalReference']??'')!==$p['reference']||($x['billingType']??'')!==$p['method']||money($x['originalValue']??$x['value'])!==$p['amount'])err('Pagamento divergente.',409);
  $p['status']=!empty($x['deleted'])?'CANCELLED':$x['status'];$p['received']=$p['status']==='RECEIVED'?$p['amount']:0;$p['invoiceUrl']=safePayUrl($x['invoiceUrl']??'');$p['bankSlipUrl']=safePayUrl($x['bankSlipUrl']??'');
 }
 $p['applied']=$p['received']===$p['amount'];$p['updatedAt']=now();
 if($p['environment']==='production'){$i=orderIndex($s,$p['orderId']);$r=&$s['rows'][$i];$received=fmt($p['baseline']+$p['received']);$status=$p['applied']?'Concluído':'Aguardando pagamento';$method=['PIX'=>'Pix','BOLETO'=>'A prazo','CREDIT_CARD'=>'Cartão'][$p['method']];if($r['recebido']!==$received||$r['situacao']!==$status||$r['pagamento']!==$method){$r['recebido']=$received;$r['situacao']=$status;$r['pagamento']=$method;$r['rev']++;$r['atualizado']=now();if($p['applied'])$r['finalizadoPor']=$p['criadoPor'];$r['historico'][]=['quando'=>now(),'situacao'=>$status,'nota'=>'Asaas: '.$p['status'],'autor'=>['nome'=>'Asaas','role'=>'system']];}}
 return $p;
}
function paymentDetails($p,$c){
 $v=pview($p);
 if(!empty($p['id'])&&in_array($p['status'],['PENDING','OVERDUE'],true)&&$p['count']===1){
  try{if($p['method']==='PIX'){$r=gateway($c,'/payments/'.rawurlencode($p['id']).'/pixQrCode');$v['qr']=$r['encodedImage']??null;$v['payload']=$r['payload']??null;}elseif($p['method']==='BOLETO'){$r=gateway($c,'/payments/'.rawurlencode($p['id']).'/identificationField');$v['identificationField']=$r['identificationField']??null;}}catch(Throwable $e){}
 }return $v;
}
function handlePayments($route,$method,$u,$b):never{
 $t=$u['team'];
 if($route==='asaas/config'){
  if($method==='GET')out(configView(state($t),$u));
  if($method==='POST'){admin($u);$e=$b['environment']??'';$token=trim((string)($b['token']??''));if(!in_array($e,['sandbox','production'],true))err('Ambiente inválido.');
   out(mutate($t,function(&$s)use($e,$token,$u){$old=$s['config'][$e]??[];if($token!==''){if(strlen($token)<20||strlen($token)>512||preg_match('/\s/',$token))err('Chave inválida.');if(isset($old['token'])&&$old['token']!==$token&&count(array_filter($s['payments'],fn($p)=>$p['environment']===$e)))err('Concilie as cobranças antes de trocar a chave.',409);$c=['env'=>$e,'token'=>$token,'webhookToken'=>$old['webhookToken']??bin2hex(random_bytes(32))];gateway($c,'/customers?limit=1');$s['config'][$e]=$c;}elseif(empty($old['token']))err('Informe a chave.');$s['config']['active']=$e;return configView($s,$u);}));
  }
 }
 if($route==='asaas/cobrancas'&&$method==='GET')out(array_values(array_map('pview',state($t)['payments'])));
 if(preg_match('~^asaas/carne/(sandbox|production)/([1-9]\d*)$~D',$route,$m)&&$method==='GET'){$s=state($t);$p=$s['payments'][$m[1].':'.$m[2]]??null;if(!$p||$p['count']<2||empty($p['installment']))err('Carnê indisponível.',404);$pdf=gateway(pcfg($s,$m[1]),'/installments/'.rawurlencode($p['installment']).'/paymentBook','GET',null,true);header('Content-Type: application/pdf');header('Content-Disposition: attachment; filename="carne-os-'.$m[2].'.pdf"');echo $pdf;exit;}
 $e=$b['environment']??'';$id=$b['orderId']??null;if($method!=='POST'||!in_array($e,['sandbox','production'],true)||!is_int($id)||$id<1)err('Operação inválida.');
 $key=$e.':'.$id;
 if($route==='asaas/cobrar'){
  $m=$b['method']??'';$count=$b['installmentCount']??1;$due=$b['dueDate']??'';
  if(!in_array($m,['PIX','BOLETO','CREDIT_CARD'],true)||!is_int($count)||$count<1||$count>24||($count>1&&$m!=='BOLETO')||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$due)||date('Y-m-d',strtotime($due))!==$due||$due<date('Y-m-d'))err('Dados da cobrança inválidos.');
  $r=mutate($t,function(&$s)use($key,$e,$id,$m,$count,$due,$u,$b,$t){
   $c=pcfg($s,$e);if(isset($s['payments'][$key]))return ['existing'=>true,'p'=>$s['payments'][$key],'c'=>$c];
   $o=$s['rows'][orderIndex($s,$id)];if($o['rev']!==($b['rev']??null)||in_array($o['situacao'],['Cancelado','Cancelada'],true))err('OS alterada ou cancelada.',409);
   $priced=priceOrder($o['itens']??[],$m==='BOLETO'?'prazo':'vista');if($priced['dual']&&money($o['recebido'])===0&&($priced['total']!==money($o['valor'])||($o['precoModo']??'vista')!==($m==='BOLETO'?'prazo':'vista')))err('Tabela de preços da OS divergente. Volte à finalização e confirme o valor.',409);$baseline=money($o['recebido']);$amount=money($o['valor'])-$baseline;if($amount<=0||($m==='BOLETO'&&$amount<1000*$count))err('Saldo inválido. Mínimo de R$ 10 por boleto.');
   $client=null;foreach($s['ws']['clientes'] as $x)if($x['id']===$o['clienteId'])$client=$x;if(!$client)err('Selecione cliente cadastrado.');
   [$customer,$channels]=customer($c,$t,$client,$m);
   $p=['id'=>null,'orderId'=>$id,'environment'=>$e,'method'=>$m,'count'=>$count,'dueDate'=>$due,'amount'=>$amount,'baseline'=>$baseline,'customer'=>$customer,'reference'=>'center-'.$t.'-'.$key,'status'=>'CREATING','received'=>0,'notificationChannels'=>$channels,'criadoPor'=>actor($u),'createdAt'=>now(),'invoiceUrl'=>'','bankSlipUrl'=>''];
   $s['payments'][$key]=$p;return ['existing'=>false,'p'=>$p,'c'=>$c];
  });
  $p=$r['p'];$c=$r['c'];$seed=null;
  if(!$r['existing']){
   $payload=['customer'=>$p['customer'],'billingType'=>$m,'dueDate'=>$due,'description'=>'EATECH OS - OS '.$id,'externalReference'=>$p['reference']];
   $payload+=($count>1?['installmentCount'=>$count,'totalValue'=>$p['amount']/100]:['value'=>$p['amount']/100]);
   try{$seed=gateway($c,'/payments','POST',$payload);}catch(Throwable $x){err('Emissão não confirmada. Consulte a cobrança; nenhuma duplicata será criada automaticamente.',502);}
  }
  $p=mutate($t,function(&$s)use($key,$c,$seed){return reconcilePayment($s,$key,$c,$seed);});out(paymentDetails($p,$c));
 }
 if($route==='asaas/consultar'){$s=state($t);if(!isset($s['payments'][$key]))out(['exists'=>false]);$c=pcfg($s,$e);$p=mutate($t,function(&$s)use($key,$c){return reconcilePayment($s,$key,$c);});out(['exists'=>true]+paymentDetails($p,$c));}
 if(in_array($route,['asaas/cancelar','asaas/cancelar-parcela','asaas/arquivar'],true)){
  if(($b['confirm']??false)!==true)err('Confirme a operação.');
  if($route==='asaas/arquivar')admin($u);
  out(mutate($t,function(&$s)use($key,$e,$b,$route){if(!isset($s['payments'][$key]))err('Cobrança inexistente.',404);$c=pcfg($s,$e);$p=reconcilePayment($s,$key,$c);$ref=&$s['payments'][$key];
   if($route==='asaas/arquivar'){if($p['status']!=='CANCELLED')err('Cancele antes de arquivar.',409);$ref['archivedAt']=now();return pview($ref);}
   $pid=$b['paymentId']??'';if($p['count']>1){if($route!=='asaas/cancelar-parcela')err('Cancele cada parcela individualmente.',409);$idx=null;foreach($p['parts'] as $i=>$part)if($part['id']===$pid&&in_array($part['status'],['PENDING','OVERDUE']))$idx=$i;if($idx===null)err('Parcela não cancelável.',409);}
   elseif($pid!==$p['id']||!in_array($p['status'],['PENDING','OVERDUE'])||!in_array($p['method'],['BOLETO','PIX']))err('Cobrança não cancelável.',409);
   $a=gateway($c,'/payments/'.rawurlencode($pid),'DELETE');if(($a['deleted']??false)!==true||($a['id']??'')!==$pid)err('Cancelamento não confirmado.',502);
   if($p['count']>1){$ref['parts'][$idx]['status']='CANCELLED';$ref['parts'][$idx]['cancelConfirmedAt']=now();$ref['parts'][$idx]['bankSlipUrl']='';$ref['parts'][$idx]['invoiceUrl']='';$states=array_column($ref['parts'],'status');if(count(array_filter($states,fn($x)=>$x==='CANCELLED'))===count($states))$ref['status']='CANCELLED';}
   else{$ref['status']='CANCELLED';$ref['cancelConfirmedAt']=now();$ref['invoiceUrl']='';$ref['bankSlipUrl']='';}
   return pview($ref);
  }));
 }
 err('Operação desconhecida.',404);
}
function handleWebhook($route,$b):never{
 if($_SERVER['REQUEST_METHOD']!=='POST'||!preg_match('~^asaas/webhook/([a-f0-9]{32}|[a-f0-9]{64})/(sandbox|production)$~D',$route,$m))err('Webhook inválido.',404);
 $t=$m[1];$e=$m[2];$s=state($t);$c=pcfg($s,$e);if(!hash_equals($c['webhookToken'],$_SERVER['HTTP_ASAAS_ACCESS_TOKEN']??''))err('Token inválido.',401);
 $p=$b['payment']??[];if(!preg_match('/^pay_[a-zA-Z0-9_-]+$/D',$p['id']??''))out(['ok'=>true]);
 foreach($s['payments'] as $key=>$r){if($r['environment']!==$e)continue;if(($r['id']??'')===$p['id']||(!empty($r['installment'])&&$r['installment']===($p['installment']??null))||in_array($p['id'],array_column($r['parts']??[],'id'),true)||(!$r['id']&&$r['reference']===($p['externalReference']??''))){mutate($t,function(&$s)use($key,$c){return reconcilePayment($s,$key,$c);});break;}}
 out(['ok'=>true]);
}
