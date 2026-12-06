'use strict';
const express = require('express');
const path = require('node:path');
const app = express();
app.disable('x-powered-by');
app.use((req,res,next)=>{
  res.set('X-Content-Type-Options','nosniff');
  res.set('Referrer-Policy','no-referrer');
  res.set('X-Frame-Options','DENY');
  res.set('Permissions-Policy','geolocation=(self), camera=(), microphone=()');
  res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
  next();
});
app.use(express.json({limit:'128kb'}));
app.get('/health',(req,res)=>res.json({ok:true}));
app.get('/',(req,res)=>res.redirect('/agenda-pro/index.html'));
require('./routes')(app);
app.use('/agenda-pro',express.static(path.join(__dirname,'public'),{index:'index.html',dotfiles:'deny',maxAge:0}));
app.use((req,res)=>res.sendStatus(404));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.sendStatus(err.status===413?413:err.status===400?400:500)});
if(require.main===module){
 const port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1';
 app.listen(port,host,()=>console.log('EA Técnico Pro: http://'+host+':'+port));
}
module.exports=app;
