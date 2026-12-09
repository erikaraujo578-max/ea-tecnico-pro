<?php
declare(strict_types=1);
// Fiscal drafts are commercial records, not authorized fiscal documents.
function fiscalEnabled(array $s):bool{return ($s['fiscalConfig']['enabled']??false)===true;}
function fiscalEligible(array $r):bool{return in_array($r['situacao']??'',['Concluído','Concluída','Aguardando pagamento'],true)&&is_numeric($r['valor']??null)&&(float)$r['valor']>0;}
function fiscalTerms(array $s,array $r):array{
 $p=[];foreach($s['payments']??[] as $x)if($x['orderId']===$r['id']&&$x['environment']==='production'&&$x['status']!=='CANCELLED')$p[]=['id'=>$x['id'],'method'=>$x['method'],'amount'=>$x['amount'],'count'=>$x['count'],'dueDate'=>$x['dueDate'],'entry'=>$x['entry']??null,'parts'=>array_map(fn($v)=>array_intersect_key($v,array_flip(['id','number','amount','dueDate'])),$x['parts']??[])];
 return ['id'=>$r['id'],'cliente'=>$r['cliente'],'clienteId'=>$r['clienteId']??'','endereco'=>$r['endereco']??'','valor'=>$r['valor'],'pagamento'=>$r['pagamento']??'','precoModo'=>$r['precoModo']??'vista','itens'=>$r['itens']??[],'servico'=>$r['servico']??'','entradas'=>$r['entradas']??[],'payments'=>$p];
}
function fiscalPlan(array $s,array $r):array{
 $terms=fiscalTerms($s,$r);$hash=signatureHash($terms);$groups=['NFCe'=>[],'NFSe'=>[]];$total=0;$problems=[];
 foreach($terms['itens'] as $it){
  $kind=match($it['tipo']??''){'Peças'=>'NFCe','Serviços'=>'NFSe',default=>null};
  if(!$kind){$problems[]='Item sem classificação produto/serviço.';continue;}
  $amount=(int)round($it['quantidade']*$it['precoCentavos']);$total+=$amount;$it['amountCents']=$amount;$groups[$kind][]=$it;
 }
 if(!$total||$total!==money($r['valor']))$problems[]='Informe os itens e confira o total antes da emissão.';
 $signature=null;
 foreach(array_reverse($s['signatures'][(string)$r['id']]??[]) as $sig){
  if(($sig['document']['kind']??'')!=='canhoto'||empty($sig['accepted']))continue;
  $doc=$sig['document'];$copy=$sig;$integrity=$copy['integrity']??'';unset($copy['integrity']);
  if(!hash_equals($integrity,signatureHash($copy)))continue;
  if(($doc['fiscalTermsHash']??'')===$hash){$signature=$sig['id'];break;}
 }
 $requires=$terms['pagamento']==='A prazo'||$terms['payments']!==[];
 if($requires){$active=array_values(array_filter($s['payments']??[],fn($x)=>$x['orderId']===$r['id']&&$x['environment']==='production'&&$x['status']!=='CANCELLED'));
  foreach($active as $x){
   if(empty($x['id'])||!in_array($x['status'],['PENDING','OVERDUE','PARTIAL','RECEIVED','RECEIVED_IN_CASH'],true))$problems[]='Cobrança ainda não confirmada. Consulte o Asaas.';
   if($x['count']>1&&(count($x['parts']??[])!==$x['count']||array_filter($x['parts']??[],fn($part)=>!in_array($part['status']??'PENDING',['PENDING','OVERDUE','RECEIVED','RECEIVED_IN_CASH','CONFIRMED'],true))))$problems[]='Parcelamento incompleto, cancelado ou divergente. Revise o saldo antes de emitir.';
  }
 }if(!$requires&&money($r['recebido']??0)!==money($r['valor']))$problems[]='Pagamento à vista ainda não confirmado.';if($requires&&!$terms['payments'])$problems[]='Não há boletos de produção confirmados.';
 return ['orderId'=>$r['id'],'terms'=>$terms,'hash'=>$hash,'groups'=>array_filter($groups),'totalCents'=>$total,'needsSignature'=>$requires&&!$signature,'signatureId'=>$signature,'problems'=>array_values(array_unique($problems))];
}
function fiscalPrepare(array &$s,array $r):?array{
 if(!fiscalEnabled($s))return null;if(!fiscalEligible($r)){if(isset($s['fiscalJobs'][(string)$r['id']])&&!in_array($s['fiscalJobs'][(string)$r['id']]['status'],['TRANSMITINDO','INCERTO','AUTORIZADO_TESTE','REJEITADO_TESTE'],true)){$s['fiscalJobs'][(string)$r['id']]['status']='OS_INELEGIVEL';}return null;}
 $id=(string)$r['id'];$old=$s['fiscalJobs'][$id]??null;
 if($old&&in_array($old['status'],['TRANSMITINDO','INCERTO','AUTORIZADO_TESTE','REJEITADO_TESTE'],true))return $old;
 $plan=fiscalPlan($s,$r);$status=$plan['needsSignature']?'ASSINATURA_PENDENTE':($plan['problems']?'REVISAR_ITENS':'PRONTO_REVISAO');
 if($old&&$old['plan']['hash']===$plan['hash']&&$old['status']===$status&&$old['plan']['signatureId']===$plan['signatureId']&&$old['plan']['problems']===$plan['problems'])return $old;
 $job=['id'=>$old['id']??uid(),'status'=>$status,'createdAt'=>$old['createdAt']??now(),'updatedAt'=>now(),'plan'=>$plan,'environment'=>'homologacao'];
 $s['fiscalJobs'][$id]=$job;return $job;
}
function fiscalAfterMutation(array &$s,array $before):void{
 if(!fiscalEnabled($s))return;
 foreach($s['rows'] as $r){if(!empty($r['excluidoEm']))continue;$id=(string)$r['id'];$prior=$before[$id]??null;
  if($prior!==null&&$prior['rev']===$r['rev']&&!isset($s['fiscalJobs'][$id]))continue;
  if(isset($s['fiscalJobs'][$id])||($prior===null||!fiscalEligible($prior))&&fiscalEligible($r)){try{fiscalPrepare($s,$r);}catch(Throwable $e){error_log('Fiscal: revisão pendente para OS');}}
 }
}
function fiscalPublic(array $job):array{unset($job['signedXml'],$job['authorizedXml'],$job['response']);return $job;}
function fiscalReview(array $s,array $job,array $r):array{
 if(!in_array($job['status'],['TRANSMITINDO','INCERTO','AUTORIZADO_TESTE','REJEITADO_TESTE'],true)){
  if(!fiscalEligible($r)){$job['status']='OS_INELEGIVEL';}
  else{$p=fiscalPlan($s,$r);$job['plan']=$p;$job['status']=$p['needsSignature']?'ASSINATURA_PENDENTE':($p['problems']?'REVISAR_ITENS':'PRONTO_REVISAO');}
 }
 $issues=[];$p=$job['plan'];
 if(!fiscalEnabled($s))$issues[]='Módulo desativado.';
 if(!fiscalEligible($r))$issues[]='OS não está elegível.';
 if(empty($s['fiscalConfig']['issuer']))$issues[]='Configure o emitente no menu Fiscal.';
 if(!is_file('/opt/ea-fiscal-lib/vendor/autoload.php')||!extension_loaded('dom')||!extension_loaded('soap'))$issues[]='Biblioteca fiscal ou extensões PHP ausentes.';
 if(array_keys($p['groups'])!==['NFCe'])$issues[]='XML local disponível somente para OS exclusivamente de mercadorias.';
 foreach($p['groups']['NFCe']??[] as $it)if(empty($s['fiscalConfig']['profiles'][$it['catalogId']??'']))$issues[]='Perfil fiscal ausente: '.$it['nome'];
 if($p['needsSignature'])$issues[]='Canhoto da condição comercial atual ainda não assinado.';
 $job['draftIssues']=array_values(array_unique(array_merge($issues,$p['problems'])));
 $job['draftReady']=$job['status']==='PRONTO_REVISAO'&&!$job['draftIssues'];
 return fiscalPublic($job);
}
function fiscalList(array $s):array{
 $rows=array_column($s['rows'],null,'id');$out=[];
 foreach($s['fiscalJobs']??[] as $id=>$job){if(isset($rows[$id])&&empty($rows[$id]['excluidoEm']))$out[]=fiscalReview($s,$job,$rows[$id]);}
 usort($out,fn($a,$b)=>strcmp($b['updatedAt'],$a['updatedAt']));
 return $out;
}
function fiscalLib():void{
 $p='/opt/ea-fiscal-lib/vendor/autoload.php';
 if(!is_file($p)||!extension_loaded('dom')||!extension_loaded('soap'))err('Biblioteca fiscal não instalada nesta hospedagem.',503);
 require_once $p;
}
function fiscalConfigView(array $s,string $team):array{
 return ['enabled'=>fiscalEnabled($s),'environment'=>'homologacao','library'=>is_file('/opt/ea-fiscal-lib/vendor/autoload.php'),'certificateConfigured'=>false,'profiles'=>(object)($s['fiscalConfig']['profiles']??[]),'issuer'=>$s['fiscalConfig']['issuer']??null,'team'=>$team];
}
function fiscalIssuer(array $b):array{
 $out=[];foreach(['cnpj','ie','razao','logradouro','numero','bairro','municipio','cMun','cep','serie','nextNumber','respCnpj','respNome','respEmail','respFone'] as $k){$v=trim((string)($b[$k]??''));if($v===''||strlen($v)>160)err('Preencha '.$k.'.');$out[$k]=$v;}
 foreach(['cnpj'=>14,'respCnpj'=>14,'cMun'=>7,'cep'=>8] as $k=>$n)if(!preg_match('/^\d{'.$n.'}$/D',$out[$k]))err('Campo inválido: '.$k);
 if(!str_starts_with($out['cMun'],'31')||!preg_match('/^\d{13}$/D',$out['ie'])||!preg_match('/^\d{1,3}$/D',$out['serie'])||!preg_match('/^[1-9]\d{0,8}$/D',$out['nextNumber'])||!filter_var($out['respEmail'],FILTER_VALIDATE_EMAIL)||!preg_match('/^\d{10,14}$/D',$out['respFone']))err('Dados fiscais MG inválidos.');
 $out['serie']=(int)$out['serie'];$out['nextNumber']=(int)$out['nextNumber'];return $out;
}
function fiscalProfile(array $b):array{
 $p=[];foreach(['ncm','cfop','orig','csosn','pis','cofins','uCom','codigo','vTotTrib'] as $k){$p[$k]=trim((string)($b[$k]??''));}
 if(!preg_match('/^\d{8}$/D',$p['ncm'])||$p['cfop']!=='5102'||!preg_match('/^[0-8]$/D',$p['orig'])||$p['csosn']!=='102'||$p['pis']!=='49'||$p['cofins']!=='49'||!preg_match('/^[A-Za-z0-9]{1,6}$/D',$p['uCom'])||!preg_match('/^[A-Za-z0-9_.-]{1,60}$/D',$p['codigo'])||!preg_match('/^\d{1,3}(?:\.\d{1,2})?$/D',$p['vTotTrib'])||(float)$p['vTotTrib']>100)err('Perfil não suportado. Homologação limitada a revenda interna Simples CSOSN 102, PIS/COFINS 49 sem valor, com percentual aproximado informado pelo contador.');
 return $p;
}
function fiscalBuild(array $job,array $issuer,array $profiles,int $number,string $issued,string $code):array{
 fiscalLib();$plan=$job['plan'];$terms=$plan['terms'];
 if($plan['problems']||$plan['needsSignature']||array_keys($plan['groups'])!==['NFCe'])err('Este emissor de teste suporta apenas mercadorias, sem serviços na mesma OS.',409);
 $total=$plan['totalCents'];$mk=new \NFePHP\NFe\Make('PL_010_V1.30');
 $tag=fn($name,$v)=>$mk->$name((object)$v);
 $tag('taginfNFe',['versao'=>'4.00']);
 $tag('tagide',['cUF'=>31,'cNF'=>$code,'natOp'=>'Venda de mercadoria','mod'=>65,'serie'=>$issuer['serie'],'nNF'=>$number,'dhEmi'=>$issued,'tpNF'=>1,'idDest'=>1,'cMunFG'=>$issuer['cMun'],'tpImp'=>4,'tpEmis'=>1,'tpAmb'=>2,'finNFe'=>1,'indFinal'=>1,'indPres'=>1,'procEmi'=>0,'verProc'=>'EATECH-82','cDV'=>0]);
 $tag('tagemit',['CNPJ'=>$issuer['cnpj'],'xNome'=>$issuer['razao'],'IE'=>$issuer['ie'],'CRT'=>1]);
 $tag('tagenderEmit',['xLgr'=>$issuer['logradouro'],'nro'=>$issuer['numero'],'xBairro'=>$issuer['bairro'],'cMun'=>$issuer['cMun'],'xMun'=>$issuer['municipio'],'UF'=>'MG','CEP'=>$issuer['cep'],'cPais'=>1058,'xPais'=>'BRASIL']);
 $trib=0;
 foreach($plan['groups']['NFCe'] as $i=>$it){
  $profile=$profiles[$it['catalogId']??'']??null;if(!$profile)err('Cadastre o perfil fiscal de todos os produtos (inclusive código interno).',409);
  $p=fiscalProfile($profile);$n=$i+1;$value=fmt($it['amountCents']);$approx=(int)round($it['amountCents']*(float)$p['vTotTrib']/100);$trib+=$approx;
  $tag('tagprod',['item'=>$n,'cProd'=>$p['codigo'],'cEAN'=>'SEM GTIN','xProd'=>$n===1?'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL':$it['nome'],'NCM'=>$p['ncm'],'CFOP'=>$p['cfop'],'uCom'=>$p['uCom'],'qCom'=>$it['quantidade'],'vUnCom'=>fmt($it['precoCentavos']),'vProd'=>$value,'cEANTrib'=>'SEM GTIN','uTrib'=>$p['uCom'],'qTrib'=>$it['quantidade'],'vUnTrib'=>fmt($it['precoCentavos']),'indTot'=>1]);
  $tag('tagimposto',['item'=>$n,'vTotTrib'=>fmt($approx)]);
  $tag('tagICMSSN',['item'=>$n,'orig'=>$p['orig'],'CSOSN'=>$p['csosn']]);
  $tag('tagPIS',['item'=>$n,'CST'=>$p['pis'],'vBC'=>'0.00','pPIS'=>'0.00','vPIS'=>'0.00']);
  $tag('tagCOFINS',['item'=>$n,'CST'=>$p['cofins'],'vBC'=>'0.00','pCOFINS'=>'0.00','vCOFINS'=>'0.00']);
 }
 $tag('tagICMSTot',['vProd'=>fmt($total),'vNF'=>fmt($total),'vTotTrib'=>fmt($trib)]);
 $tag('tagtransp',['modFrete'=>9]);$tag('tagpag',[]);
 $pay=[];$entries=$terms['entradas'];$parts=$terms['payments'];
 if($parts){
  if(count($parts)!==1||$parts[0]['method']!=='BOLETO'||empty($parts[0]['id'])||($parts[0]['count']>1&&count($parts[0]['parts'])!==$parts[0]['count']))err('Confirme a emissão de todos os boletos antes de preparar o teste.',409);
  foreach($entries as $e){$type=match($e['method']){'Pix'=>'17','Dinheiro'=>'01',default=>null};if(!$type)err('Forma de entrada não suportada.');$pay[]=['tPag'=>$type,'vPag'=>fmt($e['amountCents']),'indPag'=>0]+($type==='17'?['tpIntegra'=>2]:[]);}
  $pay[]=['tPag'=>'15','vPag'=>fmt($parts[0]['amount']),'indPag'=>1];
 }else{
  $type=match($terms['pagamento']){'Pix'=>'17','Dinheiro'=>'01',default=>null};
  if(!$type)err('Este perfil de teste aceita Pix, dinheiro ou boleto. Cartão requer dados fiscais próprios.',409);
  $pay[]=['tPag'=>$type,'vPag'=>fmt($total),'indPag'=>0]+($type==='17'?['tpIntegra'=>2]:[]);
 }
 if(array_sum(array_map(fn($p)=>money($p['vPag']),$pay))!==$total)err('Formas de pagamento não correspondem ao total.',409);
 foreach($pay as $p)$tag('tagdetPag',$p);
 $tag('taginfRespTec',['CNPJ'=>$issuer['respCnpj'],'xContato'=>$issuer['respNome'],'email'=>$issuer['respEmail'],'fone'=>$issuer['respFone']]);
 $xml=$mk->getXML();if(!$xml||$mk->getErrors())err('XML fiscal incompleto. Confira os dados do perfil.',422);
 return ['xml'=>$xml,'key'=>$mk->getChave()];
}
function handleFiscal(string $route,string $method,array $u,array $b):never{
 $t=$u['team'];
 if($route==='fiscal/config'&&$method==='GET'){admin($u);out(fiscalConfigView(state($t),$t));}
 if($route==='fiscal/config'&&$method==='POST'){
  admin($u);if(!is_bool($b['enabled']??null))err('Estado inválido.');
  out(mutate($t,function(&$s)use($b,$t,$u){
   $s['fiscalConfig']['enabled']=$b['enabled'];
   if(isset($b['issuer'])){$issuer=fiscalIssuer($b['issuer']);$old=$s['fiscalConfig']['issuer']??null;if($old&&($old['cnpj']!==$issuer['cnpj']||$old['serie']!==$issuer['serie']||$issuer['nextNumber']<$old['nextNumber'])&&(!empty($s['fiscalJobs'])||!empty($s['fiscalConfig']['credential'])))err('Preserve emitente, série e numeração fiscal.',409);$s['fiscalConfig']['issuer']=$issuer;}
   audit($s,$u,'Configurou módulo fiscal de homologação');return fiscalConfigView($s,$t);
  }));
 }
 if($route==='fiscal/perfil'&&$method==='POST'){admin($u);$id=$b['catalogId']??'';$p=fiscalProfile($b);out(mutate($t,function(&$s)use($id,$p,$t){if(!in_array($id,array_column($s['ws']['estoque'],'id'),true))err('Produto inexistente.',404);$s['fiscalConfig']['profiles'][$id]=$p;return fiscalConfigView($s,$t);}));}
 if($route==='fiscal/lista'&&$method==='GET'){$s=state($t);out(['enabled'=>fiscalEnabled($s),'jobs'=>fiscalList($s)]);}
 if(!preg_match('~^fiscal/([1-9]\d*)(?:/(preparar|rascunho|xml|pdf|enviar|consultar|canhoto))?$~D',$route,$m))err('Rota fiscal inválida.',404);
 $id=(int)$m[1];$action=$m[2]??'';$s=state($t);$r=$s['rows'][orderIndex($s,$id)];$job=$s['fiscalJobs'][(string)$id]??null;
 if($action===''&&$method==='GET')out(['enabled'=>fiscalEnabled($s),'job'=>$job?fiscalReview($s,$job,$r):null,'eligible'=>fiscalEligible($r)]);
 if($action==='preparar'&&$method==='POST'){out(mutate($t,function(&$s)use($id){$r=$s['rows'][orderIndex($s,$id)];$j=fiscalPrepare($s,$r);if(!$j)err('Ative o fiscal e finalize o atendimento primeiro.',409);return fiscalReview($s,$j,$r);}));}
 if(!$job)err('Solicitação fiscal inexistente.',404);
 $job=array_merge($job,fiscalReview($s,$job,$r));
 if($action==='rascunho'&&$method==='GET'){
  admin($u);if(!$job['draftReady'])err('Solicitação não está pronta para revisão.',409);
  $issuer=$s['fiscalConfig']['issuer']??null;if(!$issuer)err('Configure o emitente.',409);
  $plan=fiscalPlan($s,$r);if($plan['hash']!==$job['plan']['hash']||$plan['needsSignature']||$plan['problems'])err('Atualize a solicitação fiscal.',409);
  try{$made=fiscalBuild($job,$issuer,$s['fiscalConfig']['profiles']??[],$issuer['nextNumber'],date('c'),'48273916');}catch(RuntimeException $e){if($e->getCode()>=400&&$e->getCode()<600)throw $e;err('Revise os dados fiscais do produto e do emitente.',422);}catch(Throwable $e){err('Revise os dados fiscais do produto e do emitente.',422);}
  header('Content-Type: application/xml');header('Content-Disposition: attachment; filename="RASCUNHO-SEM-VALOR-FISCAL-os-'.$id.'.xml"');echo $made['xml'];exit;
 }
 if($action==='canhoto'&&$method==='GET'){foreach($s['signatures'][(string)$id]??[] as $sig)if($sig['id']===$job['plan']['signatureId']){$copy=$sig;$hash=$copy['integrity']??'';unset($copy['integrity']);if(!hash_equals($hash,signatureHash($copy)))err('Integridade do canhoto divergente.',409);out($sig);}err('Canhoto não localizado.',404);}
 if(in_array($action,['xml','pdf'],true)&&$method==='GET'){
  if($job['status']!=='AUTORIZADO_TESTE'||empty($job['authorizedXml']))err('Nenhum documento fiscal autorizado em homologação.',409);
  if($action==='xml'){header('Content-Type: application/xml');header('Content-Disposition: attachment; filename="nfce-homologacao-'.$id.'.xml"');echo $job['authorizedXml'];exit;}
  fiscalLib();$pdf=(new \NFePHP\DA\NFe\Danfce($job['authorizedXml']))->render();header('Content-Type: application/pdf');header('Content-Disposition: attachment; filename="danfe-homologacao-'.$id.'.pdf"');echo $pdf;exit;
 }
 admin($u);if($method!=='POST'||($b['confirm']??false)!==true)err('Confirme a operação de homologação.');
 $issuer=$s['fiscalConfig']['issuer']??null;if(!$issuer||!fiscalEnabled($s))err('Configure o emitente fiscal.',409);
 if($action==='enviar'){
  if($job['status']!=='PRONTO_REVISAO')err('Revise a solicitação fiscal.',409);
  err('Transmissão SEFAZ indisponível: o certificado e a integração ainda precisam ser validados em homologação.',503);
 }
 if($action==='consultar')err('Consulta SEFAZ ainda não disponível.',503);
 err('Ação fiscal inválida.',404);
}
