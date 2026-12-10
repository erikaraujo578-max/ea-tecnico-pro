<p align="center"><img src="docs/branding/banner.png" width="100%" alt="EATECH OS — Gestão de assistência técnica"></p>

<h1 align="center">EATECH OS</h1>

<p align="center">Ordens de serviço, agenda, clientes, estoque e financeiro em uma única plataforma.</p>
<p align="center"><strong>PHP · MySQL · PWA · Código aberto</strong></p>

## Sobre

EATECH OS é um sistema de gestão de assistência técnica desenvolvido por Erik Araujo. Funciona em computadores e celulares e pode ser instalado como PWA. Não requer Node.js, npm, Composer ou um processo de aplicação permanente.

## Funcionalidades

| Módulo | Recursos |
| --- | --- |
| Ordens de serviço | Pedidos por status, histórico de ações, técnico responsável, agenda, fotos, checklist e documentos |
| Clientes | Cadastro, endereço, localização GPS salva, WhatsApp e telefone |
| Catálogo | Cadastro e pesquisa de produtos e serviços, seleção múltipla e 22 unidades de medida |
| Preços | Valores à vista e a prazo por unidade, quantidades fracionadas e recálculo na finalização |
| Financeiro | Recebimentos, custos, relatórios, exportação CSV e integração Asaas |
| Equipe | Administradores, técnicos, convites individuais de 24 horas e permissões |
| Offline | Consulta e edição de OS, fila local, sincronização e controle no menu Offline |
| PWA | Instalação pelo navegador, temas claro/escuro e verificação de atualizações |

## Instalação por Git

### Pré-requisitos

- Linux com Apache ou LiteSpeed, HTTPS, mod_rewrite e suporte a .htaccess.
- PHP 8.2+ no terminal e no servidor web; extensões PDO MySQL, cURL, fileinfo e JSON.
- Git, Bash e acesso ao terminal/SSH.
- Banco MySQL/MariaDB vazio, criado no painel com usuário autorizado nesse banco.
- PHP executando como o proprietário dos arquivos ou com permissões de grupo adequadas.

Execute este comando para instalar em public_html/os:

~~~bash
cd "$HOME" && git clone --depth 1 https://github.com/erikaraujo578-max/ea-tecnico-pro.git eatech-os-installer && bash eatech-os-installer/install.sh "$HOME/public_html/os"
~~~

Altere o destino conforme sua hospedagem. O instalador solicita domínio HTTPS, prefixo (/os), host, porta, banco, usuário, senha e limite de armazenamento. A senha não é exibida. O script valida a conexão, cria as tabelas e publica apenas o código necessário, sem .git. Recusa destinos não vazios e bancos com tabelas. O clone permanece fora de public_html.

No aaPanel, use o caminho real do site, por exemplo /www/wwwroot/seu-dominio/os. O instalador não instala PHP, MySQL ou SSL e não altera a configuração do site principal. Não use chmod 777.

Depois, verifique:
- API: https://seudominio.com.br/os/prumo/api/install/status
- Aplicativo: https://seudominio.com.br/os/
- Os arquivos .env, app/db.php e storage/ devem retornar HTTP 403 ou 404. Não cadastre dados antes de conferir as proteções.

### Instalação manual (cPanel, hPanel e aaPanel)

Baixe o [ZIP do código-fonte](https://github.com/erikaraujo578-max/ea-tecnico-pro/archive/refs/heads/main.zip), extraia na pasta escolhida, incluindo arquivos ocultos, e copie .env.example para .env. Configure:

~~~ini
APP_URL=https://seudominio.com.br
APP_BASE_PATH=/os
DB_HOST=localhost
DB_PORT=3306
DB_DATABASE=nome_do_banco
DB_USERNAME=usuario_do_banco
DB_PASSWORD="sua_senha"
STORAGE_LIMIT_GB=30
STORAGE_PATH=storage
~~~

Para instalar na raiz, deixe APP_BASE_PATH vazio: a interface fica em /os/ e a API em /prumo/api/. Para /sistemas/assistencia, informe esse prefixo completo. Se o site principal reescrever todas as URLs, exclua a pasta do sistema. Nginx exige configuração equivalente de rotas e proteção dos arquivos privados. Senhas com aspas duplas não são aceitas pelo instalador interativo; a configuração manual precisa respeitar o formato INI.

Acesse install/status para criar as tabelas, confira a proteção e abra o aplicativo. Cadastre a primeira conta da empresa; ela será administradora. Não há conta ou senha padrão.

## Fluxo de atendimento

1. Cadastre clientes, produtos e serviços com unidades e preços.
2. Crie a OS, atribua o técnico e registre o endereço.
3. Abra a OS completa pelo resumo. Selecione produtos e serviços, ajuste quantidades, inclua fotos e checklist.
4. Finalize, selecione a forma de pagamento e confirme o valor.
5. Consulte recebimentos, documentos e relatórios.

O preço a prazo vazio equivale ao preço à vista. Pix, dinheiro e cartão em cobrança única usam preço à vista; boleto único ou parcelado usa preço a prazo. Alterações no catálogo não alteram preços registrados nas OS. Estoque de controle manual, sem conversão de embalagens. Cadastro permanente de catálogo exige administrador online.

Os cartões compactos mostram nome e valor lado a lado, status, número, data, descrição, endereço e ícones independentes de Maps e WhatsApp. Nesta configuração, rotas textuais são restritas a 89 logradouros da sede de Lagamar-MG, extraídos do CNEFE 2022 do IBGE. Endereço desconhecido ou de outra cidade exige coordenadas válidas salvas para mostrar Maps. A lista pode omitir ruas novas e não contém registros individuais de domicílios.

## Pagamentos com Asaas

Em Administração, configure a chave de API da sua empresa e selecione Sandbox ou Produção. Comece pelo sandbox.

- Pix: recebimento presencial confirmado pelo operador após conferir o banco, sem emitir cobrança.
- Boleto: cobrança única ou até 24 parcelas mensais, mínimo local de R$ 10 por boleto.
- Cartão: registro de recebimento presencial.
- Carnê: PDF oficial conforme permissões da conta.
- Notificações: WhatsApp, SMS, e-mail e ligação em atraso conforme disponibilidade do gateway.

Copie a URL e o token do webhook no painel e configure os eventos de pagamento no Asaas. O servidor verifica o token e consulta o pagamento no gateway antes de atualizar o financeiro. Comprovantes não confirmam recebimento. Tarifas, entrega de notificações e permissões dependem do Asaas. Nunca compartilhe chaves ou tokens. Valide no sandbox antes de cobrar clientes reais.

## PWA e modo offline

Abra no navegador compatível e utilize a opção de instalação. Após login, o offline é ativado automaticamente, salvo desativação explícita. O menu Offline mostra última sincronização e pendências. A cópia local é utilizável por até sete dias após sincronização; use aparelho pessoal protegido. Pagamentos, fotos e cadastro permanente de catálogo exigem conexão. A atualização do ícone e da barra Android depende do sistema operacional.

## Armazenamento e backup

Limite lógico padrão de fotos: 30 GB, ajustável em Administração. Reduza conforme espaço contratado. Fotos JPEG de até 2 MB, até 30 por OS, são mantidas em arquivos vinculados ao MySQL. O limite não reserva disco real. A limpeza automática de fotos antigas, se ativada, é definitiva. Prefira STORAGE_PATH fora de public_html, acessível ao PHP. Faça backup do banco e das fotos juntos em local privado.

## Atualizações

Sincronize as OS pendentes e faça backup dos arquivos, banco e fotos. Atualize o clone privado com git pull --ff-only e revise as mudanças. Publique somente código (index.php, app/, os/ e .htaccess), mantendo .env e armazenamento. Não execute o instalador de instalação nova sobre uma instalação existente. Preserve caminho, cookies e armazenamento local. Mudança de endereço pode exigir novo login, reinstalação do PWA e atualização do webhook. Consulte o histórico pelo Git.

## Arquitetura e segurança

| Caminho | Finalidade |
| --- | --- |
| index.php | Entrada e roteamento da API PHP |
| app/ | Banco, regras de OS, preços, pagamentos e fotos |
| os/ | Interface, manifesto, service worker e recursos PWA |
| storage/ | Anexos protegidos |
| .env.example | Modelo sem credenciais |
| install.sh | Instalador interativo |
| docs/branding/ | Identidade visual SVG e PNG |

Seis tabelas InnoDB, com documento JSON por empresa, adequadas a instalações pequenas. A aplicação inclui sessões autenticadas, isolamento por empresa, permissões, validação de dados, revisão e idempotência. Use HTTPS, mantenha PHP/MySQL atualizados e proteja .env, storage e backups. O repositório contém somente código e recursos de interface, sem contas, clientes, fotos de atendimentos ou chaves reais.

Foram realizados testes PHP/JS, rotas Apache/PHP-FPM em raiz e subpastas, arquivos PWA, proteção de arquivos privados e simulações de fluxos e preços. A integração Asaas real, o modo avião no aparelho e uma auditoria completa de segurança ainda precisam de validação antes de produção.

## Licença e autoria

Desenvolvido por **Erik Araujo**. Consulte a [licença MIT](LICENSE).

## Assinatura eletrônica do cliente

Abra uma OS salva e sincronizada e escolha **Documentos assinados / assinatura do cliente** no resumo. O cliente confere o orçamento ou canhoto, informa o nome, assina com o dedo e confirma o aceite. O conteúdo histórico, traços, revisão, horário, operador e hash de integridade são guardados separadamente da OS editável. Consulte e imprima ou salve como PDF; boletos e carnês vinculados à OS aparecem na mesma tela.

A coleta exige conexão e não comprova pagamento. É assinatura eletrônica manuscrita, sem certificado ICP-Brasil ou autenticação independente do signatário. O canhoto é documento de atendimento, não nota fiscal. Documentos assinados não entram no cache offline. Proteja os dados e inclua o banco nos backups.

A área de assinatura pode ser ampliada para tela cheia, mantendo os traços, linha de referência e botões Limpar e Salvar. O formulário de clientes permite buscar um CPF válido exclusivamente nos cadastros da própria empresa e abrir o registro existente com nome e telefone. Não consulta bases externas nem retorna dados de pessoas ainda não cadastradas.

## Atualização pelo menu Administração

O administrador pode enviar um ZIP oficial de atualização assinado. O proprietário da hospedagem precisa ativar o atualizador uma única vez, configurar sua senha própria e o processador de pacotes. Consulte [o guia do atualizador](tools/UPDATES.md). O ZIP de instalação completa não é um ZIP de atualização. O atualizador confere a assinatura, os hashes, a edição e a versão e guarda backup do código, preservando .env, banco e anexos. Sincronize todos os dispositivos e faça backup do banco antes de atualizar. A hospedagem precisa permitir Python 3, OpenSSL e PHP CLI, além de SSH ou cron para processar a fila.

A assinatura do cliente pode abrir a tela cheia e solicitar orientação horizontal ao navegador. Se o navegador não aceitar o bloqueio de orientação, vire o celular manualmente. A orientação é liberada ao sair da área de assinatura.

## Catálogo CSV, leitor de códigos e assinatura

Em Produtos e estoque ou Serviços, baixe o CSV atual ou o modelo vazio. Importe UTF-8 com separador ponto e vírgula (ou vírgula), até 500 registros/300 KB por arquivo. A prévia informa novos e duplicados; a confirmação adiciona somente novos registros, sem sobrescrever dados. Preços com ponto ou vírgula decimal, sem separador de milhar; códigos devem ser tratados como texto para preservar zeros iniciais. Importação exige administrador online.

Na ficha de produto, use Ler código de barras / QR para preencher o código. Na seleção de produtos da OS, escaneie o código cadastrado para marcar o produto correspondente; códigos desconhecidos ou duplicados exigem seleção/cadastro manual. QR é tratado como texto, nunca abre links. Câmera exige permissão e HTTPS; há entrada manual e decodificador local ZXing 0.21.3 (licença upstream incorporada em os/zxing.js). Nenhuma imagem da câmera é enviada ao servidor.

Na assinatura horizontal, o quadro branco ocupa a tela e os controles Fechar, Apagar e Salvar ficam no rodapé. Salvar retorna à identificação e aceite se ainda não preenchidos; o documento só é registrado após consentimento explícito. A rotação depende do navegador.

## Pagamento presencial e leitura de etiquetas

Pix é registrado após confirmação manual do crédito no banco. O servidor salva o recebimento e exibe Pago via Pix com botão Finalizar OS. Somente boleto gera novas cobranças Asaas; cobranças antigas continuam consultáveis. A confirmação manual não consulta o banco.

Fotografe a etiqueta do produto ou escolha uma imagem, recorte a área e confira nome, código interno e os dois preços extraídos antes de salvar. Estoque, unidade e custo continuam manuais. OCR requer tesseract-ocr, tesseract-ocr-por, timeout e proc_open no servidor Linux. O recorte JPEG é enviado ao servidor autenticado por HTTPS e descartado após a leitura. Sem OCR disponível, use cadastro manual ou leitor QR/código de barras. Menu lateral sem cartões individuais ou planos comerciais.

## Entrada e recebimento presencial de parcelas

Na finalização a prazo em produção, informe a entrada já recebida por Pix ou dinheiro. A tabela de preços escolhida é preservada; somente o saldo restante gera boleto, com mínimo de R$ 10 por parcela. A entrada e a reserva da cobrança são registradas juntas antes da emissão. Se a emissão ficar inconclusiva, consulte a cobrança existente; não emita novamente.

Administradores podem registrar recebimento integral presencial de cada boleto. A baixa oficial receiveInCash do Asaas é conciliada antes de registrar como pago. Boletos com valores alterados, juros ou descontos divergentes precisam ser conferidos diretamente no Asaas. Cancelar não significa receber. O histórico permanece salvo. Sandbox não altera o financeiro real. Notificações automáticas usam e-mail, SMS, WhatsApp e ligação em atraso conforme os contatos e as regras do Asaas. Para cobranças antigas, use Conferir / ativar avisos automáticos. Entrega e tarifas dependem do gateway.

O canhoto comercial apresenta a entrada e os vencimentos dos boletos vinculados, quando disponíveis. Recibos e canhotos são documentos comerciais, sem valor de nota fiscal.

## Central de atendimento e pós-venda

A central reúne atendimentos de hoje, datas atrasadas, orçamentos aguardando aprovação, retornos vencidos ou previstos nos próximos sete dias, garantias a vencer nos próximos 30 dias e produtos com estoque abaixo ou igual ao limite definido na tela. O limite é temporário, não altera estoque. Na OS, Acompanhamento e garantia permite registrar retorno, data final da garantia informada e observação, com revisão e auditoria, preservando pagamentos e assinaturas. O retorno é lembrete interno, não reserva de agenda. O WhatsApp abre uma mensagem para envio manual. A central consulta a cópia offline; alterações exigem conexão e sincronização.

## Movimentações de estoque

Em Produtos e estoque, abra Movimentar estoque / histórico. Administradores online podem registrar entrada, saída, ajuste do saldo contado ou definir mínimo individual (padrão 3 na unidade cadastrada). Motivo obrigatório, quantidade com até três casas decimais, revisão do catálogo e proteção contra saldo negativo. Histórico dos últimos 1000 movimentos, com quantidade anterior/posterior, autor, data e motivo. Cadastro, edição, exclusão com saldo e importação CSV passam a registrar mudanças de quantidade. O histórico começa nesta atualização; dados antigos não são inventados. Movimentos são manuais, não vinculam automaticamente OS nem alteram cobranças. O painel de reposição usa mínimos por produto; a central de atendimento conserva seu filtro temporário independente.

Na lista e na ficha do cliente, o menu de três pontos permite editar ou remover. Remoção administrativa arquiva o cadastro da lista ativa e impede novos pedidos vinculados ao cadastro até restaurá-lo; preserva OS existentes, pagamentos, assinaturas e histórico. Clientes removidos podem ser restaurados ao final da lista. Registros existentes somente em OS antigas precisam ser cadastrados antes de arquivar. Alterações exigem conexão.
