// Gera as chaves do aviso de descanso (Web Push), uma vez só:  node site/supabase/gerar_push.mjs
// - chave pública  -> site/config.js (VAPID_PUBLICA; é pública por definição)
// - chave privada e segredo -> site/supabase/push.local.txt e push.local.sql (NÃO vão para o git)
// Rodar de novo troca as chaves: todo mundo precisa ativar o aviso outra vez no app.
import { webcrypto as c } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const AQUI = new URL(".", import.meta.url);
if (existsSync(new URL("push.local.txt", AQUI)) && !process.argv.includes("--trocar")) {
  console.log("As chaves já existem (site/supabase/push.local.txt). Para trocar: node site/supabase/gerar_push.mjs --trocar");
  process.exit(0);
}
const enc = (b) => Buffer.from(b).toString("base64url");
const par = await c.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
const pub = enc(await c.subtle.exportKey("raw", par.publicKey));
const priv = (await c.subtle.exportKey("jwk", par.privateKey)).d;
const segredo = enc(c.getRandomValues(new Uint8Array(24)));

const cfgArq = new URL("../config.js", AQUI);
let cfg = readFileSync(cfgArq, "utf8");
const url = (cfg.match(/SUPABASE_URL:\s*"([^"]*)"/) || [])[1] || "https://SEU-PROJETO.supabase.co";
cfg = /VAPID_PUBLICA/.test(cfg)
  ? cfg.replace(/VAPID_PUBLICA:\s*"[^"]*"/, `VAPID_PUBLICA: "${pub}"`)
  : cfg.replace(/(SUPABASE_KEY:\s*"[^"]*",?)/, `$1\n  // aviso de fim do descanso (Web Push): chave pública, gerada por supabase/gerar_push.mjs\n  VAPID_PUBLICA: "${pub}",`);
writeFileSync(cfgArq, cfg);

writeFileSync(new URL("push.local.txt", AQUI), `Secrets da Edge Function avisar-descanso (Supabase > Edge Functions > Secrets):

VAPID_PUBLICA=${pub}
VAPID_PRIVADA=${priv}
VAPID_ASSUNTO=mailto:avisos@bfit.app
BFIT_SEGREDO=${segredo}

Se a função responder 401 do banco, adicione também BFIT_CHAVE = a Secret key (sb_secret_...) do admin/config.local.json.
`);
writeFileSync(new URL("push.local.sql", AQUI), `-- Rode no SQL Editor DEPOIS do schema.sql: diz ao banco onde está a função e o segredo para chamá-la.
delete from vault.secrets where name in ('bfit_push_url', 'bfit_push_segredo');
select vault.create_secret('${url}/functions/v1/avisar-descanso', 'bfit_push_url');
select vault.create_secret('${segredo}', 'bfit_push_segredo');
`);
console.log("Chaves geradas. Pública em site/config.js; o resto em site/supabase/push.local.txt e push.local.sql");
