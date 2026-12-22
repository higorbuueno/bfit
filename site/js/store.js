// Camada de dados: o aparelho é sempre a fonte imediata (funciona offline na academia).
// Em modo nuvem, cada gravação entra numa fila e é enviada ao Supabase quando houver conexão.
import { CONFIG } from "../config.js";
import { createClient } from "./vendor/supabase.js";

// O projeto Supabase é do bworld inteiro: cada app no seu schema. O deste é "fit" (login é o mesmo de todos).
const SCHEMA = "fit";

const TABELAS = ["planos", "sessoes", "medidas", "pedidos"];
// Tabela "pedidos" ainda não criada no Supabase (schema.sql não rodado de novo): o resto continua sincronizando.
const OPCIONAIS = ["pedidos"];
const semTabela = (e) => /PGRST205|42P01/.test((e && e.code) || "") || /schema cache|does not exist/i.test((e && e.message) || "");
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const agora = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

let sb = null;          // cliente Supabase (modo nuvem)
let user = null;        // { id, nome, email }
let db = null;          // dados do usuário em memória
let timerSync = null;
const ouvintes = new Set();

const chave = () => "tr.u." + user.id;
const vazio = () => ({ planos: {}, sessoes: {}, medidas: {}, pedidos: {}, pendentes: [], ultimoPull: null });
const persistir = () => LS.set(chave(), db);
// O nome da pessoa fica no perfil da conta (metadados do Supabase), não no treino.
// O personal do aluno fica em app_metadata, que só o painel admin altera (o aluno não consegue mudar).
const daConta = (u) => ({
  id: u.id, email: u.email,
  nome: ((u.user_metadata && u.user_metadata.nome) || "").trim(),
  personal: ((u.app_metadata && u.app_metadata.personal) || "").trim(),
  beta: (u.app_metadata && u.app_metadata.beta) || [],
  fotos: (u.app_metadata && u.app_metadata.fotos) || "",  // "f" / "m": fotos dos exercícios com mulher / homem; "" = pelo treino  // recursos em teste ligados no painel (ex.: "guia")
});
const avisar = (e) => ouvintes.forEach((f) => f(e));

export const store = {
  modo: CONFIG.SUPABASE_URL && CONFIG.SUPABASE_KEY ? "nuvem" : "local",
  recuperando: false,  // abriu pelo link de "Esqueci minha senha": falta criar a senha nova
  linkVencido: false,
  estadoSync: "ok", // ok | pendente | enviando | offline | erro
  ouvir(f) { ouvintes.add(f); return () => ouvintes.delete(f); },
  get user() { return user; },
  // ---- aviso de fim do descanso (Web Push): inscrição do celular e hora do aviso, no servidor
  async pushSalvar(insc) {
    const j = insc.toJSON();
    const { error } = await sb.from("push_inscricoes").upsert({ endpoint: j.endpoint, user_id: user.id, inscricao: j });
    if (error) throw new Error(semTabela(error) ? "o aviso ainda não foi ligado no servidor" : error.message);
    // Uma inscrição por conta: a do celular que abriu o app por último (é nele que a pessoa está treinando).
    // App instalado de novo na tela de início deixava a inscrição antiga viva e o aviso chegava em dobro.
    await sb.from("push_inscricoes").delete().eq("user_id", user.id).neq("endpoint", j.endpoint);
  },
  async pushTirar(endpoint) { if (sb) await sb.from("push_inscricoes").delete().eq("endpoint", endpoint); },
  // seg = segundos até acabar o descanso; null cancela. Devolve true se o servidor confirmou (quem chama tenta de novo).
  // fetch com keepalive: o pedido segue mesmo se a tela for bloqueada logo depois de marcar a série
  // (com supabase-js normal, o navegador congela a página e o pedido morria no meio, ainda mais com internet ruim).
  async avisarDescanso(seg, corpo = null, teste = false) {
    if (!sb) return true;
    try {
      const { data } = await sb.auth.getSession();
      const tk = data.session && data.session.access_token;
      if (!tk) return false;
      const r = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/avisar_descanso`, {
        method: "POST", keepalive: true,
        signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
        headers: { apikey: CONFIG.SUPABASE_KEY, Authorization: `Bearer ${tk}`, "Content-Type": "application/json", "Content-Profile": SCHEMA },
        body: JSON.stringify({ seg, corpo, teste }),
      });
      if (!r.ok) console.warn("aviso:", r.status, await r.text().catch(() => ""));
      return r.ok;
    } catch { return false; }
  },
  // catálogo de exercícios (o mesmo para todos): {ex_id: {nome, imagens, grupo, ...}}
  catalogo() { return LS.get("tr.catalogo", { itens: {} }).itens; },

  async init() {
    if (this.modo === "nuvem") {
      // Link do e-mail: "#access_token=...&type=recovery" (o supabase-js lê e limpa) ou "#error=...&error_code=otp_expired"
      const link = new URLSearchParams(location.hash.replace(/^#/, ""));
      const recupera = link.get("type") === "recovery" && link.has("access_token");
      if (link.has("error_code") || link.has("error")) { this.linkVencido = true; history.replaceState(null, "", location.pathname); }
      sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, { auth: { persistSession: true }, db: { schema: SCHEMA } });
      window.addEventListener("online", () => { this.sync(); atualizarConta(); });
      const { data, error } = await sb.auth.getSession();
      if (recupera) { if (data.session && !error) this.recuperando = true; else this.linkVencido = true; }
      if (data.session) { await abrir(daConta(data.session.user)); atualizarConta(); }
    } else {
      const atual = LS.get("tr.perfilAtual", null);
      const p = this.perfis().find((x) => x.id === atual);
      if (p) await abrir(p);
    }
    return user;
  },

  // ---- modo local: perfis no aparelho
  perfis() { return LS.get("tr.perfis", []); },
  async criarPerfil(nome) {
    const p = { id: uid(), nome: nome.trim() };
    LS.set("tr.perfis", [...this.perfis(), p]);
    await this.usarPerfil(p.id);
  },
  async usarPerfil(id) {
    const p = this.perfis().find((x) => x.id === id);
    LS.set("tr.perfilAtual", id);
    await abrir(p);
  },

  // ---- modo nuvem: conta
  async entrar(email, senha) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) throw traduzir(error);
    await abrir(daConta(data.user));
  },
  async criarConta(email, senha, nome) {
    const { data, error } = await sb.auth.signUp({ email, password: senha, options: { data: { nome: nome.trim() } } });
    if (error) throw traduzir(error);
    if (!data.session) return "confirme";
    await abrir(daConta(data.user));
  },
  async esqueciSenha(email) {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/" });
    if (error) throw traduzir(error);
  },
  async trocarSenha(senha) {
    const { error } = await sb.auth.updateUser({ password: senha });
    if (error) throw traduzir(error);
    this.recuperando = false;
  },
  async mudarNome(nome) {
    nome = nome.trim();
    if (this.modo === "nuvem") {
      const { error } = await sb.auth.updateUser({ data: { nome } });
      if (error) throw traduzir(error);
    } else {
      LS.set("tr.perfis", this.perfis().map((p) => (p.id === user.id ? { ...p, nome } : p)));
    }
    user = { ...user, nome };
  },
  async sair() {
    // Só este aparelho: o padrão do Supabase ("global") derruba a conta em todos os aparelhos,
    // e sair no PC deslogava o celular sozinho.
    if (sb) await sb.auth.signOut({ scope: "local" });
    LS.set("tr.perfilAtual", null);
    user = null; db = null;
  },

  // ---- registros
  todos(t) { return Object.values(db[t]).filter((r) => !r.excluido); },
  pegar(t, id) { const r = db[t][id]; return r && !r.excluido ? r : null; },
  gravar(t, id, dados) {
    db[t][id] = { id, dados, atualizado_em: agora(), excluido: false };
    marcar(t, id);
    return db[t][id];
  },
  excluir(t, id) {
    if (!db[t][id]) return;
    db[t][id] = { ...db[t][id], excluido: true, atualizado_em: agora() };
    marcar(t, id);
  },

  async sync() {
    if (this.modo !== "nuvem" || !user) return;
    if (!navigator.onLine) { this.estadoSync = db.pendentes.length ? "offline" : "ok"; avisar("sync"); return; }
    this.estadoSync = "enviando"; avisar("sync");
    try {
      // envia o que está na fila
      for (const t of TABELAS) {
        const ids = [...new Set(db.pendentes.filter((p) => p.t === t).map((p) => p.id))];
        if (!ids.length) continue;
        const linhas = ids.map((id) => ({ id, user_id: user.id, dados: db[t][id].dados, atualizado_em: db[t][id].atualizado_em, excluido: !!db[t][id].excluido }));
        const { error } = await sb.from(t).upsert(linhas, { onConflict: "user_id,id" });
        if (error && OPCIONAIS.includes(t) && semTabela(error)) continue; // fica na fila até a tabela existir
        if (error) throw error;
        db.pendentes = db.pendentes.filter((p) => !(p.t === t && ids.includes(p.id)));
      }
      // traz o que mudou em outros aparelhos
      const desde = db.ultimoPull;
      let mudou = false;
      for (const t of TABELAS) {
        let q = sb.from(t).select("id,dados,atualizado_em,excluido");
        if (desde) q = q.gt("atualizado_em", desde);
        const { data, error } = await q;
        if (error && OPCIONAIS.includes(t) && semTabela(error)) continue;
        if (error) throw error;
        for (const r of data) {
          const local = db[t][r.id];
          if (!local || local.atualizado_em < r.atualizado_em) { db[t][r.id] = r; mudou = true; }
        }
      }
      if (await puxarCatalogo()) mudou = true;
      db.ultimoPull = agora();
      persistir();
      this.estadoSync = "ok";
      avisar(mudou ? "dados" : "sync");
    } catch (e) {
      console.error(e);
      this.estadoSync = "erro"; avisar("sync");
    }
  },
};

// Catálogo de exercícios: traz só o que mudou desde a última vez. Tabela ainda não criada: segue sem catálogo.
async function puxarCatalogo() {
  const c = LS.get("tr.catalogo", { itens: {}, desde: null });
  let q = sb.from("exercicios").select("id,dados,atualizado_em,excluido");
  if (c.desde) q = q.gt("atualizado_em", c.desde);
  const { data, error } = await q;
  if (error) { if (!semTabela(error)) console.error(error); return false; }
  if (!data.length) return false;
  for (const r of data) {
    if (r.excluido) delete c.itens[r.id]; else c.itens[r.id] = r.dados;
    if (!c.desde || r.atualizado_em > c.desde) c.desde = r.atualizado_em;
  }
  LS.set("tr.catalogo", c);
  return true;
}

// A sessão guardada no aparelho pode estar velha: busca a conta no servidor para pegar o personal atual.
async function atualizarConta() {
  if (!sb || !user || !navigator.onLine) return;
  try {
    const { data } = await sb.auth.getUser();
    if (!data || !data.user || !user || data.user.id !== user.id) return;
    const novo = daConta(data.user);
    if (novo.personal !== user.personal || novo.nome !== user.nome || String(novo.beta) !== String(user.beta) || novo.fotos !== user.fotos) { user = { ...user, ...novo }; avisar("dados"); }
  } catch {}
}

async function abrir(u) {
  user = u;
  db = Object.assign(vazio(), LS.get(chave(), {}));
  if (store.modo === "nuvem") store.sync();
}

function marcar(t, id) {
  persistir();
  if (store.modo !== "nuvem") return;
  db.pendentes.push({ t, id });
  persistir();
  store.estadoSync = "pendente"; avisar("sync");
  clearTimeout(timerSync);
  timerSync = setTimeout(() => store.sync(), 1500);
}

function traduzir(e) {
  const m = (e && e.message) || String(e);
  if (/Invalid login/i.test(m)) return new Error("E-mail ou senha incorretos.");
  if (/already registered/i.test(m)) return new Error("Esse e-mail já tem conta. Use Entrar.");
  if (/different from the old/i.test(m)) return new Error("Essa já é a sua senha atual. Escolha outra.");
  if (/rate limit|for security purposes/i.test(m)) return new Error("Muitos pedidos seguidos. Espere um pouco e tente de novo.");
  if (/not authorized|error sending/i.test(m)) return new Error("O servidor não conseguiu enviar o e-mail. Fale com seu personal.");
  if (/session missing/i.test(m)) return new Error("Esse link venceu. Recarregue a página e peça outro em “Esqueci minha senha”.");
  if (/Password should be/i.test(m)) return new Error("A senha precisa ter pelo menos 6 caracteres.");
  if (/fetch|network|load failed/i.test(m)) return new Error("Sem conexão com o servidor de login. Confira a internet.");
  if (/Email not confirmed/i.test(m)) return new Error("Confirme o e-mail pelo link que chegou na sua caixa de entrada.");
  return new Error(m);
}
