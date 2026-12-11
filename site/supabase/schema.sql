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

-- ============================================================ Aviso de fim do descanso (Web Push)
-- O celular se inscreve (push_inscricoes). Ao começar o descanso o app marca a hora em avisos_descanso
-- (avisar_descanso); o pg_cron olha a cada 5 s e, se há aviso vencendo, chama a Edge Function avisar-descanso,
-- que manda o aviso e apaga a linha. Passo a passo para ligar: site/supabase/PUSH.md
create table if not exists public.push_inscricoes (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  inscricao jsonb not null,
  criado_em timestamptz not null default now()
);
alter table public.push_inscricoes enable row level security;
drop policy if exists "dono" on public.push_inscricoes;
create policy "dono" on public.push_inscricoes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_inscricoes to authenticated;
revoke all on public.push_inscricoes from anon;
grant select, insert, update, delete on public.push_inscricoes to service_role;
create index if not exists push_inscricoes_user on public.push_inscricoes (user_id);

create table if not exists public.avisos_descanso (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  quando timestamptz not null,
  corpo text,
  teste boolean not null default false
);
alter table public.avisos_descanso enable row level security;
drop policy if exists "dono" on public.avisos_descanso;
create policy "dono" on public.avisos_descanso for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.avisos_descanso to authenticated;
revoke all on public.avisos_descanso from anon;
grant select, insert, update, delete on public.avisos_descanso to service_role;

-- O app chama: seg = segundos até acabar o descanso (null = cancelar). A hora é a do servidor (relógio do celular não importa).
create or replace function public.avisar_descanso(seg integer, corpo text default null, teste boolean default false)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if seg is null then
    delete from public.avisos_descanso where user_id = auth.uid();
  else
    insert into public.avisos_descanso (user_id, quando, corpo, teste)
    values (auth.uid(), now() + make_interval(secs => greatest(seg, 1)), corpo, teste)
    on conflict (user_id) do update set quando = excluded.quando, corpo = excluded.corpo, teste = excluded.teste;
  end if;
end $$;
revoke all on function public.avisar_descanso(integer, text, boolean) from public, anon;
grant execute on function public.avisar_descanso(integer, text, boolean) to authenticated;

create extension if not exists pg_net;
create extension if not exists pg_cron with schema pg_catalog;

-- Roda a cada 5 s, mas só chama a função quando há aviso vencendo (sem custo no resto do tempo).
-- URL e segredo ficam no Vault (push.local.sql, gerado por gerar_push.mjs): sem eles, não faz nada.
create or replace function public.disparar_avisos()
returns void language plpgsql security definer set search_path = public as $$
declare url text; segredo text;
begin
  if not exists (select 1 from public.avisos_descanso where quando <= now() + interval '2 seconds') then return; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'bfit_push_url';
  select decrypted_secret into segredo from vault.decrypted_secrets where name = 'bfit_push_segredo';
  if url is null or segredo is null then return; end if;
  perform net.http_post(url := url, body := '{}'::jsonb, timeout_milliseconds := 8000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bfit-segredo', segredo));
end $$;
revoke all on function public.disparar_avisos() from public, anon, authenticated;
select cron.schedule('bfit-avisos-descanso', '5 seconds', 'select public.disparar_avisos()');
