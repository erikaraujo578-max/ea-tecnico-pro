const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
test('instalação independente e fluxo principal',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ea-test-'));
 process.env.DATA_DIR=dir;
 const server=require('../server').listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port;
 let key='';
 async function call(route,body){return fetch(base+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:body?JSON.stringify(body):undefined})}
 try{
 assert.equal((await call('/health')).status,200);
 assert.equal((await call('/agenda-pro/index.html')).status,200);
 assert.equal((await call('/prumo/api/ordens')).status,401);
 key=(await (await call('/prumo/api/conta',{})).json()).key;
 let w=await (await call('/prumo/api/workspace')).json();
 w=await (await call('/prumo/api/workspace',{rev:w.rev,tipo:'clientes',item:{nome:'Cliente exemplo',endereco:'Rua Exemplo, 10',localizacao:{lat:0,lng:0,precisao:null}}})).json();
 assert.equal(w.clientes[0].localizacao.origem,'manual');
 const data={cliente:'Cliente exemplo',clienteId:w.clientes[0].id,contato:'',endereco:'Rua Exemplo, 10',servico:'',tecnico:'',data:'',valor:'',situacao:'Pendente',nota:'',itens:[],checklist:[]};
 const response=await call('/prumo/api/ordens',data);assert.equal(response.status,200);
 const order=await response.json();assert.equal(order.itens.length,0);
 const result=await call('/prumo/api/ordens',{...data,id:order.id,rev:order.rev,situacao:'Concluído',itens:[{tipo:'Serviços',nome:'Instalação',quantidade:2,precoCentavos:7500}]});
 assert.equal(result.status,200);assert.equal((await result.json()).valor,'150.00');
 assert.equal((await call('/prumo/api/ordens',{...data,id:order.id,rev:order.rev})).status,409);
 }finally{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
});
