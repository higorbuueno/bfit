# Aviso de fim do descanso (push no celular)

Como funciona: o aluno liga o aviso em **Ajustes > Aviso de descanso**. Quando ele marca uma série, o app
diz ao servidor a hora em que o descanso acaba. A cada 5 s o banco (pg_cron) confere se tem aviso vencendo e,
só nesse caso, chama a Edge Function `avisar-descanso`, que manda a notificação. Se o aluno tocar em Pular,
o aviso é cancelado. Com o app aberto na tela, o próprio app apita e a notificação não aparece.
Cada conta fica com uma inscrição só: a do celular que abriu o app por último (as outras são apagadas).

## Ligar (uma vez)

As chaves já foram geradas por `node supabase/gerar_push.mjs`:
- a pública está em `site/config.js`;
- a privada e o segredo estão em `supabase/push.local.txt` e `push.local.sql`, que **não vão para o git**.

1. **Banco**: no Supabase, abra o SQL Editor e rode o `supabase/schema.sql` inteiro. Pode rodar de novo
   sem problema. Se reclamar de `pg_cron` ou `pg_net`, ligue os dois em Database > Extensions e rode outra vez.
2. **Segredos do banco**: no mesmo SQL Editor, rode o `supabase/push.local.sql`.
3. **Função**: em Edge Functions > Deploy a new function > Via Editor:
   - nome: `avisar-descanso`;
   - cole o conteúdo de `supabase/functions/avisar-descanso/index.ts` e faça o deploy;
   - nas configurações da função, **desligue "Verify JWT"**. Ela se protege sozinha pelo segredo `BFIT_SEGREDO`.

   Pelo terminal, o mesmo passo é: `npx supabase functions deploy avisar-descanso --no-verify-jwt`.
4. **Secrets da função**: em Edge Functions > Secrets, adicione as 4 linhas de `push.local.txt`
   (VAPID_PUBLICA, VAPID_PRIVADA, VAPID_ASSUNTO, BFIT_SEGREDO).
5. **Site**: publique o site de novo. O `config.js` tem a chave pública nova, e o service worker passa a ser o `treino-v13`.
6. **Testar**: no celular, abra o app, vá em Ajustes > Ligar aviso, toque em "Testar", bloqueie a tela e espere uns 10 s.

## Se não chegar

- **iPhone**: o aviso só funciona com o app instalado na tela de início (iOS 16.4 ou mais novo), e o aviso
  precisa ser ligado abrindo o app por lá.
- **Logs da função** (Edge Functions > avisar-descanso > Logs):
  - `401` do banco: adicione o secret `BFIT_CHAVE` com a Secret key (`sb_secret_...`).
  - `403` do push: a chave VAPID da função não é a mesma do `config.js`.
- **Logs do cron**: no SQL Editor, rode `select * from cron.job_run_details order by start_time desc limit 5;`.
- **Trocar as chaves**: rode `node supabase/gerar_push.mjs --trocar` e refaça os passos 2, 4 e 5.
  Depois disso, cada aluno precisa ligar o aviso de novo.
