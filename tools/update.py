#!/usr/bin/env python3
"""Installation-owner utility. Never run from a PHP request."""
import argparse, fcntl, getpass, grp, hashlib, json, os, re, shutil, stat, subprocess, tempfile, time, zipfile
from pathlib import Path
LIMIT=1400000
MAX_UNPACKED=12*1024*1024
ALLOWED=re.compile(r'^(?:index\.php|\.htaccess|app/[a-z][a-z0-9_-]*\.php|os/[a-z][a-z0-9_-]*\.(?:js|css|html|svg|png|webmanifest))$')
REQUIRED={'index.php','app/db.php','app/updates.php','os/scope.js','os/index.html','os/sw.js','os/updates.js'}
def require(ok,msg):
    if not ok: raise ValueError(msg)
def sha(data): return hashlib.sha256(data).hexdigest()
def run(cmd,**kwargs): return subprocess.run(cmd,check=True,**kwargs)
def write_atomic(path,data,mode=0o600,gid=None):
    fd,name=tempfile.mkstemp(prefix='.update-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data);f.flush();os.fsync(f.fileno());os.fchmod(f.fileno(),mode)
            if gid is not None: os.fchown(f.fileno(),-1,gid)
        os.replace(name,path)
    finally:
        if os.path.exists(name): os.unlink(name)
def scope_version(data):
    m=re.search(rb'static-v(\d+)',data);require(m,'Versão ausente.');return int(m.group(1))
def runtime_files(root):
    paths=[root/'index.php',root/'.htaccess',*sorted((root/'app').glob('*.php')),*sorted((root/'os').iterdir())]
    return {p.relative_to(root).as_posix():p.read_bytes() for p in paths if p.is_file() and not p.is_symlink() and ALLOWED.fullmatch(p.relative_to(root).as_posix())}
def make_package(root,brand,key,out):
    files=runtime_files(root);require(REQUIRED<=files.keys(),'Build incompleto.')
    version=scope_version(files['os/scope.js'])
    require((brand+'-os').encode() in files['os/scope.js'],'Edição divergente.')
    manifest=json.dumps({'format':1,'brand':brand,'version':version,'files':{k:sha(v) for k,v in files.items()}},sort_keys=True,separators=(',',':')).encode()
    with tempfile.TemporaryDirectory() as t:
        m=Path(t)/'manifest';s=Path(t)/'sig';m.write_bytes(manifest)
        run(['/usr/bin/openssl','dgst','-sha256','-sign',str(key),'-out',str(s),str(m)],stdout=subprocess.DEVNULL)
        with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
            z.writestr('release.json',manifest);z.writestr('release.sig',s.read_bytes())
            for name,data in files.items(): z.writestr(name,data)
    require(out.stat().st_size<=LIMIT,'Pacote grande demais.')
def verify_package(path,brand,key,work):
    with zipfile.ZipFile(path) as z:
        entries=z.infolist();names=[x.filename for x in entries]
        require(len(entries)<=150 and len(names)==len(set(names)),'ZIP duplicado ou excessivo.')
        require({'release.json','release.sig'}<=set(names),'ZIP não é pacote oficial.')
        require(all(not x.is_dir() and not (x.flag_bits&1) and stat.S_IFMT(x.external_attr>>16) in (0,stat.S_IFREG) for x in entries),'Entrada inválida no ZIP.')
        require(sum(x.file_size for x in entries)<=MAX_UNPACKED,'ZIP expandido excede limite.')
        require(z.getinfo('release.json').file_size<=32768 and z.getinfo('release.sig').file_size<=1024,'Manifesto inválido.')
        manifest=z.read('release.json');sig=z.read('release.sig')
        m=work/'manifest';s=work/'signature';m.write_bytes(manifest);s.write_bytes(sig)
        result=subprocess.run(['/usr/bin/openssl','dgst','-sha256','-verify',str(key),'-signature',str(s),str(m)],capture_output=True)
        require(result.returncode==0,'Assinatura do pacote inválida.')
        data=json.loads(manifest);require(data.get('format')==1 and data.get('brand')==brand,'Pacote pertence a outra edição.')
        version=data.get('version');files=data.get('files')
        require(type(version) is int and 1<=version<=999999 and isinstance(files,dict),'Manifesto inválido.')
        require(REQUIRED<=files.keys() and set(names)==set(files)|{'release.json','release.sig'},'Arquivos não correspondem ao manifesto.')
        require(all(ALLOWED.fullmatch(name) and isinstance(h,str) and re.fullmatch('[0-9a-f]{64}',h) for name,h in files.items()),'Caminho ou hash não permitido.')
        result={}
        for name,h in files.items():
            blob=z.read(name);require(sha(blob)==h,'Arquivo alterado no pacote.');result[name]=blob
        require(scope_version(result['os/scope.js'])==version and (brand+'-os').encode() in result['os/scope.js'],'Versão ou edição divergente.')
        return version,result
def adapt(files,brand):
    prefix='/'+brand+'-os';cookie='center_session' if brand=='eatech' else 'centernet_session'
    for name in list(files):
        if name=='.htaccess':del files[name];continue
        if name=='app/db.php':
            s=files[name].decode()
            s,n=re.subn(r'function appBase\(\):string\{.*?(?=function appCookiePath\()',f"function appBase():string{{return '{prefix}';}}\n",s,flags=re.S);require(n==1,'Adaptador de base incompatível.')
            s,n=re.subn(r'function appCookieName\(\):string\{.*?(?=function appUiPath\()',f"function appCookieName():string{{return '{cookie}';}}\n",s,flags=re.S);require(n==1,'Adaptador de sessão incompatível.')
            files[name]=s.encode()
        elif name.endswith('.js'):
            s=files[name].decode().replace("OS_SCOPE+'prumo/api/","'"+prefix+"/prumo/api/")
            if name=='os/offline.js':
                for old,new in [('offline-v1',brand+'-os-offline-v1'),('sync',brand+'-os-sync'),('session',brand+'-os-session'),('offline-disabled:',brand+'-os-offline-disabled:'),('logout-pending','center-logout-pending' if brand=='eatech' else 'centernet-logout-pending')]:s=s.replace("OS_NAMESPACE+'"+old+"'","'"+new+"'")
                require("indexedDB.open('"+brand+"-os-offline-v1'" in s,'Adaptador offline incompatível.')
            if name=='os/upgrade.js':s=s.replace("OS_NAMESPACE+'theme'","'"+('eaTheme' if brand=='eatech' else 'centernetTheme')+"'")
            files[name]=s.encode()
    return files
def install(root,files,backup,gid,work):
    require(not root.is_symlink() and root.is_dir(),'Raiz inválida.')
    stage=work/'stage';stage.mkdir()
    for name,blob in files.items():
        p=root/name;require(not p.is_symlink() and p.parent.resolve()==p.parent and p.parent.is_dir(),'Destino inválido.')
        q=stage/name;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(blob)
        if name.endswith('.php'):run(['/usr/bin/php','-l',str(q)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    backup.mkdir(mode=0o700)
    for name in files:
        p=root/name
        if p.exists():
            require(p.is_file(),'Destino não é arquivo.');q=backup/name;q.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,q)
    order=sorted(files,key=lambda name: (name in ('os/index.html','os/sw.js'),name=='os/sw.js',name))
    changed=[]
    try:
        for name in order:
            p=root/name;mode=stat.S_IMODE(p.stat().st_mode) if p.exists() else (0o640 if gid is not None else 0o644)
            write_atomic(p,files[name],mode,gid);changed.append(name)
    except BaseException:
        for name in reversed(changed):
            p=root/name;q=backup/name
            if q.exists():write_atomic(p,q.read_bytes(),stat.S_IMODE(q.stat().st_mode),gid)
            else:p.unlink(missing_ok=True)
        raise
def status(directory,state,message,version,gid):
    write_atomic(directory/'status.json',json.dumps({'state':state,'message':message,'version':version,'at':int(time.time())},ensure_ascii=False).encode(),0o640,gid)
def process(args):
    root=args.root.resolve();d=args.directory.resolve();gid=grp.getgrnam(args.group).gr_gid if args.group else None
    require(d!=root and root not in d.parents,'Fila deve ficar fora da instalação.')
    require(not (d/'inbox').is_symlink() and (d/'inbox').is_dir(),'Fila inválida.')
    with open(d/'worker.lock','a+b') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        current=scope_version((root/'os/scope.js').read_bytes())
        pending=d/'inbox/pending.zip'
        if not pending.exists() and not pending.is_symlink():return
        with tempfile.TemporaryDirectory(dir=d/'work') as temp:
            w=Path(temp);claimed=w/'incoming.zip'
            os.rename(pending,claimed)
            try:
                fd=os.open(claimed,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
                with os.fdopen(fd,'rb') as f:
                    st=os.fstat(f.fileno());require(stat.S_ISREG(st.st_mode) and 100<=st.st_size<=LIMIT,'Arquivo inválido.')
                    data=f.read(LIMIT+1)
                require(len(data)<=LIMIT,'Pacote excede limite.')
                safe=w/'verified-input.zip';safe.write_bytes(data)
                status(d,'applying','Validando assinatura e preparando backup…',current,gid)
                version,files=verify_package(safe,args.brand,args.key,w)
                require(version>current,'O pacote precisa ser mais recente que a instalação.')
                if args.vps:files=adapt(files,args.brand)
                backup=d/'backups'/('v'+str(current)+'-'+str(time.time_ns()))
                install(root,files,backup,gid,w)
                status(d,'success','Atualização instalada. Feche e abra o aplicativo.',version,gid)
            except Exception as ex:
                message=str(ex) if isinstance(ex,ValueError) else 'Falha ao validar ou instalar o pacote. Consulte o log da hospedagem.'
                status(d,'error',message,current,gid);raise
def setup_password(args):
    d=args.directory.resolve();gid=grp.getgrnam(args.group).gr_gid if args.group else None
    p=getpass.getpass('Nova senha de atualização da hospedagem (mínimo 12 caracteres): ')
    require(len(p)>=12 and len(p.encode())<=72,'Senha deve ter entre 12 caracteres e 72 bytes.')
    require(p==getpass.getpass('Confirme a senha: '),'Senhas diferentes.')
    digest=run(['/usr/bin/php','-r','echo password_hash(stream_get_contents(STDIN), PASSWORD_DEFAULT);'],input=p.encode(),stdout=subprocess.PIPE).stdout
    write_atomic(d/'operator.hash',digest,0o640,gid)
    print('Senha configurada. Atualizador habilitado.')
def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest='cmd',required=True)
    pack=sub.add_parser('pack');pack.add_argument('root',type=Path);pack.add_argument('brand',choices=['eatech','centernet']);pack.add_argument('key',type=Path);pack.add_argument('out',type=Path)
    for cmd in ['apply','password']:
        a=sub.add_parser(cmd);a.add_argument('directory',type=Path);a.add_argument('--group')
        if cmd=='apply':
            a.add_argument('root',type=Path);a.add_argument('brand',choices=['eatech','centernet']);a.add_argument('key',type=Path);a.add_argument('--vps',action='store_true')
    args=p.parse_args()
    if args.cmd=='pack':make_package(args.root,args.brand,args.key,args.out)
    elif args.cmd=='password':setup_password(args)
    else:process(args)
if __name__=='__main__':main()
