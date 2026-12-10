<?php
declare(strict_types=1);
function clientArchive(array &$s,array $u,array $b):array{
 admin($u);
 $w=&$s['ws'];$id=$b['id']??null;$archive=$b['archive']??null;
 if(!is_string($id)||!is_bool($archive)||($b['confirm']??false)!==true)err('Confirme a operação.');
 if(($b['rev']??null)!==$w['rev'])err('Cadastro alterado. Atualize a lista.',409);
 foreach($w['clientes'] as &$c)if($c['id']===$id){
  if($archive===!empty($c['archivedAt']))return ['ok'=>true,'rev'=>$w['rev']];
  if($archive){$c['archivedAt']=now();$c['archivedBy']=actor($u);}else{unset($c['archivedAt'],$c['archivedBy']);}
  $w['rev']++;audit($s,$u,$archive?'Removeu cliente da lista ativa':'Restaurou cliente',['cliente'=>$id]);return ['ok'=>true,'rev'=>$w['rev']];
 }
 err('Cliente não localizado.',404);
}
function clientCanAssign(array $clients,string $id,string $previous):void{
 if($id==='')return;
 foreach($clients as $c)if($c['id']===$id){
  if(!empty($c['archivedAt'])&&$previous!==$id)err('Cliente removido. Restaure o cadastro antes de criar um novo pedido.',409);
  return;
 }
 err('Cliente não localizado.',409);
}
function handleClientArchive(string $method,array $u,array $b):never{
 if($method!=='POST')err('Método inválido.',405);
 out(mutate($u['team'],fn(&$s)=>clientArchive($s,$u,$b)));
}
