'use strict';
(function(root){
 function cents(v){const n=Number(v||0);return Number.isFinite(n)?Math.round(n*100):0}
 function normalized(v){return ({'Aberta':'Pendente','Em execução':'Em andamento','Aguardando cliente':'Aguardando aprovação','Concluída':'Concluído','Cancelada':'Cancelado'})[v]||v}
 function reportOrders(orders,filters={}){
  return orders.filter(r=>{
   const d=String(r.criado||r.data||'').slice(0,10),status=normalized(r.situacao);
   return !r.excluidoEm&&(!filters.from||d>=filters.from)&&(!filters.to||d<=filters.to)&&(!filters.technician||r.tecnico===filters.technician)&&(!filters.status||status===filters.status)
  })
 }
 function reportStats(orders){
  const valid=orders.filter(r=>normalized(r.situacao)!=='Cancelado');
  const result={count:orders.length,completed:0,cancelled:orders.length-valid.length,quoted:0,received:0,pending:0,cost:0};
  for(const r of valid){const amount=cents(r.valor),received=cents(r.recebido);result.quoted+=amount;result.received+=received;result.pending+=Math.max(0,amount-received);result.cost+=cents(r.custo);if(normalized(r.situacao)==='Concluído')result.completed++}
  result.margin=result.received-result.cost;return result
 }
 const service={reportOrders,reportStats};
 if(typeof module==='object'&&module.exports)module.exports=service;else root.CenterReports=service;
})(typeof globalThis!=='undefined'?globalThis:this);
