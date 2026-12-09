# Especificação e planejamento — Spotfy

## 1. Visão do projeto

O Spotfy é um protótipo educacional de streaming musical com interface inspirada em serviços de música. Uma pessoa pode criar uma conta, pesquisar faixas demonstrativas, reproduzi-las, marcar favoritas e montar playlists privadas. Não utiliza o catálogo nem a conta oficial do Spotify.

### Escopo da versão atual

- Cadastro, login, logout e gerenciamento básico da conta.
- Catálogo demonstrativo com pesquisa e amostras de áudio externas.
- Favoritos e playlists pertencentes ao usuário autenticado.
- Interface responsiva para desktop e dispositivos móveis.
- API REST JSON, aplicação Express e persistência relacional MySQL.

### Fora do escopo atual

- Integração com a API oficial do Spotify.
- Upload de áudio, catálogo comercial, assinaturas e pagamentos.
- Recuperação de senha por e-mail, login social e perfis públicos.
- Aplicativo móvel nativo e reprodução de faixas completas licenciadas.

## 2. Principais funcionalidades

1. **Conta:** cadastrar-se, autenticar-se, encerrar a sessão, editar nome/e-mail, alterar senha e excluir a conta.
2. **Descoberta:** visualizar faixas e buscar por título, artista, álbum ou gênero.
3. **Reprodução:** tocar e pausar amostras, avançar ou voltar na lista, ajustar volume e posição.
4. **Favoritos:** adicionar e remover faixas da biblioteca pessoal.
5. **Playlists:** criar, listar, renomear e excluir playlists; adicionar/remover faixas.
6. **Proteção:** exigir sessão válida nas rotas de conta, catálogo, favoritos e playlists.

## 3. Requisitos funcionais

| ID | Requisito | Critério de aceite |
|---|---|---|
| RF-01 | Cadastro de usuário | Um nome válido, e-mail válido e senha de 8–128 caracteres criam uma conta; e-mail repetido retorna conflito. |
| RF-02 | Autenticação | Credenciais válidas iniciam uma sessão; credenciais inválidas são recusadas; logout invalida a sessão. |
| RF-03 | Perfil | Usuário autenticado consulta e atualiza nome/e-mail; e-mail inválido ou já utilizado é rejeitado. |
| RF-04 | Segurança da conta | A troca de senha exige a senha atual; excluir a conta remove os dados dependentes. |
| RF-05 | Catálogo e busca | Usuário autenticado lista faixas e filtra por título, artista, álbum ou gênero. |
| RF-06 | Player | A pessoa pode reproduzir/pausar amostras e usar os controles disponíveis no player. |
| RF-07 | Favoritos | Usuário pode curtir/remover faixas; a lista é exclusiva da própria conta. |
| RF-08 | Playlists | Usuário pode criar, consultar, renomear e excluir as próprias playlists. |
| RF-09 | Faixas da playlist | Usuário pode adicionar/remover faixas; uma playlist não repete a mesma faixa. |
| RF-10 | Autorização | Rotas privadas sem sessão válida retornam HTTP 401; recursos de outra conta não podem ser consultados ou alterados. |
| RF-11 | Respostas e erros | A API recebe/devolve JSON e informa erros de validação, autenticação e recursos inexistentes com status HTTP apropriado. |

## 4. Requisitos não funcionais

| ID | Requisito | Verificação |
|---|---|---|
| RNF-01 | Responsividade | Layout utilizável em telas móveis, tablet e desktop; conferir pelo menos 360 px, 768 px e 1280 px de largura. |
| RNF-02 | Segurança de credenciais | Senhas nunca são armazenadas em texto puro; sessões usam token aleatório, armazenam seu hash e usam cookie HttpOnly/SameSite. Em produção, o cookie recebe `Secure`. |
| RNF-03 | Segurança de dados | SQL usa parâmetros preparados; operações pessoais sempre limitam a consulta pelo ID do usuário autenticado. |
| RNF-04 | Integridade | Banco MySQL usa InnoDB, chaves primárias/estrangeiras, unicidade de e-mail e unicidade de favoritos/faixas por playlist. |
| RNF-05 | Validação | API valida os dados no servidor, limita JSON a 16 KB e não confia apenas na validação HTML do navegador. |
| RNF-06 | Manutenibilidade | Frontend, API, persistência e esquema ficam organizados em áreas separadas e documentadas. |
| RNF-07 | Configuração | Credenciais ficam em `backend/.env`, fora do Git; `backend/.env.example` documenta as variáveis necessárias. |
| RNF-08 | Compatibilidade | Execução com Node.js 22.13+ e MySQL 8.0 ou compatível. |
| RNF-09 | Dependências externas | O acesso ao catálogo depende do MySQL; a reprodução demonstrativa também requer internet para carregar as amostras de áudio. |

**Observação de implantação:** a configuração CORS atual autoriza origens locais (`localhost` e `127.0.0.1`). Em uma implantação com frontend em outro domínio, a allowlist precisa ser configurada para esse domínio; alternativamente, frontend e API podem ser servidos pela mesma origem. HTTPS também deve ser habilitado em produção.

## 5. Regras de negócio

| ID | Regra |
|---|---|
| RN-01 | O e-mail identifica uma conta e não pode ser reutilizado; cadastro e atualização normalizam o e-mail para minúsculas. |
| RN-02 | O nome de exibição deve conter de 1 a 60 caracteres depois de removidos espaços nas extremidades. |
| RN-03 | A senha deve conter de 8 a 128 caracteres; somente o hash scrypt e o salt são persistidos. |
| RN-04 | O cookie de sessão dura até sete dias; o servidor mantém somente o hash do token e sua data de expiração. |
| RN-05 | Somente uma sessão válida permite acessar catálogo, perfil, favoritos e playlists. Cadastro, login, logout e health check são públicos. |
| RN-06 | Cada playlist pertence a um usuário; seu nome deve conter de 1 a 60 caracteres. |
| RN-07 | Apenas o proprietário pode listar, renomear, alterar ou excluir uma playlist. |
| RN-08 | Uma faixa só pode aparecer uma vez em cada playlist e uma vez nos favoritos de cada usuário. |
| RN-09 | A exclusão de um usuário remove suas sessões, playlists, faixas de playlists e favoritos por cascata. |
| RN-10 | As faixas do catálogo são compartilhadas e demonstrativas; playlists e favoritos são dados pessoais. |

## 6. Modelagem relacional

O esquema implementado está em [`backend/database/schema.sql`](../backend/database/schema.sql).

| Tabela | Responsabilidade e campos principais |
|---|---|
| `users` | Contas: `id`, `display_name`, `email` único, `password_hash`, `created_at`. |
| `sessions` | Sessões: `token_hash`, `user_id`, `expires_at`; relação muitos-para-um com `users`. |
| `tracks` | Catálogo global: `id`, título, artista, álbum, gênero, duração, capa e URL de áudio. |
| `playlists` | Playlists: `id`, `user_id`, nome e data de criação. |
| `playlist_tracks` | Associação playlist/faixa com posição; chave primária composta impede duplicatas. |
| `favorites` | Associação usuário/faixa; chave primária composta impede duplicatas. |

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : possui
    USERS ||--o{ PLAYLISTS : cria
    USERS ||--o{ FAVORITES : salva
    PLAYLISTS ||--o{ PLAYLIST_TRACKS : contem
    TRACKS ||--o{ PLAYLIST_TRACKS : aparece_em
    TRACKS ||--o{ FAVORITES : recebe
```

`users` e `tracks` são as entidades principais. `playlist_tracks` e `favorites` resolvem relações muitos-para-muitos. As chaves estrangeiras usam `ON DELETE CASCADE` para limpar os relacionamentos dependentes.

## 7. Estrutura e arquitetura

### Tecnologias

- **Interface:** HTML5, CSS3, JavaScript, React e Vite.
- **Servidor:** Node.js, Express 5 e API REST.
- **Dados:** MySQL 8+, driver `mysql2`, esquema SQL relacional.
- **Protocolo:** JSON entre frontend e API; cookie HttpOnly para a sessão.
- **Versionamento:** Git local; GitHub para hospedagem remota do repositório, após configuração pelo grupo.

### Organização do código

```text
frontend/
  index.html                # documento HTML e ponto de entrada
  src/App.jsx               # interface, navegação e integração com a API
  src/styles.css            # estilos e breakpoints responsivos
  vite.config.js            # servidor frontend e proxy /api
backend/
  src/server.js             # aplicação Express, rotas e autenticação
  src/store.js              # pool MySQL, consultas e inicialização
  database/schema.sql       # tabelas, chaves e relacionamentos
  test/api.test.js          # testes da API com repositório em memória
  .env.example              # modelo de configuração local
docs/
  requisitos-e-planejamento.md
```

### Fluxo de uma requisição

```mermaid
flowchart LR
    U[Pessoa usuária] --> FE[React / HTML / CSS]
    FE -->|JSON via /api| V[Vite proxy em desenvolvimento]
    V --> EX[Node.js + Express]
    EX --> AU[Validação e autenticação]
    AU --> ST[Camada de persistência]
    ST --> DB[(MySQL)]
```

O frontend apresenta os estados e envia as ações. O Express valida payloads e sessões, aplica as regras de acesso e chama a persistência. A camada MySQL executa consultas parametrizadas e devolve objetos que o Express serializa em JSON.

## 8. Divisão de responsabilidades

Como o número e os nomes dos integrantes não foram informados, a divisão abaixo é uma proposta para **quatro integrantes**. Troquem os rótulos pelos nomes reais e redistribuam as áreas conforme o tamanho do grupo.

| Responsável sugerido | Responsabilidades | Entregáveis |
|---|---|---|
| Integrante 1 — interface | Componentes React, HTML, CSS, responsividade, estados de carregamento/erro e acessibilidade. | Telas de acesso, biblioteca, playlists e player. |
| Integrante 2 — API e autenticação | Rotas Express, validação, sessões, autorização e tratamento de erros. | Contratos REST, cadastro/login e rotas protegidas. |
| Integrante 3 — banco de dados | Modelo relacional, schema MySQL, consultas, índices e dados de demonstração. | `schema.sql`, configuração de conexão e persistência. |
| Integrante 4 — integração e qualidade | Integração frontend/API/DB, testes, documentação, revisão e acompanhamento do GitHub. | Testes de aceitação, especificação, issues e revisão dos PRs. |

**Práticas compartilhadas:** cada entrega deve ter um responsável principal e uma pessoa revisora. Decisões de API e banco são alinhadas entre os integrantes 2 e 3; alterações na interface que dependam de endpoints são alinhadas entre 1 e 2; o integrante 4 acompanha a integração sem ser o único responsável por testar o próprio código.

## 9. Organização das tarefas

Ordem sugerida; a dependência indica o que precisa existir antes de começar a tarefa.

| Etapa | Tarefa | Dependência | Estado no projeto |
|---|---|---|---|
| 1 | Confirmar escopo, regras e telas do MVP | Nenhuma | Implementado e documentado |
| 2 | Definir modelo relacional e criar tabelas MySQL | Etapa 1 | Banco `spotfy` e seis tabelas criados/confirmados no MySQL local; API reaplica o esquema de forma idempotente |
| 3 | Criar catálogo e popular dados demonstrativos | Etapa 2 | Implementado na inicialização do backend |
| 4 | Implementar cadastro, login, sessões e rotas protegidas | Etapas 2–3 | Implementado; testes automatizados da API passam com repositório em memória |
| 5 | Implementar busca, favoritos e CRUD de playlists | Etapas 2–4 | Implementado |
| 6 | Integrar a interface responsiva e o player à API | Contratos das etapas 4–5 | Implementado; build do frontend validado |
| 7 | Validar integração completa com MySQL e fluxos no navegador | Etapas 2–6 e MySQL configurado | Pendente: criar/configurar o usuário `spotfy_app` no `backend/.env` e validar tabelas, catálogo e fluxos |
| 8 | Revisar, registrar issues/PRs e publicar no GitHub | Etapas 1–7 | Git local iniciado; remoto e publicação dependem do repositório do grupo |

### Critérios para concluir a integração

- [x] Criar o banco `spotfy` no servidor MySQL local (serviço ativo; criação confirmada no Workbench).
- [x] Criar o banco `spotfy` e aplicar as seis tabelas do esquema no MySQL local.
- [ ] Criar o usuário local restrito `spotfy_app` e configurar `backend/.env` sem compartilhar a senha.
- [ ] Iniciar a API e confirmar a conexão e o catálogo demonstrativo.
- [ ] Cadastrar uma conta pela interface; sair e autenticar novamente.
- [ ] Criar, renomear e excluir playlist; testar adição e remoção de faixa.
- [ ] Confirmar que duas contas não acessam os dados uma da outra.
- [ ] Revalidar perfil, troca de senha, exclusão da conta e cascatas no MySQL.
- [ ] Testar layout em larguras móvel, tablet e desktop.
- [ ] Criar o remoto GitHub do grupo, revisar alterações e publicar conforme o fluxo combinado.

## 10. Evidências e limitações de validação

- `npm test` valida rotas, sessão, autorização e isolamento usando um repositório em memória; **não substitui** teste de integração com MySQL.
- `npm run build` verifica a compilação de produção do frontend.
- O servidor local está ativo e o banco `spotfy` com as seis tabelas foi confirmado; o seed do catálogo e a conexão da API ainda dependem da configuração local do usuário da aplicação e de sua senha.
- As amostras de áudio vêm de URLs externas e não representam um catálogo licenciado.
