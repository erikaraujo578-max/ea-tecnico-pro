<?php
declare(strict_types=1);
function labelTextFields(string $text):array{
 $lines=preg_split('/\R/u',trim($text));$lines=array_values(array_filter(array_map('trim',$lines),fn($l)=>$l!==''));
 $out=['nome'=>'','codigo'=>'','preco'=>'','precoPrazo'=>''];
 $pricePattern='~\b(?:[aàá]\s*)?(vista|prazo)\s*[:;.]?\s*(?:R\s*[$S5]\s*)?(\d{1,7}(?:[,.]\d{2}))\b~iu';
 $first=null;
 foreach($lines as $i=>$l)if(preg_match_all($pricePattern,$l,$matches,PREG_SET_ORDER)){
  $first??=$i;
  foreach($matches as $m){$k=strtolower($m[1])==='vista'?'preco':'precoPrazo';$val=str_replace(',','.',$m[2]);if($out[$k]!==''&&$out[$k]!==$val)err('Preços ambíguos. Fotografe uma única etiqueta.');$out[$k]=$val;}
 }
 if($first!==null){
  for($i=$first-1;$i>=max(0,$first-3);$i--)if(preg_match('/^(?:c[oó]d(?:igo)?\.?\s*[:#-]?\s*)?(\d{2,18})$/iu',$lines[$i],$m)){
   $out['codigo']=$m[1];
   if($i>0&&preg_match('/\p{L}{2}/u',$lines[$i-1])&&!preg_match('/\b(vista|prazo|validade|lote)\b/iu',$lines[$i-1]))$out['nome']=strlen($lines[$i-1])<=160?$lines[$i-1]:'';
   break;
  }
 }
 return $out;
}
function labelOCR(string $jpeg):string{
 if(!is_executable('/usr/bin/tesseract')||!is_executable('/usr/bin/timeout')||!function_exists('proc_open'))err('Leitura de etiqueta indisponível nesta hospedagem. Use cadastro manual.',503);
 if(strlen($jpeg)>1200000)err('Imagem muito grande.',413);
 $img=@getimagesizefromstring($jpeg);
 if(!$img||$img[2]!==IMAGETYPE_JPEG||$img[0]<40||$img[1]<40||$img[0]>1800||$img[1]>1800||$img[0]*$img[1]>2400000)err('Use foto JPEG recortada da etiqueta.');
 $tmp=tempnam(sys_get_temp_dir(),'ea-label-');if($tmp===false)err('OCR indisponível.',503);chmod($tmp,0600);
 $lock=fopen(sys_get_temp_dir().'/ea-label-ocr.lock','c');
 if(!$lock){unlink($tmp);err('OCR indisponível.',503);}
 try{
  if(!flock($lock,LOCK_EX|LOCK_NB))err('Leitor ocupado. Tente novamente.',429);
  if(file_put_contents($tmp,$jpeg)!==strlen($jpeg))err('Falha ao preparar imagem.',503);
  $p=proc_open(['/usr/bin/timeout','-k','2','12','/usr/bin/tesseract',$tmp,'stdout','-l','por+eng','--psm','6'],[0=>['file','/dev/null','r'],1=>['pipe','w'],2=>['file','/dev/null','w']],$pipes,null,['OMP_THREAD_LIMIT'=>'1','PATH'=>'/usr/bin:/bin']);
  if(!is_resource($p))err('OCR indisponível.',503);
  $t=stream_get_contents($pipes[1],8192);fclose($pipes[1]);$status=proc_close($p);
  if($status!==0||!is_string($t))err('Não foi possível ler a foto. Recorte e tente novamente.',422);
  return trim($t);
 }finally{flock($lock,LOCK_UN);fclose($lock);unlink($tmp);}
}
function handleLabel(string $method,array $u,array $b):never{
 admin($u);if($method!=='POST')err('Método inválido.',405);
 $v=$b['jpeg']??null;if(!is_string($v)||strlen($v)>1600000)err('Foto inválida.',413);
 $jpeg=base64_decode($v,true);if($jpeg===false)err('Foto inválida.');
 $text=labelOCR($jpeg);out(['fields'=>labelTextFields($text),'text'=>$text]);
}
