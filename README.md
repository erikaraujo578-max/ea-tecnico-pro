# EA Técnico Pro — Open Source

Sistema gratuito de gestão de assistência técnica e ordens de serviço, com hospedagem própria. Interface responsiva em português, tema claro/escuro, sem dependência do EA MCP ou de servidor de terceiros.

## Recursos

- Pedidos e orçamentos, inclusive sem serviços ou peças; acompanhamento por status.
- Clientes agrupados por endereço, ficha individual e histórico de OS.
- Coordenadas manuais ou GPS no cadastro; rota no Google Maps, telefone e WhatsApp.
- Agenda, catálogo de serviços, peças e estoque, financeiro, checklist e fotos.
- Impressão de OS e recibos, exportação CSV pelo navegador.

## Instalação rápida — copie e cole

Requisitos: Node.js 20 ou superior, npm e Git. Em um terminal Linux, VPS, aaPanel ou Termux, execute:

~~~bash
git clone https://github.com/erikaraujo578-max/ea-tecnico-pro.git && cd ea-tecnico-pro && npm ci && npm start
~~~

O servidor inicia automaticamente em **0.0.0.0:3000**, sem precisar alterar nenhum arquivo. Acesse pelo IP do servidor na rede, na porta 3000, ou por http://localhost:3000 no próprio servidor. O terminal deve permanecer aberto, a menos que você utilize um gerenciador de processos.

Se preferir baixar o ZIP, extraia-o em um diretório privado e execute dentro da pasta:

~~~bash
npm ci && npm start
~~~

## Instalação pelo aaPanel

1. Instale o Node.js 20 ou superior no painel.
2. Baixe ou clone o projeto em um diretório privado (fora da raiz pública do site).
3. No gerenciador de projetos Node.js, selecione a pasta, instale as dependências com npm ci e configure o comando npm start e a porta 3000.
4. Ative inicialização automática e reinício em caso de falha no gerenciador de processos.
5. Crie um domínio com proxy reverso para http://127.0.0.1:3000. Encaminhe todo o domínio, incluindo /agenda-pro e /prumo/api. Configure HTTPS.
6. Abra o domínio e clique em **Criar nova equipe**. Guarde a chave de acesso em Minha empresa.

### Configuração opcional

PORT (padrão 3000), HOST (padrão 0.0.0.0), DATA_DIR (padrão data/ dentro do projeto). Por exemplo, para usar outra porta:

~~~bash
PORT=8080 npm start
~~~

**Segurança:** 0.0.0.0 escuta em todas as interfaces IPv4. Em produção, mantenha a porta 3000 bloqueada para a internet no firewall e publique apenas o domínio HTTPS pelo proxy reverso. Alternativamente, use HOST=127.0.0.1 npm start para acesso somente pelo proxy local. GPS no navegador remoto exige HTTPS e permissão do usuário. Não execute o serviço como root.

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
