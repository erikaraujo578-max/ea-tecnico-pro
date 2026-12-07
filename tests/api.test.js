const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
test('instalação independente, contas, convites e isolamento',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ea-test-'));process.env.DATA_DIR=dir;const server=require('../server').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const root='http://127.0.0.1:'+server.address().port;const password=crypto.randomBytes(16).toString('hex');
 async function call(key,p,b,status=200){const r=await fetch(root+'/prumo/api/'+p,{method:b?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});const t=await r.text();assert.equal(r.status,status);try{return JSON.parse(t)}catch{return t}}
 try{
 assert.equal((await fetch(root+'/os/')).status,200);
 assert.equal((await fetch(root+'/os/manifest.webmanifest')).status,200);
 const a=(await call('','auth/register',{email:'owner@example.invalid',name:'Admin teste',password},201)).key;
 const invite=await call(a,'team/invite',{});
 const t=(await call('','auth/register',{email:'tech@example.invalid',name:'Técnico teste',password,invite:invite.token},201)).key;
 assert.equal((await call(t,'auth/status')).role,'technician');
 await call(t,'team/invite',{},403);
 await call('','auth/register',{email:'replay@example.invalid',name:'Reuso',password,invite:invite.token},410);
 const w=await call(t,'workspace');
 await call(t,'workspace',{rev:w.rev,tipo:'empresa',item:{nome:'Teste'}},403);
 const o=await call(t,'ordens',{cliente:'Cliente fictício',contato:'',servico:'Teste',tecnico:'Outro',data:'',valor:'100',situacao:'Pendente',nota:''});
 assert.equal(o.tecnico,'Técnico teste');assert.equal((await call(a,'ordens')).length,1);
 const other=(await call('','auth/register',{email:'other@example.invalid',name:'Outra empresa',password},201)).key;assert.equal((await call(other,'ordens')).length,0);
 }finally{await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true})}
});
