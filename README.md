# EA Técnico Pro — Open Source

Sistema de gestão de assistência técnica, gratuito para hospedagem própria (MIT). Versão 55, candidata de teste: PWA, clientes, agenda, OS, estoque, financeiro, equipe e integração Asaas.

## Instalação rápida

Requisitos: Node.js 20+, npm e Git.

~~~bash
git clone https://github.com/erikaraujo578-max/ea-tecnico-pro.git && cd ea-tecnico-pro && npm ci && npm start
~~~

Host padrão: 0.0.0.0, porta 3000. Abra http://localhost:3000 no servidor para testar. Para produção, use HTTPS e configure a origem pública exata, sem barra final:

~~~bash
PUBLIC_ORIGIN=https://seu-dominio.example npm start
~~~

No aaPanel, crie um projeto Node.js, selecione a pasta e configure npm start, PORT=3000, PUBLIC_ORIGIN=https://seu-dominio.example. Ative reinício automático e proxy reverso para http://127.0.0.1:3000 (domínio inteiro). Bloqueie a porta 3000 externamente com firewall. Não execute como root. HTTPS é necessário para cookies protegidos, PWA e GPS. Use um único processo Node. DATA_DIR permite selecionar o armazenamento privado; padrão data/ fora do diretório público.

## Primeiro acesso

Crie sua própria conta no site; ela será administradora da empresa. Não há usuários, senhas ou chaves pré-cadastrados. Em Administração, configure o nome da empresa e convide técnicos por links individuais de uso único, válidos por 24h. Cada técnico cria sua conta e terá ações identificadas pelo nome. Não compartilhe a conta de administrador.

## Pagamentos

Configure uma chave Asaas própria em Administração. Comece no sandbox. Configure o webhook no Asaas com a URL e token mostrados no painel. Para boleto a prazo, escolha de 1 a 24 parcelas, primeiro vencimento e confira o valor. O carnê PDF vem do Asaas (permissão INSTALLMENT:READ), e os recebimentos são conciliados por parcela. Avisos usam os canais disponíveis no cadastro do cliente: e-mail, SMS, WhatsApp e ligação em atraso. Podem ter tarifas; confira os avisos no Asaas. Não há confirmação de entrega ao celular pelo aplicativo.

Os testes simulados não substituem validação com sua conta Asaas. Não use em produção antes de validar sandbox, webhooks, cancelamento e carnê. Se uma emissão ficar inconclusiva, consulte antes de tentar novamente. Não altere dados financeiros manualmente para simular um pagamento.

## Segurança e dados

O repositório inclui somente código-fonte e documentação; dados e segredos são criados localmente. Não publique data/, .env ou backups. Faça backups privados regulares. A aplicação é uma versão candidata, não possui auditoria independente de segurança. Revise as permissões da equipe e mantenha o HTTPS. O PWA não guarda clientes, cobranças ou credenciais no cache offline.

## Capturas de tela

Capturas demonstrativas da interface anterior (dados fictícios):

![Início](docs/screenshots/inicio.png)
![Pedidos](docs/screenshots/pedidos.png)
![Cliente](docs/screenshots/cliente.png)
![OS](docs/screenshots/ordem.png)

Licença MIT — consulte LICENSE.
