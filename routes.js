const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'))
const base = path.join(dataDir, 'contas')
fs.mkdirSync(base, {recursive:true, mode:0o700})
const stages = ['Aberta','Agendada','Em execução','Aguardando cliente','Concluída','Cancelada','Pendente','Aguardando aprovação','Aprovado','Em andamento','Aguardando pagamento','Concluído','Garantia','Cancelado']
function filename(key) {
  return path.join(base,crypto.createHash('sha256').update(key).digest('hex')+'.json')
}
function save(file, data) {
  fs.writeFileSync(file+'.tmp', JSON.stringify(data), {mode:0o600})
  fs.renameSync(file+'.tmp',file)
}
module.exports = function(app) {
  app.get(['/agenda-pro','/agenda-pro/','/ea-tecnico-pro','/ea-tecnico-pro/'],(req,res)=>res.redirect(302,'/agenda-pro/index.html'))
  app.get('/os',(req,res,next)=>req.path==='/os'?res.redirect(302,'/os/'):next())
  app.get('/os/',(req,res)=>res.set('Cache-Control','no-cache').sendFile(path.join(__dirname,'public','index.html')))
  app.get('/os/:asset',(req,res)=>{
    const f=req.params.asset
    if(!['index.html','app.js','upgrade.js','clientes.js','billing.js','style.css','logo.svg','manifest.webmanifest','sw.js','pwa.js','offline.html','icon-192.png','icon-512.png','icon-180.png'].includes(f))return res.sendStatus(404)
    if(f==='manifest.webmanifest')res.type('application/manifest+json')
    if(f==='sw.js')res.type('application/javascript').set('Service-Worker-Allowed','/os/')
    res.set('Cache-Control','no-cache').sendFile(path.join(__dirname,'public',f))
  })


  app.use('/prumo/api',(req,res,next)=>{
    res.set('Cache-Control','no-store')
    if(req.method==='POST' && !req.is('application/json') && !(req.path.startsWith('/fotos/')&&req.is('image/jpeg'))) return res.sendStatus(415)
    next()
  })
  const workspace = path.join(dataDir,'workspaces')
  fs.mkdirSync(workspace,{recursive:true,mode:0o700})
  const auth=require('./auth').createAuth(base,path.join(dataDir,'auth'))
  const payments=require('./payments').createPayments({auth,base,workspace,dir:path.join(dataDir,'asaas'),save})
  auth.mount(app)
  app.use('/prumo/api',(req,res,next)=>{
    const a=auth.findSession(req),route=req.path;
    if(a&&route!=='/ordens'&&['POST','DELETE'].includes(req.method)&&/^\/(ordens|workspace|fotos|asaas)\b/.test(route)&&!route.startsWith('/asaas/webhook')){
      const detail={};if(Number.isInteger(req.body?.orderId))detail.os=req.body.orderId;else if(route.startsWith('/ordens')&&Number.isInteger(req.body?.id))detail.os=req.body.id;
      if(route==='/workspace'&&typeof req.body?.tipo==='string')detail.tipo=req.body.tipo.slice(0,30);
      res.on('finish',()=>{if(res.statusCode>=200&&res.statusCode<300)auth.audit(a,req.method+' '+route.replace(/\/[a-f0-9]{32}\.jpg$/,'/foto'),detail)})
    }
    next()
  })
  payments.mount(app)
  app.use('/prumo/api/workspace',(req,res,next)=>{
    const f=auth.resolve(req)
    if(!f)return res.sendStatus(401)
    req.workspace=path.join(workspace,path.basename(f))
    next()
  })
  const empty=()=>({rev:0,empresa:{},clientes:[],estoque:[],despesas:[],servicos:[]})
  const readWorkspace=f=>fs.existsSync(f)?{...empty(),...JSON.parse(fs.readFileSync(f))}:empty()
  app.get('/prumo/api/workspace',(req,res)=>res.json(readWorkspace(req.workspace)))
  app.post('/prumo/api/workspace',(req,res)=>{
    const current=readWorkspace(req.workspace),b=req.body||{}
    if(b.rev!==current.rev) return res.sendStatus(409)
    const schemas={clientes:['nome','contato','telefone','endereco','documento','nota'],estoque:['nome','codigo','quantidade','custo','preco'],despesas:['nome','data','valor','categoria'],servicos:['nome','descricao','preco']}
    const type=b.tipo
    if(auth.role(auth.findSession(req))!=='admin'&&(type!=='clientes'||b.excluir===true))return res.status(403).json({message:'Somente o administrador pode alterar essas configurações.'})
    if(type==='empresa'){
      if(!b.item||typeof b.item!=='object') return res.sendStatus(400)
      current.empresa=Object.fromEntries(['nome','documento','contato','endereco','pix','garantia'].map(k=>[k,String(b.item[k]??'').slice(0,300)]))
    }else{
      if(!Object.hasOwn(schemas,type)||!b.item||typeof b.item!=='object') return res.sendStatus(400)
      const list=current[type],i=list.findIndex(x=>x.id===b.item.id)
      if(b.excluir===true){if(i<0)return res.sendStatus(404);list.splice(i,1)}
      else{
        const item=Object.fromEntries(schemas[type].map(k=>[k,String(b.item[k]??'').trim().slice(0,300)]))
        if(!item.nome)return res.sendStatus(400)
        for(const k of ['quantidade','custo','preco','valor'])if(k in item&&(!/^\d{1,9}(\.\d{1,2})?$/.test(item[k])||Number(item[k])<0))return res.sendStatus(400)
        if(type==='clientes'){
          const prev=i>=0?list[i]:null
          if(b.item.telefone===undefined&&prev)item.telefone=prev.telefone||''
          const gps=b.item.localizacao===undefined?(prev&&prev.endereco===item.endereco?prev.localizacao:null):b.item.localizacao
          if(gps!=null){
            if(typeof gps!=='object'||!Number.isFinite(gps.lat)||Math.abs(gps.lat)>90||!Number.isFinite(gps.lng)||Math.abs(gps.lng)>180||(gps.precisao!==null&&(!Number.isFinite(gps.precisao)||gps.precisao<0||gps.precisao>100000)))return res.sendStatus(400)
            item.localizacao={lat:gps.lat,lng:gps.lng,precisao:gps.precisao,origem:gps.precisao===null?'manual':'gps',quando:b.item.localizacao===undefined?(gps.quando||new Date().toISOString()):new Date().toISOString()}
          }
        }
        item.id=i>=0?list[i].id:crypto.randomUUID()
        if(i>=0)list[i]=item;else{if(list.length>=2000)return res.sendStatus(413);list.push(item)}
      }
    }
    current.rev++;save(req.workspace,current);res.json(current)
  })
  const photoBase=path.join(dataDir,'photos')
  fs.mkdirSync(photoBase,{recursive:true,mode:0o700})
  const raw=require('express').raw({type:'image/jpeg',limit:'2mb'})
  app.use('/prumo/api/fotos/:order',(req,res,next)=>{
    const f=auth.resolve(req)
    if(!f)return res.sendStatus(401)
    if(!/^[0-9]{1,9}$/.test(req.params.order))return res.sendStatus(400)
    const rows=JSON.parse(fs.readFileSync(f))
    if(!rows.some(r=>r.id===Number(req.params.order)&&!r.excluidoEm))return res.sendStatus(404)
    req.photoDir=path.join(photoBase,path.basename(f,'.json'),req.params.order)
    next()
  })
  app.get('/prumo/api/fotos/:order',(req,res)=>{
    const ids=fs.existsSync(req.photoDir)?fs.readdirSync(req.photoDir).filter(x=>/^[a-f0-9]{32}[.]jpg$/.test(x)):[]
    res.json(ids)
  })
  app.post('/prumo/api/fotos/:order',raw,(req,res)=>{
    const b=req.body
    if(!Buffer.isBuffer(b)||b.length<4||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return res.sendStatus(400)
    fs.mkdirSync(req.photoDir,{recursive:true,mode:0o700})
    if(fs.readdirSync(req.photoDir).length>=8)return res.sendStatus(413)
    const name=crypto.randomBytes(16).toString('hex')+'.jpg'
    fs.writeFileSync(path.join(req.photoDir,name),b,{mode:0o600,flag:'wx'})
    res.status(201).json({name})
  })
  app.get('/prumo/api/fotos/:order/:name',(req,res)=>{
    if(!/^[a-f0-9]{32}[.]jpg$/.test(req.params.name))return res.sendStatus(400)
    const f=path.join(req.photoDir,req.params.name)
    if(!fs.existsSync(f))return res.sendStatus(404)
    res.type('image/jpeg').sendFile(f)
  })
  app.delete('/prumo/api/fotos/:order/:name',(req,res)=>{
    if(!/^[a-f0-9]{32}[.]jpg$/.test(req.params.name))return res.sendStatus(400)
    const f=path.join(req.photoDir,req.params.name)
    if(!fs.existsSync(f))return res.sendStatus(404)
    fs.unlinkSync(f);res.sendStatus(204)
  })
  app.post('/prumo/api/conta',(req,res)=>res.status(410).json({message:'Crie uma conta com e-mail e senha.'}))

  app.use('/prumo/api/ordens',(req,res,next)=>{
    const f=auth.resolve(req)
    if(!f)return res.sendStatus(401)
    req.file=f
    next()
  })
  app.get('/prumo/api/ordens',(req,res)=>res.json(JSON.parse(fs.readFileSync(req.file)).filter(r=>!r.excluidoEm)))
  app.post('/prumo/api/ordens/apagar',auth.requireAdmin,(req,res)=>{
    const b=req.body||{},rows=JSON.parse(fs.readFileSync(req.file))
    if(!Number.isInteger(b.id)||!Number.isInteger(b.rev)||b.confirm!==true)return res.sendStatus(400)
    const row=rows.find(r=>r.id===b.id&&!r.excluidoEm)
    if(!row)return res.sendStatus(404)
    if(row.rev!==b.rev)return res.status(409).json({message:'Pedido alterado. Atualize a lista antes de apagar.'})
    const reason=payments.protectDelete(req.file,row)
    if(reason)return res.status(409).json({message:reason})
    row.excluidoPor=auth.actor(auth.findSession(req));row.excluidoEm=new Date().toISOString();row.atualizado=row.excluidoEm;row.rev++
    save(req.file,rows)
    res.json({ok:true,id:row.id})
  })
  app.post('/prumo/api/ordens',(req,res)=>{
    const rows=JSON.parse(fs.readFileSync(req.file))
    const b=req.body||{}
    const fields=['cliente','contato','servico','tecnico','data','valor','situacao','nota']
    if(fields.some(k=>typeof b[k]!=='string'||b[k].length>600)||!b.cliente.trim()||!stages.includes(b.situacao)||!/^([0-9]{4}-[0-9]{2}-[0-9]{2})?$/.test(b.data)||!/^([0-9]{1,9}([.][0-9]{1,2})?)?$/.test(b.valor)) return res.sendStatus(400)
    const prior=b.id?rows.find(r=>r.id===b.id):null
    if(b.id&&(!prior||prior.excluidoEm)) return res.sendStatus(404)
    if(prior&&prior.rev!==b.rev) return res.sendStatus(409)
    if(!prior&&rows.length>=10000) return res.sendStatus(413)
    const actor=auth.actor(auth.findSession(req))
    const row=Object.fromEntries(fields.map(k=>[k,b[k].trim()]))
    if(actor.role==='technician')row.tecnico=prior?.tecnico||actor.nome
    else if(!row.tecnico)row.tecnico=actor.nome
    row.criadoPor=prior?.criadoPor||actor
    row.atualizadoPor=actor
    row.finalizadoPor=prior?.finalizadoPor||null
    if(['Concluído','Concluída'].includes(row.situacao)&&!['Concluído','Concluída'].includes(prior?.situacao))row.finalizadoPor=actor

    const extra=['clienteId','referencia','condicoes','informacoes','relatorio','tipo','endereco','equipamento','marca','modelo','serie','defeito','diagnostico','pecas','garantia','pagamento','prioridade','recebido','custo']
    for(const k of extra){
      const v=b[k]===undefined?(prior?.[k]||''):b[k]
      if(typeof v!=='string'||v.length>600)return res.sendStatus(400)
      if(['recebido','custo'].includes(k)&&!/^([0-9]{1,9}([.][0-9]{1,2})?)?$/.test(v))return res.sendStatus(400)
      row[k]=v.trim()
    }
    const items=b.itens===undefined?(prior?.itens||[]):b.itens
    if(!Array.isArray(items)||items.length>40)return res.sendStatus(400)
    row.itens=[]
    let total=0
    for(const i of items){
      if(!i||typeof i!=='object'||!['Serviços','Peças','Frete','Outras taxas'].includes(i.tipo)||typeof i.nome!=='string'||!i.nome.trim()||i.nome.length>160||typeof i.quantidade!=='number'||!Number.isFinite(i.quantidade)||i.quantidade<=0||i.quantidade>100000||!Number.isInteger(i.precoCentavos)||i.precoCentavos<0||i.precoCentavos>99999999)return res.sendStatus(400)
      total+=Math.round(i.quantidade*i.precoCentavos)
      row.itens.push({tipo:i.tipo,nome:i.nome.trim(),quantidade:i.quantidade,precoCentavos:i.precoCentavos})
    }
    if(total>99999999900)return res.sendStatus(400)
    if(row.itens.length)row.valor=(total/100).toFixed(2)
    const checks=b.checklist===undefined?(prior?.checklist||[]):b.checklist
    if(!Array.isArray(checks)||checks.length>40||checks.some(i=>!i||typeof i.texto!=='string'||!i.texto.trim()||i.texto.length>160||typeof i.feito!=='boolean'))return res.sendStatus(400)
    row.checklist=checks.map(i=>({texto:i.texto.trim(),feito:i.feito}))
    if(row.clienteId){
      const workspaceFile=path.join(workspace,path.basename(req.file))
      const clients=readWorkspace(workspaceFile).clientes
      if(!clients.some(c=>c.id===row.clienteId))row.clienteId=''
    }
    const normalized=v=>String(v||'').trim().toLocaleLowerCase('pt-BR')
    const sameClient=prior&&normalized(row.endereco)===normalized(prior.endereco)&&((row.clienteId&&row.clienteId===prior.clienteId)||(!prior.clienteId&&normalized(row.cliente)===normalized(prior.cliente)&&normalized(row.contato)===normalized(prior.contato)))
    const gps=sameClient?prior.localizacao:null
    if(gps!=null){
      if(typeof gps!=='object'||!Number.isFinite(gps.lat)||Math.abs(gps.lat)>90||!Number.isFinite(gps.lng)||Math.abs(gps.lng)>180||!Number.isFinite(gps.precisao)||gps.precisao<0||gps.precisao>100000)return res.sendStatus(400)
      row.localizacao={lat:gps.lat,lng:gps.lng,precisao:gps.precisao,quando:gps.quando||new Date().toISOString()}
    }
    row.criado=prior?.criado||prior?.historico?.[0]?.quando||new Date().toISOString()
    row.atualizado=new Date().toISOString()
    row.inicio=b.inicio===undefined?(prior?.inicio||''):b.inicio
    row.fim=b.fim===undefined?(prior?.fim||''):b.fim
    const time=/^([01][0-9]|2[0-3]):[0-5][0-9]$/
    if(row.inicio||row.fim){
      if(!row.data||!time.test(row.inicio)||!time.test(row.fim)||row.fim<=row.inicio) return res.sendStatus(422)
      const who=s=>s.trim().toLocaleLowerCase('pt-BR')
      if(row.tecnico&&!['Cancelada','Cancelado'].includes(row.situacao)&&rows.some(r=>!r.excluidoEm&&r.id!==prior?.id&&!['Cancelada','Cancelado'].includes(r.situacao)&&r.data===row.data&&who(r.tecnico)===who(row.tecnico)&&r.inicio<row.fim&&r.fim>row.inicio)) return res.sendStatus(422)
    }
    const protectedError=payments.protectOrder(req.file,prior,row)
    if(protectedError)return res.status(409).json({message:protectedError})
    Object.assign(row,{id:prior?.id||rows.reduce((max,r)=>Math.max(max,r.id),0)+1,rev:(prior?.rev||0)+1,historico:[...(prior?.historico||[]),{quando:new Date().toISOString(),situacao:row.situacao,nota:row.nota,autor:actor,acao:prior?'Editou OS':'Criou OS'}].slice(-100)})
    if(prior) rows[rows.indexOf(prior)]=row
    else rows.push(row)
    save(req.file,rows)
    auth.audit(auth.findSession(req),prior?'Editou OS':'Criou OS',{os:row.id,situacao:row.situacao})
    res.json(row)
  })
}
