import { store } from "./store.js";
import * as P from "./plano.js";
import { CONFIG } from "../config.js";

const $app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (v) => { if (v === "" || v == null) return null; const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
const fmtKg = (n) => (n == null ? "–" : String(+n.toFixed(2)).replace(".", ","));
const vibrar = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

const S = { planoRec: null, plano: null, semanaVista: null };

// ---------------------------------------------------------------- tema
const CORES = { azul: "#2563eb", ciano: "#0891b2", verde: "#16a34a", laranja: "#ea580c", vermelho: "#dc2626", rosa: "#db2777", roxo: "#7c3aed", grafite: "#475569" };
const prefs = () => JSON.parse(localStorage.getItem("tr.prefs") || "{}");
const salvarPrefs = (p) => { localStorage.setItem("tr.prefs", JSON.stringify({ ...prefs(), ...p })); aplicarTema(); };
const mqEscuro = matchMedia("(prefers-color-scheme: dark)");
function aplicarTema() {
  const p = prefs();
  const modo = p.tema || "sistema";
  const escuro = modo === "escuro" || (modo === "sistema" && mqEscuro.matches);
  const root = document.documentElement;
  root.dataset.tema = escuro ? "escuro" : "claro";
  const cor = CORES[p.cor] || CORES[(S.planoRec && S.planoRec.dados.plano.cor) || ""] || CORES.azul;
  root.style.setProperty("--ac", cor);
  document.querySelector('meta[name="theme-color"]').setAttribute("content", escuro ? "#0b1120" : "#ffffff");
}
mqEscuro.addEventListener("change", aplicarTema);

// ---------------------------------------------------------------- utilitários de UI
const ICON = {
  inicio: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  hist: '<path d="M4 19h16M7 16V9m5 7V5m5 11v-4"/>',
  medidas: '<path d="M4 7h16v10H4zM8 7v4m4-4v6m4-6v4"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  voltar: '<path d="M15 18l-6-6 6-6"/>',
  esq: '<path d="M15 18l-6-6 6-6"/>',
  dir: '<path d="M9 18l6-6-6-6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  olho: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  olhoFechado: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 20 20 4"/>',
  colar: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
};
const ic = (n, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

function toast(msg, ms = 2200) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("on"), ms);
}

function abas(ativa) {
  const it = [["#/", "inicio", "Início"], ["#/historico", "hist", "Histórico"], ["#/medidas", "medidas", "Medidas"], ["#/ajustes", "ajustes", "Ajustes"]];
  return `<nav class="abas">${it.map(([h, i, t]) => `<a href="${h}" class="${ativa === i ? "on" : ""}">${ic(i)}<span>${t}</span></a>`).join("")}</nav>`;
}

function pagina({ titulo = "", voltar = null, corpo = "", aba = null, rodape = "", extraTopo = "" }) {
  $app.innerHTML = `
    <header class="topo">
      ${voltar ? `<a class="btn-ic" href="${voltar}" aria-label="Voltar">${ic("voltar")}</a>` : `<span class="logo">BFIT</span>`}
      <h1>${titulo}</h1>
      ${extraTopo || `<span class="sync" data-sync></span>`}
    </header>
    <main class="conteudo ${aba ? "com-abas" : ""} ${rodape ? "com-rodape" : ""}">${corpo}</main>
    ${rodape ? `<div class="rodape">${rodape}</div>` : ""}
    ${aba ? abas(aba) : ""}`;
  atualizarSync();
  window.scrollTo(0, 0);
}

function atualizarSync() {
  const el = document.querySelector("[data-sync]");
  if (!el || store.modo !== "nuvem") return;
  const m = { ok: ["Salvo", "ok"], pendente: ["Salvando…", "pend"], enviando: ["Salvando…", "pend"], offline: ["Offline: salvo no celular", "off"], erro: ["Sem sincronizar", "erro"] }[store.estadoSync];
  el.className = "sync " + m[1];
  el.textContent = m[0];
}

// ---------------------------------------------------------------- dados
function carregarPlano() {
  S.planoRec = null; S.plano = null;
  if (!store.user) return;
  const ativos = store.todos("planos").filter((r) => r.dados.ativo).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em));
  if (ativos[0]) { S.planoRec = ativos[0]; S.plano = P.normalizar(ativos[0].dados.plano, store.catalogo(), store.user && store.user.fotos); }
  fecharEsquecidos();
  aplicarTema();
}
const sessoes = () => store.todos("sessoes");

// Treino com séries marcadas que ficou sem "Salvar treino" num dia que já passou: conta como feito,
// terminado na última série marcada (senão some da contagem do aluno e do painel).
function fecharEsquecidos() {
  const hj = P.dataISO(P.hoje());
  for (const s of sessoes()) {
    const d = s.dados;
    if (d.status === "concluido" || !d.data || d.data >= hj || !temSerieFeita(d)) continue;
    store.gravar("sessoes", s.id, { ...d, status: "concluido", fim: d.fim || d.ultima_atividade || d.inicio, fechado_sozinho: true });
  }
}
const sessoesDoPlano = () => sessoes().filter((s) => S.plano && s.dados.plano_id === S.plano.id);

function statusDia(semana, ds) {
  const s = store.pegar("sessoes", P.idSessao(S.plano, semana, ds));
  if (s && s.dados.status === "concluido") return "feito";
  if (s && s.dados.exercicios.some((e) => e.series.some((r) => r.feito))) return "andamento";
  if (rod()) return "futuro"; // rodízio: sem dia marcado, não existe "hoje" nem "atrasado"
  const d = P.dataDoDia(S.plano, semana, ds), h = P.hoje();
  if (+d === +h) return "hoje";
  return d < h ? "atrasado" : "futuro";
}
const ROTULO = { feito: "Feito", andamento: "Em andamento", hoje: "Hoje", atrasado: "Não feito", futuro: "" };
const rod = () => !!S.plano && S.plano.modo === "rodizio";
// No rodízio o nome do treino (Treino A) vem junto do foco; no plano semanal, o foco basta.
const rotuloDia = (dia) => (rod() ? `${dia.nome}: ${dia.foco}` : dia.foco);
const fmtDataLonga = (d) => d.toLocaleDateString("pt-BR");

// ---- cronômetro do treino
// Só começa na 1ª série marcada (abrir o treino para olhar não conta). Pausa maior que 30 min entre
// séries (saiu do app, terminou outro dia) entra como 3 min. "duracao_manual_min" (corrigido à mão) vale acima de tudo.
const PAUSA_MAX = 30 * 60000, PAUSA_CONTADA = 3 * 60000;
function duracaoMs(d) {
  if (d.duracao_manual_min != null) return d.duracao_manual_min * 60000;
  if (!d.inicio) return 0;
  let fim = d.fim ? +new Date(d.fim) : Date.now();
  if (d.ultima_atividade) { const u = +new Date(d.ultima_atividade); if (fim - u > PAUSA_MAX) fim = u + PAUSA_CONTADA; }
  return Math.max(0, fim - new Date(d.inicio) - (d.pausa_ms || 0));
}
const duracaoMin = (d) => Math.round(duracaoMs(d) / 60000);
function marcarAtividade(d) {
  if (d.status === "concluido") return; // editando um treino já salvo: o tempo não muda
  const agora = Date.now();
  if (!d.inicio) { d.inicio = new Date(agora).toISOString(); d.pausa_ms = 0; d.data = P.dataISO(P.hoje()); }
  else if (d.ultima_atividade) {
    const gap = agora - new Date(d.ultima_atividade);
    if (gap > PAUSA_MAX) d.pausa_ms = (d.pausa_ms || 0) + gap - PAUSA_CONTADA;
  }
  d.ultima_atividade = new Date(agora).toISOString();
}
const temSerieFeita = (d) => d.exercicios.some((e) => e.series.some((r) => r.feito));

function importarPlano(obj) {
  P.validar(obj);
  const id = P.normalizar(obj).id;
  const existente = store.pegar("planos", id);
  if (S.planoRec && S.planoRec.id !== id && !confirm(`Trocar o treino atual por "${obj.titulo || "novo plano"}"?\nSeus registros antigos continuam salvos no histórico.`)) return false;
  for (const r of store.todos("planos")) if (r.id !== id && r.dados.ativo) store.gravar("planos", r.id, { ...r.dados, ativo: false });
  store.gravar("planos", id, { plano: obj, ativo: true, importado_em: new Date().toISOString() });
  S.semanaVista = null;
  carregarPlano();
  toast(existente ? "Treino atualizado" : "Treino importado!");
  return true;
}

async function lerArquivo(file) {
  const txt = await file.text();
  try { return JSON.parse(txt); } catch { throw new Error("O arquivo não é um JSON válido."); }
}

// ---------------------------------------------------------------- telas: entrada
// Login e cadastro em telas separadas (fluxo padrão). O e-mail digitado passa de uma tela para a outra.
const entrada = { tela: "login", email: "", aviso: "", erro: "" };

// Campo de senha com o olhinho de mostrar/esconder
const campoSenha = (rotulo, nome, auto, dica = "") => `<label>${rotulo}<span class="campo-senha"><input name="${nome}" type="password" autocomplete="${auto}" autocapitalize="off" autocorrect="off" spellcheck="false"${dica ? ` placeholder="${dica}"` : ""}><button type="button" class="olho" aria-label="Mostrar senha">${ic("olho")}</button></span></label>`;
function ligarOlhos(f) {
  const mostrar = (b, sim) => {
    b.previousElementSibling.type = sim ? "text" : "password";
    b.innerHTML = ic(sim ? "olhoFechado" : "olho");
    b.setAttribute("aria-label", sim ? "Esconder senha" : "Mostrar senha");
  };
  const olhos = [...f.querySelectorAll(".olho")];
  olhos.forEach((b) => {
    b.addEventListener("pointerdown", (e) => e.preventDefault()); // não tira o foco do campo (o teclado do celular fecharia)
    b.addEventListener("click", () => mostrar(b, b.previousElementSibling.type === "password"));
  });
  // no envio a senha volta a ficar escondida (e o celular reconhece o campo para salvar a senha)
  f.addEventListener("submit", () => olhos.forEach((b) => mostrar(b, false)));
}

// Esqueci a senha: manda o link por e-mail. O link abre o site com a conta liberada e cai em telaNovaSenha.
function telaEsqueci() {
  $app.innerHTML = `
    <main class="entrada">
      <div class="marca">${ic("check")}<b>BFIT</b><small>Seu treino no bolso</small></div>
      <form id="f-esqueci" class="cartao" novalidate>
        <h1 class="titulo-entrada">Esqueci minha senha</h1>
        <p class="dica">Digite o e-mail da sua conta. Você vai receber um link para criar uma senha nova.</p>
        <label>E-mail<input name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" value="${esc(entrada.email)}"></label>
        <p class="erro" role="alert"></p>
        <button class="btn primario grande">Enviar link</button>
      </form>
      <p class="troca-entrada"><button type="button" class="link" id="troca">Voltar para o login</button></p>
    </main>`;
  const f = document.getElementById("f-esqueci"), err = f.querySelector(".erro"), btn = f.querySelector("button.primario");
  if (!entrada.email) f.email.focus({ preventScroll: true });
  document.getElementById("troca").addEventListener("click", () => {
    Object.assign(entrada, { tela: "login", email: f.email.value.trim(), aviso: "" });
    telaEntrada();
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    err.textContent = "";
    const email = f.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = "Digite um e-mail válido."; f.email.focus(); return; }
    btn.disabled = true; btn.textContent = "Enviando…";
    try {
      await store.esqueciSenha(email);
      Object.assign(entrada, { tela: "login", email, aviso: "Se esse e-mail tiver conta, o link chega em alguns minutos. Confira também o spam." });
      telaEntrada();
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false; btn.textContent = "Enviar link";
    }
  });
}

// Aberta pelo link do e-mail (store.recuperando).
function telaNovaSenha() {
  $app.innerHTML = `
    <main class="entrada">
      <div class="marca">${ic("check")}<b>BFIT</b><small>Seu treino no bolso</small></div>
      <form id="f-senha" class="cartao" novalidate>
        <h1 class="titulo-entrada">Crie uma senha nova</h1>
        <p class="dica">Conta: ${esc(store.user.email)}</p>
        <input name="usuario" type="email" autocomplete="username" value="${esc(store.user.email)}" hidden>
        ${campoSenha("Senha nova", "senha", "new-password", "Mínimo 6 caracteres")}
        ${campoSenha("Repita a senha", "senha2", "new-password")}
        <p class="erro" role="alert"></p>
        <button class="btn primario grande">Salvar senha</button>
      </form>
    </main>`;
  const f = document.getElementById("f-senha"), err = f.querySelector(".erro"), btn = f.querySelector("button.primario");
  ligarOlhos(f);
  f.senha.focus({ preventScroll: true });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    err.textContent = "";
    const falha = (msg, campo) => { err.textContent = msg; campo.focus(); };
    if (f.senha.value.length < 6) return falha("A senha precisa ter pelo menos 6 caracteres.", f.senha);
    if (f.senha.value !== f.senha2.value) return falha("As senhas não são iguais.", f.senha2);
    btn.disabled = true; btn.textContent = "Salvando…";
    try {
      await store.trocarSenha(f.senha.value);
      carregarPlano(); render();
      toast("Senha trocada! Use a nova para entrar no app.", 4500);
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false; btn.textContent = "Salvar senha";
    }
  });
}

function telaEntrada() {
  if (store.modo === "nuvem") {
    if (entrada.tela === "esqueci") return telaEsqueci();
    const cad = entrada.tela === "cadastro";
    $app.innerHTML = `
      <main class="entrada">
        <div class="marca">${ic("check")}<b>BFIT</b><small>Seu treino no bolso</small></div>
        <form id="f-conta" class="cartao" novalidate>
          <h1 class="titulo-entrada">${cad ? "Cadastre-se" : "Login"}</h1>
          ${entrada.aviso ? `<p class="aviso-ok">${esc(entrada.aviso)}</p>` : ""}
          ${cad ? `<label>Seu nome<input name="nome" autocomplete="given-name" autocapitalize="words" maxlength="30" value="${esc(entrada.nome || "")}"></label>` : ""}
          <label>E-mail<input name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" value="${esc(entrada.email)}"></label>
          ${cad ? campoSenha("Senha", "senha", "new-password", "Mínimo 6 caracteres") : campoSenha("Senha", "senha", "current-password")}
          ${cad ? campoSenha("Repita a senha", "senha2", "new-password") : ""}
          <p class="erro" id="erro" role="alert">${esc(entrada.erro)}</p>
          <button class="btn primario grande">${cad ? "Criar conta" : "Entrar"}</button>
          ${cad ? "" : `<button type="button" class="link esqueci" id="esqueci">Esqueci minha senha</button>`}
        </form>
        <p class="troca-entrada">${cad ? "Já tem conta?" : "Ainda não tem conta?"} <button type="button" class="link" id="troca">${cad ? "Fazer login" : "Cadastre-se"}</button></p>
      </main>`;
    const f = document.getElementById("f-conta");
    const err = document.getElementById("erro");
    entrada.erro = "";
    ligarOlhos(f);
    if (!cad) document.getElementById("esqueci").addEventListener("click", () => {
      Object.assign(entrada, { tela: "esqueci", email: f.email.value.trim(), aviso: "" });
      telaEntrada();
    });
    (cad && !f.nome.value ? f.nome : entrada.email ? f.senha : f.email).focus({ preventScroll: true });
    document.getElementById("troca").addEventListener("click", () => {
      entrada.email = f.email.value.trim(); entrada.aviso = "";
      if (f.nome) entrada.nome = f.nome.value.trim();
      entrada.tela = cad ? "login" : "cadastro";
      telaEntrada();
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      // senha preenchida pelo iPhone + Enter disparavam o envio 2-3 vezes ao mesmo tempo (logins repetidos no Supabase)
      if (f.querySelector("button.primario").disabled) return;
      err.textContent = "";
      const email = f.email.value.trim(), senha = f.senha.value;
      const falha = (msg, campo) => { err.textContent = msg; campo.focus(); };
      if (cad && !f.nome.value.trim()) return falha("Digite seu nome.", f.nome);
      if (!/^\S+@\S+\.\S+$/.test(email)) return falha("Digite um e-mail válido.", f.email);
      if (cad && senha.length < 6) return falha("A senha precisa ter pelo menos 6 caracteres.", f.senha);
      if (!senha) return falha("Digite a senha.", f.senha);
      if (cad && senha !== f.senha2.value) return falha("As senhas não são iguais.", f.senha2);
      const btn = f.querySelector("button.primario");
      btn.disabled = true; btn.textContent = cad ? "Criando conta…" : "Entrando…";
      try {
        if (cad) {
          const r = await store.criarConta(email, senha, f.nome.value);
          if (r === "confirme") {
            Object.assign(entrada, { tela: "login", email, aviso: "Conta criada! Abra o link que chegou no seu e-mail para confirmar e depois faça login." });
            return telaEntrada();
          }
        } else await store.entrar(email, senha);
        Object.assign(entrada, { tela: "login", email: "", aviso: "" });
        carregarPlano(); render();
      } catch (ex) {
        err.textContent = ex.message;
        btn.disabled = false; btn.textContent = cad ? "Criar conta" : "Entrar";
      }
    });
    return;
  }
  const perfis = store.perfis();
  $app.innerHTML = `
    <main class="entrada">
      <div class="marca">${ic("check")}<b>BFIT</b><small>Quem vai treinar?</small></div>
      <div class="perfis">${perfis.map((p) => `<button class="perfil" data-perfil="${p.id}"><span>${esc(p.nome[0] || "?").toUpperCase()}</span>${esc(p.nome)}</button>`).join("")}</div>
      <form id="f-perfil" class="cartao">
        <label>${perfis.length ? "Novo perfil" : "Seu nome"}<input name="nome" required maxlength="30" autocomplete="given-name"></label>
        <button class="btn primario grande">Começar</button>
      </form>
      <p class="dica">Modo local: os dados ficam neste celular. Com o login configurado, eles vão para a nuvem.</p>
    </main>`;
  $app.querySelectorAll("[data-perfil]").forEach((b) => b.addEventListener("click", async () => { await store.usarPerfil(b.dataset.perfil); carregarPlano(); render(); }));
  document.getElementById("f-perfil").addEventListener("submit", async (e) => { e.preventDefault(); await store.criarPerfil(e.target.nome.value); carregarPlano(); render(); });
}

// Conta sem nome (criada antes de pedirmos o nome): pergunta uma vez.
function telaNome() {
  $app.innerHTML = `
    <main class="entrada">
      <div class="marca">${ic("check")}<b>BFIT</b><small>Seu treino no bolso</small></div>
      <form id="f-nome" class="cartao">
        <h1 class="titulo-entrada">Como você se chama?</h1>
        <label>Seu nome<input name="nome" autocomplete="given-name" autocapitalize="words" maxlength="30"></label>
        <p class="erro" role="alert"></p>
        <button class="btn primario grande">Continuar</button>
      </form>
    </main>`;
  const f = document.getElementById("f-nome");
  f.nome.focus({ preventScroll: true });
  ligarNome(f, () => render());
}

function ligarNome(f, depois) {
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = f.nome.value.trim();
    const err = f.querySelector(".erro");
    if (!nome) { if (err) err.textContent = "Digite seu nome."; f.nome.focus(); return; }
    const btn = f.querySelector("button");
    btn.disabled = true;
    try { await store.mudarNome(nome); f.nome.blur(); depois(); }
    catch (ex) { if (err) err.textContent = ex.message; else alert(ex.message); }
    finally { btn.disabled = false; }
  });
}

// ---------------------------------------------------------------- pedido de treino novo
// Com login (nuvem), o aluno não lida com arquivo nenhum: pede o treino aqui, o pedido aparece no painel
// admin e o treino novo chega sozinho pela sincronização. Sem login (modo local), continua o colar/importar.
const nuvem = () => store.modo === "nuvem";
// Nome do personal do aluno (definido no painel admin). Sem nome ainda: "seu personal".
// Os textos usam o nome sem artigo ("para Higor", "Higor monta") para servir a qualquer personal.
const personal = () => (store.user && store.user.personal) || "seu personal";
const Personal = () => { const p = personal(); return p[0].toUpperCase() + p.slice(1); };
const pedidoAberto = () => store.todos("pedidos").filter((p) => p.dados.status === "aberto")
  .sort((a, b) => b.dados.criado_em.localeCompare(a.dados.criado_em))[0] || null;

function blocoPedido(destaque) {
  if (!nuvem()) return "";
  const p = pedidoAberto();
  if (p) return `<div class="cartao pedido">
      <b>Treino novo pedido ✓</b>
      <small>Enviado em ${P.fmtData(new Date(p.dados.criado_em))}. Quando ${esc(personal())} montar, ele aparece aqui sozinho.</small>
      <button class="link" data-cancelar-pedido="${esc(p.id)}">Cancelar pedido</button>
    </div>`;
  return `<a class="btn ${destaque ? "primario grande" : "fantasma"} bloco" href="#/pedido">Solicitar treino para ${esc(personal())}</a>`;
}

function ligarPedido(depois) {
  $app.querySelectorAll("[data-cancelar-pedido]").forEach((b) => b.addEventListener("click", () => {
    if (!confirm("Cancelar o pedido de treino novo?")) return;
    const r = store.pegar("pedidos", b.dataset.cancelarPedido);
    if (r) store.gravar("pedidos", r.id, { ...r.dados, status: "cancelado", cancelado_em: new Date().toISOString() });
    toast("Pedido cancelado");
    depois();
  }));
}

// Onde o aluno está no treino atual, em texto (vai junto no pedido para o painel).
function situacaoTexto() {
  const pl = S.plano;
  if (!pl) return "sem treino";
  if (rod()) { const E = P.estadoRodizio(pl, sessoes()); return `sessão ${E.feitas}${pl.rodizio.total ? ` de ${pl.rodizio.total}` : ""}`; }
  return `semana ${P.semanaDe(pl)} de ${pl.semanas}`;
}

function telaPedido() {
  if (!nuvem()) { location.hash = "#/"; return; }
  if (pedidoAberto()) {
    pagina({ titulo: "Treino novo", voltar: "#/", corpo: blocoPedido(false) });
    ligarPedido(() => { location.hash = "#/"; });
    return;
  }
  pagina({
    titulo: "Treino novo",
    voltar: "#/",
    corpo: `
      <section class="cartao">
        <h2 class="titulo-cartao">Pedir treino novo para ${esc(personal())}</h2>
        <p class="dica">${esc(Personal())} recebe o pedido junto com seus treinos e medidas. Quando o treino novo ficar pronto, ele aparece aqui no app sozinho.</p>
      </section>
      <label class="cartao">Quer mudar alguma coisa? (opcional)
        <textarea id="msg" rows="4" maxlength="600" placeholder="Ex.: quero focar mais em glúteo, agora consigo treinar 4x por semana, o joelho incomodou no búlgaro"></textarea>
      </label>`,
    rodape: `<button class="btn primario grande" data-enviar-pedido>Enviar pedido</button>`,
  });
  $app.querySelector("[data-enviar-pedido]").addEventListener("click", () => {
    const pl = S.plano;
    store.gravar("pedidos", "pedido-" + Date.now(), {
      status: "aberto", criado_em: new Date().toISOString(), mensagem: document.getElementById("msg").value.trim(),
      plano_id: pl ? pl.id : null, plano_titulo: pl ? pl.titulo : null, situacao: situacaoTexto(), personal: store.user.personal || "",
    });
    vibrar([40, 60, 40]);
    toast("Pedido enviado! 💪");
    location.hash = "#/";
  });
}

// ---------------------------------------------------------------- telas: início
function semImportar() {
  if (nuvem()) return `
    <section class="vazio">
      <h2>Seu treino ainda não chegou</h2>
      <p>${pedidoAberto() ? "Seu pedido já foi enviado. Quando o treino ficar pronto, ele aparece aqui sozinho." : `Peça seu treino: ${esc(personal())} monta e ele aparece aqui sozinho.`}</p>
      ${blocoPedido(true)}
    </section>`;
  return `
    <section class="vazio">
      <h2>Nenhum treino ainda</h2>
      <p>No WhatsApp, segure a mensagem do treino, toque em <b>Copiar</b> e depois em <b>Colar treino</b> aqui.</p>
      ${blocoColar(true)}
    </section>`;
}

// Colar o treino (o JSON vem copiado de uma mensagem do WhatsApp).
function blocoColar(grande) {
  return `
    <div class="colar">
      <button class="btn primario${grande ? " grande" : ""}" data-colar-auto>${ic("colar")} Colar treino</button>
      <textarea data-colar-texto rows="3" placeholder="Ou toque aqui, segure e escolha Colar" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
      <p class="erro" data-colar-erro role="alert"></p>
      <label class="link arquivo">Tenho o arquivo .json<input type="file" accept=".json,application/json" data-importar hidden></label>
    </div>`;
}

// Aceita o texto do jeito que sai do WhatsApp: com nome/horário antes, espaços estranhos ou aspas curvas.
function lerTextoColado(txt) {
  let s = String(txt || "").replace(/[​-‏⁠﻿]/g, "").replace(/ /g, " ").trim();
  if (!s) throw new Error("Nada para colar. Copie a mensagem do treino no WhatsApp primeiro.");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0) throw new Error("Esse texto não é um treino. Copie a mensagem que começa com { no WhatsApp.");
  if (b < a) throw new Error("O treino veio cortado. Copie a mensagem inteira de novo.");
  s = s.slice(a, b + 1);
  try { return JSON.parse(s); } catch {}
  try { return JSON.parse(s.replace(/[“”„″]/g, '"').replace(/[‘’]/g, "'")); }
  catch { throw new Error("O treino veio cortado ou alterado. Copie a mensagem inteira de novo (segure a mensagem → Copiar)."); }
}

function ligarImportar(root = $app) {
  root.querySelectorAll(".colar").forEach((box) => {
    const ta = box.querySelector("[data-colar-texto]");
    const err = box.querySelector("[data-colar-erro]");
    const usar = (txt) => {
      err.textContent = "";
      try { if (importarPlano(lerTextoColado(txt))) { location.hash = "#/"; render(); } }
      catch (e) { err.textContent = e.message; }
    };
    box.querySelector("[data-colar-auto]").addEventListener("click", async () => {
      let txt = "";
      try { txt = navigator.clipboard && navigator.clipboard.readText ? await navigator.clipboard.readText() : ""; } catch {}
      if (txt.trim()) return usar(txt);
      err.textContent = "";
      ta.focus();
      toast("Segure na caixa e escolha Colar");
    });
    // colou na caixa: importa na hora (ou mostra o que deu errado)
    ta.addEventListener("input", (e) => {
      if (/^insertFrom(Paste|Drop)|insertReplacementText/.test(e.inputType || "") || ta.value.trim().endsWith("}")) usar(ta.value);
    });
  });
  root.querySelectorAll("[data-importar]").forEach((inp) => inp.addEventListener("change", async () => {
    const f = inp.files[0]; inp.value = "";
    if (!f) return;
    try { if (importarPlano(await lerArquivo(f))) { location.hash = "#/"; render(); } } catch (e) { alert(e.message); }
  }));
  root.querySelectorAll("[data-exemplo]").forEach((b) => b.addEventListener("click", async () => {
    try { const r = await fetch(`exemplos/${b.dataset.exemplo}.app.json`); if (importarPlano(await r.json())) render(); } catch (e) { alert("Não consegui carregar o exemplo: " + e.message); }
  }));
}

function telaInicio() {
  if (!S.plano) { pagina({ titulo: "Início", corpo: semImportar(), aba: "inicio" }); ligarImportar(); ligarPedido(telaInicio); return; }
  if (rod()) return telaInicioRodizio();
  const pl = S.plano;
  const atual = P.semanaDe(pl);
  const sem = S.semanaVista ?? Math.min(Math.max(atual, 1), pl.semanas);
  const per = P.linhaPeriodizacao(pl, sem);
  const pega = (re) => (per || []).find((c) => re.test(c.coluna))?.valor || "";
  const foco = pega(/foco/i), rir = pega(/rir/i), oque = pega(/fazer|muda|o que/i);
  const ini = P.dataDoDia(pl, sem, 1), fim = P.dataDoDia(pl, sem, 7);
  const hj = P.hoje(), dsHoje = P.diaSemanaISO(hj);

  let aviso = "";
  if (atual < 1) aviso = `<div class="aviso">O plano começa em <b>${P.fmtData(pl.inicio)}</b> (faltam ${Math.round((pl.inicio - hj) / 86400000)} dias). Dá para olhar tudo antes.</div>`;
  if (atual > pl.semanas) aviso = `<div class="aviso forte">Plano concluído! ${nuvem() ? "Peça o próximo treino aqui embaixo." : `Exporte seus registros em <a href="#/ajustes">Ajustes</a> e mande para ${esc(personal())} montar o próximo.`}</div>`;
  // última semana ou plano acabado: oferece o pedido de treino novo (ou mostra o pedido já feito)
  const pedido = atual >= pl.semanas || pedidoAberto() ? blocoPedido(atual > pl.semanas) : "";

  let heroi = "";
  if (sem === atual) {
    const diaHoje = pl.dias.find((d) => d.dia_semana === dsHoje);
    if (diaHoje) {
      const st = statusDia(sem, dsHoje);
      const txt = st === "feito" ? "Treino de hoje feito ✓" : st === "andamento" ? "Continuar treino" : "Começar treino de hoje";
      heroi = `<a class="heroi ${st}" href="#/${st === "feito" ? "dia" : "treino"}/${sem}/${dsHoje}">
        <small>Hoje · ${P.DIAS_LONGO[dsHoje]}</small><b>${esc(diaHoje.foco)}</b>
        <span class="btn ${st === "feito" ? "fantasma" : "primario"} grande">${txt}</span></a>`;
    } else {
      const prox = pl.dias.find((d) => d.dia_semana > dsHoje && statusDia(sem, d.dia_semana) !== "feito");
      heroi = `<div class="heroi folga"><small>Hoje · ${P.DIAS_LONGO[dsHoje]}</small><b>Dia de descanso</b>
        <span>${prox ? `Próximo: ${P.DIAS_LONGO[prox.dia_semana]} · ${esc(prox.foco)}` : "Semana encerrada. Descanse bem!"}</span></div>`;
    }
  }

  const dias = pl.dias.map((d) => {
    const st = statusDia(sem, d.dia_semana);
    const data = P.dataDoDia(pl, sem, d.dia_semana);
    return `<a class="dia ${st}" href="#/dia/${sem}/${d.dia_semana}">
      <div class="dia-data"><b>${P.DIAS_CURTO[d.dia_semana]}</b><small>${P.fmtData(data)}</small></div>
      <div class="dia-info"><b>${esc(d.foco)}</b><small>${d.itens.length} exercícios</small></div>
      ${ROTULO[st] ? `<span class="chip ${st}">${st === "feito" ? ic("check") : ""}${ROTULO[st]}</span>` : ic("dir", "seta")}
    </a>`;
  }).join("");

  pagina({
    titulo: esc(store.user.nome ? `Olá, ${store.user.nome.split(/\s+/)[0]}` : "Início"),
    aba: "inicio",
    corpo: `
      ${aviso}
      ${pedido}
      <section class="semana">
        <button class="btn-ic" data-sem="${sem - 1}" ${sem <= 1 ? "disabled" : ""} aria-label="Semana anterior">${ic("esq")}</button>
        <div class="semana-txt">
          <small>${P.fmtData(ini)} a ${P.fmtData(fim)}</small>
          <b>Semana ${sem} <span>de ${pl.semanas}</span></b>
          ${foco ? `<span class="chip foco">${esc(foco)}</span>` : ""}
        </div>
        <button class="btn-ic" data-sem="${sem + 1}" ${sem >= pl.semanas ? "disabled" : ""} aria-label="Próxima semana">${ic("dir")}</button>
      </section>
      ${sem !== atual && atual >= 1 && atual <= pl.semanas ? `<button class="btn fantasma pequeno centro" data-sem="${atual}">Voltar para a semana atual</button>` : ""}
      ${heroi}
      ${per ? `<details class="cartao per"><summary><span>Meta da semana</span>${rir ? `<b>RIR final ${esc(rir)}</b>` : ""}</summary>
        ${oque ? `<p>${esc(oque)}</p>` : ""}<p class="dica">RIR = repetições que ainda sobrariam na série.</p></details>` : ""}
      <h2 class="secao">Treinos da semana</h2>
      <div class="dias">${dias}</div>`,
  });
  $app.querySelectorAll("[data-sem]").forEach((b) => b.addEventListener("click", () => { S.semanaVista = +b.dataset.sem; telaInicio(); }));
  ligarPedido(telaInicio);
}

// Rodízio: sem semanas. Mostra o próximo treino da fila, o contador de sessões e todos os treinos para escolher.
function telaInicioRodizio() {
  const pl = S.plano, r = pl.rodizio, E = P.estadoRodizio(pl, sessoes()), hj = P.hoje();
  const prox = pl.dias.find((d) => d.dia_semana === E.ds) || pl.dias[0];
  const ordem = pl.dias.map((d) => d.letra).join(" → ");

  let aviso = "";
  const acabouSessoes = r.total && E.feitas >= r.total, venceu = r.validade && hj > r.validade;
  if (pl.inicio > hj) aviso = `<div class="aviso">O treino começa em <b>${P.fmtData(pl.inicio)}</b>. Dá para olhar tudo antes.</div>`;
  else if (acabouSessoes || venceu) aviso = `<div class="aviso forte">${acabouSessoes ? `Você fez as ${r.total} sessões do treino!` : `O treino venceu em ${fmtDataLonga(r.validade)}.`} ${nuvem() ? "Peça o próximo treino aqui embaixo." : `Exporte seus registros em <a href="#/ajustes">Ajustes</a> e mande para ${esc(personal())} montar o próximo.`}</div>`;
  else if (r.validade && (r.validade - hj) / 86400000 <= 7) aviso = `<div class="aviso">O treino vale até <b>${fmtDataLonga(r.validade)}</b>. Já peça o próximo.</div>`;
  // perto do fim (validade em 7 dias ou 3 sessões) ou acabou: oferece o pedido de treino novo
  const perto = acabouSessoes || venceu || (r.validade && (r.validade - hj) / 86400000 <= 7) || (r.total && r.total - E.feitas <= 3);
  const pedido = perto || pedidoAberto() ? blocoPedido(acabouSessoes || venceu) : "";

  let heroi;
  const cont = `Sessão ${E.numero}${r.total ? ` de ${r.total}` : ""}`;
  if (E.atual) {
    heroi = `<a class="heroi andamento" href="#/treino/${E.numero}/${E.ds}">
      <small>${cont} · em andamento</small><b>${esc(rotuloDia(prox))}</b>
      <span class="btn primario grande">Continuar treino</span></a>`;
  } else if (E.hoje.length) {
    const h = E.hoje[E.hoje.length - 1].dados;
    heroi = `<a class="heroi folga" href="#/dia/${h.sessao}/${h.dia_semana}">
      <small>Hoje · sessão ${h.sessao}</small><b>Treino de hoje feito ✓</b>
      <span>Próximo: ${esc(rotuloDia(prox))}</span></a>`;
  } else {
    heroi = `<a class="heroi" href="#/treino/${E.numero}/${E.ds}">
      <small>${cont} · próximo do rodízio</small><b>${esc(rotuloDia(prox))}</b>
      <span class="btn primario grande">Começar treino</span></a>`;
  }

  const lista = pl.dias.map((d) => {
    const ult = E.ultimaPorTreino[d.dia_semana];
    const eProx = d.dia_semana === E.ds;
    return `<a class="dia ${eProx ? "hoje" : ""}" href="#/dia/${E.numero}/${d.dia_semana}">
      <div class="dia-data"><b>${esc(d.letra)}</b><small>${ult ? P.fmtData(P.deISO(ult)) : "–"}</small></div>
      <div class="dia-info"><b>${esc(d.foco || d.nome)}</b><small>${d.itens.length} exercícios${ult ? ` · último em ${P.fmtData(P.deISO(ult))}` : ""}</small></div>
      ${eProx ? `<span class="chip ${E.atual ? "andamento" : "hoje"}">${E.atual ? "Em andamento" : "Próximo"}</span>` : ic("dir", "seta")}
    </a>`;
  }).join("");

  const pct = r.total ? Math.min(100, (E.feitas / r.total) * 100) : 0;
  pagina({
    titulo: esc(store.user.nome ? `Olá, ${store.user.nome.split(/\s+/)[0]}` : "Início"),
    aba: "inicio",
    corpo: `
      ${aviso}
      ${pedido}
      <section class="cartao rod">
        <div class="rod-topo"><b>${E.feitas}</b><span>${r.total ? `de ${r.total} sessões feitas` : "sessões feitas"}</span></div>
        ${r.total ? `<div class="barra-rod"><i style="width:${pct}%"></i></div>` : ""}
        <small>Rodízio ${esc(ordem)}${r.validade ? ` · válido até ${fmtDataLonga(r.validade)}` : ""}</small>
      </section>
      ${heroi}
      <h2 class="secao">Treinos do rodízio</h2>
      <div class="dias">${lista}</div>
      <p class="dica">Sem dia fixo: treinou, faz o próximo da fila. Para trocar, toque em outro treino.</p>`,
  });
  ligarPedido(telaInicio);
}

// ---------------------------------------------------------------- tela: dia
function telaDia(sem, ds) {
  const pl = S.plano;
  const dia = pl && pl.dias.find((d) => d.dia_semana === ds);
  if (!dia) { location.hash = "#/"; return; }
  const st = statusDia(sem, ds);
  const id = P.idSessao(pl, sem, ds);
  const ses = store.pegar("sessoes", id);
  const todas = sessoes();
  const lista = dia.itens.map((ex, i) => {
    const u = P.ultimaVez(todas, ex.nome, id, ex.ex_id);
    const feitoAqui = ses && ses.dados.exercicios[i] ? ses.dados.exercicios[i].series.filter((s) => s.feito) : [];
    const kgs = (feitoAqui.length ? feitoAqui : u ? u.series : []).map((s) => s.kg).filter((k) => k != null);
    return `<a class="ex-linha" href="#/treino/${sem}/${ds}/${i}">
      ${ex.imagens[0] ? `<img src="${esc(ex.imagens[0])}" alt="" loading="lazy">` : `<span class="sem-foto">${ic("check")}</span>`}
      <div><b>${esc(ex.nome)}</b>
        <small>${ex.series.length} × ${esc(ex.series.map((s) => s.alvo).filter((v, j, a) => a.indexOf(v) === j).join(" / "))}${ex.descansoSeg ? ` · ⏱ ${esc(ex.descanso)}` : ""}</small>
        ${kgs.length ? `<small class="ultima">${feitoAqui.length ? "Hoje" : "Última"}: ${kgs.map(fmtKg).join(" · ")} kg</small>` : ""}
      </div>
      ${ex.circuito ? `<span class="chip">circuito</span>` : ex.biset ? `<span class="chip">bi-set</span>` : ""}
    </a>`;
  }).join("");
  const dur = ses && ses.dados.fim ? duracaoMin(ses.dados) : null;
  const quando = rod() ? (ses && ses.dados.data ? P.fmtData(P.deISO(ses.dados.data)) : "Sessão " + sem) : P.fmtData(P.dataDoDia(pl, sem, ds));
  pagina({
    titulo: rod() ? `${esc(dia.nome)} · Sessão ${sem}` : `${P.DIAS_LONGO[ds]} · Sem. ${sem}`,
    voltar: "#/",
    corpo: `
      <section class="dia-topo">
        <small>${quando}${ROTULO[st] ? ` · <span class="chip ${st}">${ROTULO[st]}</span>` : ""}</small>
        <h2>${esc(dia.foco)}</h2>
        ${dur ? `<p class="dica">Feito em ${P.fmtData(P.deISO(ses.dados.data))} · ${dur} min${ses.dados.nota ? ` · “${esc(ses.dados.nota)}”` : ""}</p>` : ""}
      </section>
      <div class="ex-lista">${lista}</div>`,
    rodape: `<a class="btn primario grande" href="#/treino/${sem}/${ds}">${st === "feito" ? "Ver e editar registros" : st === "andamento" ? "Continuar treino" : "Começar treino"}</a>`,
  });
}

// ---------------------------------------------------------------- tela: treino (modo academia)
let salvarT = null, sessaoAtual = null, wake = null, relogio = null;

function paginasDoDia(dia) {
  // agrupa bi-sets (pares) e circuitos numa mesma tela
  const pags = [];
  for (let i = 0; i < dia.itens.length; i++) {
    const ex = dia.itens[i];
    if (ex.circuito) {
      const g = [i];
      while (dia.itens[i + 1] && dia.itens[i + 1].circuito === ex.circuito) g.push(++i);
      pags.push(g);
    } else if (ex.biset && dia.itens[i + 1] && dia.itens[i + 1].biset && !dia.itens[i + 1].circuito) {
      pags.push([i, ++i]);
    } else pags.push([i]);
  }
  return pags;
}

function novaSessao(pl, dia, sem) {
  // rodízio: "sem" é o número da sessão; a semana do calendário fica só como referência
  const extra = rod() ? { semana: Math.max(1, P.semanaDe(pl)), sessao: sem, letra: dia.letra } : { semana: sem };
  return {
    plano_id: pl.id, plano_titulo: pl.titulo, ...extra, dia_semana: dia.dia_semana, dia_nome: dia.nome, foco: rotuloDia(dia),
    data: P.dataISO(P.hoje()), inicio: null, fim: null, status: "andamento", nota: "", pagina: 0,
    exercicios: dia.itens.map((ex) => ({ nome: ex.nome, ...(ex.ex_id ? { ex_id: ex.ex_id } : {}), ...(ex.tempo ? { unidade: "s" } : {}), series: ex.series.map((s) => ({ alvo: s.alvo, kg: null, reps: null, rir: null, feito: false })) })),
  };
}

function salvarSessao(imediato = false) {
  if (!sessaoAtual) return;
  clearTimeout(salvarT);
  const f = () => store.gravar("sessoes", sessaoAtual.id, sessaoAtual.dados);
  if (imediato) f(); else salvarT = setTimeout(f, 350);
}

async function manterTelaLigada(ligar) {
  try {
    if (ligar && "wakeLock" in navigator && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => (wake = null)); }
    if (!ligar && wake) { await wake.release(); wake = null; }
  } catch {}
}

function telaTreino(sem, ds, irPara) {
  const pl = S.plano;
  const dia = pl && pl.dias.find((d) => d.dia_semana === ds);
  if (!dia) { location.hash = "#/"; return; }
  const id = P.idSessao(pl, sem, ds);
  let rec = store.pegar("sessoes", id);
  if (!rec) {
    // Já salvou um treino hoje? Evita marcar o mesmo treino de novo em outro dia da semana.
    const hj = P.dataISO(P.hoje());
    const outro = sessoes().find((s) => s.id !== id && s.dados.data === hj && s.dados.status === "concluido");
    if (outro && !confirm(`Você já salvou um treino hoje (${outro.dados.foco}).\nComeçar outro treino (${rotuloDia(dia)})?`)) {
      location.hash = `#/dia/${sem}/${ds}`;
      return;
    }
    rec = store.gravar("sessoes", id, novaSessao(pl, dia, sem));
  }
  sessaoAtual = { id, dados: structuredClone(rec.dados) };
  // Aberto antes só para olhar (nenhuma série feita): o relógio e a data começam de novo na 1ª série.
  const sd = sessaoAtual.dados;
  if (sd.status !== "concluido" && !temSerieFeita(sd) && (sd.inicio || sd.data !== P.dataISO(P.hoje()))) {
    Object.assign(sd, { inicio: null, pausa_ms: 0, ultima_atividade: null, data: P.dataISO(P.hoje()) });
    salvarSessao(true);
  }
  const pags = paginasDoDia(dia);
  if (Number.isInteger(irPara)) sessaoAtual.dados.pagina = Math.max(0, pags.findIndex((g) => g.includes(irPara)));
  manterTelaLigada(true);
  desenharTreino(sem, ds, dia, pags);
}

// Nota da série que vale só em certas semanas ("última série: valor do pico (semana 5); nas demais semanas siga a
// tabela de RIR por semana"): cada trecho que cita semanas aparece só nelas, e aí em destaque (não dá para acostumar
// e passar batido). "Nas demais semanas" vale fora das semanas citadas; "a tabela de RIR" vira o RIR desta semana.
const RE_SEMANAS = /(?<!\bd[ao]s?\s)\bsem(?:anas?|\.)\s*(\d+(?:\s*(?:,|e|a)\s*\d+)*)/gi;
function semanasCitadas(txt) {
  const r = new Set();
  for (const [, lista] of txt.matchAll(RE_SEMANAS)) {
    const ns = lista.split(/\s*(?:,|e)\s*/).flatMap((p) => {
      const [a, b] = p.split(/\s*a\s*/).map(Number);
      return b ? Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => a + k) : [a];
    });
    ns.forEach((n) => r.add(n));
  }
  return r;
}
function notaDaSemana(txt, semana, rir) {
  if (!txt || !semana) return { txt: txt || "", destaque: false };
  const trechos = txt.split(/(?<=[;.])(?<!\bsem\.)\s+/);  // "a; b. c" -> ["a;", "b.", "c"]
  const citadas = new Set(trechos.flatMap((t) => (/\b(demais|outras) semanas\b/i.test(t) ? [] : [...semanasCitadas(t)])));
  if (!citadas.size) return { txt, destaque: false };
  const DEMAIS = /\b(?:nas\s+)?(?:demais|outras)\s+semanas,?\s*/i, ROTULO = /^([^:]{1,40}):\s+/;
  let destaque = false, rotulo = "";
  const fica = [];
  for (let t of trechos) {
    if (DEMAIS.test(t)) {
      if (citadas.has(semana)) continue;
      t = t.replace(DEMAIS, "");
      if (rir && /tabela/i.test(t) && /\bRIR\b/i.test(t)) t = `RIR ${rir} (meta da semana ${semana})` + (/[;.]$/.test(t) ? t.slice(-1) : "");
    } else {
      const s = semanasCitadas(t);
      if (s.size && !s.has(semana)) {
        // trecho de outra semana: sai, mas o rótulo dele ("última série:", "carga de trabalho, RIR 3:") fica
        const m = t.match(ROTULO);
        if (m && !semanasCitadas(m[1]).size) rotulo = m[1];
        continue;
      }
      if (s.size) {
        destaque = true;
        if (rir && /pico/i.test(t) && !/\bRIR\s*\d/i.test(t)) t = t.replace(/[;.]?$/, (p) => `: RIR ${rir}${p}`);
      }
    }
    if (rotulo && !ROTULO.test(t)) t = `${rotulo}: ${t}`;
    rotulo = "";
    fica.push(t);
  }
  if (rotulo) fica.push(rotulo);
  const out = fica.join(" ").replace(/[;,]\s*$/, "").trim();
  return { txt: out ? out[0].toUpperCase() + out.slice(1) : "", destaque };
}

function desenharTreino(sem, ds, dia, pags) {
  const d = sessaoAtual.dados;
  // semana do plano (no rodízio, a do calendário) e o RIR dela na tabela de periodização, para as notas por semana
  const semPlano = rod() ? Math.max(1, P.semanaDe(S.plano)) : sem;
  const rirSemana = ((P.linhaPeriodizacao(S.plano, semPlano) || []).find((c) => /rir/i.test(c.coluna)) || {}).valor || "";
  const pg = Math.min(d.pagina || 0, pags.length - 1);
  const grupo = pags[pg];
  const todas = sessoes();
  const totalSeries = d.exercicios.reduce((n, e) => n + e.series.length, 0);
  const feitas = d.exercicios.reduce((n, e) => n + e.series.filter((s) => s.feito).length, 0);
  const ultimaPag = pg === pags.length - 1;

  const blocos = grupo.map((i, gi) => {
    const ex = dia.itens[i], reg = d.exercicios[i];
    const u = P.ultimaVez(todas, ex.nome, sessaoAtual.id, ex.ex_id);
    const rotGrupo = ex.circuito ? `Circuito · ${ex.circuitoPos}` : grupo.length > 1 ? `Bi-set · ${gi + 1}/2` : "";
    // meta comprida igual em todas as séries ("6–8 por lado, pausa de 5–8 s"): uma linha só, acima das séries
    const notasMeta = [...new Set(ex.series.map((s) => s.meta.nota))];
    const metaUnica = notasMeta.length === 1 && notasMeta[0] ? notasMeta[0] : "";
    const linhas = ex.series.map((s, j) => {
      const r = reg.series[j], m = s.meta;
      // sugestão: mesma série da última vez; sem histórico, a carga da série anterior de hoje
      const ant = j > 0 ? reg.series[j - 1] : null;
      const sugKg = u ? (u.series[j] || u.series[u.series.length - 1] || {}).kg : ant && ant.kg != null ? ant.kg : null;
      const sugReps = u ? (u.series[j] || {}).reps : null;
      const sugMeta = ex.tempo ? m.seg[m.seg.length - 1] : /^\d+$/.test(m.num) ? m.num : null;
      const ns = notaDaSemana(s.nota, semPlano, rirSemana);
      const notaSerie = [!metaUnica && m.nota ? "Meta: " + m.nota : "", ns.destaque ? "" : ns.txt].filter(Boolean).join(" · ");
      return `<div class="serie ${r.feito ? "feita" : ""} ${ex.tempo ? "tempo" : ""}" data-i="${i}" data-j="${j}">
        <span class="num">${j + 1}</span>
        <div class="alvo"><b class="${m.num.length > 5 ? "longo" : ""}">${esc(m.num)}</b><small>${esc(m.rot)}</small></div>
        <label class="campo"><input inputmode="decimal" enterkeyhint="next" data-k="kg" value="${r.kg ?? ""}" placeholder="${sugKg != null ? fmtKg(sugKg) : "–"}" aria-label="Carga em kg, série ${j + 1}"><small>kg</small></label>
        <label class="campo"><input inputmode="numeric" enterkeyhint="next" data-k="reps" value="${r.reps ?? ""}" placeholder="${sugReps ?? sugMeta ?? "–"}" aria-label="${ex.tempo ? "Segundos" : "Repetições"}, série ${j + 1}"><small>${ex.tempo ? "seg" : "reps"}</small></label>
        ${ex.tempo  // por tempo: sem RIR; no lugar dele, o cronômetro da série
          ? `<button class="cron-serie" data-cronserie aria-label="Cronômetro da série ${j + 1}">${ic("play")}</button>`
          : `<label class="campo rir"><input inputmode="numeric" enterkeyhint="done" data-k="rir" value="${r.rir ?? ""}" placeholder="–" aria-label="RIR, série ${j + 1}"><small>RIR</small></label>`}
        <button class="ok" data-ok aria-label="Marcar série ${j + 1} como feita">${ic("check")}</button>
        ${notaSerie ? `<p class="nota">${esc(notaSerie)}</p>` : ""}
        ${ns.destaque ? `<p class="nota destaque"><b>⚠ Só na semana ${semPlano}</b>${esc(ns.txt)}</p>` : ""}
      </div>`;
    }).join("");
    const guia = guiaDisponivel() && !ex.tempo && !ex.circuito ? cadenciaDe(ex) : null;
    const guiaOn = guia && prefs().guia;
    return `<article class="ex">
      ${rotGrupo ? `<span class="chip grupo">${rotGrupo}</span>` : ""}
      ${ex.imagens.length ? `<div class="fotos" data-fotos>${ex.imagens.map((src) => `<img src="${esc(src)}" alt="${esc(ex.nome)}" loading="lazy" onerror="this.remove()">`).join("")}</div>` : ""}
      <h2>${esc(ex.nome)}</h2>
      <p class="meta">${[ex.musculo, ex.descansoSeg ? `⏱ ${ex.descanso}` : ex.circuito ? "⏱ sem descanso, vá para o próximo" : ""].filter(Boolean).map(esc).join(" · ")}
        ${guia ? `<button class="chip-guia ${guiaOn ? "on" : ""}" data-guia-toggle aria-pressed="${!!guiaOn}" title="Modo guia: ritmo ${esc(guia.map((f) => `${f.nome.toLowerCase()} ${f.seg}s`).join(", "))}">Guia ${guia.map((f) => f.seg).join("-")}</button>` : ""}</p>
      ${guiaOn ? `<div class="guia" data-guia="${i}">
        <div class="guia-circ"><i></i><div class="guia-txt"><span class="guia-seta"></span><b>${esc(guia[0].nome)}</b><small>${guia.map((f) => f.seg).join(" · ")} s</small></div></div>
        <button class="btn primario" data-guia-play>${ic("play")} Iniciar</button>
      </div>` : ""}
      ${ex.explicacao ? `<details class="como"><summary>Como fazer</summary><p>${esc(ex.explicacao)}</p></details>` : ""}
      ${metaUnica ? `<p class="meta-serie">Meta: ${esc(metaUnica)}</p>` : ""}
      ${u ? `<p class="ultima">Última vez (${u.sessao ? P.fmtData(P.deISO(u.data)) : "sem. " + u.semana}): ${u.series.map((s) => `${fmtKg(s.kg)}${s.reps != null ? "×" + s.reps : ""}`).join(" · ")}</p>` : ""}
      <div class="series">${linhas}</div>
    </article>`;
  }).join("");

  $app.innerHTML = `
    <header class="topo treino">
      <a class="btn-ic" href="#/dia/${sem}/${ds}" aria-label="Sair do treino">${ic("x")}</a>
      <h1><small>${esc(rotuloDia(dia))}</small>Exercício ${pg + 1} de ${pags.length}</h1>
      <button class="cron" data-cron aria-label="Tempo de treino (toque para zerar)"></button>
    </header>
    <div class="progresso"><i style="width:${(feitas / totalSeries) * 100}%"></i></div>
    <main class="conteudo com-rodape">${blocos}</main>
    <div class="rodape duplo">
      <button class="btn fantasma" data-pag="${pg - 1}" ${pg === 0 ? "disabled" : ""}>${ic("esq")} Anterior</button>
      ${ultimaPag ? `<a class="btn primario" href="#/fim/${sem}/${ds}">Finalizar treino</a>` : `<button class="btn primario" data-pag="${pg + 1}">Próximo ${ic("dir")}</button>`}
    </div>`;
  window.scrollTo(0, 0);
  tickCron();

  $app.querySelectorAll("[data-pag]").forEach((b) => b.addEventListener("click", () => {
    salvarSessao(true);
    d.pagina = +b.dataset.pag;
    desenharTreino(sem, ds, dia, pags);
  }));
  $app.querySelector("[data-cron]").addEventListener("click", () => {
    if (!d.inicio) return toast("O tempo começa a contar na 1ª série feita");
    if (d.fim) return toast("Treino já salvo: corrija os minutos na tela de Finalizar", 3000);
    if (!confirm("Zerar o tempo do treino? Ele volta a contar do zero agora.")) return;
    const agora = new Date().toISOString();
    Object.assign(d, { inicio: agora, pausa_ms: 0, ultima_atividade: agora });
    delete d.duracao_manual_min;
    salvarSessao(true);
    tickCron();
    toast("Tempo zerado");
  });
  $app.querySelectorAll("[data-fotos]").forEach((f) => f.addEventListener("click", () => f.classList.toggle("grande")));
  $app.querySelectorAll(".serie input").forEach((inp) => {
    inp.addEventListener("focus", () => inp.select());
    inp.addEventListener("input", () => {
      const row = inp.closest(".serie");
      d.exercicios[+row.dataset.i].series[+row.dataset.j][inp.dataset.k] = num(inp.value);
      salvarSessao();
    });
  });
  $app.querySelectorAll("[data-ok]").forEach((b) => b.addEventListener("click", () => {
    const row = b.closest(".serie");
    const i = +row.dataset.i, j = +row.dataset.j;
    const r = d.exercicios[i].series[j];
    // ✓ com o cronômetro desta série rodando = mesmo que parar: grava os segundos e conclui
    if (CS.row === row) return pararCronSerie(true);
    if (r.feito) { r.feito = false; row.classList.remove("feita"); salvarSessao(); atualizarProgresso(); return; }
    pararGuia();
    // completa com as sugestões (placeholder) o que ficou em branco
    row.querySelectorAll("input").forEach((inp) => {
      if (inp.value === "" && inp.dataset.k !== "rir") {
        const v = num(inp.placeholder);
        if (v != null) { inp.value = inp.placeholder; r[inp.dataset.k] = v; }
      }
    });
    r.feito = true;
    marcarAtividade(d);
    row.classList.add("feita");
    // leva a carga para a próxima série, se ela ainda não tem sugestão
    const prox = $app.querySelector(`.serie[data-i="${i}"][data-j="${j + 1}"] input[data-k="kg"]`);
    if (prox && !prox.value && prox.placeholder === "–" && r.kg != null) prox.placeholder = fmtKg(r.kg);
    vibrar(30);
    salvarSessao();
    atualizarProgresso();
    desbloquearSom();
    const ex = dia.itens[i];
    const pos = grupo.indexOf(i);
    const ultimoDoGrupo = pos === grupo.length - 1;
    const ultimaSerieDoTreino = ultimaPag && ultimoDoGrupo && j === ex.series.length - 1;
    if (!ultimoDoGrupo) {
      const prox = dia.itens[grupo[pos + 1]];
      toast(`Agora: ${prox.nome}, série ${j + 1}`);
      const alvo = $app.querySelector(`.serie[data-i="${grupo[pos + 1]}"][data-j="${j}"]`);
      if (alvo) alvo.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (!ultimaSerieDoTreino) {
      const seg = ex.descansoSeg || dia.itens[grupo[0]].descansoSeg || 60;
      const prox = j < ex.series.length - 1 ? `${dia.itens[grupo[0]].nome}, série ${j + 2}` : (dia.itens[grupo[grupo.length - 1] + 1] || {}).nome;
      iniciarDescanso(seg, prox ? `Próxima: ${prox}` : "Acabou o descanso: próxima série");
      if (grupo.length > 1 && j < ex.series.length - 1) {
        const alvo = $app.querySelector(`.serie[data-i="${grupo[0]}"][data-j="${j + 1}"]`);
        if (alvo) setTimeout(() => alvo.scrollIntoView({ behavior: "smooth", block: "center" }), 200);
      }
      // última série do exercício (no bi-set/circuito, de todos da tela): já vai para o próximo, com o descanso correndo
      const acabouTela = j === ex.series.length - 1 && grupo.every((k) => d.exercicios[k].series.at(-1).feito);
      if (acabouTela && !ultimaPag) {
        const proxNome = dia.itens[pags[pg + 1][0]].nome;
        setTimeout(() => {
          // só se ainda está nesta tela e não desmarcou a série nesse meio-tempo
          if (!row.isConnected || !r.feito || (d.pagina || 0) !== pg) return;
          salvarSessao(true);
          d.pagina = pg + 1;
          desenharTreino(sem, ds, dia, pags);
          toast(`Próximo: ${proxNome}`);
        }, 700);
      }
    } else toast("Última série! Toque em Finalizar treino 💪", 3000);
  }));

  // modo guia: liga/desliga (vale para todos os exercícios) e inicia/para o ritmo
  $app.querySelectorAll("[data-guia-toggle]").forEach((b) => b.addEventListener("click", () => {
    pararGuia();
    salvarPrefs({ guia: !prefs().guia });
    desenharTreino(sem, ds, dia, pags);
  }));
  $app.querySelectorAll("[data-guia-play]").forEach((b) => b.addEventListener("click", () => {
    const box = b.closest("[data-guia]");
    if (G.box === box) return pararGuia();
    pararGuia();
    desbloquearSom();
    pararDescanso();
    iniciarGuia(box, cadenciaDe(dia.itens[+box.dataset.guia]));
  }));

  // exercício por tempo: ▶ conta os segundos (apita em cada meta); ■ para, preenche os segundos e marca a série
  $app.querySelectorAll("[data-cronserie]").forEach((b) => b.addEventListener("click", () => {
    const row = b.closest(".serie"), i = +row.dataset.i, j = +row.dataset.j;
    if (CS.row === row) return pararCronSerie(true);
    pararCronSerie(false);
    desbloquearSom();
    pararDescanso();
    Object.assign(CS, { row, inicio: Date.now(), metas: dia.itens[i].series[j].meta.seg, avisos: 0 });
    b.innerHTML = ic("stop");
    row.classList.add("cronometrando");
    tickCronSerie();
  }));

  function atualizarProgresso() {
    const f = d.exercicios.reduce((n, e) => n + e.series.filter((s) => s.feito).length, 0);
    const bar = $app.querySelector(".progresso i");
    if (bar) bar.style.width = (f / totalSeries) * 100 + "%";
  }
}

// ---- modo guia (em teste): ritmo da repetição. Ligado aluno por aluno no painel (app_metadata.beta = ["guia"]).
// O círculo enche na subida, fica cheio no "segura" e esvazia na descida, com bipe a cada troca de fase.
const guiaDisponivel = () => !!(store.user && (store.user.beta || []).includes("guia"));
const CADENCIA_PADRAO = "sobe 3, segura 1, desce 1"; // treino sem ritmo definido pelo agente
const cadenciaDe = (ex) => P.cadencia(ex.cadencia) || P.cadencia(CADENCIA_PADRAO);
const G = { box: null, fases: [], inicio: 0, raf: 0, fase: -1 };
function iniciarGuia(box, fases) {
  // nível do círculo no começo de cada fase: começa vazio, ou cheio se a 1ª fase é de descida
  let nivel = fases[0].dir < 0 ? 1 : 0;
  G.fases = fases.map((f) => { const de = nivel; nivel = f.dir > 0 ? 1 : f.dir < 0 ? 0 : nivel; return { ...f, de, ate: nivel }; });
  G.total = fases.reduce((t, f) => t + f.seg, 0) * 1000;
  Object.assign(G, { box, inicio: performance.now(), fase: -1 });
  box.classList.add("rodando");
  box.querySelector("[data-guia-play]").innerHTML = `${ic("stop")} Parar`;
  manterTelaLigada(true);
  G.raf = requestAnimationFrame(passoGuia);
}
function passoGuia(agora) {
  if (!G.box || !G.box.isConnected) return pararGuia();
  let t = (agora - G.inicio) % G.total, k = 0;
  while (t >= G.fases[k].seg * 1000) { t -= G.fases[k].seg * 1000; k++; }
  const f = G.fases[k], p = t / (f.seg * 1000);
  if (k !== G.fase) {
    G.fase = k;
    G.box.querySelector(".guia-txt b").textContent = f.nome;
    G.box.querySelector(".guia-seta").textContent = f.dir > 0 ? "↑" : f.dir < 0 ? "↓" : "•";
    G.box.dataset.dir = f.dir;
    bipeFase(f.dir);
  }
  G.box.querySelector(".guia-txt small").textContent = Math.ceil(f.seg - t / 1000) + " s";
  G.box.style.setProperty("--nivel", (f.de + (f.ate - f.de) * p).toFixed(3));
  G.raf = requestAnimationFrame(passoGuia);
}
function pararGuia() {
  cancelAnimationFrame(G.raf);
  const box = G.box;
  G.box = null;
  if (!box) return;
  box.classList.remove("rodando");
  box.style.removeProperty("--nivel");
  const b = box.querySelector("[data-guia-play]");
  if (b) b.innerHTML = `${ic("play")} Iniciar`;
}

// ---- cronômetro da série (exercício por tempo)
const CS = { row: null, inicio: 0, metas: [], avisos: 0 };
const segCronSerie = () => Math.floor((Date.now() - CS.inicio) / 1000);
function tickCronSerie() {
  if (!CS.row) return;
  if (!CS.row.isConnected) { CS.row = null; return; } // saiu da tela: para sem salvar
  const s = segCronSerie();
  const inp = CS.row.querySelector('input[data-k="reps"]');
  if (inp && document.activeElement !== inp) inp.value = s;
  if (CS.avisos < CS.metas.length && s >= CS.metas[CS.avisos]) {
    CS.avisos++;
    vibrar(CS.avisos === CS.metas.length ? [250, 120, 250] : 200);
    bipe();
  }
}
function pararCronSerie(salvar) {
  const row = CS.row;
  if (!row) return;
  CS.row = null;
  row.classList.remove("cronometrando");
  const b = row.querySelector("[data-cronserie]");
  if (b) b.innerHTML = ic("play");
  if (!salvar || !row.isConnected) return;
  const inp = row.querySelector('input[data-k="reps"]');
  inp.value = Math.max(1, Math.floor((Date.now() - CS.inicio) / 1000));
  inp.dispatchEvent(new Event("input"));
  if (!row.classList.contains("feita")) row.querySelector("[data-ok]").click();
}

function tickCron() {
  const el = document.querySelector("[data-cron]");
  if (!el || !sessaoAtual) return;
  if (!sessaoAtual.dados.inicio) { el.textContent = "--:--"; return; }
  const s = Math.floor(duracaoMs(sessaoAtual.dados) / 1000);
  el.textContent = `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- tela: fim do treino
function telaFim(sem, ds) {
  const pl = S.plano;
  const id = P.idSessao(pl, sem, ds);
  const rec = store.pegar("sessoes", id);
  if (!rec) { location.hash = `#/dia/${sem}/${ds}`; return; }
  const d = structuredClone(rec.dados);
  const series = d.exercicios.flatMap((e) => e.series);
  const feitas = series.filter((s) => s.feito);
  // exercício por tempo não entra no volume (ali "reps" são segundos)
  const volume = d.exercicios.filter((e) => e.unidade !== "s").flatMap((e) => e.series).filter((s) => s.feito)
    .reduce((t, s) => t + (s.kg || 0) * (s.reps || 0), 0);
  const min = duracaoMin(d);
  pagina({
    titulo: "Fim do treino",
    voltar: `#/treino/${sem}/${ds}`,
    corpo: `
      <section class="resumo">
        <div><input id="dur" class="dur" inputmode="numeric" value="${min}" aria-label="Duração em minutos (toque para corrigir)"><small>minutos ✎</small></div>
        <div><b>${feitas.length}/${series.length}</b><small>séries</small></div>
        <div><b>${Math.round(volume).toLocaleString("pt-BR")}</b><small>kg de volume</small></div>
      </section>
      ${min > 150 ? `<p class="aviso">${min} minutos parece muito. Se o treino ficou aberto, toque nos minutos e corrija.</p>` : ""}
      ${feitas.length < series.length ? `<p class="aviso">Faltaram ${series.length - feitas.length} séries. Tudo bem: anote o motivo se quiser (dor, tempo, cansaço).</p>` : ""}
      <label class="cartao">Como foi o treino? (opcional)
        <textarea id="nota" rows="3" placeholder="Ex.: lombar ok, supino travou na 3ª série, dormi mal">${esc(d.nota || "")}</textarea>
      </label>`,
    rodape: `<button class="btn primario grande" data-concluir>Salvar treino ✓</button>`,
  });
  $app.querySelector("[data-concluir]").addEventListener("click", () => {
    d.nota = document.getElementById("nota").value.trim();
    d.status = "concluido";
    d.fim = d.fim || new Date().toISOString();
    // minutos corrigidos à mão valem no lugar do cronômetro
    const v = parseInt(document.getElementById("dur").value, 10);
    if (Number.isFinite(v) && v >= 0 && v !== min) d.duracao_manual_min = v;
    store.gravar("sessoes", id, d);
    sessaoAtual = null;
    pararDescanso();
    manterTelaLigada(false);
    vibrar([40, 60, 40]);
    toast("Treino salvo! 💪");
    location.hash = "#/";
  });
}

// ---------------------------------------------------------------- timer de descanso
let somCtx = null;
function desbloquearSom() { try { somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)(); if (somCtx.state === "suspended") somCtx.resume(); } catch {} }
function bipe() {
  if (!somCtx) return;
  [0, 0.25, 0.5].forEach((t, i) => {
    const o = somCtx.createOscillator(), g = somCtx.createGain();
    o.frequency.value = i === 2 ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, somCtx.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.4, somCtx.currentTime + t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, somCtx.currentTime + t + 0.2);
    o.connect(g).connect(somCtx.destination);
    o.start(somCtx.currentTime + t); o.stop(somCtx.currentTime + t + 0.22);
  });
}
// ---- aviso de fim do descanso no celular (Web Push pelo servidor; ligado por aparelho em Ajustes)
const pushSuportado = () => store.modo === "nuvem" && !!CONFIG.VAPID_PUBLICA && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const avisoLigado = () => pushSuportado() && store.user && prefs().aviso === store.user.id && Notification.permission === "granted";
const ehIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const chaveVapid = () => Uint8Array.from(atob(CONFIG.VAPID_PUBLICA.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function ativarAviso() {
  if ((await Notification.requestPermission()) !== "granted") return toast("Sem permissão: libere as notificações deste site", 3500);
  const reg = await navigator.serviceWorker.ready;
  const chave = chaveVapid();
  let insc;
  try { insc = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }); }
  catch { // inscrição antiga com outra chave: refaz
    const velha = await reg.pushManager.getSubscription();
    if (velha) await velha.unsubscribe();
    insc = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  }
  await store.pushSalvar(insc);
  salvarPrefs({ aviso: store.user.id });
  toast("Aviso ligado neste celular");
}
// Ao abrir o app (aviso ligado): confere a inscrição deste celular e manda de novo para o servidor.
// O Chrome/iPhone às vezes troca ou derruba a inscrição, e o servidor apaga as que o Google/Apple dizem que morreram:
// sem isto, Ajustes continuava dizendo "Ligado" e o aviso tinha parado de chegar sem ninguém saber.
let avisoConferido = false;
async function conferirAviso() {
  if (avisoConferido || !avisoLigado()) return;
  avisoConferido = true;
  try {
    const reg = await navigator.serviceWorker.ready;
    const chave = chaveVapid();
    let insc = await reg.pushManager.getSubscription();
    const k = insc && insc.options && insc.options.applicationServerKey && new Uint8Array(insc.options.applicationServerKey);
    if (insc && k && (k.length !== chave.length || k.some((x, i) => x !== chave[i]))) { await insc.unsubscribe(); insc = null; } // chave trocada
    if (!insc) insc = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
    await store.pushSalvar(insc);
  } catch (e) { avisoConferido = false; console.warn("aviso:", e); } // sem internet: tenta na próxima vez que o app voltar à frente
}

// Pedido do aviso ao servidor: guarda o pedido mais novo e insiste até o servidor confirmar.
// Na academia a internet cai e volta; antes, um pedido perdido era um descanso sem aviso, em silêncio.
// O tempo restante é recalculado a cada tentativa, então um pedido atrasado não atrasa o aviso.
const AV = { fim: null, corpo: "", ate: 0, pend: false, indo: false, tent: 0, t: 0 };
function pedirAviso(fim, corpo = "") { // fim = hora (ms) em que o descanso acaba; null = cancelar
  if (!avisoLigado()) return;
  AV.ate = (fim ?? AV.fim ?? 0) - 2000; // passou disso, o pedido não serve mais
  Object.assign(AV, { fim, corpo, pend: true, tent: 0 });
  clearTimeout(AV.t);
  enviarAviso();
}
async function enviarAviso() {
  if (AV.indo || !AV.pend) return;
  if (Date.now() > AV.ate) { AV.pend = false; return; }
  AV.pend = false; AV.indo = true;
  const { fim, corpo } = AV;
  const ok = await store.avisarDescanso(fim == null ? null : Math.max(1, Math.round((fim - Date.now()) / 1000)), fim == null ? null : corpo);
  AV.indo = false;
  if (AV.pend) return enviarAviso(); // mudou no meio (pulou, +15 s): manda o mais novo
  if (!ok) { AV.pend = true; AV.t = setTimeout(enviarAviso, Math.min(8000, 1000 * 2 ** AV.tent++)); }
}
window.addEventListener("online", () => { clearTimeout(AV.t); enviarAviso(); conferirAviso(); });

// Reserva sem internet: se o descanso acabar com a tela bloqueada e o app ainda rodando (Android costuma deixar),
// o próprio celular mostra o aviso. Se o do servidor já chegou, não repete (e vice-versa, no sw.js).
async function avisoLocal() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if ((await reg.getNotifications({ tag: "descanso" })).some((n) => n.data && Date.now() - n.data.em < 60000)) return;
    await reg.showNotification("Bora! 💪", {
      body: T.corpo || "Acabou o descanso: próxima série", tag: "descanso", renotify: true, data: { em: Date.now() },
      icon: "icons/icon-192.png", badge: "icons/icon-192.png", vibrate: [250, 120, 250],
    });
  } catch {}
}
async function desligarAviso() {
  salvarPrefs({ aviso: null });
  const reg = await navigator.serviceWorker.getRegistration();
  const insc = reg && (await reg.pushManager.getSubscription());
  if (insc) { await store.pushTirar(insc.endpoint); await insc.unsubscribe(); }
}
function blocoAviso() {
  if (store.modo !== "nuvem") return "";
  let corpo;
  if (!pushSuportado()) corpo = `<p class="dica">${ehIphone() ? "No iPhone, o aviso só funciona com o app na tela de início: toque em Compartilhar › Adicionar à Tela de Início e abra o BFIT por lá." : "Este navegador não recebe avisos. Use o Chrome (ou instale o app na tela inicial)."}</p>`;
  else if (Notification.permission === "denied") corpo = `<p class="dica">As notificações deste site estão bloqueadas. Libere nas configurações do navegador e volte aqui.</p>`;
  else if (avisoLigado()) corpo = `<p class="dica">Ligado neste celular: com o app fechado ou a tela bloqueada, chega um aviso quando o descanso acabar.</p>
        <button class="btn fantasma" data-aviso="testar">Testar (chega em 10 s)</button>
        <button class="btn fantasma" data-aviso="desligar">Desligar</button>`;
  else corpo = `<p class="dica">Receba um aviso quando o descanso acabar, mesmo com o app fechado ou a tela bloqueada.</p>
        <button class="btn primario" data-aviso="ligar">Ligar aviso</button>`;
  return `<h2 class="secao">Aviso de descanso</h2><div class="cartao">${corpo}</div>`;
}

// bipe curto do modo guia: agudo na subida, grave na descida, médio no "segura"
function bipeFase(dir) {
  if (!somCtx) return;
  const o = somCtx.createOscillator(), g = somCtx.createGain(), t = somCtx.currentTime;
  o.frequency.value = dir > 0 ? 990 : dir < 0 ? 520 : 740;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(somCtx.destination);
  o.start(t); o.stop(t + 0.14);
}
const T = JSON.parse(sessionStorage.getItem("tr.descanso") || "null") || { fim: 0, total: 0 };
const $desc = document.getElementById("descanso");
const $pular = $desc.querySelector(".pular");
function iniciarDescanso(seg, corpo = "") {
  pararGuia();
  T.fim = Date.now() + seg * 1000; T.total = seg; T.avisado = false; T.notificado = false; T.visto = 0; T.corpo = corpo;
  pedirAviso(T.fim, corpo);
  sessionStorage.setItem("tr.descanso", JSON.stringify(T));
  $desc.classList.remove("acabou");
  $pular.textContent = "Pular";
  $desc.classList.add("on");
  document.body.classList.add("com-descanso");
  tickDescanso();
}
function pararDescanso() {
  if (T.fim && Date.now() < T.fim - 1500) pedirAviso(null); // pulou antes do fim: cancela o aviso
  T.fim = 0; sessionStorage.removeItem("tr.descanso"); $desc.classList.remove("on", "acabou"); document.body.classList.remove("com-descanso"); }
function tickDescanso() {
  if (!T.fim) return;
  const rest = Math.ceil((T.fim - Date.now()) / 1000);
  if (rest <= 0) {
    // "Bora!" some sozinho 5 s depois de aparecer com o app à vista (OK fecha antes).
    // Se acabou com a tela bloqueada, os 5 s só contam quando o app volta à frente.
    if (document.hidden) {
      if (!T.notificado && avisoLigado()) { T.notificado = true; sessionStorage.setItem("tr.descanso", JSON.stringify(T)); avisoLocal(); }
      return;
    }
    if (!T.visto) { T.visto = Date.now(); sessionStorage.setItem("tr.descanso", JSON.stringify(T)); }
    if (Date.now() - T.visto > 5000) return pararDescanso();
    if (!$desc.classList.contains("acabou")) {
      $desc.classList.add("on", "acabou");
      document.body.classList.add("com-descanso");
      $desc.querySelector("[data-t]").textContent = "Bora!";
      $desc.querySelector("[data-r]").textContent = "Descanso acabou: próxima série";
      $desc.querySelector(".barra i").style.width = "100%";
      $pular.textContent = "OK";
      if (!T.avisado) {  // só avisa uma vez (recarregar a página não apita de novo)
        T.avisado = true;
        sessionStorage.setItem("tr.descanso", JSON.stringify(T));
        vibrar([250, 120, 250]);
        bipe();
      }
    }
    return;
  }
  $desc.classList.add("on");
  document.body.classList.add("com-descanso");
  $desc.querySelector("[data-t]").textContent = `${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, "0")}`;
  $desc.querySelector("[data-r]").textContent = "Descansando";
  $desc.querySelector(".barra i").style.width = `${100 - (rest / T.total) * 100}%`;
}
$desc.addEventListener("click", (e) => {
  const b = e.target.closest("[data-d]");
  if (!b) return;
  const v = b.dataset.d;
  if (v === "pular") return pararDescanso();
  T.fim = Math.max(Date.now() + 5000, T.fim + +v * 1000); T.total = Math.max(T.total, Math.ceil((T.fim - Date.now()) / 1000)); T.avisado = false; T.notificado = false; T.visto = 0;
  pedirAviso(T.fim, T.corpo);
  $desc.classList.remove("acabou");
  $pular.textContent = "Pular";
  sessionStorage.setItem("tr.descanso", JSON.stringify(T));
  tickDescanso();
});
setInterval(() => { tickDescanso(); tickCron(); tickCronSerie(); }, 250);

// ---------------------------------------------------------------- histórico e progresso
function grafico(pontos, { sufixo = "" } = {}) {
  if (pontos.length < 2) return `<p class="dica">${pontos.length ? "Faça mais um treino para ver a curva." : "Sem dados ainda."}</p>`;
  const W = 320, H = 140, pad = 26;
  const ys = pontos.map((p) => p.y), min = Math.min(...ys), max = Math.max(...ys), amp = max - min || 1;
  const xy = pontos.map((p, i) => [pad + (i * (W - pad * 2)) / (pontos.length - 1), H - pad - ((p.y - min) / amp) * (H - pad * 2)]);
  return `<svg class="graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de progresso">
    <polyline points="${xy.map((p) => p.join(",")).join(" ")}" />
    ${xy.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.5"/>${i === 0 || i === xy.length - 1 || pontos[i].y === max ? `<text x="${x}" y="${y - 8}">${fmtKg(pontos[i].y)}${sufixo}</text>` : ""}<text class="x" x="${x}" y="${H - 6}">${esc(pontos[i].x)}</text>`).join("")}
  </svg>`;
}

function historicoExercicios() {
  const mapa = new Map();
  for (const s of sessoes().filter((s) => s.dados.status === "concluido").sort((a, b) => a.dados.data.localeCompare(b.dados.data))) {
    for (const e of s.dados.exercicios) {
      const fs = e.series.filter((r) => r.feito && r.kg != null);
      if (!fs.length) continue;
      if (!mapa.has(e.nome)) mapa.set(e.nome, []);
      mapa.get(e.nome).push({ semana: s.dados.semana, sessao: s.dados.sessao || null, data: s.dados.data, series: fs, melhor: Math.max(...fs.map((r) => r.kg)), e1rm: Math.max(...fs.map((r) => P.e1rm(r.kg, r.reps))) });
    }
  }
  return mapa;
}

function telaHistorico() {
  const lista = sessoes().filter((s) => s.dados.status === "concluido").sort((a, b) => (b.dados.fim || "").localeCompare(a.dados.fim || ""));
  const mapa = historicoExercicios();
  const nomes = [...mapa.keys()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  // padrão: o primeiro exercício com carga do treino mais recente (em geral o principal do dia)
  const recente = lista[0] && lista[0].dados.exercicios.find((e) => mapa.has(e.nome));
  const escolhido = S.exHist && mapa.has(S.exHist) ? S.exHist : recente ? recente.nome : nomes[0];
  const hist = escolhido ? mapa.get(escolhido) : [];
  pagina({
    titulo: "Histórico",
    aba: "hist",
    corpo: `
      <h2 class="secao">Progresso por exercício</h2>
      ${nomes.length ? `<div class="cartao">
        <select id="ex-hist" aria-label="Escolha o exercício">${nomes.map((n) => `<option ${n === escolhido ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
        ${grafico(hist.map((h) => ({ x: h.sessao ? P.fmtData(P.deISO(h.data)) : "S" + h.semana, y: h.melhor })), { sufixo: "" })}
        <p class="dica">Maior carga (kg) em cada treino.</p>
        <ul class="hist-ex">${hist.slice().reverse().map((h) => `<li><b>${h.sessao ? "Sessão " + h.sessao : "Sem. " + h.semana}</b> <small>${P.fmtData(P.deISO(h.data))}</small><span>${h.series.map((r) => `${fmtKg(r.kg)}×${r.reps ?? "?"}`).join(" · ")}</span></li>`).join("")}</ul>
      </div>` : `<p class="dica">Termine um treino com as cargas anotadas para ver sua evolução aqui.</p>`}
      <h2 class="secao">Treinos feitos (${lista.length})</h2>
      <div class="dias">${lista.map((s) => {
        const d = s.dados, min = d.fim ? duracaoMin(d) : 0;
        const ok = d.exercicios.reduce((n, e) => n + e.series.filter((r) => r.feito).length, 0);
        const link = S.plano && d.plano_id === S.plano.id ? `href="#/dia/${d.sessao || d.semana}/${d.dia_semana}"` : "";
        return `<a class="dia feito" ${link}>
          <div class="dia-data"><b>${d.sessao ? esc(d.letra || "•") : P.DIAS_CURTO[d.dia_semana]}</b><small>${P.fmtData(P.deISO(d.data))}</small></div>
          <div class="dia-info"><b>${esc(d.foco)}</b><small>${d.sessao ? "Sessão " + d.sessao : "Semana " + d.semana} · ${min} min · ${ok} séries</small></div>
        </a>`;
      }).join("") || `<p class="dica">Nenhum treino concluído ainda.</p>`}</div>`,
  });
  const sel = document.getElementById("ex-hist");
  if (sel) sel.addEventListener("change", () => { S.exHist = sel.value; telaHistorico(); });
}

// ---------------------------------------------------------------- medidas
const CAMPOS_MEDIDA = [["peso", "Peso", "kg"], ["cintura", "Cintura", "cm"], ["abdome", "Abdome", "cm"], ["quadril", "Quadril", "cm"], ["peito", "Peito/tórax", "cm"], ["braco", "Braço", "cm"], ["coxa", "Coxa", "cm"], ["panturrilha", "Panturrilha", "cm"]];
function telaMedidas() {
  const lista = store.todos("medidas").sort((a, b) => b.dados.data.localeCompare(a.dados.data));
  const pesos = lista.filter((m) => m.dados.peso != null).reverse().map((m) => ({ x: P.fmtData(P.deISO(m.dados.data)), y: m.dados.peso }));
  pagina({
    titulo: "Medidas",
    aba: "medidas",
    corpo: `
      <details class="cartao" ${lista.length ? "" : "open"}><summary><span>Nova medição</span></summary>
        <form id="f-med" class="grade">
          <label class="cheia">Data<input type="date" name="data" value="${P.dataISO(P.hoje())}" required></label>
          ${CAMPOS_MEDIDA.map(([k, t, u]) => `<label>${t} <small>${u}</small><input name="${k}" inputmode="decimal"></label>`).join("")}
          <label class="cheia">Observação<input name="nota" placeholder="Ex.: em jejum, de manhã"></label>
          <button class="btn primario grande cheia">Salvar medição</button>
        </form>
      </details>
      <h2 class="secao">Peso</h2>
      <div class="cartao">${grafico(pesos, { sufixo: "" })}</div>
      <h2 class="secao">Medições</h2>
      <ul class="medidas">${lista.map((m) => `<li><b>${P.fmtData(P.deISO(m.dados.data))}</b>
        <span>${CAMPOS_MEDIDA.filter(([k]) => m.dados[k] != null).map(([k, t, u]) => `${t} ${fmtKg(m.dados[k])} ${u}`).join(" · ")}</span>
        ${m.dados.nota ? `<small>${esc(m.dados.nota)}</small>` : ""}
        <button class="btn-ic mini" data-del="${m.id}" aria-label="Apagar medição">${ic("x")}</button></li>`).join("") || `<p class="dica">Meça antes de começar, na semana 6 e na semana 12 (de manhã, em jejum).</p>`}</ul>`,
  });
  document.getElementById("f-med").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, d = { data: f.data.value, nota: f.nota.value.trim() };
    CAMPOS_MEDIDA.forEach(([k]) => (d[k] = num(f[k].value)));
    if (CAMPOS_MEDIDA.every(([k]) => d[k] == null)) return toast("Preencha pelo menos uma medida");
    store.gravar("medidas", crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), d);
    toast("Medição salva");
    telaMedidas();
  });
  $app.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => { if (confirm("Apagar esta medição?")) { store.excluir("medidas", b.dataset.del); telaMedidas(); } }));
}

// ---------------------------------------------------------------- exportar registros (para o Claude)
function montarExport() {
  const pl = S.plano;
  const ses = sessoes()
    .filter((s) => s.dados.exercicios.some((e) => e.series.some((r) => r.feito)))
    .sort((a, b) => a.dados.data.localeCompare(b.dados.data) || a.dados.semana - b.dados.semana || a.dados.dia_semana - b.dados.dia_semana);
  const mapa = historicoExercicios();
  return {
    formato: "treino-registros",
    versao: 1,
    gerado_em: new Date().toISOString(),
    aluno: store.user.nome || "",
    email: store.user.email || "",
    plano_atual: pl ? { id: pl.id, titulo: pl.titulo, modo: pl.modo, inicio: P.dataISO(pl.inicio), semanas: pl.semanas, semana_atual: P.semanaDe(pl), ...(pl.modo === "rodizio" ? {
      sessoes_feitas: P.estadoRodizio(pl, sessoes()).feitas, sessoes_total: pl.rodizio.total, validade: pl.rodizio.validade ? P.dataISO(pl.rodizio.validade) : null,
    } : {}) } : null,
    instrucoes: "Registros exportados do site de treino. sessoes = cada treino feito (kg, reps e RIR por série; feito=false = série não feita). resumo_por_exercicio = evolução por exercício (melhor_kg e e1rm estimado por Epley). Use para analisar a progressão e montar o próximo plano no mesmo formato JSON (preparado com preparar_app.py).",
    sessoes: ses.map(({ dados: d }) => ({
      plano_id: d.plano_id, semana: d.semana, sessao: d.sessao, treino: d.letra, dia: d.dia_nome, foco: d.foco, data: d.data, status: d.status,
      duracao_min: d.fim ? duracaoMin(d) : null, nota: d.nota || "",
      exercicios: d.exercicios.map((e) => ({ nome: e.nome, series: e.series.map((s) => ({ alvo: s.alvo, kg: s.kg, reps: s.reps, rir: s.rir, feito: s.feito })) })),
    })),
    resumo_por_exercicio: [...mapa.entries()].map(([nome, h]) => ({
      exercicio: nome,
      historico: h.map((x) => ({ semana: x.semana, data: x.data, series: x.series.map((r) => `${r.kg}x${r.reps ?? "?"}${r.rir != null ? "@RIR" + r.rir : ""}`).join(", "), melhor_kg: x.melhor, e1rm: Math.round(x.e1rm * 10) / 10 })),
    })),
    medidas: store.todos("medidas").map((m) => m.dados).sort((a, b) => a.data.localeCompare(b.data)),
  };
}
function nomeExport() { const n = (store.user.nome || "treino").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); return `registros-${n || "treino"}-${P.dataISO(P.hoje())}.json`; }

// ---------------------------------------------------------------- ajustes
function telaAjustes() {
  const p = prefs();
  const pl = S.plano;
  const corAtual = p.cor || (S.planoRec && S.planoRec.dados.plano.cor) || "azul";
  const nSes = sessoes().filter((s) => s.dados.status === "concluido").length;
  pagina({
    titulo: "Ajustes",
    aba: "ajustes",
    corpo: `
      <h2 class="secao">Aparência</h2>
      <div class="cartao">
        <div class="seg" role="radiogroup" aria-label="Tema">${[["sistema", "Automático"], ["claro", "Claro"], ["escuro", "Escuro"]].map(([v, t]) => `<button role="radio" aria-checked="${(p.tema || "sistema") === v}" data-tema="${v}">${t}</button>`).join("")}</div>
        <div class="cores">${Object.entries(CORES).map(([k, v]) => `<button class="cor ${corAtual === k ? "on" : ""}" style="--c:${v}" data-cor="${k}" aria-label="Cor ${k}"></button>`).join("")}</div>
      </div>

      <h2 class="secao">Treino</h2>
      <div class="cartao">
        ${pl ? `<p><b>${esc(pl.titulo)}</b><br><small>Início ${P.fmtData(pl.inicio)} · ${pl.modo === "rodizio" ? `rodízio de ${pl.dias.length} treinos${pl.rodizio.total ? ` · ${pl.rodizio.total} sessões` : ""}` : `${pl.semanas} semanas · ${pl.dias.length} treinos por semana`}</small></p>` : `<p>${nuvem() ? "Seu treino ainda não chegou." : "Nenhum treino importado."}</p>`}
        ${nuvem() ? `<p class="dica">Quer um treino novo ou mudar alguma coisa? Peça aqui: ${esc(personal())} recebe seus registros e o treino novo aparece no app sozinho.</p>
        ${blocoPedido(false)}` : `<p class="dica">Treino novo: copie a mensagem do treino no WhatsApp e toque em Colar treino.</p>
        ${blocoColar(false)}`}
      </div>

      ${nuvem() ? "" : `<h2 class="secao">Mandar para ${esc(personal())}</h2>
      <div class="cartao">
        <p class="dica">Mande seus registros (${nSes} treinos e as medidas) para ${esc(personal())} pelo WhatsApp. Ele analisa sua evolução e te devolve o próximo treino para colar acima.</p>
        <button class="btn primario" data-exp="compartilhar">Mandar pelo WhatsApp</button>
        <button class="btn fantasma" data-exp="baixar">Baixar arquivo</button>
        <button class="btn fantasma" data-exp="copiar">Copiar texto</button>
      </div>`}

      ${blocoAviso()}

      <h2 class="secao">Conta</h2>
      <div class="cartao">
        <form id="f-nome" class="linha-nome">
          <label>Seu nome<input name="nome" autocomplete="given-name" autocapitalize="words" maxlength="30" value="${esc(store.user.nome)}"></label>
          <button class="btn fantasma pequeno">Salvar</button>
        </form>
        <p><small>${store.modo === "nuvem" ? `Conectado como ${esc(store.user.email)}` : "Perfil só deste celular (sem login)"}${store.user.personal ? `<br>Seu personal: <b>${esc(store.user.personal)}</b>` : ""}</small></p>
        <button class="btn fantasma" data-sair>${store.modo === "nuvem" ? "Sair" : "Trocar de perfil"}</button>
      </div>
      <p class="dica centro">Dica: no celular, use “Adicionar à tela inicial” para abrir como app.</p>`,
  });
  ligarImportar();
  ligarPedido(telaAjustes);
  $app.querySelectorAll("[data-tema]").forEach((b) => b.addEventListener("click", () => { salvarPrefs({ tema: b.dataset.tema }); telaAjustes(); }));
  $app.querySelectorAll("[data-cor]").forEach((b) => b.addEventListener("click", () => { salvarPrefs({ cor: b.dataset.cor }); telaAjustes(); }));
  $app.querySelectorAll("[data-exp]").forEach((b) => b.addEventListener("click", async () => {
    const txt = JSON.stringify(montarExport(), null, 1);
    const nome = nomeExport();
    try {
      if (b.dataset.exp === "copiar") { await navigator.clipboard.writeText(txt); return toast(`Copiado! Cole na conversa com ${personal()}`); }
      const file = new File([txt], nome, { type: "application/json" });
      if (b.dataset.exp === "compartilhar" && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Registros de treino" });
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = nome; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast("Arquivo baixado");
    } catch (e) { if (e.name !== "AbortError") alert("Não deu para exportar: " + e.message); }
  }));
  ligarNome(document.getElementById("f-nome"), () => toast("Nome salvo"));
  $app.querySelectorAll("[data-aviso]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      if (b.dataset.aviso === "ligar") await ativarAviso();
      if (b.dataset.aviso === "desligar") { await desligarAviso(); toast("Aviso desligado"); }
      if (b.dataset.aviso === "testar") {
        avisoConferido = false; await conferirAviso(); // garante que o servidor tem a inscrição atual deste celular
        if (await store.avisarDescanso(10, "Teste: o aviso de descanso está funcionando", true)) toast("Pode bloquear a tela: o aviso chega em uns 10 s", 4000);
        else toast("O servidor não respondeu: confira a internet e tente de novo", 4000);
      }
    } catch (e) { toast("Não deu: " + e.message, 4000); }
    telaAjustes();
  }));
  $app.querySelector("[data-sair]").addEventListener("click", async () => { if (avisoLigado()) await desligarAviso().catch(() => {}); await store.sair(); S.planoRec = S.plano = null; location.hash = "#/"; render(); });
}

// ---------------------------------------------------------------- rotas
function render() {
  if (!store.user) return telaEntrada();
  if (store.recuperando) return telaNovaSenha();
  if (!store.user.nome) return telaNome();
  const [r, a, b, c] = location.hash.replace(/^#\/?/, "").split("/");
  if (r !== "treino") { salvarSessao(true); if (r !== "fim") { sessaoAtual = null; manterTelaLigada(false); } }
  if (["dia", "treino", "fim"].includes(r) && !S.plano) { location.hash = "#/"; return; }
  switch (r) {
    case "dia": return telaDia(+a, +b);
    case "treino": return telaTreino(+a, +b, c != null && c !== "" ? +c : undefined);
    case "fim": return telaFim(+a, +b);
    case "pedido": return telaPedido();
    case "historico": return telaHistorico();
    case "medidas": return telaMedidas();
    case "ajustes": return telaAjustes();
    default: return telaInicio();
  }
}

window.addEventListener("hashchange", render);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") salvarSessao(true);
  else { if (sessaoAtual) manterTelaLigada(true); tickDescanso(); clearTimeout(AV.t); enviarAviso(); conferirAviso(); }
});
window.addEventListener("pagehide", () => salvarSessao(true));

(async function iniciar() {
  aplicarTema();
  try { await store.init(); } catch (e) { console.error(e); alert("Não consegui conectar ao login. Confira a internet e recarregue."); }
  if (store.linkVencido) {
    const msg = "Esse link venceu ou já foi usado. Peça outro em “Esqueci minha senha”.";
    if (store.user) toast(msg, 4500); else entrada.erro = msg;
  }
  store.ouvir((e) => {
    if (e !== "dados") return atualizarSync();
    const antes = S.plano && S.plano.id;
    carregarPlano();
    // treino novo importado pelo painel admin chegou pela sincronização
    if (S.plano && antes && S.plano.id !== antes) { S.semanaVista = null; toast("Seu treino novo chegou! 💪", 3500); }
    if (store.recuperando) return; // não apaga a senha nova que está sendo digitada
    if (!location.hash.startsWith("#/treino")) render();
  });
  carregarPlano();
  render();
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  conferirAviso();
})();
