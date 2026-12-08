<?php
declare(strict_types=1);
function photoRoot():string{
 $p=envconf()['STORAGE_PATH']??'storage';
 $p=str_starts_with($p,'/')?$p:dirname(__DIR__).'/'.$p;
 if(!is_dir($p)&&!mkdir($p,0700,true))err('Não foi possível criar armazenamento.',507);
 return $p;
}
function photoPath($team,$id,$name):string{return photoRoot().'/'.$team.'/'.$id.'/'.$name;}
function usage($t,$s):array{
 $p=q('SELECT COALESCE(SUM(bytes),0) AS bytes,COUNT(*) AS n FROM co_photos WHERE team=?',[$t])->fetch(PDO::FETCH_ASSOC);
 $photo=(int)$p['bytes'];$record=strlen(json_encode($s,JSON_THROW_ON_ERROR));$limit=(int)round($s['storage']['limitGB']*1e9);$used=$photo+$record;
 return ['photoBytes'=>$photo,'recordBytes'=>$record,'usedBytes'=>$used,'photoCount'=>(int)$p['n'],'limitBytes'=>$limit,'autoDelete'=>$s['storage']['autoDelete'],'diskAvailableBytes'=>(int)(disk_free_space(photoRoot())?:0),'warning'=>$used>=$limit*.8,'full'=>$used>=$limit];
}
function handlePhotos($route,$method,$u,$b,$raw):never{
 $t=$u['team'];
 if($route==='storage'){
  if($method==='GET')out(usage($t,state($t)));
  if($method==='POST'){admin($u);$gb=$b['limitGB']??null;$auto=$b['autoDelete']??null;if(!is_numeric($gb)||$gb<0.001||$gb>10000||!is_bool($auto)||($auto&&($b['confirm']??false)!==true))err('Configuração inválida.');out(mutate($t,function(&$s)use($t,$u,$gb,$auto){$s['storage']=['limitGB'=>(float)$gb,'autoDelete'=>$auto];audit($s,$u,'Alterou armazenamento');return usage($t,$s);}));}
 }
 if(!preg_match('~^fotos/([1-9]\d{0,8})(?:/([a-f0-9]{32}\.jpg))?$~D',$route,$m))err('Foto inválida.',404);
 $id=(int)$m[1];$name=$m[2]??'';orderIndex(state($t),$id);
 if($method==='GET'&&!$name)out(q('SELECT name FROM co_photos WHERE team=? AND ord=? ORDER BY created',[$t,$id])->fetchAll(PDO::FETCH_COLUMN));
 if($method==='GET'&&$name){if(!q('SELECT name FROM co_photos WHERE team=? AND ord=? AND name=?',[$t,$id,$name])->fetchColumn())err('Foto não encontrada.',404);$p=photoPath($t,$id,$name);if(!is_file($p))err('Foto não encontrada.',404);header('Content-Type: image/jpeg');header('Content-Length: '.filesize($p));readfile($p);exit;}
 if($method==='DELETE'&&$name){
  mutate($t,function(&$s)use($t,$id,$name,$u){orderIndex($s,$id);if(!q('SELECT name FROM co_photos WHERE team=? AND ord=? AND name=?',[$t,$id,$name])->fetchColumn())err('Foto não encontrada.',404);$p=photoPath($t,$id,$name);if(is_file($p)&&!unlink($p))err('Falha ao excluir foto.',500);q('DELETE FROM co_photos WHERE team=? AND ord=? AND name=?',[$t,$id,$name]);audit($s,$u,'Excluiu foto',['os'=>$id]);});out(null,204);
 }
 if($method==='POST'&&!$name){
  if(!str_starts_with($_SERVER['CONTENT_TYPE']??'','image/jpeg')||strlen($raw)>2097152||strlen($raw)<4||substr($raw,0,2)!=="\xff\xd8"||substr($raw,-2)!=="\xff\xd9")err('JPEG inválido ou acima de 2 MB.');
  $name=uid().'.jpg';$target=photoPath($t,$id,$name);$removed=[];$written=false;
  try{$result=mutate($t,function(&$s)use($t,$id,$name,$target,$raw,$u,&$removed,&$written){
   orderIndex($s,$id);$n=(int)q('SELECT COUNT(*) FROM co_photos WHERE team=? AND ord=?',[$t,$id])->fetchColumn();if($n>=30)err('Limite de 30 fotos por OS.',413);
   $v=usage($t,$s);$excess=$v['usedBytes']+strlen($raw)-$v['limitBytes'];if($v['diskAvailableBytes']-strlen($raw)<134217728)err('Disco físico sem espaço suficiente.',507);
   $purge=[];if($excess>0){if(!$v['autoDelete'])err('Limite atingido. Aumente o limite ou exclua fotos.',507);foreach(q('SELECT ord,name,bytes FROM co_photos WHERE team=? ORDER BY created,name',[$t])->fetchAll(PDO::FETCH_ASSOC) as $p){$purge[]=$p;$excess-=(int)$p['bytes'];if($excess<=0)break;}if($excess>0)err('Não há fotos suficientes para liberar espaço. OS preservadas.',507);}
   if(!is_dir(dirname($target))&&!mkdir(dirname($target),0700,true))err('Não foi possível salvar foto.',507);
   if(file_put_contents($target,$raw,LOCK_EX)!==strlen($raw)){@unlink($target);err('Falha na gravação.',507);}$written=true;chmod($target,0600);
   foreach($purge as $p){$old=photoPath($t,$p['ord'],$p['name']);$temp=$old.'.trash-'.uid();if(is_file($old)){if(!rename($old,$temp))err('Falha na limpeza.',507);$removed[]=[$old,$temp];}q('DELETE FROM co_photos WHERE team=? AND ord=? AND name=?',[$t,$p['ord'],$p['name']]);audit($s,$u,'Limpou foto antiga',['os'=>$p['ord']]);}
   q('INSERT INTO co_photos VALUES(?,?,?,?,?)',[$t,$id,$name,strlen($raw),(int)(microtime(true)*1000)]);audit($s,$u,'Anexou foto',['os'=>$id]);return ['name'=>$name,'removed'=>count($purge),'storage'=>usage($t,$s)];
  });}catch(Throwable $e){if($written)@unlink($target);foreach($removed as [$old,$temp])@rename($temp,$old);throw $e;}
  foreach($removed as [$old,$temp])@unlink($temp);out($result,201);
 }
 err('Rota inválida.',404);
}
