# Med-Todo — Base do projeto (scaffold) — Design

**Data:** 2026-05-21
**Status:** Aprovado (design) — pronto para plano de implementação
**Escopo deste spec:** Fundação do monorepo. **Sem features.** Reescrever `apps/web` para
Vite+Shadcn, criar `apps/api` com Fastify, adicionar E2E com Playwright em pacote
próprio, instalar as libs base e deixar tudo rodando localmente.

> **Atualização (2026-05-21):** O Serverless/AWS Lambda foi **removido** durante a
> implementação, por decisão de projeto. A API roda como **servidor Fastify Node**
> (`tsx` / `src/server.ts`, `pnpm dev`). As menções a "Serverless" / `@fastify/aws-lambda` /
> `serverless-offline` neste documento referem-se ao plano original e ficam **superadas**.

---

## 1. Contexto

Monorepo Turborepo (`med-todo`, pnpm) gerado pelo `create-turbo`. Estado atual:

- `apps/web` — app Next.js 16 boilerplate (será **reescrito**).
- `apps/docs` — já removido no git (será confirmada a remoção).
- `packages/ui` (`@repo/ui`) — stub de componentes React (será **removido**; Shadcn passa a
  viver no web).
- `packages/eslint-config`, `packages/typescript-config` — configs compartilhadas (**mantidas**).

O objetivo agora é montar a base dos dois projetos (web e API) e a esteira de E2E, sem
implementar nenhuma feature. Os requisitos abaixo servem para **não fechar portas** na estrutura.

## 2. Requisitos do produto (referência — guiam a estrutura, não são implementados agora)

### Funcionais

- **V0 (MVP):** criar tarefa, marcar como done, arquivar tarefa.
- **V1 (roadmap):** lembretes, vencimento das tarefas, recorrência.
- **V2 (roadmap):** integração com LLM.

### Não-funcionais (técnicos)

| Requisito           | Onde é tratado                                                                       |
| ------------------- | ------------------------------------------------------------------------------------ |
| ~30 usuários/dia    | Premissa de baixa escala → favorece simplicidade; sem otimização prematura           |
| SSO                 | **Roadmap** — camada de auth desacoplada como ponto de extensão (plugin Fastify)     |
| Acesso Zero Trust   | **Roadmap** — princípio: validar credencial em toda request, autorização por usuário |
| Concorrência        | **Roadmap** — optimistic locking (coluna `version`/`updatedAt`, conflito → 409)      |
| Auditoria           | **Roadmap** — tabela de audit log                                                    |
| Observabilidade     | **Base:** logs estruturados (pino). **Roadmap:** OpenTelemetry                       |
| Setup + PR em 5 min | **Base:** docker-compose, bootstrap único, README, scripts Turbo                     |
| Rate limit          | **Roadmap** — `@fastify/rate-limit` no ponto de extensão de plugins                  |
| CORS                | **Roadmap/Base** — `@fastify/cors` registrável no bootstrap de plugins               |

> Conflito resolvido: a escolha "Auth simples (JWT)" e o requisito "SSO + Zero Trust" convivem
> assim — o base apenas deixa a auth como ponto de extensão plugável; a implementação concreta
> (JWT local e/ou OIDC/SSO) é decidida na fase de features.

## 3. Decisões de stack (travadas)

- **Monorepo:** Turborepo + pnpm workspaces.
- **Web:** Vite + React + TypeScript + Tailwind (v4) + **Shadcn** (componentes dentro de
  `apps/web`) + **React Router** + **TanStack Query**.
- **API:** Node + **Fastify**, deploy **serverless** via **Serverless Framework** +
  `serverless-offline`, handler Lambda via `@fastify/aws-lambda`.
- **Persistência:** **PostgreSQL** local (docker-compose) + **Drizzle ORM** + `drizzle-kit`.
- **Execução da API:** local-first (`serverless-offline`) com config **pronta para deploy AWS**.
- **E2E:** **Playwright** em **pacote separado** (`@repo/e2e`), preparado para full-stack.

## 4. Arquitetura

### 4.1 Estrutura do monorepo

```
med-todo/
├─ apps/
│  ├─ web/                 # Vite + React + TS + Tailwind + Shadcn + React Router + TanStack Query
│  └─ api/                 # Fastify + Serverless Framework + Drizzle + Postgres (layer-first / MVC)
├─ packages/
│  ├─ eslint-config/       # mantido
│  └─ typescript-config/   # mantido (+ presets vite/node conforme necessário)
├─ e2e/                    # @repo/e2e — Playwright (full-stack ready)
├─ docker-compose.yml      # Postgres local
├─ .env.example
├─ turbo.json · package.json · pnpm-workspace.yaml
```

- `apps/docs` removido; `packages/ui` (`@repo/ui`) removido.
- `pnpm-workspace.yaml` passa a incluir `e2e`.
- `turbo.json` atualizado: outputs genéricos (`dist`, `.serverless`) em vez de `.next`; nova task
  `test:e2e` (sem cache).

### 4.2 apps/web (Vite + Shadcn)

- Vite + React + TypeScript; **Tailwind v4** via plugin Vite; **Shadcn** configurado
  (`components.json`, `src/components/ui`, `src/lib/utils` com `cn`).
- **React Router** montado (provider + rota raiz placeholder).
- **TanStack Query** montado (`QueryClient` + provider), sem chamadas reais ainda.
- Layout: `src/main.tsx`, `src/App.tsx`, `src/routes/`, `src/components/`, `src/lib/`.
- Scripts: `dev` (porta 3000), `build`, `preview`, `lint`, `check-types`.
- Boilerplate Next.js e assets/SVGs do Turbo removidos.

### 4.3 apps/api (Fastify + Serverless, MVC layer-first)

Organização **por camada** (layer-first). Cada camada conhece apenas a de baixo.

```
apps/api/src/
├─ app.ts              # monta a instância Fastify (registra plugins + routes)
├─ server.ts          # listen Node local (dev rápido)
├─ lambda.ts          # handler Lambda (@fastify/aws-lambda)
├─ config/            # env (validação) e constantes
├─ plugins/           # plugins Fastify cross-cutting (db, cors, auth…) — infra
├─ routes/            # definição dos endpoints → ligam ao controller
├─ controllers/       # borda HTTP: req/res, status; chama service
├─ services/          # regra de negócio (sem HTTP, sem SQL)
├─ repositories/      # acesso a dados (queries Drizzle)
├─ schemas/           # DTOs / validação de entrada e saída
├─ models/            # Drizzle schema + tipos de domínio
└─ db/                # client Drizzle + setup de migrations
drizzle.config.ts
serverless.yml
```

- **Fluxo unidirecional:** `routes → controllers → services → repositories → db`. `schemas` valida
  nas bordas; `models` define tabelas/tipos; `plugins`/`config` são transversais.
  - service **não** importa Fastify; repository **não** conhece HTTP.
- **Prova de esteira (sem feature):** módulo `health` percorre a cadeia inteira
  `health.routes → health.controller → health.service → health.repository → ping no Postgres`,
  validando todas as camadas + a conexão Drizzle.
- Logging via pino (built-in do Fastify).
- CORS / rate-limit / auth ficam como pontos de extensão documentados em `plugins/` (não
  implementados).
- `dev` roda `serverless-offline` (paridade Lambda); `server.ts` permite iteração Node local rápida.
- Drizzle: `drizzle.config.ts`, `src/db/` (client + pasta `models/schema` pronta vazia), scripts
  `db:generate` / `db:migrate`.

### 4.4 e2e (`@repo/e2e` — Playwright)

- Pacote próprio na raiz, adicionado ao `pnpm-workspace.yaml`.
- Playwright + config com `webServer` capaz de subir os apps antes dos testes — começa apontando
  para o **web**, com estrutura pronta para orquestrar **web + api** (full-stack) no futuro.
- `tests/` com **um smoke test** (carrega a home, app monta) só para provar o pipeline.
- Scripts: `test:e2e`, `test:e2e:ui`. Task `test:e2e` no `turbo.json` (sem cache).

### 4.5 Infra & DX ("setup em 5 min" no nível estrutural)

- `docker-compose.yml` com Postgres (volume + env `POSTGRES_USER`/`PASSWORD`/`DB`).
- `.env.example` com `DATABASE_URL`.
- Bootstrap único documentado no README:
  `pnpm install` → `pnpm exec playwright install` → `docker compose up -d` → `pnpm db:migrate`
  → `pnpm dev`.

## 5. Fora de escopo (documentado como roadmap, não construído)

SSO/Zero Trust concretos, rate-limit/CORS configurados, observabilidade além do pino, auditoria,
controle de concorrência, e **todas** as features V0 (criar/done/arquivar) + V1/V2. A estrutura
apenas deixa as portas abertas.

## 6. Critérios de aceitação do base

- `pnpm install` instala todo o workspace sem erro.
- `docker compose up -d` sobe o Postgres; `pnpm db:migrate` roda contra ele.
- `pnpm dev` sobe web (Vite, :3000) e api (serverless-offline) juntos via Turbo.
- `GET /health` na API responde OK e confirma o ping no Postgres (cadeia MVC completa).
- O web renderiza a rota raiz com Shadcn + React Router + provider do TanStack Query montados.
- `pnpm test:e2e` executa o smoke test do Playwright com sucesso.
- `pnpm lint` e `pnpm check-types` passam em todo o monorepo.

## 7. Notas de implementação

- Versões/comandos exatos de init (shadcn CLI, React Router v7, Serverless Framework, Tailwind v4,
  Playwright) serão confirmados via docs oficiais na fase de plano/implementação.
