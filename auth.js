'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const safeEq=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const read=(f,fallback)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):fallback;
const write=(f,data)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(data),{mode:0o600});fs.renameSync(f+'.tmp',f)};
function createAuth(base,dir){
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const file=path.join(dir,'accounts.json'),sessionFile=path.join(dir,'sessions.json'),sessions=new Map(Object.entries(read(sessionFile,{}))),attempts=new Map();
 const persist=()=>write(sessionFile,Object.fromEntries(sessions));
 const cookieName='ea_os_session',cookieOptions={httpOnly:true,secure:true,sameSite:'strict',path:'/prumo/api'},cookieAge=400*24*60*60*1000;
 const accounts=()=>read(file,[]);
 const role=a=>a?.role==='technician'?'technician':'admin';
 const name=a=>a?.name||a?.email||'Administrador';
 const actor=a=>({id:a.id,nome:name(a),role:role(a)});
 const invitesFile=path.join(dir,'invites.json');
 const auditDir=path.join(dir,'audit');fs.mkdirSync(auditDir,{recursive:true,mode:0o700});
 const audit=(a,action,detail={})=>{try{fs.appendFileSync(path.join(auditDir,a.team+'.jsonl'),JSON.stringify({quando:new Date().toISOString(),...actor(a),acao:action,...detail})+'\\n',{mode:0o600})}catch(e){console.error('EA audit write failed',e.code)}};
 const requireAdmin=(req,res,next)=>{const a=findSession(req);if(!a)return res.sendStatus(401);if(role(a)!=='admin')return res.status(403).json({message:'Somente o administrador pode realizar esta ação.'});next()};
 const cleanName=v=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,100):'';
 const profile=a=>({email:a.email,name:name(a),role:role(a),id:a.id});
 const revoke=id=>{for(const [k,v] of sessions)if(v.id===id)sessions.delete(k);persist()};

 const cookieToken=req=>{const part=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='));return part?part.slice(cookieName.length+1):''};
 const bearer=req=>req.headers.authorization?String(req.headers.authorization).replace(/^Bearer /,''):cookieToken(req);
 const findSession=req=>{const token=bearer(req);if(!/^[a-f0-9]{64}$/.test(token))return null;const s=sessions.get(digest(token));if(!s)return null;return accounts().find(a=>a.id===s.id&&!a.disabled)||null};
 const setCookie=(res,token)=>res.cookie(cookieName,token,{...cookieOptions,maxAge:cookieAge});

 function resolve(req){const a=findSession(req);if(!a||!/^[a-f0-9]{64}$/.test(a.team))return null;const f=path.join(base,a.team+'.json');return fs.existsSync(f)?f:null}
 const validEmail=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
 const validPassword=s=>typeof s==='string'&&s.length>=8&&s.length<=128;
 const hash=(p,s)=>new Promise((resolve,reject)=>crypto.scrypt(p,s,64,(e,b)=>e?reject(e):resolve(b.toString('hex'))));
 function rate(req,res,identity){const now=Date.now();for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);const keys=['global','ip:'+String(req.ip||''),'email:'+identity];for(const k of keys){const v=attempts.get(k);if(v&&v.n>=(k==='global'?100:10)){res.status(429).json({message:'Muitas tentativas. Tente novamente em 15 minutos.'});return false}}for(const k of keys){const v=attempts.get(k)||{n:0,until:now+900000};v.n++;attempts.set(k,v)}return true}
 function issue(a,res,req){
  const prior=bearer(req);if(/^[a-f0-9]{64}$/.test(prior)&&sessions.get(digest(prior))?.id===a.id)sessions.delete(digest(prior));
  if(sessions.size>=5000)throw Error('Limite de sessões');
  const token=crypto.randomBytes(32).toString('hex');sessions.set(digest(token),{id:a.id,createdAt:Date.now()});persist();setCookie(res,token);return{key:token,email:a.email}
 }

 const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(()=>res.status(500).json({message:'Não foi possível concluir a autenticação.'}));
 function mount(app){
  app.use('/prumo/api',(req,res,next)=>{
   res.set('Cache-Control','no-store');
   if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!req.headers.authorization){
    const origin=req.headers.origin,site=req.headers['sec-fetch-site'];
    const loginOrRegister=['/auth/login','/auth/register'].includes(req.path);
    if(cookieToken(req)||loginOrRegister){
     let valid=false;try{const u=new URL(origin);valid=(u.protocol==='https:'&&u.origin===process.env.PUBLIC_ORIGIN)||(['http:','https:'].includes(u.protocol)&&['localhost','127.0.0.1'].includes(u.hostname)&&u.host===req.get('host'))}catch{}
     if((origin&&!valid)||(site&&site!=='same-origin'&&site!=='none')||(!origin&&site))return res.sendStatus(403)
    }
   }
   next()
  });

  app.post('/prumo/api/auth/login',wrap(async(req,res)=>{const email=String(req.body?.email||'').trim().toLowerCase(),password=req.body?.password;if(!rate(req,res,email.slice(0,254)))return;if(!validEmail(email)||!validPassword(password))return res.status(401).json({message:'E-mail ou senha incorretos.'});const a=accounts().find(x=>x.email===email);const computed=await hash(password,a?.salt||'00000000000000000000000000000000');if(!a||a.disabled||!safeEq(computed,a.hash)||!accounts().some(x=>x.id===a.id&&!x.disabled&&x.hash===a.hash))return res.status(401).json({message:'E-mail ou senha incorretos.'});res.json(issue(a,res,req))}));
  app.post('/prumo/api/auth/register',wrap(async(req,res)=>{
   const email=String(req.body?.email||'').trim().toLowerCase(),password=req.body?.password,fullName=cleanName(req.body?.name),invite=String(req.body?.invite||'');
   if(!rate(req,res,email.slice(0,254)))return;
   if(!validEmail(email)||!validPassword(password)||fullName.length<2)return res.status(400).json({message:'Informe nome, e-mail válido e senha de 8 a 128 caracteres.'});
   const salt=crypto.randomBytes(24).toString('hex'),h=await hash(password,salt),list=accounts();
   if(list.some(x=>x.email===email))return res.status(409).json({message:'Já existe uma conta com este e-mail. Entre com sua senha.'});
   if(list.length>=500||fs.readdirSync(base).length>=1000)return res.sendStatus(429);
   let team,invitation=null,owner=null;
   if(invite){
    if(!/^[a-f0-9]{64}$/.test(invite))return res.status(400).json({message:'Convite inválido.'});
    const h=digest(invite);invitation=read(invitesFile,[]).find(x=>x.hash===h&&!x.revoked&&x.expires>Date.now());
    if(!invitation||list.some(x=>x.inviteHash===h))return res.status(410).json({message:'Convite expirado ou já utilizado. Solicite outro ao administrador.'});
    owner=list.find(x=>x.id===invitation.owner&&!x.disabled&&role(x)==='admin'&&x.team===invitation.team);
    if(!owner)return res.sendStatus(410);team=owner.team;
    if(!fs.existsSync(path.join(base,team+'.json')))return res.sendStatus(410);
   }else team=crypto.randomBytes(32).toString('hex');
   const a={id:crypto.randomUUID(),email,salt,hash:h,team,name:fullName,role:invitation?'technician':'admin',...(invitation?{inviteHash:invitation.hash,invitedBy:owner.id}:{})};
   const orderFile=path.join(base,team+'.json');
   if(!invitation)write(orderFile,[]);list.push(a);
   try{write(file,list)}catch(e){if(!invitation)fs.unlinkSync(orderFile);throw e}
   audit(a,invitation?'Entrou na equipe':'Criou empresa');
   res.status(201).json(issue(a,res,req))
  }));
  app.post('/prumo/api/auth/activate',(req,res)=>res.status(410).json({message:'Acesso por chave de grupo desativado.'}));
  app.get('/prumo/api/auth/status',(req,res)=>{const f=resolve(req);if(!f)return res.sendStatus(401);const a=findSession(req);setCookie(res,bearer(req));res.json({...profile(a),activated:true})});
  app.post('/prumo/api/auth/profile',(req,res)=>{const a=findSession(req);if(!a)return res.sendStatus(401);const n=cleanName(req.body?.name);if(n.length<2)return res.status(400).json({message:'Informe seu nome.'});const list=accounts(),row=list.find(x=>x.id===a.id);row.name=n;write(file,list);audit(row,'Alterou o próprio nome');res.json(profile(row))});
  app.get('/prumo/api/team',requireAdmin,(req,res)=>{const a=findSession(req),list=accounts();res.json({members:list.filter(x=>x.team===a.team).map(x=>({...profile(x),disabled:!!x.disabled})),invites:read(invitesFile,[]).filter(x=>x.team===a.team&&!x.revoked&&x.expires>Date.now()&&!list.some(y=>y.inviteHash===x.hash)).map(x=>({id:x.id,expires:x.expires}))})});
  app.post('/prumo/api/team/invite',requireAdmin,(req,res)=>{const a=findSession(req),list=accounts(),all=read(invitesFile,[]).filter(x=>x.expires>Date.now()&&!x.revoked&&!list.some(y=>y.inviteHash===x.hash));if(all.filter(x=>x.team===a.team).length>=30)return res.status(429).json({message:'Revogue um convite anterior.'});const token=crypto.randomBytes(32).toString('hex'),expires=Date.now()+86400000,id=crypto.randomUUID();all.push({id,hash:digest(token),team:a.team,owner:a.id,expires});write(invitesFile,all);audit(a,'Gerou convite');res.json({id,token,expires})});
  app.post('/prumo/api/team/revoke-invite',requireAdmin,(req,res)=>{const a=findSession(req),all=read(invitesFile,[]),row=all.find(x=>x.id===req.body?.id&&x.team===a.team);if(!row)return res.sendStatus(404);row.revoked=true;write(invitesFile,all);audit(a,'Revogou convite');res.json({ok:true})});
  app.post('/prumo/api/team/member',requireAdmin,(req,res)=>{const a=findSession(req),list=accounts(),row=list.find(x=>x.id===req.body?.id&&x.team===a.team&&role(x)==='technician');if(!row||typeof req.body?.disabled!=='boolean')return res.sendStatus(400);row.disabled=req.body.disabled;write(file,list);if(row.disabled)revoke(row.id);audit(a,row.disabled?'Desativou técnico':'Reativou técnico',{membro:row.id});res.json({ok:true})});
  app.get('/prumo/api/team/audit',requireAdmin,(req,res)=>{const a=findSession(req),f=path.join(auditDir,a.team+'.jsonl');if(!fs.existsSync(f))return res.json([]);const fd=fs.openSync(f,'r');try{const size=fs.fstatSync(fd).size,start=Math.max(0,size-262144),buf=Buffer.alloc(size-start);fs.readSync(fd,buf,0,buf.length,start);let lines=buf.toString('utf8').split('\\n').filter(Boolean);if(start)lines.shift();res.json(lines.slice(-150).reverse().map(x=>JSON.parse(x)))}finally{fs.closeSync(fd)}});
  app.post('/prumo/api/auth/logout',(req,res)=>{sessions.delete(digest(bearer(req)));persist();res.clearCookie(cookieName,cookieOptions);res.json({ok:true})});
  app.post('/prumo/api/auth/password',wrap(async(req,res)=>{const a=findSession(req);if(!a)return res.sendStatus(401);if(!rate(req,res,a.email))return;const old=req.body?.current,next=req.body?.password;if(!validPassword(old)||!validPassword(next))return res.status(400).json({message:'Informe a senha atual e uma nova senha de pelo menos 8 caracteres.'});if(!safeEq(await hash(old,a.salt),a.hash))return res.sendStatus(401);const salt=crypto.randomBytes(24).toString('hex'),h=await hash(next,salt);const list=accounts(),row=list.find(x=>x.id===a.id);if(!row||row.disabled||row.hash!==a.hash)return res.sendStatus(409);row.salt=salt;row.hash=h;write(file,list);for(const [k,s] of sessions)if(s.id===a.id)sessions.delete(k);res.json(issue(row,res,req))}));
 }
 return{mount,resolve,findSession,role,actor,audit,requireAdmin,profile};
}
module.exports={createAuth,digest,safeEq,read,write};
