<?php
declare(strict_types=1);
function catalogUnit($value):string{
 if($value===null||$value==='')return 'Unidade';
 if(!is_string($value)||!in_array($value,['Unidade','Caixa','Metro','Metro quadrado','Metro cúbico','Centímetro','Milímetro','Quilômetro','Hora','Minuto','Dia','Quilograma','Grama','Litro','Mililitro','Pacote','Rolo','Par','Kit','Dúzia','Serviço','Visita'],true))err('Unidade de medida inválida.');
 return $value;
}
function priceOrder($items,string $mode):array{
 if(!in_array($mode,['vista','prazo'],true)||!is_array($items)||count($items)>40)err('Itens ou tabela inválidos.');
 $out=[];$total=0;$dual=false;
 foreach($items as $it){
  if(!is_array($it)||!is_numeric($it['quantidade']??null)||!is_finite((float)$it['quantidade'])||$it['quantidade']<=0||$it['quantidade']>100000||!is_int($it['precoCentavos']??null)||$it['precoCentavos']<0||$it['precoCentavos']>99999999||!is_string($it['nome']??null)||strlen($it['nome'])>640)err('Item inválido.');
  if(array_key_exists('unidade',$it)){$it['unidade']=catalogUnit($it['unidade']);$q=(float)$it['quantidade'];if(abs($q*1000-round($q*1000))>0.00001)err('Quantidade com mais de três casas decimais.');}
  $v=$it['precoVistaCentavos']??$it['precoCentavos'];$p=$it['precoPrazoCentavos']??$v;
  foreach([$v,$p] as $n)if(!is_int($n)||$n<0||$n>99999999)err('Preço do item inválido.');
  if(array_key_exists('precoVistaCentavos',$it)||array_key_exists('precoPrazoCentavos',$it)){$dual=true;$it['precoVistaCentavos']=$v;$it['precoPrazoCentavos']=$p;$it['precoCentavos']=$mode==='prazo'?$p:$v;}
  $total+=(int)round($it['quantidade']*$it['precoCentavos']);$out[]=$it;
 }
 if($total>99999999900)err('Total acima do limite.');
 return ['items'=>$out,'total'=>$total,'dual'=>$dual];
}
