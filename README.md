# EA Técnico Pro — Open Source

Sistema gratuito de gestão de assistência técnica e ordens de serviço, com hospedagem própria. Interface responsiva em português, tema claro/escuro, sem dependência do EA MCP ou de servidor de terceiros.

## Recursos

- Pedidos e orçamentos, inclusive sem serviços ou peças; acompanhamento por status.
- Clientes agrupados por endereço, ficha individual e histórico de OS.
- Coordenadas manuais ou GPS no cadastro; rota no Google Maps, telefone e WhatsApp.
- Agenda, catálogo de serviços, peças e estoque, financeiro, checklist e fotos.
- Impressão de OS e recibos, exportação CSV pelo navegador.

## Instalar em seu servidor ou painel (aaPanel, VPS ou similar)

Requisitos: Node.js 20 ou superior, npm, um domínio com HTTPS para acesso remoto e GPS.

1. Baixe o ZIP pelo botão **Code > Download ZIP** do GitHub e extraia em um diretório privado do servidor (não no diretório público do site).
2. Abra o terminal na pasta extraída e execute:

~~~sh
npm ci
npm start
~~~

3. Acesse http://localhost:3000 no próprio servidor. Para acesso externo, crie um proxy reverso no painel apontando para **http://127.0.0.1:3000**, e configure HTTPS. O proxy deve encaminhar o domínio inteiro, incluindo /agenda-pro e /prumo/api.
4. Em um painel Node.js, configure a pasta do projeto, o comando de inicialização npm start e a porta 3000. Ative reinício automático no gerenciador de processos do painel.
5. Abra o domínio e clique em **Criar nova equipe**. Guarde a chave de acesso exibida em Minha empresa. Use a mesma chave em outros dispositivos da equipe.

Variáveis opcionais: PORT (padrão 3000), HOST (padrão 127.0.0.1), DATA_DIR (padrão data/ dentro do projeto). Em um ambiente de contêiner, configure HOST=0.0.0.0 e mantenha os dados em volume persistente.

## Dados e segurança

A instalação inicia vazia. Dados de clientes, ordens e fotos ficam em DATA_DIR, fora da pasta pública. Faça backups regulares dessa pasta, de preferência com o serviço parado; não publique os backups no GitHub. Use HTTPS, restrinja o acesso à aplicação e execute o Node com usuário sem privilégios administrativos. A autenticação utiliza uma chave compartilhada por equipe, não contas individuais; não compartilhe a chave publicamente. O armazenamento JSON foi pensado para uma instância Node, não para múltiplas réplicas concorrentes. Não é um sistema fiscal nem possui auditoria independente de segurança. GPS depende da permissão do navegador. Integrações de rota e contato abrem aplicativos externos.

## Capturas de tela

As imagens abaixo são de uma instalação isolada com dados fictícios.

![Início](docs/screenshots/inicio.png)
![Pedidos](docs/screenshots/pedidos.png)
![Ficha do cliente](docs/screenshots/cliente.png)
![Edição de pedido](docs/screenshots/ordem.png)

## Código e testes

- server.js e routes.js: servidor HTTP e API.
- public/: interface web.
- tests/: testes de integração da API, executados com npm test.

Esta distribuição contém a versão **web**. Use-a no navegador do celular ou computador; não inclui o APK assinado da instalação original nem suas credenciais.

## Licença

MIT. Gratuito para uso, estudo, modificação, distribuição e hospedagem própria, conforme LICENSE.
