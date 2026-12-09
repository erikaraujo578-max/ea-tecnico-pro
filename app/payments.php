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
function pview($p){$o=$p;unset($o['customer'],$o['reference'],$o['baseline']);$o['amount']=$p['amount']/100;$o['received']=($p['received']??0)/100;$o['entryAmount']=($p['entry']['amountCents']??0)/100;$o['entryMethod']=$p['entry']['method']??null;unset($o['entry']);$o['parts']=array_map(function($x){$x['amount']/=100;return $x;},$p['parts']??[]);if(paymentIsReceived($p['status'])||$p['status']==='CANCELLED'){$o['bankSlipUrl']='';$o['invoiceUrl']='';}$o['uncertain']=empty($p['id']);$o['archived']=!empty($p['archivedAt']);return $o;}
function safePayUrl($v):string{$a=parse_url((string)$v);$h=$a['host']??'';return ($a['scheme']??'')==='https'&&($h==='asaas.com'||str_ends_with($h,'.asaas.com'))?(string)$v:'';}
function paymentContact(array $client):array{
 $contact=[];foreach(['email','contato'] as $k)if(filter_var(trim((string)($client[$k]??'')),FILTER_VALIDATE_EMAIL)){$contact['email']=trim($client[$k]);break;}
 foreach(['telefone','celular','contato'] as $k){$raw=trim((string)($client[$k]??''));if(!preg_match('/^[+0-9 ().-]+$/D',$raw))continue;$phone=preg_replace('/\D/','',$raw);if(in_array(strlen($phone),[12,13],true)&&str_starts_with($phone,'55'))$phone=substr($phone,2);if(preg_match('/^[1-9][0-9]9[0-9]{8}$/D',$phone)){$contact['mobilePhone']=$phone;break;}if(preg_match('/^[1-9][0-9][2-5][0-9]{7}$/D',$phone))$contact['phone']=$phone;}
 return $contact;
}
function noticeSettings(array $contact,array $n):?array{
 $event=$n['event']??'';if(!in_array($event,['PAYMENT_CREATED','PAYMENT_DUEDATE_WARNING','PAYMENT_OVERDUE','SEND_LINHA_DIGITAVEL','PAYMENT_RECEIVED'],true)||!empty($n['deleted']))return null;
 return ['enabled'=>true,'emailEnabledForCustomer'=>isset($contact['email']),'smsEnabledForCustomer'=>isset($contact['mobilePhone']),'whatsappEnabledForCustomer'=>isset($contact['mobilePhone'])&&$event!=='SEND_LINHA_DIGITAVEL','phoneCallEnabledForCustomer'=>$event==='PAYMENT_OVERDUE'&&(isset($contact['mobilePhone'])||isset($contact['phone']))];
}
function configurePaymentNotices($c,string $id,array $contact):array{
 if(!preg_match('/^cus_[a-zA-Z0-9_-]+$/D',$id)||!$contact)err('Cadastre contato válido do cliente.');
 $route='/customers/'.rawurlencode($id);gateway($c,$route,'PUT',array_merge($contact,['notificationDisabled'=>false]));
 $a=gateway($c,$route.'/notifications');if(!empty($a['hasMore']))err('Lista de avisos incompleta.',502);
 $expected=[];$created=false;$due=false;$late=false;$channels=[];
 foreach($a['data']??[] as $n){$v=noticeSettings($contact,$n);if($v===null)continue;$nid=$n['id']??'';if(!preg_match('/^not_[a-zA-Z0-9_-]+$/D',$nid))err('Notificação inválida.',502);
  if(array_filter($v,fn($x,$k)=>($n[$k]??null)!==$x,ARRAY_FILTER_USE_BOTH))gateway($c,'/notifications/'.rawurlencode($nid),'PUT',$v);
  $expected[$nid]=$v;$created=$created||$n['event']==='PAYMENT_CREATED';$due=$due||($n['event']==='PAYMENT_DUEDATE_WARNING'&&(int)($n['scheduleOffset']??-1)===0);$late=$late||$n['event']==='PAYMENT_OVERDUE';
 }
 if(!$created||!$due||!$late)err('Avisos de criação, vencimento ou atraso indisponíveis.',502);
 $check=gateway($c,$route.'/notifications');if(!empty($check['hasMore']))err('Lista de avisos incompleta.',502);
 foreach($check['data']??[] as $n)if(isset($expected[$n['id']])){foreach($expected[$n['id']] as $k=>$v)if(($n[$k]??null)!==$v)err('Canal de aviso não confirmado.',502);foreach(['email'=>'emailEnabledForCustomer','sms'=>'smsEnabledForCustomer','whatsapp'=>'whatsappEnabledForCustomer','voice'=>'phoneCallEnabledForCustomer'] as $name=>$field)if($n[$field])$channels[$name]=true;unset($expected[$n['id']]);}
 if($expected||gateway($c,$route)['notificationDisabled']!==false)err('Notificações não confirmadas.',502);
 return array_keys($channels);
}
function paymentIsReceived(string $status):bool{return in_array($status,['RECEIVED','RECEIVED_IN_CASH'],true);}
function paymentTypeMatches(array $x,string $method):bool{return ($x['billingType']??'')===$method||($method==='BOLETO'&&($x['billingType']??'')==='RECEIVED_IN_CASH'&&paymentIsReceived($x['status']??''));}
function entrySpec(array $b,int $balance,int $count,string $env):array{
 $entry=$b['entryCents']??0;$method=$b['entryMethod']??'';
 if(!is_int($entry)||$entry<0||$entry>$balance||$balance-$entry<1000*$count)err('Entrada inválida. Mínimo de R$ 10 por boleto.');
 if($entry&&($env!=='production'||!in_array($method,['Pix','Dinheiro'],true)||($b['entryConfirmed']??false)!==true))err('Confirme a entrada presencial em produção.');
 return [$entry,$entry?$method:''];
}
function customer($c,$t,$client,$method){
 $doc=preg_replace('/\D/','',$client['documento']??'');if(!in_array(strlen($doc),[11,14]))err('Cadastre CPF/CNPJ válido.');
 $ref=strlen($t)===64?'ea-'.substr($t,0,16).'-c-'.$client['id']:'eatech-'.$t.'-'.$client['id'];$contact=paymentContact($client);
 if($method==='BOLETO'&&!$contact)err('Cadastre telefone com DDD ou e-mail antes de cobrar.');
 $a=gateway($c,'/customers?externalReference='.rawurlencode($ref).'&limit=10');$list=$a['data']??[];
 if(count($list)>1)err('Cadastro Asaas duplicado.',409);
 if($list){$p=$list[0];if(($p['externalReference']??'')!==$ref||preg_replace('/\D/','',$p['cpfCnpj']??'')!==$doc)err('Cadastro Asaas divergente.',409);}
 else $p=gateway($c,'/customers','POST',array_merge(['name'=>$client['nome'],'cpfCnpj'=>$doc,'externalReference'=>$ref,'notificationDisabled'=>$method!=='BOLETO'],$contact));
 $id=$p['id']??'';if(!preg_match('/^cus_[a-zA-Z0-9_-]+$/D',$id))err('Cliente Asaas inválido.',502);$channels=[];
 if($method==='BOLETO')$channels=configurePaymentNotices($c,$id,$contact);
 return [$id,$channels];
}
function reconcilePayment(&$s,$key,$c,$seed=null){
 $p=&$s['payments'][$key];
 if($p['status']==='CANCELLED'&&($p['count']===1&&!empty($p['cancelConfirmedAt'])||$p['count']>1&&count($p['parts']??[])===$p['count']&&!array_filter($p['parts'],fn($x)=>$x['status']!=='CANCELLED'||empty($x['cancelConfirmedAt']))))return $p;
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
  foreach($list as $x){if(($x['customer']??'')!==$p['customer']||!paymentTypeMatches($x,'BOLETO')||($x['installment']??'')!==$p['installment']||(!empty($x['externalReference'])&&$x['externalReference']!==$p['reference']))err('Parcela divergente.',409);
   $v=money($x['originalValue']??$x['value']);$n=(int)$x['installmentNumber'];if($n<1||$n>$p['count']||isset($parts[$n]))err('Parcela inválida.',409);
   $status=!empty($x['deleted'])?'CANCELLED':$x['status'];$parts[$n]=['id'=>$x['id'],'number'=>$n,'amount'=>$v,'dueDate'=>$x['dueDate'],'status'=>$status,'bankSlipUrl'=>safePayUrl($x['bankSlipUrl']??''),'invoiceUrl'=>safePayUrl($x['invoiceUrl']??'')];if($status==='CANCELLED'){$parts[$n]['cancelConfirmedAt']=now();$parts[$n]['bankSlipUrl']='';$parts[$n]['invoiceUrl']='';}if(paymentIsReceived($status))$received+=$v;$sum+=$v;
  }
  ksort($parts);if($sum!==$p['amount'])err('Valor de parcelas divergente.',409);$p['parts']=array_values($parts);$p['received']=$received;$statuses=array_column($parts,'status');$p['status']=$received===$sum?'RECEIVED':(count(array_filter($statuses,fn($v)=>$v==='CANCELLED'))===count($statuses)?'CANCELLED':(in_array('OVERDUE',$statuses,true)?'OVERDUE':($received?'PARTIAL':'PENDING')));
 }else{
  if($p['status']==='CANCELLED'&&!empty($p['cancelConfirmedAt']))return $p;
  $x=$seed??gateway($c,'/payments/'.rawurlencode($p['id']));
  if(($x['id']??'')!==$p['id']||($x['customer']??'')!==$p['customer']||($x['externalReference']??'')!==$p['reference']||!paymentTypeMatches($x,$p['method'])||money($x['originalValue']??$x['value'])!==$p['amount'])err('Pagamento divergente.',409);
  $p['status']=!empty($x['deleted'])?'CANCELLED':$x['status'];$p['received']=paymentIsReceived($p['status'])?$p['amount']:0;$p['invoiceUrl']=safePayUrl($x['invoiceUrl']??'');$p['bankSlipUrl']=safePayUrl($x['bankSlipUrl']??'');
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
  if($m!=='BOLETO'||!is_int($count)||$count<1||$count>24||($count>1&&$m!=='BOLETO')||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$due)||date('Y-m-d',strtotime($due))!==$due||$due<date('Y-m-d'))err('Dados da cobrança inválidos.');
  $r=mutate($t,function(&$s)use($key,$e,$id,$m,$count,$due,$u,$b,$t){
   $c=pcfg($s,$e);if(isset($s['payments'][$key])){if(($b['entryCents']??0)>0&&(($s['payments'][$key]['entry']['amountCents']??0)!==$b['entryCents']||($s['payments'][$key]['entry']['method']??'')!==($b['entryMethod']??'')))err('Já existe cobrança para esta OS. Consulte o pagamento antes de registrar outra entrada.',409);return ['existing'=>true,'p'=>$s['payments'][$key],'c'=>$c];}
   $o=$s['rows'][orderIndex($s,$id)];if($o['rev']!==($b['rev']??null)||in_array($o['situacao'],['Cancelado','Cancelada'],true))err('OS alterada ou cancelada.',409);
   $priced=priceOrder($o['itens']??[],$m==='BOLETO'?'prazo':'vista');if($priced['dual']&&money($o['recebido'])===0&&($priced['total']!==money($o['valor'])||($o['precoModo']??'vista')!==($m==='BOLETO'?'prazo':'vista')))err('Tabela de preços da OS divergente. Volte à finalização e confirme o valor.',409);$baseline=money($o['recebido']);[$entry,$entryMethod]=entrySpec($b,money($o['valor'])-$baseline,$count,$e);$amount=money($o['valor'])-$baseline-$entry;
   $client=null;foreach($s['ws']['clientes'] as $x)if($x['id']===$o['clienteId'])$client=$x;if(!$client)err('Selecione cliente cadastrado.');
   [$customer,$channels]=customer($c,$t,$client,$m);
   $entryRecord=null;
   if($entry){foreach($s['payments'] as $existing)if($existing['orderId']===$id&&$existing['environment']==='production'&&$existing['status']!=='CANCELLED')err('Já existe cobrança de produção.',409);
    $i=orderIndex($s,$id);$r=&$s['rows'][$i];$entryRecord=['amountCents'=>$entry,'method'=>$entryMethod,'quando'=>now(),'autor'=>actor($u)];
    $baseline+=$entry;$r['recebido']=fmt($baseline);$r['pagamento']='A prazo';$r['situacao']='Aguardando pagamento';$r['precoModo']=$o['precoModo']??'prazo';$r['entradas'][]=$entryRecord;$r['rev']++;$r['atualizado']=now();$r['atualizadoPor']=actor($u);
    $r['historico']=array_slice(array_merge($r['historico']??[],[['quando'=>now(),'situacao'=>$r['situacao'],'autor'=>actor($u),'acao'=>'Entrada recebida: '.$entryMethod.' R$ '.fmt($entry)]]),-100);
    audit($s,$u,'Registrou entrada presencial',['os'=>$id,'valorCentavos'=>$entry,'forma'=>$entryMethod]);
   }

   $p=['id'=>null,'orderId'=>$id,'environment'=>$e,'method'=>$m,'count'=>$count,'dueDate'=>$due,'amount'=>$amount,'baseline'=>$baseline,'entry'=>$entryRecord,'customer'=>$customer,'reference'=>'center-'.$t.'-'.$key,'status'=>'CREATING','received'=>0,'notificationChannels'=>$channels,'notificationsCheckedAt'=>now(),'criadoPor'=>actor($u),'createdAt'=>now(),'invoiceUrl'=>'','bankSlipUrl'=>''];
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
 if($route==='asaas/notificacoes'){
  admin($u);if(($b['confirm']??false)!==true)err('Confirme a operação.');
  out(mutate($t,function(&$s)use($key,$e,$u,$id){
   $p=&$s['payments'][$key];if(!$p||$p['method']!=='BOLETO'||empty($p['id']))err('Boleto inexistente.',404);
   $c=pcfg($s,$e);$o=$s['rows'][orderIndex($s,$id)];$client=null;foreach($s['ws']['clientes'] as $x)if($x['id']===$o['clienteId'])$client=$x;
   if(!$client)err('Cadastre o cliente da OS.',409);
   $remote=gateway($c,'/customers/'.rawurlencode($p['customer']));$doc=preg_replace('/\D/','',$client['documento']??'');
   if(($remote['id']??'')!==$p['customer']||!in_array(strlen($doc),[11,14],true)||preg_replace('/\D/','',$remote['cpfCnpj']??'')!==$doc)err('Cliente Asaas divergente.',409);
   $p['notificationChannels']=configurePaymentNotices($c,$p['customer'],paymentContact($client));$p['notificationsCheckedAt']=now();audit($s,$u,'Reconfigurou avisos do boleto',['os'=>$id]);return pview($p);
  }));
 }
 if($route==='asaas/receber-parcela'){
  admin($u);$pid=$b['paymentId']??null;$form=$b['paymentMethod']??null;
  if(($b['confirm']??false)!==true||!is_string($pid)||!preg_match('/^pay_[a-zA-Z0-9_-]+$/D',$pid)||!in_array($form,['Dinheiro','Pix','Cartão','Outro'],true))err('Confirme o recebimento presencial.');
  out(mutate($t,function(&$s)use($key,$e,$pid,$form,$u,$b,$id){
   if(!isset($s['payments'][$key]))err('Cobrança inexistente.',404);
   $c=pcfg($s,$e);$p=reconcilePayment($s,$key,$c);if($p['method']!=='BOLETO')err('Somente boleto.',409);
   $part=null;if($p['count']===1&&$p['id']===$pid)$part=$p;else foreach($p['parts']??[] as $x)if($x['id']===$pid)$part=$x;
   if(!$part)err('Parcela inexistente.',404);
   if(paymentIsReceived($part['status']))return paymentDetails($p,$c);
   if(!in_array($part['status'],['PENDING','OVERDUE'],true))err('Parcela não está em aberto.',409);
   $remote=gateway($c,'/payments/'.rawurlencode($pid));
   if(($remote['id']??'')!==$pid||($remote['customer']??'')!==$p['customer']||!in_array($remote['status']??'',['PENDING','OVERDUE'],true)||!paymentTypeMatches($remote,'BOLETO')||money($remote['value']??0)!==$part['amount']||money($remote['originalValue']??$remote['value']??0)!==$part['amount']||($b['amountCents']??null)!==$part['amount'])err('Valor ou situação mudou. Consulte o Asaas antes da baixa.',409);
   gateway($c,'/payments/'.rawurlencode($pid).'/receiveInCash','POST',['paymentDate'=>date('Y-m-d'),'value'=>$part['amount']/100,'notifyCustomer'=>true]);
   $result=reconcilePayment($s,$key,$c);
   $actual=$result['count']===1?$result['status']:null;foreach($result['parts']??[] as $x)if($x['id']===$pid)$actual=$x['status'];
   if(!paymentIsReceived($actual??''))err('Baixa ainda não confirmada. Consulte antes de repetir.',502);
   $s['payments'][$key]['externalReceipts'][$pid]=['method'=>$form,'amountCents'=>$part['amount'],'quando'=>now(),'autor'=>actor($u)];
   audit($s,$u,'Registrou baixa presencial de boleto',['os'=>$id,'parcela'=>$pid,'forma'=>$form,'valorCentavos'=>$part['amount']]);
   return paymentDetails($s['payments'][$key],$c);
  }));
 }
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
