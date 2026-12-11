-- Banco do site de treino (Supabase, plano gratuito).
-- Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar de novo sem problema.
-- Cada pessoa só enxerga e altera as próprias linhas (Row Level Security).
-- pedidos = "Solicitar treino novo" do aluno; o painel admin lê e marca como atendido.

do $$
declare t text;
begin
  foreach t in array array['planos', 'sessoes', 'medidas', 'pedidos'] loop
    execute format($f$
      create table if not exists public.%I (
        user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
        id text not null,
        dados jsonb not null,
        atualizado_em timestamptz not null default now(),
        excluido boolean not null default false,
        primary key (user_id, id)
      )$f$, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono le" on public.%I', t);
    execute format('drop policy if exists "dono grava" on public.%I', t);
    execute format('drop policy if exists "dono altera" on public.%I', t);
    execute format('create policy "dono le" on public.%I for select to authenticated using (user_id = auth.uid())', t);
    execute format('create policy "dono grava" on public.%I for insert to authenticated with check (user_id = auth.uid())', t);
    execute format('create policy "dono altera" on public.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create index if not exists %I on public.%I (user_id, atualizado_em)', t || '_sync', t);
    -- Projetos novos do Supabase não liberam tabelas para a API sozinhos: libera só para quem fez login
    -- (o RLS acima continua limitando cada pessoa às próprias linhas). Visitante sem login não acessa nada.
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    -- painel admin local (Secret key = service_role): lê e grava tudo
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Cadastro de personais: só o painel admin (Secret key = service_role) lê e grava.
-- O aluno não acessa esta tabela: o app dele recebe só o nome do personal, gravado no cadastro dele (app_metadata).
create table if not exists public.personais (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text,
  telefone text,
  criado_em timestamptz not null default now(),
  excluido boolean not null default false
);
alter table public.personais enable row level security;
revoke all on public.personais from anon, authenticated;
grant select, insert, update, delete on public.personais to service_role;

-- Catálogo de exercícios: ID fixo (ex.: "cadeira-abdutora"), categorias e imagens.
-- O painel admin grava (Secret key); quem tem login só lê (o app pega as imagens daqui pelo ex_id do treino).
create table if not exists public.exercicios (
  id text primary key,
  dados jsonb not null,
  atualizado_em timestamptz not null default now(),
  excluido boolean not null default false
);
alter table public.exercicios enable row level security;
drop policy if exists "login le" on public.exercicios;
create policy "login le" on public.exercicios for select to authenticated using (true);
grant select on public.exercicios to authenticated;
revoke all on public.exercicios from anon;
grant select, insert, update, delete on public.exercicios to service_role;
create index if not exists exercicios_sync on public.exercicios (atualizado_em);

-- Fotos próprias dos exercícios (Storage): pasta pública para ler; só o painel (Secret key) envia.
insert into storage.buckets (id, name, public) values ('exercicios', 'exercicios', true) on conflict (id) do nothing;
