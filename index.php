<?php
declare(strict_types=1);
require __DIR__.'/app/db.php';
require __DIR__.'/app/prices.php';
require __DIR__.'/app/orders.php';
require __DIR__.'/app/clients.php';
require __DIR__.'/app/followup.php';
require __DIR__.'/app/stock.php';
require __DIR__.'/app/catalog.php';
require __DIR__.'/app/immediate.php';
require __DIR__.'/app/label.php';
require __DIR__.'/app/photos.php';
require __DIR__.'/app/payments.php';
require __DIR__.'/app/signatures.php';
require __DIR__.'/app/updates.php';
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');
try{
 $path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
 $base=appBase();
 if(in_array($path,[$base.'/', $base.'/index.php', $base.'/index.html'],true)){
  if($_SERVER['REQUEST_METHOD']!=='GET'&&$_SERVER['REQUEST_METHOD']!=='HEAD')err('Método inválido.',405);
  if($base===''){header('Location: /os/',true,302);exit;}
  header('Content-Type: text/html; charset=utf-8');readfile(__DIR__.'/os/index.html');exit;
 }
 $route=appApiRoute($path);
 $method=$_SERVER['REQUEST_METHOD'];$e=envconf();
 if($method!=='GET'&&!str_starts_with($route,'asaas/webhook/')){
  $origin=$_SERVER['HTTP_ORIGIN']??'';
  if($origin!==''&&$origin!==rtrim($e['APP_URL'],'/'))err('Origem não permitida.',403);
  if(isset($_SERVER['HTTP_SEC_FETCH_SITE'])&&!in_array($_SERVER['HTTP_SEC_FETCH_SITE'],['same-origin','none'],true))err('Origem não permitida.',403);
 }
 if((int)($_SERVER['CONTENT_LENGTH']??0)>2100000)err('Arquivo muito grande.',413);
 $raw=file_get_contents('php://input',false,null,0,2100001);if($raw===false)err('Não foi possível ler a requisição.',400);if(strlen($raw)>2100000)err('Arquivo muito grande.',413);try{$b=str_starts_with($_SERVER['CONTENT_TYPE']??'','application/json')?json_decode($raw,true,512,JSON_THROW_ON_ERROR):[];}catch(JsonException $e){err('JSON inválido.',400);}
 if(!is_array($b))err('Dados inválidos.');
 if($route==='install/status'&&$method==='GET'){install();out(['ok'=>true,'php'=>PHP_VERSION,'database'=>'MySQL']);}
 if($route==='auth/register'&&$method==='POST'){
  install();limitAuth();$email=strtolower(trim((string)($b['email']??'')));$name=trim((string)($b['name']??''));$pass=$b['password']??'';
  if(!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($email)>254||strlen($name)<2||strlen($name)>100||!is_string($pass)||strlen($pass)<8||strlen($pass)>128)err('Informe nome, e-mail e senha de 8 a 128 caracteres.');
  $invite=$b['invite']??'';$id=uid();$hash=password_hash($pass,PASSWORD_DEFAULT);$d=db();$d->beginTransaction();
  try{
   if(q('SELECT id FROM co_accounts WHERE email=?',[$email])->fetchColumn())err('E-mail já cadastrado.',409);
   if($invite!==''){$i=q('SELECT * FROM co_invites WHERE token=? AND used=0 AND expires>? FOR UPDATE',[hash('sha256',$invite),time()])->fetch(PDO::FETCH_ASSOC);if(!$i)err('Convite expirado ou utilizado.',410);$team=$i['team'];$role='technician';q('UPDATE co_invites SET used=1 WHERE id=?',[$i['id']]);}
   else{$team=uid();$role='admin';q('INSERT INTO co_state VALUES(?,?)',[$team,json_encode(blank(),JSON_THROW_ON_ERROR)]);}
   q('INSERT INTO co_accounts(id,team,email,name,pass,role) VALUES(?,?,?,?,?,?)',[$id,$team,$email,$name,$hash,$role]);$d->commit();
  }catch(Throwable $x){if($d->inTransaction())$d->rollBack();throw $x;}
  out(issue(compact('id','team','email','name','role')),201);
 }
 if($route==='auth/login'&&$method==='POST'){install();limitAuth();$email=strtolower(trim((string)($b['email']??'')));$u=q('SELECT * FROM co_accounts WHERE email=? AND disabled=0',[$email])->fetch(PDO::FETCH_ASSOC);if(!$u||!is_string($b['password']??null)||!password_verify($b['password'],$u['pass']))err('E-mail ou senha incorretos.',401);out(issue($u));}
 if(str_starts_with($route,'asaas/webhook/'))handleWebhook($route,$b);
 $u=user();$t=$u['team'];
 if($route==='auth/status'&&$method==='GET')out(profile($u));
 if($route==='auth/logout'&&$method==='POST'){q('DELETE FROM co_sessions WHERE token=?',[hash('sha256',token())]);setcookie(appCookieName(),'',['expires'=>1,'path'=>appCookiePath(),'secure'=>true,'httponly'=>true,'samesite'=>'Strict']);out(['ok'=>true]);}
 if($route==='auth/profile'&&$method==='POST'){$n=trim((string)($b['name']??''));if(strlen($n)<2||strlen($n)>100)err('Nome inválido.');q('UPDATE co_accounts SET name=? WHERE id=?',[$n,$u['id']]);$u['name']=$n;out(profile($u));}
 if($route==='auth/password'&&$method==='POST'){if(!password_verify((string)($b['current']??''),$u['pass']))err('Senha atual inválida.',400);$p=$b['password']??'';if(!is_string($p)||strlen($p)<8||strlen($p)>128)err('Senha inválida.');q('UPDATE co_accounts SET pass=? WHERE id=?',[password_hash($p,PASSWORD_DEFAULT),$u['id']]);q('DELETE FROM co_sessions WHERE account=?',[$u['id']]);out(issue($u));}
 if(str_starts_with($route,'team')){
  admin($u);
  if($route==='team'&&$method==='GET'){$members=q('SELECT id,email,name,role,disabled FROM co_accounts WHERE team=?',[$t])->fetchAll(PDO::FETCH_ASSOC);foreach($members as &$m)$m['disabled']=(bool)$m['disabled'];unset($m);$invites=q('SELECT id,expires FROM co_invites WHERE team=? AND used=0 AND expires>?',[$t,time()])->fetchAll(PDO::FETCH_ASSOC);foreach($invites as &$i)$i['expires']=(int)$i['expires']*1000;unset($i);out(compact('members','invites'));}
  if($route==='team/invite'&&$method==='POST'){$id=uid();$token=bin2hex(random_bytes(32));$expires=time()+86400;q('INSERT INTO co_invites VALUES(?,?,?,?,0)',[$id,$t,hash('sha256',$token),$expires]);out(['id'=>$id,'token'=>$token,'expires'=>$expires*1000]);}
  if($route==='team/revoke-invite'&&$method==='POST'){q('UPDATE co_invites SET used=1 WHERE team=? AND id=?',[$t,$b['id']??'']);out(['ok'=>true]);}
  if($route==='team/member'&&$method==='POST'){if(!is_bool($b['disabled']??null))err('Estado inválido.');$id=$b['id']??'';q("UPDATE co_accounts SET disabled=? WHERE team=? AND id=? AND role='technician'",[(int)$b['disabled'],$t,$id]);q("DELETE FROM co_sessions WHERE account IN (SELECT id FROM co_accounts WHERE team=? AND id=? AND role='technician' AND disabled=1)",[$t,$id]);out(['ok'=>true]);}
  if($route==='team/audit'&&$method==='GET')out(array_reverse(array_slice(state($t)['audit'],-150)));
 }
 if(str_starts_with($route,'updates/'))handleUpdates($route,$method,$u,$b);
 if(str_starts_with($route,'assinaturas/'))handleSignatures($route,$method,$u,$b);
 if($route==='catalogo/etiqueta')handleLabel($method,$u,$b);
 if(in_array($route,['ordens/pix','ordens/pix/finalizar'],true))handleImmediate($route,$method,$u,$b);
 if($route==='catalogo/importar')handleCatalogImport($method,$u,$b);
 if($route==='clientes/arquivar')handleClientArchive($method,$u,$b);
 if($route==='estoque/movimentos')handleStock($method,$u,$b);
 if($route==='ordens/acompanhamento')handleFollowup($method,$u,$b);
 if($route==='workspace'||str_starts_with($route,'ordens'))handleOrders($route,$method,$u,$b);
 if($route==='storage'||str_starts_with($route,'fotos/'))handlePhotos($route,$method,$u,$b,$raw);
 if(str_starts_with($route,'asaas/'))handlePayments($route,$method,$u,$b);
 err('Rota não encontrada.',404);
}catch(Throwable $x){$status=$x instanceof RuntimeException&&$x->getCode()>=400&&$x->getCode()<600?$x->getCode():500;if($status===500)error_log('EATECH OS internal failure: '.get_class($x).' at '.basename($x->getFile()).':'.$x->getLine().' (code '.(int)$x->getCode().')');out(['message'=>$status===500?'Não foi possível concluir. Confira a configuração do banco e os logs do PHP.':$x->getMessage()],$status);}
