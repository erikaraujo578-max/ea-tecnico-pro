'use strict';
const express=require('express'),path=require('node:path'),app=express();
app.disable('x-powered-by');
app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff').set('Referrer-Policy','no-referrer').set('X-Frame-Options','DENY');next()});
app.use(express.json({limit:'128kb'}));
app.get('/health',(req,res)=>res.json({ok:true}));
app.get('/',(req,res)=>res.redirect('/os/'));
require('./routes')(app);
app.use('/agenda-pro',express.static(path.join(__dirname,'public'),{dotfiles:'deny',maxAge:0}));
app.use((req,res)=>res.sendStatus(404));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.sendStatus(err.status===413?413:err.status===400?400:500)});
if(require.main===module){const port=Number(process.env.PORT||3000),host=process.env.HOST||'0.0.0.0';app.listen(port,host,()=>console.log('EA Técnico Pro: http://'+host+':'+port))}
module.exports=app;
