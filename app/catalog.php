<?php
declare(strict_types=1);
function csvColumns(string $type):array {
 if($type==='estoque')return ['nome','codigo','descricao','unidade','quantidade','custo','preco_vista','preco_prazo'];
 if($type==='servicos')return ['nome','descricao','unidade','preco_vista','preco_prazo'];
 err('Catálogo inválido.');
}
function csvNumber(string $v,int $digits,string $field):string{
 $v=trim($v);if($v==='')$v='0';
 $v=str_replace(',','.',$v);
 if(!preg_match('/^\d{1,9}(?:\.\d{1,'.$digits.'})?$/D',$v)||!is_finite((float)$v)||(float)$v>999999.99)err('Valor inválido em '.$field.'.');
 return number_format((float)$v,$digits,'.','');
}
function csvCatalogRows(string $type,string $csv):array{
 $cols=csvColumns($type);
 if(strlen($csv)>300000||!preg_match('//u',$csv)||str_contains($csv,"\0"))err('Use CSV UTF-8 de até 300 KB.');
 $csv=preg_replace('/^\xEF\xBB\xBF/','',$csv);
 $f=fopen('php://temp','w+');fwrite($f,$csv);rewind($f);
 try{
  $header=fgetcsv($f,0,';','"','');$sep=';';
  if($header!==$cols){rewind($f);$sep=',';$header=fgetcsv($f,0,',','"','');}
  if($header!==$cols)err('Cabeçalho incorreto. Baixe o modelo CSV deste catálogo.');
  $out=[];$line=1;
  while(($row=fgetcsv($f,0,$sep,'"',''))!==false){
   $line++;if($row===[null]||$row===[''])continue;
   if(count($out)>=500)err('Importe no máximo 500 registros por arquivo.');
   if(count($row)!==count($cols))err('Colunas incorretas no registro '.$line.'.');
   $v=array_combine($cols,array_map(fn($s)=>trim((string)$s),$row));
   foreach($v as $k=>$x){if(preg_match("~^'(?=\\s*[=+@-])~",$x)){$x=substr($x,1);$v[$k]=$x;}if(strlen($x)>600||preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/',$x))err('Campo inválido no registro '.$line.'.');}
   if($v['nome']===''||strlen($v['nome'])>160)err('Nome inválido no registro '.$line.'.');
   $cash=csvNumber($v['preco_vista'],2,'preco_vista');
   $r=['nome'=>$v['nome'],'descricao'=>$v['descricao'],'unidade'=>catalogUnit($v['unidade']),'preco'=>$cash,'precoPrazo'=>$v['preco_prazo']===''?$cash:csvNumber($v['preco_prazo'],2,'preco_prazo')];
   if($type==='estoque'){$r['codigo']=$v['codigo'];if(strlen($r['codigo'])>160)err('Código muito longo.');$r['quantidade']=csvNumber($v['quantidade'],3,'quantidade');$r['custo']=csvNumber($v['custo'],2,'custo');}
   $out[]=$r;
  }
  if(!$out)err('Arquivo sem registros para importar.');
  return $out;
 }finally{fclose($f);}
}
function csvCatalogKey(array $r):string{
 $code=trim((string)($r['codigo']??''));
 return $code!==''?'codigo:'.$code:'nome:'.strtolower(trim($r['nome']));
}
function csvCatalogPlan(array $existing,array $incoming):array{
 $seen=[];$names=[];foreach($existing as $r){$seen[csvCatalogKey($r)]=true;$names[strtolower(trim($r['nome']))]=true;}
 $new=[];$skipped=0;
 foreach($incoming as $r){$key=csvCatalogKey($r);$name=strtolower(trim($r['nome']));if(isset($seen[$key])||(!strlen($r['codigo']??'')&&isset($names[$name]))){$skipped++;continue;}$seen[$key]=true;$names[$name]=true;$new[]=$r;}
 return ['new'=>$new,'skipped'=>$skipped];
}
function handleCatalogImport(string $method,array $u,array $b):never{
 admin($u);if($method!=='POST')err('Método inválido.',405);
 $type=$b['tipo']??null;$csv=$b['csv']??null;
 if(!is_string($type)||!is_string($csv)||!is_bool($b['confirm']??null))err('Dados inválidos.');
 $incoming=csvCatalogRows($type,$csv);
 if(!$b['confirm']){$w=state($u['team'])['ws'];$plan=csvCatalogPlan($w[$type],$incoming);out(['rev'=>$w['rev'],'added'=>count($plan['new']),'skipped'=>$plan['skipped']]);}
 out(mutate($u['team'],function(&$s)use($u,$b,$type,$incoming){
  $w=&$s['ws'];if(($b['rev']??null)!==$w['rev'])err('Catálogo alterado. Faça uma nova prévia.',409);
  $plan=csvCatalogPlan($w[$type],$incoming);
  if(count($w[$type])+count($plan['new'])>10000)err('Limite de catálogo atingido.',413);
  foreach($plan['new'] as $r){$r['id']=uid();$w[$type][]=$r;if($type==='estoque'&&function_exists('stockRecord')){$n=stockMilli($r['quantidade']??'0');if($n)stockRecord($s,$u,$r,0,$n,'Importação CSV','ajuste');}}
  if($plan['new']){$w['rev']++;audit($s,$u,'Importou catálogo CSV',['tipo'=>$type,'adicionados'=>count($plan['new'])]);}
  return ['added'=>count($plan['new']),'skipped'=>$plan['skipped'],'rev'=>$w['rev']];
 }));
}
