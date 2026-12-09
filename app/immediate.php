<?php
declare(strict_types=1);
function immediatePix(array &$s,array $u,array $b,bool $finalize):array{
 $id=$b['id']??null;$rev=$b['rev']??null;
 if(!is_int($id)||$id<=0||!is_int($rev))err('OS inválida.');
 $i=orderIndex($s,$id);$r=&$s['rows'][$i];
 if(in_array($r['situacao'],['Cancelado','Cancelada'],true))err('OS cancelada.',409);
 foreach($s['payments'] as $p)if($p['orderId']===$id&&$p['environment']==='production'&&$p['status']!=='CANCELLED')err('Consulte a cobrança Asaas existente.',409);
 $total=money($r['valor']);$received=money($r['recebido']);
 if($finalize){
  if($r['pagamento']!=='Pix'||$total<=0||$received!==$total)err('Confirme o recebimento antes de finalizar.',409);
  if($r['situacao']==='Concluído')return $r;
  if($r['rev']!==$rev)err('OS alterada. Atualize.',409);
  $r['situacao']='Concluído';$r['finalizadoPor']=actor($u);$action='Finalizou OS paga via Pix';
 }else{
  $op=$b['requestId']??null;
  if(!is_string($op)||!preg_match('/^[a-f0-9-]{36}$/D',$op)||($b['confirm']??null)!==true||!is_int($b['amountCents']??null))err('Confirmação inválida.');
  $last=$r['pixPresencial']??null;
  if($last&&$last['requestId']===$op&&$last['autor']['id']===$u['id']&&$last['amountCents']===$b['amountCents']&&$r['pagamento']==='Pix'&&$total>0&&$received===$total)return $r;
  if($r['rev']!==$rev||$total<=0||$total-$received!==$b['amountCents']||$b['amountCents']<=0)err('Valor ou revisão divergente. Confira o recebimento.',409);
  $r['recebido']=fmt($total);$r['pagamento']='Pix';$r['pixPresencial']=['requestId'=>$op,'amountCents'=>$b['amountCents'],'totalCents'=>$total,'quando'=>now(),'autor'=>actor($u),'source'=>'manual'];
  $action='Confirmou recebimento Pix presencial (manual)';
 }
 $r['rev']++;$r['atualizado']=now();$r['atualizadoPor']=actor($u);
 $r['historico']=array_slice(array_merge($r['historico']??[],[['quando'=>now(),'situacao'=>$r['situacao'],'autor'=>actor($u),'acao'=>$action]]),-100);
 audit($s,$u,$action,['os'=>$id]);$ret=$r;unset($ret['offlineOps']);return $ret;
}
function handleImmediate(string $route,string $method,array $u,array $b):never{
 if($method!=='POST')err('Método inválido.',405);
 out(mutate($u['team'],fn(&$s)=>immediatePix($s,$u,$b,$route==='ordens/pix/finalizar')));
}
