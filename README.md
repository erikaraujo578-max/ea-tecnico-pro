# EATECH OS V66 PHP/MySQL

<p align="center"><img src="docs/branding/banner.png" width="100%" alt="EATECH OS — Gestão de assistência técnica"></p>

Aplicativo criado por Erik Araujo. Identidade EATECH. Porta experimental do backend V59 para PHP/MySQL, sem Node.js, npm, processos persistentes ou Composer. Não é atualização automática de um banco Node.js existente.

## Instalação na Hostinger (hPanel)

1. Crie site PHP e ative SSL. Use PHP 8.2+ com PDO MySQL, cURL, fileinfo e JSON.
2. Crie banco MySQL e usuário com permissões sobre esse banco. Anote host, banco, usuário e senha.
3. Extraia o conteúdo da pasta EATECH-OS-PHP em public_html ou em uma subpasta, como public_html/os. Inclua arquivos ocultos .htaccess e .env.example.
4. Copie .env.example para .env pelo gerenciador de arquivos. Edite APP_URL, DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME, DB_PASSWORD e STORAGE_LIMIT_GB. Senhas com caracteres especiais podem ser colocadas entre aspas duplas no formato INI. Use HTTPS e origem sem barra final. Não publique o .env em GitHub.
5. Acesse https://seu-dominio/SEU_PREFIXO/prumo/api/install/status (sem prefixo na raiz). Cria as tabelas automaticamente; não cria conta padrão. Confirme que acessar /.env, /app/db.php e /storage/ pelo navegador devolve 403/404 antes de cadastrar dados.
6. Abra o endereço configurado e crie a primeira conta; ela é administradora da sua própria empresa. Configure o Asaas em sandbox e o webhook mostrado na administração.
7. Instale o PWA no navegador. Ative o modo offline enquanto conectado.

## Armazenamento

30 GB padrão, ajustável em Administração. No Single (10 GB de disco), sugere-se configurar STORAGE_LIMIT_GB=8 antes do primeiro cadastro e deixar margem para backups e banco. MySQL tem cota independente. As fotos são arquivos JPEG até 2 MB, vinculados à OS no MySQL; até 30 por OS. Primeiro salve a OS, depois fotografe. A captura exige internet. Aviso acima de 80%; limite bloqueia novos anexos, ou, se habilitado, apaga apenas fotos mais antigas da própria empresa necessárias à nova gravação. A exclusão é definitiva; mantenha backup. Dados essenciais de OS e financeiro são preservados mesmo acima do limite lógico. O limite não reserva disco real. Espaço informado pelo PHP pode não refletir cota compartilhada do provedor.

STORAGE_PATH pode apontar para diretório privado fora de public_html, com permissão de escrita pelo PHP; recomendado. Se usar pasta storage incluída, o .htaccess impede acesso direto. Faça backup do MySQL e armazenamento de fotos juntos. Nunca copie banco ou credenciais reais para ZIP público.

## Observações de validação

Porta candidata: frontend herdado, backend PHP novo, contas, convites, ordens, clientes, estoque, agenda, relatórios, fila offline de OS, fotos e rotas Asaas. Não há migração automática das contas, hashes, pagamentos ou fotos da edição Node. Teste em banco novo, ambiente sandbox e aparelho real antes de produção. Sintaxe PHP 8.3 aprovada e testes de API com MariaDB 10.11 real aprovados: criação das tabelas, contas, convites, permissões, isolamento, ordens, idempotência, upload/consulta de anexos, limite e limpeza automática. Integração Asaas, Apache/hPanel e navegador ainda não validados ponta a ponta; não substitua o servidor em uso por este pacote sem backup e testes. As configurações das notificações são verificadas antes de emitir boleto; confirmação de configuração não garante entrega. Valores mínimos e canais dependem do Asaas. Faturas antigas não são reenviadas automaticamente.

O MySQL usa tabelas co_accounts, co_sessions, co_invites, co_state, co_photos e co_rate. co_state armazena o documento da empresa (JSON) com transações InnoDB; adequado a instalações pequenas, mas requer normalização adicional para volumes muito grandes. Fotos não ocupam BLOBs no banco. A sessão exige HTTPS. O cache offline fica disponível por até 7 dias, apenas após ativação em aparelho pessoal. Não cria cobranças offline.

## Integração Asaas — configuração e fluxo

O administrador escolhe Sandbox ou Produção em Administração > Gateway de pagamento. Cada empresa informa a própria chave de API, que fica armazenada no banco privado do servidor; não é devolvida pela API de configuração. O repositório não inclui chaves, contas, clientes, OS ou cobranças reais. Use HTTPS e não publique o arquivo .env.

- Pix: QR Code e copia e cola obtidos diretamente do Asaas.
- A prazo: boleto único ou até 24 parcelas mensais, com primeiro vencimento escolhido na finalização da OS e mínimo local de R$ 10 por boleto.
- Carnê: PDF oficial do Asaas, quando a conta tem permissão de leitura de parcelamento.
- Cartão: link de cobrança seguro do gateway.
- Avisos: configura WhatsApp, SMS, e-mail e ligação em atraso conforme os contatos e eventos disponíveis; valida a configuração antes de emitir boleto. Tarifas e entregas dependem do Asaas.
- Webhook: configure a URL e o token exibidos no painel. O backend verifica o token e consulta o pagamento no Asaas antes de atualizar o financeiro. Comprovantes não confirmam recebimento.
- O modo offline permite consultar OS e registrar alterações sem cobrança. Pagamentos exigem internet.

Esta edição PHP deve ser validada em sandbox antes de uso financeiro real. Não foram feitos testes de cobrança real na nova edição. O pacote é uma instalação limpa e não inclui migração de senhas ou dados da edição Node anterior.

## Interface

A identidade visual usa a logo EATECH OS fornecida pelo autor. Veja a configuração e o fluxo na documentação acima. As capturas da edição Node anterior não representam a nova identidade e foram retiradas do README.

### Tela de entrada

Captura histórica da edição V61 em execução, sem dados pessoais.

<img src="docs/screenshots/login.png" width="320" alt="Tela de login EATECH OS">

### Correção V61.1

Todas as tabelas novas usam utf8mb4_unicode_ci para evitar erro MySQL 1267 na autenticação. Instalações V61 existentes devem fazer backup do banco e converter as seis tabelas co_accounts, co_sessions, co_invites, co_state, co_photos e co_rate para utf8mb4 com collation utf8mb4_unicode_ci. A correção foi aplicada ao servidor de referência; a verificação de sessão sem login retorna HTTP 401 em vez de 500.

### Identidade visual V63

Logo vetorial em os/logo.svg; ícones PNG de 16 a 1024 px, ícone maskable 512 px e banner em docs/branding (SVG e PNG 1600×600).

## V64 — Menu Offline

Controles e última sincronização disponíveis no submenu Offline. Após login, a cópia local é ativada automaticamente, salvo desativação explícita por conta e dispositivo. Use somente aparelho pessoal protegido. Dados locais disponíveis por até sete dias; pagamentos e fotos continuam online. A atualização mantém o banco de dados e a fila local existentes.

## V65 — Webhook Asaas
Em Administração, a URL e o token de autenticação possuem botões separados para copiar. O token continua oculto por padrão. Não publique chaves ou tokens em capturas de tela. A configuração existente, o menu Offline e a fila de sincronização são preservados.

## V66 — Instalação em subpastas

Extraia o conteúdo do ZIP em public_html/os. Copie .env.example para .env e configure APP_URL com a origem HTTPS, sem caminho, APP_BASE_PATH=/os e os dados do MySQL. Acesse /os/prumo/api/install/status e depois /os/. Para instalar na raiz, deixe APP_BASE_PATH vazio e use /prumo/api/install/status e /os/. Para public_html/sistemas/assistencia, configure APP_BASE_PATH=/sistemas/assistencia.

Apache/LiteSpeed com mod_rewrite e .htaccess é necessário. Se o site principal tiver regras de captura de todas as URLs, exclua a pasta do sistema. Nginx exige configuração equivalente. Use bancos separados para instalações independentes. Verifique bloqueio de .env, app/ e storage/.

PWA, cache, IndexedDB, sessões, convites, fotos, carnês e webhook respeitam a pasta. Antes de atualizar da V65, sincronize todas as alterações locais; o armazenamento V66 é isolado por caminho e pode exigir novo login e reinstalação do PWA. Atualize a URL no Asaas se mudar o endereço. Nenhum dado real é incluído.

Testado em Apache e PHP-FPM reais: instalação na raiz, /os/ e /sistemas/assistencia/, 19 recursos PWA por instalação, API anônima e bloqueio de arquivos privados. Testes de escopo de cache e webhook passaram. Asaas real e modo avião físico ainda requerem validação.

## V67 — Catálogo de produtos e serviços

Produtos e serviços têm preço à vista e a prazo. Busque pelo nome, código ou descrição dentro da OS, selecione e informe a quantidade. Os dois preços ficam registrados no item. Pix, dinheiro e cartão em cobrança única usam o preço à vista; boleto único ou parcelado usa o preço a prazo. Sem cobrança mantém o preço atual. Recebimentos anteriores preservam a tabela. O servidor recalcula os centavos e verifica o total antes da cobrança. Preço a prazo vazio equivale ao preço à vista. Alterações de catálogo não atualizam OS antigas. Estoque de controle manual. Testes de cálculo em PHP/JS, busca sem acentos e prévia da finalização aprovados; teste real do gateway pendente.

## V68 — Catálogo dentro da OS

Lista pesquisável sempre disponível, mesmo vazia. Administradores online podem cadastrar produto ou serviço dentro do pedido, salvar e selecionar sem fechar a OS. Técnicos e usuários offline podem selecionar itens existentes ou adicionar avulsos. Preços à vista e a prazo preservados.

## V69 — Unidades de medida e seleção múltipla

22 unidades de medida em produtos e serviços. Preços por unidade cadastrada. Tela separada com pesquisa, caixas de seleção e cadastro. Quantidade editável diretamente na OS, inclusive fracionada até três casas decimais. Registros antigos sem unidade usam Unidade. Preços históricos e dados offline preservados; estoque manual, sem conversão automática de embalagens.

## V70 — Resumo e atendimento

Botão verde abre a OS completa sem iniciar cobrança. Cartões por status mostram endereço e atalhos Maps/WhatsApp; pesquisa inclui endereço. GPS validado e vinculado ao endereço do atendimento. Campos não escalares rejeitados no PHP; proteção contra confirmações duplicadas e respostas antigas do checkout. Dados, offline e preços preservados.

## V71 — Fluxo completo da OS

Botão verde abre editor completo. Cartões exibem endereço, Maps e WhatsApp. Busca por endereço também com filtro técnico. Versão e verificação de atualização no menu. Proteção de confirmação de cobrança contra troca de conta/pedido. Dados offline preservados.

## V72 — Rotas restritas a Lagamar-MG

89 logradouros da sede urbana do CNEFE 2022/IBGE. Maps oculto para endereço desconhecido ou de outra cidade, salvo coordenadas válidas cadastradas. Validação offline; sem dados pessoais. Ruas novas exigem GPS salvo enquanto não constarem na lista.

## V73 — Barra de navegação PWA

Manifesto com cor neutra e meta theme-color acompanha tema claro/escuro. Os controles de navegação do Android continuam sob controle do sistema.

## V74 — Início mais limpo

Remove o botão fixo de novo pedido do Início, mantém atalho e botão da página Pedidos; ajusta margem inferior.
