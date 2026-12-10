<?php
declare(strict_types=1);
function followupDate($v):string{
 if(!is_string($v))err('Data inválida.');
 if($v==='')return '';
 if(!preg_match('/^(20[0-9]{2})-(\d{2})-(\d{2})$/D',$v,$m)||!checkdate((int)$m[2],(int)$m[3],(int)$m[1]))err('Data inválida.');
 return $v;
}
function followupSave(array &$s,array $u,array $b):array{
 $id=$b['id']??null;if(!is_int($id)||$id<=0)err('OS inválida.');
 $i=orderIndex($s,$id);$r=&$s['rows'][$i];
 if(($b['rev']??null)!==$r['rev'])err('OS alterada. Atualize antes de salvar.',409);
 if(in_array($r['situacao'],['Cancelado','Cancelada'],true))err('OS cancelada.',409);
 $date=followupDate($b['returnDate']??'');$warranty=followupDate($b['warrantyUntil']??'');
 $note=$b['note']??'';if(!is_string($note)||strlen($note)>1000||!preg_match('//u',$note))err('Observação inválida (máximo 1000 bytes).');
 $old=$r['followup']??[];$record=['returnDate'=>$date,'warrantyUntil'=>$warranty,'note'=>trim($note)];
 if($record===array_intersect_key($old,$record))return ['id'=>$id,'rev'=>$r['rev'],'followup'=>$old];
 $r['followup']=$record+['updatedAt'=>now(),'actor'=>actor($u)];$r['rev']++;$r['atualizado']=now();$r['atualizadoPor']=actor($u);
 $r['historico']=array_slice(array_merge($r['historico']??[],[['quando'=>now(),'situacao'=>$r['situacao'],'autor'=>actor($u),'acao'=>'Atualizou acompanhamento e garantia']]),-100);
 audit($s,$u,'Atualizou acompanhamento e garantia',['os'=>$id]);
 return ['id'=>$id,'rev'=>$r['rev'],'followup'=>$r['followup']];
}
function handleFollowup(string $method,array $u,array $b):never{
 if($method!=='POST')err('Método inválido.',405);
 out(mutate($u['team'],fn(&$s)=>followupSave($s,$u,$b)));
}
