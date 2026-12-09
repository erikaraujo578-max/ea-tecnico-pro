# Atualizador ZIP

O ZIP de instalação é diferente do ZIP oficial de atualização. O atualizador recebe apenas código assinado, valida os hashes, edição e versão, protege contra caminhos inválidos e guarda backup do código antes da publicação. O banco e os anexos não são migrados pelo atualizador.

Pré-requisitos: Python 3, OpenSSL e PHP CLI nos caminhos /usr/bin/openssl e /usr/bin/php; acesso SSH/cron e diretório privado, fora da raiz web. A chave pública oficial está em tools/release-public.pem. Confira sua origem no repositório antes de confiar nela. Nunca armazene uma chave privada de assinatura na raiz web ou no repositório.

Em hospedagem comum com PHP executando como o proprietário do site, configure:

~~~bash
mkdir -p "$HOME/os-update-private"/{inbox,work,backups}
chmod 700 "$HOME/os-update-private" "$HOME/os-update-private"/{inbox,work,backups}
python3 "$HOME/eatech-os-installer/tools/update.py" password "$HOME/os-update-private"
~~~

Configure UPDATE_DIR com o caminho absoluto dessa pasta no .env. Mantenha a senha de atualização separada da senha do aplicativo. Não use chmod 777. Copie o helper e a chave pública para um diretório privado, confiável e controlado pelo proprietário da hospedagem. Para processar a fila, execute como proprietário:

~~~bash
python3 -I "$HOME/eatech-os-installer/tools/update.py" apply "$HOME/os-update-private" "$HOME/public_html/os" eatech "$HOME/eatech-os-installer/tools/release-public.pem"
~~~

Use centernet no lugar de eatech para a edição CenterNet. Pode agendar o comando no cron do painel, se disponível. Se PHP e o proprietário executam como usuários diferentes, conceda ao PHP apenas acesso de gravação à pasta inbox e leitura de status.json e operator.hash. Nunca dê acesso de escrita ao helper ou à chave pública para o PHP. A VPS gerenciada usa um serviço restrito próprio com o adaptador --vps.

Antes de cada atualização sincronize os dispositivos, faça backup do banco e dos anexos. O atualizador rejeita versões iguais ou anteriores e não instala dependências do sistema. Se um pacote falhar, consulte o status no painel e os logs do processador. O backup do código é mantido em backups/. O processo é atômico por arquivo; não é uma transação de banco ou uma troca atômica de toda a aplicação. Não use com versões que exigem migração manual sem seguir as notas de lançamento.
