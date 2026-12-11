# Ritmly

Ritmly é um aplicativo demonstrativo de streaming musical com interface inspirada em serviços de música. A aplicação usa HTML5, CSS3 e JavaScript no frontend; Node.js e Express na API; e MySQL como banco relacional. A API e o frontend trocam dados em JSON.

## Requisitos

- Node.js 22.13 ou superior
- npm
- Servidor MySQL 8.0 ou compatível, iniciado

## Configuração do banco e da API

No terminal, a partir da pasta raiz do projeto, crie seu arquivo de configuração:

```powershell
Copy-Item .\backend\.env.example .\backend\.env
```

Antes de iniciar a API, crie o banco e um usuário restrito a ele no MySQL Workbench. Escolha uma senha forte e substitua o texto de exemplo:

```sql
CREATE DATABASE IF NOT EXISTS spotfy CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'spotfy_app'@'localhost' IDENTIFIED BY 'SUBSTITUA_POR_UMA_SENHA_FORTE';
GRANT ALL PRIVILEGES ON spotfy.* TO 'spotfy_app'@'localhost';
```

Configure `DB_USER` e `DB_PASSWORD` em `backend/.env` com o usuário e a senha que você criou. Não compartilhe nem versione `backend/.env`. Na primeira inicialização, a API cria as tabelas e as faixas de demonstração dentro do banco `DB_NAME`; o usuário da aplicação não precisa de privilégios para criar outros bancos.

Se o MySQL local usar `caching_sha2_password` sem TLS, defina `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` em `backend/.env`. O backend só permite essa opção em desenvolvimento com `DB_HOST=localhost`, `127.0.0.1` ou `::1`; ela é recusada em produção e para bancos remotos. Para conexões remotas, use TLS ou uma chave pública confiável.

Instale as dependências e inicie a API:

```powershell
Set-Location .\backend
npm install
npm start
```

A API Express fica disponível em `http://127.0.0.1:3001`.

## Iniciar o frontend

Em outro terminal, na pasta do projeto:

```powershell
cd frontend
npm install
npm run dev
```

Abra o endereço exibido pelo Vite (normalmente `http://localhost:5173`). O Vite encaminha as chamadas `/api` para o backend local.

## Funcionalidades

- Cadastro, login e logout com senhas protegidas e sessões em cookies HttpOnly.
- Perfil com foto, nome público e apelido único; edição de e-mail e senha.
- Pesquisa por músicas, cantores, álbuns, contas e playlists públicas.
- Playlists com nome e capa, edição de faixas e visualização pública.
- Aba de músicas favoritas privada por conta.
- API REST JSON, validação de dados e rotas protegidas.
- Relacionamentos MySQL com chaves estrangeiras e exclusão em cascata.
- Layout responsivo.

## Especificação e planejamento

Consulte [docs/requisitos-e-planejamento.md](./docs/requisitos-e-planejamento.md) para os requisitos funcionais e não funcionais, regras de negócio, modelo de dados, arquitetura, divisão sugerida da equipe e organização das tarefas.

## API REST

Autenticação: `POST /api/auth/register`, `POST /api/auth/login` e `POST /api/auth/logout`.

Rotas autenticadas: `GET/PATCH/DELETE /api/me`, `PUT /api/me/password`, `GET /api/tracks`, `GET /api/search?q=...`, `GET /api/accounts/:accountId`, `GET /api/favorites`, `POST/DELETE /api/favorites/:trackId`, `GET/POST /api/playlists`, `GET/PATCH/DELETE /api/playlists/:playlistId` e `POST/DELETE /api/playlists/:playlistId/tracks/:trackId`.

Contas e playlists são públicas e pesquisáveis; e-mails e músicas favoritas não são expostos. Apenas o proprietário pode alterar ou excluir suas playlists. Fotos e capas são convertidas para WebP e limitadas a 256 KB.

O esquema relacional está em [backend/database/schema.sql](./backend/database/schema.sql). O projeto aplica esse esquema automaticamente ao iniciar a API.

## Testes

```powershell
cd backend
npm test
```

Os testes da API usam um repositório em memória e não precisam de um servidor MySQL. A inicialização da aplicação real requer uma instância MySQL configurada.

## Git e GitHub

O repositório Git local já está inicializado. O `.gitignore` exclui dependências, arquivos `.env`, dados locais e o build gerado. Para versionar e publicar, crie um repositório vazio no GitHub e execute:

```powershell
git add .
git commit -m "Initial Ritmly application"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
git push -u origin main
```

Crie o repositório no GitHub e substitua a URL de exemplo antes de executar os comandos de publicação. Nenhum código é enviado automaticamente.

As faixas e capas são dados demonstrativos. A reprodução utiliza amostras de áudio externas, então requer conexão à internet. Este projeto educacional não é afiliado nem integrado à conta ou ao catálogo oficial do Spotify.
