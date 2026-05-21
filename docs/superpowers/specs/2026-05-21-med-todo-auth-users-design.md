# Med-Todo — Auth & Usuários (V0) — Design

**Data:** 2026-05-21
**Status:** Aprovado (design) — pronto para plano de implementação
**Escopo deste spec:** Fundação de **autenticação e usuários** da V0: modelo de usuário,
cadastro/login/refresh/logout, estratégia de token+cookie e o **modelo de autorização** que
vincula toda tarefa a um usuário específico. As regras de negócio do CRUD de tarefas ficam em
spec separado.

---

## 1. Contexto

O spec [base-scaffold](./2026-05-21-med-todo-base-scaffold-design.md) define a fundação técnica
(Vite+Shadcn no `apps/web`, Fastify+Serverless+Drizzle no `apps/api`, Postgres, E2E). Lá, **auth
é um ponto de extensão plugável** e SSO/Zero Trust ficam no roadmap. Este spec **concretiza** a
primeira implementação dessa camada: auth local com email+senha, mantendo-a plugável para
OIDC/SSO no futuro.

A V0 do produto exige que **toda tarefa pertença a um usuário** e que cada usuário só enxergue as
suas. Portanto, antes do CRUD de tarefas, precisamos de: identidade, sessão e autorização por
request (princípio Zero Trust: valida credencial em toda chamada, autoriza por usuário).

## 2. Decisões travadas (brainstorm)

| Decisão              | Escolha                                                                       |
| -------------------- | ----------------------------------------------------------------------------- |
| Objetivo             | Produção de verdade, porém baixa escala (~30 users/dia) → robusto sem excesso |
| Identidade           | **Email + senha**, self-registration (camada plugável p/ OIDC depois)         |
| Hash de senha        | **argon2id**                                                                  |
| Sessão               | **Access JWT curto + refresh token** rotacionado e persistido (revogável)     |
| Transporte do token  | **Cookies httpOnly + Secure + SameSite=Lax**                                  |
| Verificação de email | **Não** na V0 → registro faz auto-login (verificação/reset = roadmap)         |
| Detecção de reúso    | **Sim** na V0 (revoga família de refresh tokens em reúso)                     |
| Campos do usuário    | `email` + `name` (display name)                                               |
| Status de tarefa     | `open \| done \| archived` ("cancelar" = `archived`)                          |

## 3. Modelo de dados (Drizzle / Postgres)

### `users`

| Coluna          | Tipo                         | Notas                                |
| --------------- | ---------------------------- | ------------------------------------ |
| `id`            | uuid (pk, default v4)        |                                      |
| `email`         | citext, **unique**, not null | case-insensitive p/ evitar duplicata |
| `name`          | text, not null               | display name informado no cadastro   |
| `password_hash` | text, not null               | argon2id                             |
| `created_at`    | timestamptz, default now     |                                      |
| `updated_at`    | timestamptz, default now     |                                      |

### `refresh_tokens`

| Coluna        | Tipo                     | Notas                                               |
| ------------- | ------------------------ | --------------------------------------------------- |
| `id`          | uuid (pk)                |                                                     |
| `user_id`     | uuid (fk → users)        | `on delete cascade`                                 |
| `token_hash`  | text, not null           | **SHA-256 do token opaco** (nunca o token cru)      |
| `expires_at`  | timestamptz, not null    | ~7 dias                                             |
| `created_at`  | timestamptz, default now |                                                     |
| `revoked_at`  | timestamptz, null        | preenchido em logout/rotação/reúso                  |
| `replaced_by` | uuid, null (fk self)     | aponta p/ o token que o sucedeu (rastro de rotação) |

Índices: `user_id`, `token_hash` (lookup no refresh).

### `tasks` (definida aqui pela FK + autorização; CRUD detalhado em spec separado)

| Coluna       | Tipo                            | Notas                             |
| ------------ | ------------------------------- | --------------------------------- |
| `id`         | uuid (pk)                       |                                   |
| `user_id`    | uuid (fk → users), **not null** | `on delete cascade`               |
| `title`      | text, not null                  |                                   |
| `status`     | enum `open\|done\|archived`     | default `open`                    |
| `created_at` | timestamptz, default now        |                                   |
| `updated_at` | timestamptz, default now        | base p/ optimistic locking futuro |

Índice: `(user_id, status)` p/ listagem por usuário.

## 4. Estratégia de token & cookie

- **Access token** — JWT assinado **HS256** com segredo de env (`JWT_SECRET`). Payload:
  `{ sub: userId, iat, exp }`, `exp` **15min**. Entregue no cookie `access_token`
  (`httpOnly`, `Secure`, `SameSite=Lax`, `path=/`).
- **Refresh token** — string opaca aleatória de **256 bits** (`crypto.randomBytes`). O servidor
  guarda **apenas o SHA-256** em `refresh_tokens`. `exp` **7 dias**. Entregue no cookie
  `refresh_token` (`httpOnly`, `Secure`, `SameSite=Lax`, `path=/auth/refresh` p/ limitar superfície).
- **Rotação** — todo `/auth/refresh` valida o refresh recebido, emite **novo par**, marca o antigo
  com `revoked_at` + `replaced_by`.
- **Detecção de reúso** — se chegar um refresh já com `revoked_at` (logo, já rotacionado/usado),
  trata-se de sinal de roubo → **revoga todos os refresh tokens do usuário** e retorna `401`,
  forçando novo login.
- **Logout** — revoga o refresh token corrente (`revoked_at = now`) e limpa ambos os cookies.

### CSRF / topologia

`SameSite=Lax` bloqueia o envio do cookie em POST cross-site, cobrindo o grosso de CSRF. Deploy
recomendado **same-site** (`app.dominio` / `api.dominio`); em dev, `localhost` em portas
diferentes já é same-site. CORS com `credentials: true` e `origin` explícita do web. **CSRF token
de duplo envio fica no roadmap** caso futuramente precise de `SameSite=None` (cross-site).

## 5. Fluxos de auth (endpoints)

Todas as respostas de erro seguem `{ error: string, message: string }`.

| Método | Rota             | Body (zod)                  | Sucesso                                                   | Erros principais                          |
| ------ | ---------------- | --------------------------- | --------------------------------------------------------- | ----------------------------------------- |
| POST   | `/auth/register` | `{ email, name, password }` | `201` + user `{id,email,name}` + set-cookies (auto-login) | `409` email indisponível; `400` validação |
| POST   | `/auth/login`    | `{ email, password }`       | `200` + user + set-cookies                                | `401` credenciais inválidas               |
| POST   | `/auth/refresh`  | — (lê cookie)               | `200` + novo par (set-cookies)                            | `401` ausente/expirado/reúso              |
| POST   | `/auth/logout`   | — (lê cookie)               | `204` + clear-cookies                                     | `204` idempotente mesmo sem sessão        |
| GET    | `/auth/me`       | — (protegida)               | `200` + user `{id,email,name}`                            | `401` sem access token válido             |

- Senha: mínimo **8 caracteres** (zod).
- **Anti-enumeração:** login sempre retorna a mesma mensagem genérica ("credenciais inválidas")
  seja email inexistente ou senha errada; registro retorna `409` genérico de email indisponível.

## 6. Modelo de autorização (Zero Trust)

- **Plugin Fastify `auth`** registra `@fastify/jwt` + `@fastify/cookie`, decora `request.user` e
  expõe um `preHandler` (`requireAuth`) que valida o `access_token` em **toda rota protegida**;
  token ausente/inválido → `401`.
- **Scoping obrigatório no repositório:** todo acesso a `tasks` filtra por
  `user_id = request.user.id`. Tarefa de outro usuário retorna **`404`** (não `403`) para não
  vazar existência.
- A camada de auth permanece **plugável** (gancho documentado p/ trocar email+senha por OIDC/SSO),
  conforme o spec base.

## 7. Mapeamento no layout layer-first do `apps/api`

```
apps/api/src/
├─ models/         users.ts · refreshTokens.ts · tasks.ts            (Drizzle schema + tipos)
├─ schemas/        auth.schema.ts                                    (zod DTOs in/out)
├─ repositories/   user.repository.ts · refreshToken.repository.ts  (queries Drizzle)
├─ services/       auth.service.ts                                   (hash, emissão/rotação token)
├─ controllers/    auth.controller.ts                               (borda HTTP, set/clear cookie)
├─ routes/         auth.routes.ts                                    (liga rotas → controller)
└─ plugins/        auth.plugin.ts (@fastify/jwt + @fastify/cookie) · cors.plugin.ts (credentials)
```

Fluxo unidirecional preservado: `routes → controllers → services → repositories → db`.
`service` não importa Fastify; `repository` não conhece HTTP; cookies só no `controller`/`plugin`.

## 8. Erros & validação

- Zod valida nas bordas (`schemas/`); falha → `400` com detalhe do campo.
- Erros de domínio mapeados a status HTTP no controller (`409`, `401`, `404`).
- Mensagens genéricas em auth p/ não vazar enumeração de usuários.
- Logs estruturados (pino) sem registrar senha/token cru.

## 9. Fora de escopo (roadmap)

Verificação de email, reset/troca de senha, OIDC/SSO concreto, rate-limit em `/auth/*`, CSRF token
de duplo envio, auditoria de login, MFA, e o **CRUD de tarefas** (spec próprio). A estrutura deixa
as portas abertas (auth como plugin, `updated_at` p/ optimistic locking, etc.).

## 10. Critérios de aceitação

- Migrations criam `users`, `refresh_tokens` e `tasks` no Postgres.
- `POST /auth/register` cria usuário (senha em argon2id), faz auto-login e devolve cookies.
- `POST /auth/login` autentica e devolve novo par de tokens em cookies.
- `POST /auth/refresh` rotaciona o par; refresh reapresentado após rotação → `401` + revogação da
  família.
- `POST /auth/logout` revoga o refresh corrente e limpa cookies (idempotente).
- `GET /auth/me` retorna o usuário só com access token válido; sem ele → `401`.
- Rota protegida via `requireAuth` rejeita request sem token (`401`); `request.user.id` disponível
  nas rotas protegidas.
- `pnpm lint` e `pnpm check-types` passam.

## 11. Notas de implementação

- Libs previstas: `@fastify/jwt`, `@fastify/cookie`, `@fastify/cors`, `argon2`, `zod`.
- Versões/APIs exatas confirmadas via docs oficiais na fase de plano/implementação.
- Segredos via env (`JWT_SECRET`, lifetimes configuráveis); adicionar ao `.env.example`.
