-- Banco do site de treino (Supabase, plano gratuito).
-- Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar de novo sem problema.
-- Cada pessoa só enxerga e altera as próprias linhas (Row Level Security).
-- pedidos = "Solicitar treino novo" do aluno; o painel admin lê e marca como atendido.
--
-- O projeto Supabase é do bworld inteiro: cada app tem o seu schema (fit, agenda, ...) e todos dividem o login (auth).
-- Este app usa o schema "fit". Ele precisa estar em Project Settings → Data API → Exposed schemas.

create schema if not exists fit;
grant usage on schema fit to authenticated, service_role;
revoke all on schema fit from anon;

-- Migração (só faz algo uma vez): até dez/2026 as tabelas ficavam no schema public.
-- "set schema" muda a tabela de lugar com dados, RLS, policies, índices e permissões; nada é copiado.
do $$
declare t text;
begin
  foreach t in array array['planos', 'sessoes', 'medidas', 'pedidos', 'personais', 'exercicios',
                           'push_inscricoes', 'avisos_descanso'] loop
    if to_regclass('public.' || t) is not null and to_regclass('fit.' || t) is null then
      execute format('alter table public.%I set schema fit', t);
    end if;
  end loop;
end $$;
-- as funções antigas citavam public.* por dentro: saem, e são recriadas no fit lá embaixo
drop function if exists public.avisar_descanso(integer, text, boolean);
drop function if exists public.disparar_avisos();

do $$
declare t text;
begin
  foreach t in array array['planos', 'sessoes', 'medidas', 'pedidos'] loop
    execute format($f$
      create table if not exists fit.%I (
        user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
        id text not null,
        dados jsonb not null,
        atualizado_em timestamptz not null default now(),
        excluido boolean not null default false,
        primary key (user_id, id)
      )$f$, t);
    execute format('alter table fit.%I enable row level security', t);
    execute format('drop policy if exists "dono le" on fit.%I', t);
    execute format('drop policy if exists "dono grava" on fit.%I', t);
    execute format('drop policy if exists "dono altera" on fit.%I', t);
    execute format('create policy "dono le" on fit.%I for select to authenticated using (user_id = auth.uid())', t);
    execute format('create policy "dono grava" on fit.%I for insert to authenticated with check (user_id = auth.uid())', t);
    execute format('create policy "dono altera" on fit.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create index if not exists %I on fit.%I (user_id, atualizado_em)', t || '_sync', t);
    -- Projetos novos do Supabase não liberam tabelas para a API sozinhos: libera só para quem fez login
    -- (o RLS acima continua limitando cada pessoa às próprias linhas). Visitante sem login não acessa nada.
    execute format('grant select, insert, update on fit.%I to authenticated', t);
    execute format('revoke all on fit.%I from anon', t);
    -- painel admin local (Secret key = service_role): lê e grava tudo
    execute format('grant select, insert, update, delete on fit.%I to service_role', t);
  end loop;
end $$;

-- Cadastro de personais: só o painel admin (Secret key = service_role) lê e grava.
-- O aluno não acessa esta tabela: o app dele recebe só o nome do personal, gravado no cadastro dele (app_metadata).
create table if not exists fit.personais (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text,
  telefone text,
  criado_em timestamptz not null default now(),
  excluido boolean not null default false
);
alter table fit.personais enable row level security;
revoke all on fit.personais from anon, authenticated;
grant select, insert, update, delete on fit.personais to service_role;

-- Catálogo de exercícios: ID fixo (ex.: "cadeira-abdutora"), categorias e imagens.
-- O painel admin grava (Secret key); quem tem login só lê (o app pega as imagens daqui pelo ex_id do treino).
create table if not exists fit.exercicios (
  id text primary key,
  dados jsonb not null,
  atualizado_em timestamptz not null default now(),
  excluido boolean not null default false
);
alter table fit.exercicios enable row level security;
drop policy if exists "login le" on fit.exercicios;
create policy "login le" on fit.exercicios for select to authenticated using (true);
grant select on fit.exercicios to authenticated;
revoke all on fit.exercicios from anon;
grant select, insert, update, delete on fit.exercicios to service_role;
create index if not exists exercicios_sync on fit.exercicios (atualizado_em);

-- Fotos próprias dos exercícios (Storage): pasta pública para ler; só o painel (Secret key) envia.
insert into storage.buckets (id, name, public) values ('exercicios', 'exercicios', true) on conflict (id) do nothing;

-- ============================================================ Aviso de fim do descanso (Web Push)
-- O celular se inscreve (push_inscricoes). Ao começar o descanso o app marca a hora em avisos_descanso
-- (avisar_descanso); o pg_cron olha a cada 5 s e, se há aviso vencendo, chama a Edge Function avisar-descanso,
-- que manda o aviso e apaga a linha. Passo a passo para ligar: supabase/PUSH.md
create table if not exists fit.push_inscricoes (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  inscricao jsonb not null,
  criado_em timestamptz not null default now()
);
alter table fit.push_inscricoes enable row level security;
drop policy if exists "dono" on fit.push_inscricoes;
create policy "dono" on fit.push_inscricoes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on fit.push_inscricoes to authenticated;
revoke all on fit.push_inscricoes from anon;
grant select, insert, update, delete on fit.push_inscricoes to service_role;
create index if not exists push_inscricoes_user on fit.push_inscricoes (user_id);

create table if not exists fit.avisos_descanso (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  quando timestamptz not null,
  corpo text,
  teste boolean not null default false
);
alter table fit.avisos_descanso enable row level security;
drop policy if exists "dono" on fit.avisos_descanso;
create policy "dono" on fit.avisos_descanso for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on fit.avisos_descanso to authenticated;
revoke all on fit.avisos_descanso from anon;
grant select, insert, update, delete on fit.avisos_descanso to service_role;

-- O app chama: seg = segundos até acabar o descanso (null = cancelar). A hora é a do servidor (relógio do celular não importa).
create or replace function fit.avisar_descanso(seg integer, corpo text default null, teste boolean default false)
returns void language plpgsql security invoker set search_path = fit as $$
begin
  if seg is null then
    delete from fit.avisos_descanso where user_id = auth.uid();
  else
    insert into fit.avisos_descanso (user_id, quando, corpo, teste)
    values (auth.uid(), now() + make_interval(secs => greatest(seg, 1)), corpo, teste)
    on conflict (user_id) do update set quando = excluded.quando, corpo = excluded.corpo, teste = excluded.teste;
  end if;
end $$;
revoke all on function fit.avisar_descanso(integer, text, boolean) from public, anon;
grant execute on function fit.avisar_descanso(integer, text, boolean) to authenticated;

create extension if not exists pg_net;
create extension if not exists pg_cron with schema pg_catalog;

-- Roda a cada 5 s, mas só chama a função quando há aviso vencendo (sem custo no resto do tempo).
-- URL e segredo ficam no Vault (push.local.sql, gerado por gerar_push.mjs): sem eles, não faz nada.
create or replace function fit.disparar_avisos()
returns void language plpgsql security definer set search_path = fit as $$
declare url text; segredo text;
begin
  if not exists (select 1 from fit.avisos_descanso where quando <= now() + interval '2 seconds') then return; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'bfit_push_url';
  select decrypted_secret into segredo from vault.decrypted_secrets where name = 'bfit_push_segredo';
  if url is null or segredo is null then return; end if;
  perform net.http_post(url := url, body := '{}'::jsonb, timeout_milliseconds := 8000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bfit-segredo', segredo));
end $$;
revoke all on function fit.disparar_avisos() from public, anon, authenticated;
select cron.schedule('bfit-avisos-descanso', '5 seconds', 'select fit.disparar_avisos()');

-- ------------------------------------------------------------------ permissões da API (por último, de propósito)
-- Com "Automatically expose new tables" desligado (Data API), o Supabase tira as permissões de tabela que muda de
-- schema ou é criada. Foi o que aconteceu na migração para o fit (dez/2026). Repetidas aqui no fim, elas sempre valem.
grant usage on schema fit to authenticated, service_role;
grant select, insert, update on fit.planos, fit.sessoes, fit.medidas, fit.pedidos to authenticated;
grant select on fit.exercicios to authenticated;
grant select, insert, update, delete on fit.push_inscricoes, fit.avisos_descanso to authenticated;
grant execute on function fit.avisar_descanso(integer, text, boolean) to authenticated;
grant select, insert, update, delete on all tables in schema fit to service_role;
