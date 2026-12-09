<?php
declare(strict_types=1);
function updateDirectory():?string{
 $dir=envconf()['UPDATE_DIR']??'';
 if(!is_string($dir)||$dir===''||$dir[0]!=='/')return null;
 $real=realpath($dir);$root=realpath(__DIR__.'/..');$web=realpath($_SERVER['DOCUMENT_ROOT']??'');
 if(!$real||!is_dir($real)||$real===$root||str_starts_with($real,$root.'/')||($web&&($real===$web||str_starts_with($real,$web.'/'))))return null;
 return $real;
}
function updateVersion():int{
 $s=file_get_contents(__DIR__.'/../os/scope.js');return preg_match('/static-v(\d+)/',$s,$m)?(int)$m[1]:0;
}
function handleUpdates(string $route,string $method,array $u,array $b):never{
 admin($u);$d=updateDirectory();$enabled=$d&&is_file($d.'/operator.hash')&&is_readable($d.'/operator.hash')&&is_writable($d.'/inbox');
 if($route==='updates/status'&&$method==='GET'){
  $s=$d&&is_file($d.'/status.json')?json_decode(file_get_contents($d.'/status.json'),true):[];
  out(['enabled'=>(bool)$enabled,'version'=>updateVersion(),'pending'=>$d&&is_file($d.'/inbox/pending.zip'),'status'=>is_array($s)?array_intersect_key($s,array_flip(['state','message','version','at'])):[]]);
 }
 if($route!=='updates/submit'||$method!=='POST')err('Rota inválida.',404);
 if(!$enabled)err('Ative o atualizador pelo proprietário da hospedagem.',403);
 limitAuth();
 $pass=$b['password']??null;if(!is_string($pass)||strlen($pass)>256||!password_verify($pass,trim(file_get_contents($d.'/operator.hash'))))err('Senha de atualização incorreta.',403);
 $raw=$b['package']??null;if(!is_string($raw)||strlen($raw)>1900000)err('Pacote excede o limite.',413);
 $zip=base64_decode($raw,true);if($zip===false||strlen($zip)<100||strlen($zip)>1400000||substr($zip,0,4)!=="PK\x03\x04")err('Selecione um ZIP de atualização oficial.');
 $inbox=$d.'/inbox';$tmp=tempnam($inbox,'upload-');if($tmp===false)err('Não foi possível receber o pacote.',503);
 try{if(file_put_contents($tmp,$zip,LOCK_EX)!==strlen($zip))err('Falha ao gravar pacote.',503);chmod($tmp,0640);
  if(!@link($tmp,$inbox.'/pending.zip'))err('Já existe um pacote pendente ou a hospedagem não permite a fila.',409);
 }finally{@unlink($tmp);}
 out(['ok'=>true,'message'=>'Pacote recebido. Aguardando validação e instalação pelo atualizador do servidor.'],202);
}
