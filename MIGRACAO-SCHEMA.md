# Migração: tabelas do bfit do `public` para o schema `fit`

O projeto Supabase passou a ser do **bworld inteiro**: cada app no seu schema e todos com o mesmo login (`auth`).

| Schema | App |
|---|---|
| `auth` | login de todos os apps |
| `fit` | treino (este repositório) |
| `agenda` | agenda (repositório `agenda`) |
| `public` | fica vazio |

**Muda de lugar:** 8 tabelas (planos, sessoes, medidas, pedidos, personais, exercicios, push_inscricoes, avisos_descanso) e as 2 funções do aviso de descanso.
**Fica como está:** os dados (nada é copiado: `alter table ... set schema` só muda o endereço), as contas, as fotos (Storage, bucket `exercicios`) e os segredos do Vault.

Do passo 1 ao 3, o site no ar não sincroniza: o celular guarda tudo e manda quando a versão nova chegar.
Faça num horário em que ninguém esteja treinando. Leva uns 10 minutos.

## Passo a passo

1. **Banco (SQL Editor → New query):** cole o `supabase/schema.sql` inteiro e clique em **Run**.
   Ele cria o schema `fit`, move as tabelas, recria as funções e reaponta o cron. Não precisa rodar o `push.local.sql` de novo.
   Para conferir, rode:
   ```sql
   select table_schema, table_name from information_schema.tables
   where table_schema in ('public', 'fit') order by 1, 2;   -- 8 linhas, todas "fit"
   select jobname, command from cron.job;                   -- select fit.disparar_avisos()
   ```
   > **Aconteceu na migração:** com "Automatically expose new tables" desligado, o Supabase tirou todas as permissões
   > das tabelas ao mudarem de schema (a API respondia `permission denied for table ...`). O `schema.sql` agora
   > devolve as permissões no fim; se aparecer esse erro, rode ele de novo. Não use o "Exposed tables" do painel:
   > ele libera também para o visitante sem login (`anon`), que este app bloqueia de propósito.
2. **Data API:** **Project Settings → Data API → Exposed schemas**, adicione `fit` (mantenha `public`, `agenda` e o que já estiver lá) → **Save**.
3. **Site:** commit + push deste repositório. A Cloudflare publica sozinha em ~1 minuto.
4. **Edge Function:** **Edge Functions → avisar-descanso → Code**, cole o novo `supabase/functions/avisar-descanso/index.ts` → **Deploy**. O "Verify JWT" continua desligado.
5. **Testar:**
   - abra fit.bworld.com.br (se o treino não mudar, puxe para atualizar duas vezes) e veja se o treino e o histórico carregam;
   - marque uma série e veja se o aviso de fim do descanso chega;
   - abra o painel admin e veja se os alunos, os pedidos e o catálogo aparecem.
6. **Nome do projeto:** **Project Settings → General → Project name** → `bworld`. É só o nome: o endereço e as chaves não mudam.

## Se precisar voltar

No SQL Editor:
```sql
do $$ declare t text; begin
  foreach t in array array['planos','sessoes','medidas','pedidos','personais','exercicios','push_inscricoes','avisos_descanso'] loop
    execute format('alter table fit.%I set schema public', t);
  end loop;
end $$;
```
Depois rode a versão anterior do `schema.sql` (a do commit antes desta migração), que recria as funções e o cron no `public`, e reverta o commit do site.
