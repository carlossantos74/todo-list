# Med-Todo — Feature de Tarefas (V0) — Design

**Data:** 2026-05-21
**Status:** Aprovado (design) — pronto para plano de implementação
**Escopo deste spec:** Feature de tarefas **full-stack** da V0 — API REST + UI web para criar,
listar, concluir/reabrir, editar título e arquivar/restaurar tarefas. Depende da camada de auth.

---

## 1. Contexto & dependência

A base ([base-scaffold](./2026-05-21-med-todo-base-scaffold-design.md)) já está implementada:
`apps/web` (Vite + React + Tailwind v4 + shadcn + React Router + TanStack Query) e `apps/api`
(Fastify layer-first + Drizzle/Postgres + health chain). O spec de
[auth & usuários](./2026-05-21-med-todo-auth-users-design.md) definiu identidade, sessão por cookie
e o modelo de autorização (`requireAuth`, scoping por `user_id`), além de esboçar a tabela `tasks`.

Este spec concretiza a feature de tarefas. **Dependência:** a UI assume usuário autenticado e a API
exige `request.user` via `requireAuth` — portanto **o auth precisa estar implementado antes ou
junto** desta feature. Toda tarefa pertence a um usuário e nunca cruza usuários.

## 2. Decisões travadas (brainstorm)

| Decisão              | Escolha                                                                           |
| -------------------- | --------------------------------------------------------------------------------- |
| Escopo               | **Full-stack** (API + UI web)                                                     |
| Transições de status | **Tudo reversível**: open↔done, open↔archived, done→archived, archived→open       |
| Exclusão             | **Só arquivar** (sem hard delete) — nada some do banco, tudo restaurável          |
| Edição               | **Só o título**, editável em qualquer status; status muda por transição           |
| API de status        | **PATCH único** `/tasks/:id { title?, status? }`, transições validadas no service |
| Listagem padrão      | **Ativas** (open+done); arquivadas atrás de filtro `?status=archived`             |
| Layout (UI)          | **Seções separadas** — "A fazer" e "Concluídas" (recolhível)                      |
| Edição (UI)          | **Inline** — clica no título, vira input; Enter salva, Esc cancela                |

## 3. Modelo de dados

Reaproveita a tabela `tasks` definida no spec de auth:

| Coluna       | Tipo                            | Notas                           |
| ------------ | ------------------------------- | ------------------------------- |
| `id`         | uuid (pk)                       |                                 |
| `user_id`    | uuid (fk → users), **not null** | `on delete cascade`; scoping    |
| `title`      | text, not null                  | **1–255 chars** (validação zod) |
| `status`     | enum `open\|done\|archived`     | default `open`                  |
| `created_at` | timestamptz, default now        | ordenação da lista              |
| `updated_at` | timestamptz, default now        | atualizado em toda mudança      |

Índice: `(user_id, status)` para listagem filtrada por usuário.

## 4. API (`apps/api`)

Todas as rotas são **protegidas** (`preHandler: requireAuth`) e **scoped** por
`user_id = request.user.id`. Respostas de erro: `{ error, message }`.

| Método | Rota         | Body / Query                          | Sucesso                    | Erros                                                   |
| ------ | ------------ | ------------------------------------- | -------------------------- | ------------------------------------------------------- |
| POST   | `/tasks`     | `{ title }`                           | `201` + task (status=open) | `400` validação                                         |
| GET    | `/tasks`     | `?status=open\|done\|archived` (opc.) | `200` + lista              | `400` status inválido                                   |
| PATCH  | `/tasks/:id` | `{ title?, status? }`                 | `200` + task               | `400`; `404` não é do usuário; `422` transição inválida |

- **GET sem filtro:** retorna **não-arquivadas** (open + done). `?status=archived` traz a aba de
  arquivadas; `?status=open` / `?status=done` filtram individualmente. Ordenação por
  `created_at desc`.
- **Transições válidas** (qualquer outra → `422`):
  `open→done`, `open→archived`, `done→open`, `done→archived`, `archived→open`.
  `archived→done` exige restaurar antes (passar por `open`). Mesmo→mesmo status = no-op idempotente.
- **Sem DELETE** — arquivar é o "remover".
- Tarefa de outro usuário → `404` (não `403`), para não vazar existência.

## 5. Camadas (`apps/api/src`)

```
schemas/task.schema.ts        zod: createTaskSchema, updateTaskSchema, listTasksQuerySchema
repositories/task.repository.ts  create · findByUser(userId, status?) · findByIdForUser · update
services/task.service.ts      regras de negócio + validação de transição de status
controllers/task.controller.ts  borda HTTP (status codes, mapeamento de erro)
routes/task.routes.ts         registra rotas com requireAuth
models/tasks.ts               (já existe) Drizzle schema + tipos
```

Fluxo unidirecional: `routes → controllers → services → repositories → db`. A validação de
transição vive no **service** (sem HTTP); o repository só faz queries scoped por `user_id`.

## 6. UI (`apps/web`)

Layout **B (seções)** + **edição inline**.

- **Rota protegida** (`/`): redireciona para login se não autenticado (cookies ausentes/401).
- **Estrutura da página:**
  - Barra "Adicionar tarefa" (input + botão) → `POST /tasks`.
  - Filtro **Ativas | Arquivadas**.
  - Aba _Ativas_: seção **"A fazer"** (open) e seção **"Concluídas"** (done, recolhível).
  - Aba _Arquivadas_: lista de arquivadas com ação **Restaurar**.
- **Componentes:** `TasksPage` · `AddTaskInput` · `TaskSection` · `TaskRow`
  (checkbox conclui/reabre · título com edição inline Enter/Esc · botão arquivar/restaurar).
- **Dados (TanStack Query):** `useTasks(status)` (query) + `useCreateTask` / `useUpdateTask`
  (mutations) com **update otimista + rollback** em erro e `invalidateQueries` no sucesso.
- **Cliente HTTP:** `fetch` com `credentials: 'include'` (envia cookies de auth); base URL da API
  via env do Vite.
- **shadcn:** Button, Input, Checkbox, Collapsible.

### Mapa de ações da UI → API

| Ação na UI                 | Chamada                                  |
| -------------------------- | ---------------------------------------- |
| Adicionar tarefa           | `POST /tasks { title }`                  |
| Marcar/desmarcar checkbox  | `PATCH /tasks/:id { status: done/open }` |
| Editar título (inline)     | `PATCH /tasks/:id { title }`             |
| Arquivar                   | `PATCH /tasks/:id { status: archived }`  |
| Restaurar (aba arquivadas) | `PATCH /tasks/:id { status: open }`      |

## 7. Erros & validação

- Zod nas bordas da API (`400` com campo); status de query inválido → `400`.
- Ownership → `404`; transição de status inválida → `422`; sem sessão → `401`.
- UI: update otimista com rollback em falha + mensagem de erro; refetch ao falhar.
- Logs estruturados (pino) sem dados sensíveis.

## 8. Fora de escopo (roadmap)

Vencimento, lembretes e recorrência (V1); integração LLM (V2); optimistic locking (`version`/`409`);
paginação/infinite scroll; reordenação manual; ações em massa; hard delete; tags/prioridade.

## 9. Critérios de aceitação

- `POST /tasks` cria tarefa do usuário autenticado com status `open`.
- `GET /tasks` retorna só as tarefas **não-arquivadas** do usuário; `?status=` filtra corretamente.
- `PATCH /tasks/:id` altera título e/ou status com validação de transição; transição inválida →
  `422`; tarefa de outro usuário → `404`.
- Fluxo completo na UI: adicionar, concluir/reabrir, editar título inline, arquivar, ver arquivadas
  e restaurar — tudo via TanStack Query com cookies de auth.
- Nenhuma tarefa é visível/editável entre usuários (scoping por `user_id`).
- `pnpm lint` e `pnpm check-types` passam.

## 10. Notas de implementação

- Reutiliza `requireAuth` e o cliente Drizzle existentes. Confirmar componentes shadcn faltantes
  (`checkbox`, `collapsible`) via `shadcn add` na fase de implementação.
- Base URL da API no front via env Vite (`VITE_API_URL`); adicionar ao `.env.example` do web.
