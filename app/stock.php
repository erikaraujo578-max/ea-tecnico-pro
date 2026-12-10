<?php
declare(strict_types=1);
function stockMilli($v):int{
 if(!is_string($v)&&!is_int($v)&&!is_float($v))err('Quantidade inválida.');
 $s=(string)$v;if(!preg_match('/^\d{1,9}(?:\.\d{1,3})?$/D',$s))err('Use quantidade positiva ou zero, com até três casas decimais.');
 return (int)round((float)$s*1000);
}
function stockFormat(int $v):string{return rtrim(rtrim(number_format($v/1000,3,'.',''),'0'),'.')?:'0';}
function stockRecord(array &$s,array $u,array $p,int $before,int $after,string $reason,string $kind,?string $request=null,?string $hash=null):array{
 $record=['id'=>uid(),'productId'=>$p['id'],'name'=>$p['nome'],'unit'=>$p['unidade']??'Unidade','before'=>$before,'after'=>$after,'delta'=>$after-$before,'kind'=>$kind,'reason'=>$reason,'when'=>now(),'actor'=>actor($u),'requestId'=>$request,'requestHash'=>$hash];
 $s['stockHistory']=array_slice(array_merge($s['stockHistory']??[],[$record]),-1000);
 audit($s,$u,'Movimentou estoque',['produto'=>$p['id'],'movimento'=>$record['id'],'deltaMilesimos'=>$record['delta']]);
 return $record;
}
function stockMove(array &$s,array $u,array $b):array{
 $id=$b['productId']??null;$op=$b['requestId']??null;$kind=$b['kind']??null;
 if(!is_string($id)||!is_string($op)||!preg_match('/^[a-f0-9-]{36}$/D',$op)||!in_array($kind,['entrada','saida','ajuste','minimo'],true))err('Movimentação inválida.');
 $quantity=stockMilli($b['quantity']??null);$reason=$b['reason']??'';
 if(!is_string($reason)||strlen($reason)>400||!preg_match('//u',$reason)||strlen(trim($reason))<3)err('Informe o motivo da alteração.');
 $reason=trim($reason);$hash=hash('sha256',json_encode([$id,$kind,$quantity,$reason],JSON_THROW_ON_ERROR));
 foreach($s['stockHistory']??[] as $m)if(($m['requestId']??null)===$op){if($m['actor']['id']!==$u['id']||$m['requestHash']!==$hash)err('Operação divergente.',409);return ['record'=>$m,'replayed'=>true];}
 $w=&$s['ws'];if(($b['rev']??null)!==$w['rev'])err('Estoque alterado. Atualize antes de movimentar.',409);
 $i=null;foreach($w['estoque'] as $idx=>$p)if($p['id']===$id){$i=$idx;break;}if($i===null)err('Produto inexistente.',404);
 $p=&$w['estoque'][$i];$before=stockMilli(($p['quantidade']??'')===''?'0':$p['quantidade']);$after=$before;
 if($kind==='minimo'){
  $old=stockMilli($p['minimo']??'3');$p['minimo']=stockFormat($quantity);
  $m=stockRecord($s,$u,$p,$before,$before,$reason,'minimo',$op,$hash);
  $m['minimumBefore']=$old;$m['minimumAfter']=$quantity;$s['stockHistory'][count($s['stockHistory'])-1]=$m;
 }else{
  if($kind!=='ajuste'&&$quantity===0)err('Informe uma quantidade maior que zero.');
  $after=match($kind){'entrada'=>$before+$quantity,'saida'=>$before-$quantity,'ajuste'=>$quantity};
  if($after<0||$after>999999999999)err('Saldo de estoque inválido.',409);
  if($after===$before)err('Nenhuma mudança no saldo.');
  $p['quantidade']=stockFormat($after);
  $m=stockRecord($s,$u,$p,$before,$after,$reason,$kind,$op,$hash);
 }
 $w['rev']++;return ['record'=>$m,'rev'=>$w['rev'],'product'=>$p];
}
function handleStock(string $method,array $u,array $b):never{
 admin($u);
 if($method==='GET'){$s=state($u['team']);out(['history'=>array_reverse($s['stockHistory']??[])]);}
 if($method!=='POST')err('Método inválido.',405);
 out(mutate($u['team'],fn(&$s)=>stockMove($s,$u,$b)));
}
