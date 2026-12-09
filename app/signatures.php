<?php
declare(strict_types=1);
function signatureHash(array $v):string{return hash('sha256',json_encode($v,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));}
function signatureDocument(array $s,array $r,string $kind):array{
 if(!in_array($kind,['orcamento','canhoto'],true))err('Tipo de assinatura inválido.');
 $company=array_intersect_key((array)$s['ws']['empresa'],array_flip(['nome','documento','contato','endereco','garantia']));
 $fields=['id','cliente','contato','endereco','servico','tecnico','data','criado','valor','recebido','pagamento','condicoes','informacoes','relatorio','nota','equipamento','marca','modelo','serie','defeito','diagnostico','garantia','precoModo'];
 $order=array_intersect_key($r,array_flip($fields));$order['itens']=array_map(fn($i)=>array_intersect_key($i,array_flip(['nome','tipo','quantidade','unidade','precoCentavos','precoVistaCentavos','precoPrazoCentavos'])),$r['itens']??[]);
 $order['checklist']=array_map(fn($i)=>array_intersect_key($i,array_flip(['nome','texto','feito','label'])),$r['checklist']??[]);
 $payments=[];foreach($s['payments']??[] as $p)if($p['orderId']===$r['id'])$payments[]=array_intersect_key($p,array_flip(['id','environment','method','count','amount','dueDate','status','installment','received']));
 $terms=$kind==='orcamento'?'Aprovo o orçamento apresentado, com os itens, quantidades, valores e condições descritos neste documento.':'Confirmo o recebimento dos produtos e/ou a execução dos serviços descritos neste documento. Esta assinatura não comprova pagamento nem implica renúncia à garantia.';
 $doc=['kind'=>$kind,'terms'=>$terms,'company'=>$company,'order'=>$order,'payments'=>$payments];
 if($kind==='canhoto'){
  $entries=array_map(fn($v)=>array_intersect_key($v,array_flip(['method','amountCents'])),$r['entradas']??[]);
  $schedule=[];foreach($s['payments']??[] as $p)if($p['orderId']===$r['id']&&$p['environment']==='production'&&$p['method']==='BOLETO'&&$p['status']!=='CANCELLED'&&!empty($p['id'])){
   $parts=array_values(array_filter($p['parts']??[],fn($x)=>($x['status']??'')!=='CANCELLED'));
   $schedule[]=['count'=>$p['count']>1?count($parts):1,'amount'=>$p['count']>1?array_sum(array_column($parts,'amount')):$p['amount'],'dueDate'=>$p['dueDate'],'parts'=>array_map(fn($x)=>array_intersect_key($x,array_flip(['number','amount','dueDate'])),$parts)];
  }
  if($entries||$schedule)$doc['paymentTerms']=['entradas'=>$entries,'payments'=>$schedule];
 }
 return $doc;
}
function signatureStrokes($value):array{
 if(!is_array($value)||!array_is_list($value)||count($value)<1||count($value)>100)err('Assinatura inválida.');
 $count=0;$length=0;$clean=[];
 foreach($value as $line){
  if(!is_array($line)||!array_is_list($line)||count($line)<2)err('Traço inválido.');
  $out=[];$prev=null;
  foreach($line as $point){
   if(!is_array($point)||!array_is_list($point)||count($point)!==2||!is_int($point[0])||!is_int($point[1])||$point[0]<0||$point[0]>1000||$point[1]<0||$point[1]>400||++$count>2400)err('Assinatura excede o limite.');
   if($prev!==null)$length+=hypot($point[0]-$prev[0],$point[1]-$prev[1]);$prev=$point;$out[]=$point;
  }$clean[]=$out;
 }
 if($length<30)err('Faça uma assinatura legível antes de salvar.');
 return $clean;
}
function signatureRecord(array &$s,array $u,array $b,int $id):array{
 $idx=orderIndex($s,$id);$r=&$s['rows'][$idx];$kind=$b['kind']??'';
 if(!is_string($kind)||!in_array($kind,['orcamento','canhoto'],true))err('Tipo inválido.');
 $op=$b['requestId']??null;if(!is_string($op)||!preg_match('/^[a-f0-9-]{36}$/D',$op))err('Identificador inválido.');
 $name=$b['name']??null;if(!is_string($name)||strlen(trim($name))<2||strlen($name)>160||preg_match('/[\x00-\x1f]/',$name))err('Informe o nome de quem assina.');
 if(($b['accepted']??false)!==true)err('O cliente precisa aceitar o documento.');
 $strokes=signatureStrokes($b['strokes']??null);
 $requestHash=signatureHash(['kind'=>$kind,'name'=>trim($name),'strokes'=>$strokes,'documentHash'=>$b['documentHash']??null]);
 $list=$s['signatures'][(string)$id]??[];
 foreach($list as $x)if($x['requestId']===$op){if($x['operator']['id']!==$u['id']||$x['requestHash']!==$requestHash)err('Operação divergente.',409);return $x;}
 if(count($list)>=20)err('Limite de 20 documentos assinados por OS.',409);
 if(in_array($r['situacao'],['Cancelado','Cancelada'],true))err('OS cancelada.',409);
 $doc=signatureDocument($s,$r,$kind);$hash=signatureHash($doc);
 if(($b['rev']??null)!==$r['rev']||!is_string($b['documentHash']??null)||!hash_equals($hash,$b['documentHash']))err('O documento mudou. Abra novamente e confira antes de assinar.',409);
 $record=['id'=>uid(),'requestId'=>$op,'requestHash'=>$requestHash,'orderId'=>$id,'revision'=>$r['rev'],'document'=>$doc,'documentHash'=>$hash,'name'=>trim($name),'strokes'=>$strokes,'accepted'=>true,'signedAt'=>now(),'operator'=>actor($u)];
 $record['integrity']=signatureHash($record);
 $s['signatures'][(string)$id][]=$record;
 // Approval records acceptance, without changing financial or completed statuses.
 if($kind==='orcamento'&&in_array($r['situacao'],['Pendente','Aguardando aprovação'],true))$r['situacao']='Aprovado';
 $r['rev']++;$r['atualizado']=now();$r['atualizadoPor']=actor($u);
 $action=$kind==='orcamento'?'Cliente assinou aprovação do orçamento':'Cliente assinou canhoto';
 $r['historico']=array_slice(array_merge($r['historico']??[],[['quando'=>now(),'situacao'=>$r['situacao'],'autor'=>actor($u),'acao'=>$action]]),-100);
 audit($s,$u,$action,['os'=>$id,'assinatura'=>$record['id']]);return $record;
}
function handleSignatures(string $route,string $method,array $u,array $b):never{
 if(!preg_match('~^assinaturas/([1-9]\d*)(?:/(orcamento|canhoto))?$~D',$route,$m))err('Rota inválida.',404);
 $id=(int)$m[1];$kind=$m[2]??'';
 if($method==='GET'){
  $s=state($u['team']);$r=$s['rows'][orderIndex($s,$id)];
  if($kind!==''){$doc=signatureDocument($s,$r,$kind);out(['rev'=>$r['rev'],'document'=>$doc,'documentHash'=>signatureHash($doc)]);}
  $records=$s['signatures'][(string)$id]??[];foreach($records as $record){$digest=$record['integrity'];unset($record['integrity']);if(!hash_equals($digest,signatureHash($record)))err('Registro assinado com integridade divergente.',409);}out(['records'=>$records,'payments'=>signatureDocument($s,$r,'canhoto')['payments']]);
 }
 if($method==='POST'&&$kind==='')out(mutate($u['team'],fn(&$s)=>signatureRecord($s,$u,$b,$id)));
 err('Método inválido.',405);
}
