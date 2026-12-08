#!/usr/bin/env bash
set -euo pipefail
umask 077
die(){ printf 'Erro: %s\n' "$*" >&2; exit 1; }
repo=$(cd -- "$(dirname -- "$0")" && pwd -P)
[[ $# == 1 && -n $1 ]] || die "Uso: bash install.sh /caminho/public_html/os"
for cmd in git php tar mktemp; do command -v "$cmd" >/dev/null || die "Instale $cmd."; done
php -r 'exit(PHP_VERSION_ID>=80200 && extension_loaded("pdo_mysql") && extension_loaded("curl") && extension_loaded("fileinfo") ? 0 : 1);' || die "PHP CLI 8.2+ com pdo_mysql, curl e fileinfo necessário."
target=$1
[[ $target != / && ! -L $target ]] || die "Destino inválido."
mkdir -p -- "$(dirname -- "$target")"
target="$(cd -- "$(dirname -- "$target")" && pwd -P)/$(basename -- "$target")"
[[ $target != "$repo" && $target != "$repo/"* ]] || die "Use uma pasta fora do clone Git."
if [[ -e $target ]]; then
 [[ -d $target && ! -L $target && -z $(find "$target" -mindepth 1 -maxdepth 1 -print -quit) ]] || die "O destino precisa estar vazio."
fi
printf 'EATECH OS — instalação nova em %s\n' "$target"
read -r -p 'Origem HTTPS (ex.: https://seudominio.com.br): ' origin
origin=$(printf '%s' "$origin" | sed 's:/*$::')
[[ $origin =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || die "Informe somente a origem HTTPS."
read -r -p 'Caminho da instalação (ex.: /os; vazio na raiz): ' base
base=$(printf '%s' "$base" | sed 's:/*$::')
[[ -z $base || $base =~ ^(/[A-Za-z0-9_-]+)+$ ]] || die "Caminho inválido."
read -r -p 'Host MySQL [localhost]: ' dbhost
if [[ -z $dbhost ]]; then dbhost=localhost; fi
read -r -p 'Porta MySQL [3306]: ' dbport
if [[ -z $dbport ]]; then dbport=3306; fi
read -r -p 'Nome do banco MySQL vazio: ' dbname
read -r -p 'Usuário MySQL: ' dbuser
read -r -s -p 'Senha MySQL (não será exibida): ' dbpass
printf '\n'
[[ $dbhost =~ ^[A-Za-z0-9._-]+$ && $dbport =~ ^[0-9]{1,5}$ && $((10#$dbport)) -ge 1 && $((10#$dbport)) -le 65535 ]] || die "Host ou porta inválidos."
[[ $dbname =~ ^[A-Za-z0-9_-]+$ && $dbuser =~ ^[A-Za-z0-9_.-]+$ ]] || die "Banco ou usuário inválido."
[[ $dbpass != *$'\r'* && $dbpass != *$'\n'* && $dbpass != *'"'* ]] || die 'Senha incompatível com INI; use instalação manual.'
read -r -p 'Limite lógico de fotos em GB [30]: ' quota
if [[ -z $quota ]]; then quota=30; fi
[[ $quota =~ ^[0-9]{1,4}$ && $((10#$quota)) -gt 0 ]] || die "Limite inválido."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git -C "$repo" archive HEAD .env.example .htaccess index.php app os storage | tar -xf - -C "$work"
printf 'APP_URL="%s"\nAPP_BASE_PATH="%s"\nDB_HOST="%s"\nDB_PORT=%s\nDB_DATABASE="%s"\nDB_USERNAME="%s"\nDB_PASSWORD="%s"\nSTORAGE_LIMIT_GB=%s\nSTORAGE_PATH=storage\n' "$origin" "$base" "$dbhost" "$dbport" "$dbname" "$dbuser" "$dbpass" "$quota" > "$work/.env"
chmod 600 "$work/.env"
if ! printf '%s' "$dbpass" | php -r 'require $argv[1]."/app/db.php";try{$e=envconf();if(($e["DB_PASSWORD"]??null)!==stream_get_contents(STDIN))throw new RuntimeException();if(db()->query("SHOW TABLES")->fetchColumn()!==false){fwrite(STDERR,"O banco deve estar vazio.\n");exit(2);}install();echo "Tabelas MySQL criadas.\n";}catch(Throwable $e){fwrite(STDERR,"Falha ao validar configuração ou criar tabelas.\n");exit(1);}' "$work"; then
 die "Instalação interrompida. Nenhum arquivo publicado. Se houve criação parcial de tabelas, use outro banco vazio."
fi
unset dbpass
mkdir -p -- "$target"
[[ -d $target && ! -L $target && -z $(find "$target" -mindepth 1 -maxdepth 1 -print -quit) ]] || die "Destino deixou de estar vazio. Banco inicializado, arquivos não publicados."
find "$work" -type d -exec chmod 755 {} +
find "$work" -type f ! -name .env -exec chmod 644 {} +
chmod 750 "$work/storage"
cp -a "$work/." "$target/"
chmod 755 "$target"
printf '\nInstalação criada em %s\n' "$target"
printf 'Teste a API: %s%s/prumo/api/install/status\n' "$origin" "$base"
if [[ -n $base ]]; then printf 'Abra: %s%s/\n' "$origin" "$base"; else printf 'Abra: %s/os/\n' "$origin"; fi
printf 'Antes de cadastrar dados, confirme HTTPS e acesso negado a .env, app/ e storage/. Ajuste grupo/permissões conforme a hospedagem; não use chmod 777.\n'
