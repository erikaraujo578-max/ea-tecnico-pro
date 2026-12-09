<?php
declare(strict_types=1);
date_default_timezone_set('America/Sao_Paulo');
function out($value=null,int $status=200):never{http_response_code($status);if($status!==204){header('Content-Type: application/json; charset=utf-8');echo json_encode($value,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);}exit;}
function err(string $msg,int $status=400):never{throw new RuntimeException($msg,$status);}
function uid():string{return bin2hex(random_bytes(16));}
function now():string{return gmdate('Y-m-d\TH:i:s\Z');}
function envconf():array{
 $file=dirname(__DIR__).'/.env';if(!is_file($file))err('Copie .env.example para .env e configure o banco.',503);
 $e=parse_ini_file($file,false,INI_SCANNER_RAW);if(!$e||empty($e['DB_DATABASE'])||empty($e['DB_USERNAME'])||empty($e['APP_URL']))err('Configure .env.',503);return $e;
}

function appBase():string{
 $b=trim((string)(envconf()['APP_BASE_PATH']??''));
 if($b==='/'||$b==='')return '';
 if(!preg_match('~^/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+/?$~D',$b))err('APP_BASE_PATH inválido no .env.',503);
 return rtrim($b,'/');
}
function appCookiePath():string{return appBase().'/';}
function appCookieName():string{
 $base=appBase();return 'center_session'.($base===''?'':'_'.substr(hash('sha256',$base),0,16));
}
function appUiPath():string{return appBase()===''?'/os/':appBase().'/';}
function appApiRoute(string $path):string{
 foreach([appBase().'/prumo/api/',appBase().'/os/prumo/api/'] as $prefix)
  if(str_starts_with($path,$prefix))return trim(substr($path,strlen($prefix)),'/');
 err('Rota não encontrada. Confira APP_BASE_PATH.',404);
}

function db():PDO{
 static $db;if($db)return $db;$e=envconf();
 $db=new PDO('mysql:host='.($e['DB_HOST']??'localhost').';port='.($e['DB_PORT']??3306).';dbname='.$e['DB_DATABASE'].';charset=utf8mb4',$e['DB_USERNAME'],$e['DB_PASSWORD']??'',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
 return $db;
}
function q(string $sql,array $a=[]):PDOStatement{$s=db()->prepare($sql);$s->execute($a);return $s;}
function install():void{
 $queries=[
 'CREATE TABLE IF NOT EXISTS co_accounts(id VARCHAR(36) PRIMARY KEY,team VARCHAR(64) NOT NULL,email VARCHAR(254) UNIQUE NOT NULL,name VARCHAR(100) NOT NULL,pass VARCHAR(255) NOT NULL,role VARCHAR(16) NOT NULL,disabled TINYINT NOT NULL DEFAULT 0,INDEX(team)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
 'CREATE TABLE IF NOT EXISTS co_sessions(token CHAR(64) PRIMARY KEY,account VARCHAR(36) NOT NULL,expires BIGINT NOT NULL,INDEX(account)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
 'CREATE TABLE IF NOT EXISTS co_invites(id VARCHAR(36) PRIMARY KEY,team VARCHAR(64) NOT NULL,token CHAR(64) UNIQUE NOT NULL,expires BIGINT NOT NULL,used TINYINT DEFAULT 0,INDEX(team)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
 'CREATE TABLE IF NOT EXISTS co_state(team VARCHAR(64) PRIMARY KEY,doc LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
 'CREATE TABLE IF NOT EXISTS co_photos(team VARCHAR(64) NOT NULL,ord BIGINT NOT NULL,name CHAR(36) NOT NULL,bytes INT NOT NULL,created BIGINT NOT NULL,PRIMARY KEY(team,ord,name),INDEX(team,created)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
 'CREATE TABLE IF NOT EXISTS co_rate(k CHAR(64) PRIMARY KEY,n INT NOT NULL,until_at BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
 ];foreach($queries as $sql)db()->exec($sql);
}
function blank():array{return ['rows'=>[],'ws'=>['rev'=>0,'empresa'=>(object)[],'clientes'=>[],'estoque'=>[],'despesas'=>[],'servicos'=>[]],'payments'=>[],'config'=>[],'audit'=>[],'storage'=>['limitGB'=>(float)(envconf()['STORAGE_LIMIT_GB']??30),'autoDelete'=>false],'next'=>1];}
function state(string $team,bool $lock=false):array{$x=q('SELECT doc FROM co_state WHERE team=?'.($lock?' FOR UPDATE':''),[$team])->fetchColumn();if($x===false)err('Empresa inexistente.',404);return json_decode($x,true,512,JSON_THROW_ON_ERROR);}
function store(string $team,array $s):void{q('UPDATE co_state SET doc=? WHERE team=?',[json_encode($s,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),$team]);}
function mutate(string $team,callable $fn){$d=db();$d->beginTransaction();try{$s=state($team,true);$before=function_exists('fiscalEnabled')&&fiscalEnabled($s)?array_column($s['rows'],null,'id'):null;$r=$fn($s);if($before!==null)fiscalAfterMutation($s,$before);store($team,$s);$d->commit();return $r;}catch(Throwable $e){if($d->inTransaction())$d->rollBack();throw $e;}}
function token():string{return preg_match('/^Bearer ([a-f0-9]{64})$/D',$_SERVER['HTTP_AUTHORIZATION']??'',$m)?$m[1]:($_COOKIE[appCookieName()]??'');}
function user():array{$session=token();if(!preg_match('/^[a-f0-9]{64}$/D',$session))err('Entre novamente.',401);$u=q('SELECT a.* FROM co_accounts a JOIN co_sessions s ON s.account=a.id WHERE s.token=? AND s.expires>? AND a.disabled=0',[hash('sha256',$session),time()])->fetch(PDO::FETCH_ASSOC);if(!$u)err('Entre novamente.',401);return $u;}
function admin(array $u):void{if($u['role']!=='admin')err('Somente administrador.',403);}
function profile(array $u):array{return ['id'=>$u['id'],'name'=>$u['name'],'email'=>$u['email'],'role'=>$u['role'],'activated'=>true];}
function actor(array $u):array{return ['id'=>$u['id'],'nome'=>$u['name'],'role'=>$u['role']];}
function audit(array &$s,array $u,string $act,array $extra=[]):void{$s['audit'][]=array_merge(actor($u),['acao'=>$act,'quando'=>now()],$extra);$s['audit']=array_slice($s['audit'],-1000);}
function issue(array $u):array{$t=bin2hex(random_bytes(32));q('DELETE FROM co_sessions WHERE expires<?',[time()]);q('INSERT INTO co_sessions VALUES(?,?,?)',[hash('sha256',$t),$u['id'],time()+2592000]);setcookie(appCookieName(),$t,['expires'=>time()+2592000,'path'=>appCookiePath(),'secure'=>true,'httponly'=>true,'samesite'=>'Strict']);return profile($u);}
function limitAuth():void{$k=hash('sha256',$_SERVER['REMOTE_ADDR']??'unknown');q('INSERT INTO co_rate VALUES(?,1,?) ON DUPLICATE KEY UPDATE n=IF(until_at<? ,1,n+1),until_at=IF(until_at<? ,VALUES(until_at),until_at)',[$k,time()+900,time(),time()]);if((int)q('SELECT n FROM co_rate WHERE k=?',[$k])->fetchColumn()>30)err('Muitas tentativas.',429);}
function money($x):int{if($x===null||$x==="")return 0;if(!is_numeric($x??0)||!is_finite((float)$x)||(float)$x<0||(float)$x>999999999)err('Valor inválido.');return (int)round((float)$x*100);}
function fmt(int $x):string{return number_format($x/100,2,'.','');}
function orderIndex(array $s,int $id):int{foreach($s['rows'] as $i=>$r)if($r['id']===$id&&empty($r['excluidoEm']))return $i;err('OS não localizada.',404);}
