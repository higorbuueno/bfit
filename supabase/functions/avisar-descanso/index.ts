// Edge Function do Supabase: manda o aviso "acabou o descanso" para o celular (Web Push).
// Quem chama é o pg_cron (veja schema.sql) a cada 5 s, só quando há aviso vencendo; aceita só quem manda o segredo certo.
// Web Push feito com WebCrypto (RFC 8291 + VAPID RFC 8292), sem dependências: roda no Deno e no Node.
//
// Secrets da função (Supabase > Edge Functions > Secrets), gerados por supabase/gerar_push.mjs:
//   VAPID_PUBLICA, VAPID_PRIVADA, VAPID_ASSUNTO (mailto: ou https:), BFIT_SEGREDO
//   BFIT_CHAVE = a Secret key (sb_secret_...), só se SUPABASE_SERVICE_ROLE_KEY não vier pronta no projeto

const b64u = {
  dec(s: string): Uint8Array {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(s + "=".repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
  },
  enc(b: Uint8Array | ArrayBuffer): string {
    let s = "";
    for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
};
const txt = (s: string) => new TextEncoder().encode(s);
const junta = (...ps: Uint8Array[]) => {
  const r = new Uint8Array(ps.reduce((t, p) => t + p.length, 0));
  let o = 0;
  for (const p of ps) { r.set(p, o); o += p.length; }
  return r;
};

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

// Cifra a mensagem para a inscrição do celular (RFC 8291, aes128gcm). `fixo` só para o teste com o exemplo da RFC.
export async function cifrar(msg: Uint8Array, p256dh: string, auth: string, fixo?: { chaves: CryptoKeyPair; salt: Uint8Array }) {
  const ua = b64u.dec(p256dh);
  const as = fixo?.chaves ?? (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]));
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(b64u.dec(auth), ecdh, junta(txt("WebPush: info\0"), ua, asPub), 32);
  const salt = fixo?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, txt("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, txt("Content-Encoding: nonce\0"), 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifra = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, junta(msg, new Uint8Array([2]))));
  return junta(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, cifra); // rs = 4096
}

// Assinatura VAPID: prova para o serviço de push (Google, Apple, Mozilla) que o aviso vem do BFIT.
export async function vapid(endpoint: string, pub: string, priv: string, assunto: string) {
  const p = b64u.dec(pub);
  const jwk = { kty: "EC", crv: "P-256", d: priv, x: b64u.enc(p.slice(1, 33)), y: b64u.enc(p.slice(33, 65)) };
  const chave = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const cab = b64u.enc(txt(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const corpo = b64u.enc(txt(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: assunto })));
  const ass = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, chave, txt(`${cab}.${corpo}`));
  return `vapid t=${cab}.${corpo}.${b64u.enc(ass)}, k=${pub}`;
}

type Inscricao = { endpoint: string; keys: { p256dh: string; auth: string } };
export async function enviar(insc: Inscricao, dados: unknown, cfg: { pub: string; priv: string; assunto: string }) {
  const corpo = await cifrar(txt(JSON.stringify(dados)), insc.keys.p256dh, insc.keys.auth);
  const r = await fetch(insc.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapid(insc.endpoint, cfg.pub, cfg.priv, cfg.assunto),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "120", // aviso de descanso velho não serve: se o celular estiver sem sinal por 2 min, descarta
      Urgency: "high",
    },
    body: corpo,
  });
  await r.body?.cancel();
  return r.status;
}

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D) D.serve(async (req: Request) => {
  const env = (k: string) => D.env.get(k) ?? "";
  if (!env("BFIT_SEGREDO") || req.headers.get("x-bfit-segredo") !== env("BFIT_SEGREDO")) return new Response("sem acesso", { status: 401 });
  const chave = env("BFIT_CHAVE") || env("SUPABASE_SERVICE_ROLE_KEY");
  const rest = (caminho: string, init: RequestInit = {}) => fetch(`${env("SUPABASE_URL")}/rest/v1/${caminho}`, {
    ...init,
    // as tabelas do treino ficam no schema "fit" (leitura usa Accept-Profile, escrita/DELETE usa Content-Profile)
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, "Content-Type": "application/json", Prefer: "return=representation",
      [init.method && init.method !== "GET" ? "Content-Profile" : "Accept-Profile"]: "fit" },
  });
  // pega e apaga de uma vez os avisos vencendo (até 2 s antes: o cron roda a cada 5 s), para nunca mandar duas vezes
  const ate = new Date(Date.now() + 2000).toISOString();
  const r = await rest(`avisos_descanso?quando=lte.${encodeURIComponent(ate)}`, { method: "DELETE" });
  if (!r.ok) return new Response(await r.text(), { status: 500 });
  // aviso de mais de 2 min atrás (função estava fora do ar) só é apagado: "Bora!" atrasado não ajuda
  const avisos: { user_id: string; corpo: string; teste: boolean }[] = (await r.json())
    .filter((a: { quando: string }) => Date.parse(a.quando) > Date.now() - 120_000);
  if (!avisos.length) return Response.json({ enviados: 0 });
  const ids = avisos.map((a) => a.user_id).join(",");
  const inscs: { endpoint: string; user_id: string; inscricao: Inscricao }[] = await (await rest(`push_inscricoes?user_id=in.(${ids})&select=endpoint,user_id,inscricao`)).json();
  const cfg = { pub: env("VAPID_PUBLICA"), priv: env("VAPID_PRIVADA"), assunto: env("VAPID_ASSUNTO") || "mailto:avisos@bfit.app" };
  let enviados = 0;
  await Promise.all(inscs.map(async (i) => {
    const a = avisos.find((x) => x.user_id === i.user_id)!;
    try {
      const st = await enviar(i.inscricao, { titulo: "Bora! 💪", corpo: a.corpo || "Acabou o descanso: próxima série", teste: a.teste }, cfg);
      if (st === 404 || st === 410) await rest(`push_inscricoes?endpoint=eq.${encodeURIComponent(i.endpoint)}`, { method: "DELETE" }); // celular desinscreveu
      else if (st < 300) enviados++;
      else console.error("push", st, new URL(i.endpoint).host);
    } catch (e) { console.error("push", e); }
  }));
  return Response.json({ enviados });
});
