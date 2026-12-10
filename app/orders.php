<?php
declare(strict_types=1);
function handleOrders($route,$method,$u,$b):never{
 $t=$u['team'];
 if($route==='workspace'){
  if($method==='GET'){$w=state($t)['ws'];$w['empresa']=(object)$w['empresa'];out($w);}
  if($method==='POST')out(mutate($t,function(&$s)use($b,$u){
   $w=&$s['ws'];if(($b['rev']??null)!==$w['rev'])err('Dados alterados. Atualize.',409);
   $type=$b['tipo']??'';$item=$b['item']??null;if(!is_array($item))err('Dados inválidos.');
   if($u['role']!=='admin'&&($type!=='clientes'||!empty($b['excluir'])))err('Somente administrador.',403);
   $schema=['clientes'=>['nome','contato','telefone','endereco','documento','nota'],'estoque'=>['nome','codigo','descricao','quantidade','custo','preco','precoPrazo','unidade'],'despesas'=>['nome','data','valor','categoria'],'servicos'=>['nome','descricao','preco','precoPrazo','unidade'],'empresa'=>['nome','documento','contato','endereco','pix','garantia']];
   if(!is_string($type)||!isset($schema[$type]))err('Tipo inválido.');
   $clean=[];foreach($schema[$type] as $k){$v=$item[$k]??'';if(!is_string($v)&&!is_int($v)&&!is_float($v))err('Campo inválido: '.$k);$clean[$k]=substr(trim((string)$v),0,600);}
   if($type==='empresa')$w['empresa']=$clean;
   else{
    $idx=null;foreach($w[$type] as $i=>$old)if($old['id']===($item['id']??null))$idx=$i;
    if(!empty($b['excluir'])){if($type==='clientes')err('Use Remover cliente na ficha para preservar o histórico.',409);if($idx===null)err('Registro inexistente.',404);if($type==='estoque'){$p=$w[$type][$idx];$before=stockMilli(($p['quantidade']??'')===''?'0':$p['quantidade']);if($before)stockRecord($s,$u,$p,$before,0,'Exclusão do cadastro','ajuste');}array_splice($w[$type],$idx,1);}
    else{if($type==='clientes'&&$idx!==null&&!empty($w[$type][$idx]['archivedAt']))err('Restaure o cliente antes de editar.',409);if($clean['nome']==='')err('Informe o nome.');if(in_array($type,['estoque','servicos'],true))$clean['unidade']=catalogUnit($clean['unidade']);if(in_array($type,['estoque','servicos'],true)&&$clean['precoPrazo']==='')$clean['precoPrazo']=$clean['preco'];foreach(['valor','preco','precoPrazo','custo','quantidade'] as $k)if(isset($clean[$k]))money($clean[$k]);$clean['id']=$idx===null?uid():$w[$type][$idx]['id'];
     if($type==='clientes'&&isset($item['localizacao'])){$g=$item['localizacao'];if(!is_array($g)||!is_numeric($g['lat']??null)||!is_numeric($g['lng']??null)||!is_finite((float)$g['lat'])||!is_finite((float)$g['lng'])||abs($g['lat'])>90||abs($g['lng'])>180)err('GPS inválido.');$precision=$g['precisao']??null;if($precision!==null&&(!is_numeric($precision)||!is_finite((float)$precision)||(float)$precision<0))err('Precisão GPS inválida.');$clean['localizacao']=['lat'=>(float)$g['lat'],'lng'=>(float)$g['lng'],'precisao'=>$precision===null?null:(float)$precision,'quando'=>now()];}
     elseif($type==='clientes'&&$idx!==null&&$clean['endereco']===$w[$type][$idx]['endereco']&&!array_key_exists('localizacao',$item))$clean['localizacao']=$w[$type][$idx]['localizacao']??null;
     if($type==='estoque'){
      $after=stockMilli($clean['quantidade']===''?'0':$clean['quantidade']);$clean['quantidade']=stockFormat($after);
      $prior=$idx===null?[]:$w[$type][$idx];$before=stockMilli(($prior['quantidade']??'')===''?'0':$prior['quantidade']);
      if(isset($prior['minimo']))$clean['minimo']=$prior['minimo'];
      if($before!==$after)stockRecord($s,$u,$clean,$before,$after,$idx===null?'Cadastro inicial':'Edição do cadastro','ajuste');
     }
     if($idx===null)$w[$type][]=$clean;else $w[$type][$idx]=$clean;
    }
   }
   $w['rev']++;audit($s,$u,'Alterou '.$type);$ret=$w;$ret['empresa']=(object)$ret['empresa'];return $ret;
  }));
 }
 if($route==='ordens'&&$method==='GET')out(array_values(array_map(function($r){unset($r['offlineOps']);return $r;},array_filter(state($t)['rows'],fn($r)=>empty($r['excluidoEm'])))));
 if($route==='ordens/apagar'&&$method==='POST'){admin($u);out(mutate($t,function(&$s)use($u,$b){$i=orderIndex($s,(int)($b['id']??0));$r=&$s['rows'][$i];if(($b['rev']??null)!==$r['rev']||($b['confirm']??false)!==true)err('OS alterada ou confirmação ausente.',409);if(!empty($s['signatures'][(string)$r['id']]))err('OS com documento assinado deve ser preservada.',409);if(money($r['recebido']??0)>0)err('Preserve o histórico financeiro.',409);foreach($s['payments'] as $p)if($p['orderId']===$r['id']&&$p['status']!=='CANCELLED')err('Há cobrança vinculada.',409);$r['excluidoEm']=now();$r['rev']++;audit($s,$u,'Arquivou OS',['os'=>$r['id']]);return ['ok'=>true];}));}
 if($route==='ordens'&&$method==='POST')out(mutate($t,function(&$s)use($u,$b){
  $op=$b['offlineMutation']??null;$hash=hash('sha256',json_encode($b));
  if($op!==null){if(!is_string($op)||!preg_match('/^[a-f0-9-]{36}$/D',$op))err('Operação inválida.');foreach($s['rows'] as $x)foreach($x['offlineOps']??[] as $o)if($o['id']===$op&&$o['actor']===$u['id']){if($o['hash']!==$hash)err('Operação divergente.',409);return ['id'=>$x['id'],'rev'=>$o['rev'],'replayed'=>true];}}
  $idx=isset($b['id'])?orderIndex($s,(int)$b['id']):null;$old=$idx===null?[]:$s['rows'][$idx];
  if($idx!==null&&($b['rev']??null)!==$old['rev'])err('OS alterada por outro usuário.',409);
  $r=$old;
  foreach(explode(' ','cliente contato servico tecnico data valor situacao nota clienteId referencia condicoes informacoes relatorio tipo endereco equipamento marca modelo serie defeito diagnostico pecas garantia pagamento prioridade recebido custo inicio fim') as $k){$v=$b[$k]??$old[$k]??'';if(!is_string($v)||strlen($v)>2400)err('Campo inválido: '.$k);$r[$k]=trim($v);}
  if($r['cliente']===''||!in_array($r['situacao'],['Pendente','Aguardando aprovação','Aprovado','Em andamento','Aguardando pagamento','Concluído','Garantia','Cancelado','Agendada','Aberta','Concluída','Cancelada'],true))err('Cliente ou situação inválida.');
  if($u['role']==='technician')$r['tecnico']=$old['tecnico']??$u['name'];elseif(!$r['tecnico'])$r['tecnico']=$u['name'];
  clientCanAssign($s['ws']['clientes'],$r['clienteId'],(string)($old['clienteId']??''));
  $items=$b['itens']??$old['itens']??[];
  $mode=$b['precoModo']??$old['precoModo']??'vista';
  if(!in_array($mode,['vista','prazo'],true))err('Tabela de preço inválida.');
  $priced=priceOrder($items,$mode);
  if($priced['dual']){$items=$priced['items'];$r['valor']=fmt($priced['total']);$r['precoModo']=$mode;}
  if(money($old['recebido']??0)>0&&isset($old['precoModo'])&&$mode!==$old['precoModo'])err('Não é possível trocar a tabela de preço após recebimento.',409);
  $r['itens']=$items;

  if(money($r['recebido'])>money($r['valor']))err('Recebido acima do total.');
  if(!empty($old['entradas'])&&money($r['recebido'])<money($old['recebido']))err('Preserve a entrada registrada.',409);
  money($r['custo']);$r['checklist']=$b['checklist']??$old['checklist']??[];if(!is_array($r['checklist'])||count($r['checklist'])>40)err('Checklist inválido.');
  if($r['data']!==''&&(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$r['data'])||date('Y-m-d',strtotime($r['data']))!==$r['data']))err('Data inválida.',422);
  if($r['inicio']||$r['fim']){if(!$r['data']||!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D',$r['inicio'])||!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D',$r['fim'])||$r['fim']<=$r['inicio'])err('Horário inválido.',422);foreach($s['rows'] as $x)if(empty($x['excluidoEm'])&&$x['id']!==($old['id']??null)&&!in_array($x['situacao'],['Cancelado','Cancelada'])&&$x['tecnico']===$r['tecnico']&&$x['data']===$r['data']&&$x['inicio']<$r['fim']&&$x['fim']>$r['inicio'])err('Conflito de agenda.',422);}
  if($op!==null&&(money($r['recebido'])!==money($old['recebido']??0)||$r['pagamento']!==($old['pagamento']??'')))err('Pagamento exige conexão.',409);
  foreach($s['payments'] as $p)if($p['environment']==='production'&&$p['orderId']===($old['id']??null)&&$p['status']!=='CANCELLED')foreach(['cliente','clienteId','valor','recebido','pagamento','situacao','precoModo','itens'] as $k)if(($r[$k]??'')!==($old[$k]??''))err('OS possui cobrança Asaas.',409);
  $r['id']=$old['id']??$s['next']++;$r['rev']=($old['rev']??0)+1;$r['criado']=$old['criado']??now();$r['atualizado']=now();$r['criadoPor']=$old['criadoPor']??actor($u);$r['atualizadoPor']=actor($u);if($r['situacao']==='Concluído'&&($old['situacao']??'')!=='Concluído')$r['finalizadoPor']=actor($u);
  $r['historico']=array_slice(array_merge($old['historico']??[],[['quando'=>now(),'situacao'=>$r['situacao'],'nota'=>$r['nota'],'autor'=>actor($u),'acao'=>$idx===null?'Criou OS':'Editou OS']]),-100);
  if($op!==null){$r['offlineOps'][]=['id'=>$op,'actor'=>$u['id'],'hash'=>$hash,'rev'=>$r['rev']];}
  if($idx===null)$s['rows'][]=$r;else $s['rows'][$idx]=$r;audit($s,$u,$idx===null?'Criou OS':'Editou OS',['os'=>$r['id']]);unset($r['offlineOps']);return $r;
 }));
 err('Rota não encontrada.',404);
}
