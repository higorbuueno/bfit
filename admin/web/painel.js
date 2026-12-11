"use strict";
/* Painel admin do BFIT. A página fala só com o admin.py (127.0.0.1), nunca direto com o Supabase.
   1. Utilidades           2. Estado e servidor        3. Rotas (#/geral, #/alunos, #/personais, #/exercicios)
   4. Peças de interface   5. Telas                    6. Carregar e desenhar
   7. Diálogos             8. Ações dos botões (data-acao="...")      9. Início
   Botões das telas usam data-acao + data-id; a lista ACOES (seção 8) diz o que cada um faz. */

// ============================================================ 1. Utilidades
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const data = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const inicial = (nome) => esc((nome || "?").trim().charAt(0).toUpperCase() || "?");

const ICONES = {
  geral: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  alunos: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.6 2.5 3 5.2"/>',
  exercicios: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  personais: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21c.6-4 3.3-6.5 7-6.5s6.4 2.5 7 6.5M9 14.8l3 3.2 3-3.2"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  baixar: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  copiar: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  lixo: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  fone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
};
const ic = (nome) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONES[nome]}</svg>`;

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove("on"), 2800);
}
const mostrarErro = (msg = "") => { $("#erro").textContent = msg; };

// ============================================================ 2. Estado e servidor
const S = { alunos: [], personais: [], aviso: null, busca: "", pedidosVistos: null,
  catalogo: [], opcoes_ex: {}, semente: 0, buscaEx: "" };
// Imagens do catálogo: "Pasta/0.jpg" é da base free-exercise-db; link completo (foto própria) vale como está.
const FOTOS = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";
const foto = (src) => (/^(https?:|data:)/.test(src) ? src : FOTOS + src);
const acharEx = (id) => (S.catalogo || []).find((c) => c.id === id);

/** GET sem corpo; POST quando há corpo (objeto vira JSON). Erro do servidor vira exceção com a mensagem dele. */
async function api(url, corpo) {
  const opt = corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) };
  const r = await fetch(url, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
  return j;
}
const urlAluno = (acao, id) => `/api/aluno/${acao}?user=${encodeURIComponent(id)}`;

const acharAluno = (id) => S.alunos.find((a) => a.id === id);
const acharPersonal = (id) => S.personais.find((p) => p.id === id);
const alunosDe = (pid) => S.alunos.filter((a) => a.personal_id === pid);
const comPedido = () => S.alunos.filter((a) => a.pedido).sort((a, b) => (a.pedido.criado_em || "").localeCompare(b.pedido.criado_em || ""));
const precisaAtencao = (a) => !a.pedido && ["vencendo", "vencido", "sem"].includes(a.situacao[0]);
const personalSugerido = () => ([...S.personais].sort((a, b) => alunosDe(b.id).length - alunosDe(a.id).length)[0] || {}).id || "";

// filtros de situação da tela Alunos (?s=...): rótulo e teste
const SITUACOES = {
  pedido: ["Pediram treino", (a) => !!a.pedido],
  atencao: ["Precisam de atenção", precisaAtencao],
  ok: ["Em dia", (a) => ["ok", "futuro"].includes(a.situacao[0])],
  vencendo: ["Vencendo", (a) => a.situacao[0] === "vencendo"],
  vencido: ["Vencidos ou sem treino", (a) => ["vencido", "sem"].includes(a.situacao[0])],
};
const contar = (s) => S.alunos.filter(SITUACOES[s][1]).length;

// ============================================================ 3. Rotas
const TELAS = { geral: "Visão geral", alunos: "Alunos", personais: "Personais", exercicios: "Exercícios" };

function rota() {
  const [nome, qs] = location.hash.replace(/^#\/?/, "").split("?");
  return { nome: nome in TELAS ? nome : "geral", params: new URLSearchParams(qs || "") };
}
/** #/alunos com filtros: p = personal (id ou "sem"), s = situação (chave de SITUACOES). */
function linkAlunos(filtros = {}) {
  const f = Object.entries(filtros).filter(([, v]) => v);
  return "#/alunos" + (f.length ? "?" + new URLSearchParams(f) : "");
}

// ============================================================ 4. Peças de interface
const avatar = (nome, tipo = "") => `<span class="av ${tipo}">${inicial(nome)}</span>`;
const chip = (cls, texto) => `<span class="chip ${cls}">${esc(texto)}</span>`;
const botao = (acao, id, texto, cls = "") => `<button class="btn ${cls}" data-acao="${acao}" data-id="${esc(id)}">${texto}</button>`;
const botaoIcone = (acao, id, icone, titulo, cls = "") =>
  `<button class="ib ${cls}" data-acao="${acao}" data-id="${esc(id)}" title="${titulo}" aria-label="${titulo}">${ic(icone)}</button>`;
/** Foto (inicial) que abre a edição: mostra o lápis ao passar o mouse. acao = "editar-aluno" ou "editar-personal". */
const avatarEdita = (acao, id, nome, tipo = "") =>
  `<button class="av av-edita ${tipo}" data-acao="${acao}" data-id="${esc(id)}" title="Editar ${esc(nome)}" aria-label="Editar ${esc(nome)}">${inicial(nome)}<span class="lapis">${ic("editar")}</span></button>`;

/** "Registros ⬇ ⧉" e "Treino ⬇ ⧉": baixar o arquivo ou copiar o texto. tipo = "registros" ou "treino". */
function grupoArquivo(tipo, a) {
  const nome = tipo === "treino" ? "treino" : "registros";
  return `<span class="grupo"><span class="grupo-rot">${nome[0].toUpperCase() + nome.slice(1)}</span>
    <a class="ib" href="${urlAluno(tipo, a.id)}&baixar=1" download title="Baixar ${nome}" aria-label="Baixar ${nome}">${ic("baixar")}</a>
    ${botaoIcone("copiar-" + tipo, a.id, "copiar", "Copiar " + nome)}</span>`;
}

function cabecalho(titulo, sub, ferramentas = "") {
  return `<header class="cabecalho">
    <div class="titulo"><h1>${titulo}</h1>${sub ? `<p>${sub}</p>` : ""}</div>
    <div class="ferramentas">${ferramentas}</div>
  </header>`;
}

function pessoa(a, sub = esc(a.email)) {
  return `<div class="pessoa">${avatarEdita("editar-aluno", a.id, a.nome)}<div>
    <div class="nome"><span class="corta">${esc(a.nome)}</span></div>
    <span class="sub corta">${sub}</span></div></div>`;
}

/** Plano: título, barra e "Semana 3 de 12 · período" (semanal) ou "Sessão 30 de 50 · Rodízio até ..." */
function treino(a) {
  const p = a.plano;
  if (!p) return `<span class="mudo">Sem treino</span>`;
  let texto, pct = null;
  if (p.modo === "rodizio") {
    const t = p.sessoes_total, f = p.sessoes_feitas;
    texto = `${t ? `Sessão ${f} de ${t}` : plural(f, "sessão", "sessões")} · Rodízio até ${data(p.fim)}`;
    if (t) pct = Math.min(100, (100 * f) / t);
  } else {
    texto = `${p.semana > p.semanas ? "Terminou" : `Semana ${Math.max(p.semana, 0)} de ${p.semanas}`} · ${data(p.inicio)} – ${data(p.fim)}`;
    pct = (100 * Math.min(Math.max(p.semana, 0), p.semanas)) / p.semanas;
  }
  return `<span class="corta" title="${esc(p.titulo)}">${esc(p.titulo)}</span>
    ${pct !== null ? `<div class="barra"><i style="width:${pct.toFixed(0)}%"></i></div>` : ""}
    <span class="sub corta">${texto}</span>`;
}

/** Treinos feitos no app (com adesão no modo semanal) e a data do último. */
function atividade(a) {
  const p = a.plano;
  let feitos = p ? plural(p.treinos_feitos, "treino", "treinos") : "—";
  if (p && p.modo !== "rodizio" && p.previstos_ate_semana_passada)
    feitos += ` · ${Math.round(100 * Math.min(1, p.treinos_feitos / p.previstos_ate_semana_passada))}%`;
  return `${feitos}<span class="sub">Último: ${data(a.ultimo_treino)}</span>`;
}

const select = (id, opcoes, atual) =>
  `<select id="${id}">${opcoes.map(([v, t]) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;

// ============================================================ 5. Telas
// ---------- Visão geral
function telaGeral() {
  const pedidos = comPedido(), atencao = S.alunos.filter(precisaAtencao), semPersonal = S.alunos.filter((a) => !a.personal_id).length;
  const numero = (n, rotulo, cor, href) => `<a class="numero" href="${href}"><b class="${n ? cor : ""}">${n}</b><span>${rotulo}</span></a>`;
  const contagem = (n) => (n ? `<span class="n">${n}</span>` : "");
  return cabecalho("Visão geral", "Pedidos de treino e quem precisa de atenção") + `
    <section class="numeros">
      ${numero(S.alunos.length, "Alunos", "", linkAlunos())}
      ${numero(pedidos.length, "Pedidos de treino", "c-azul", linkAlunos({ s: "pedido" }))}
      ${numero(contar("ok"), "Em dia", "c-verde", linkAlunos({ s: "ok" }))}
      ${numero(contar("vencendo"), "Vencendo", "c-amarelo", linkAlunos({ s: "vencendo" }))}
      ${numero(contar("vencido"), "Vencidos ou sem treino", "c-vermelho", linkAlunos({ s: "vencido" }))}
      ${numero(semPersonal, "Sem personal", "c-amarelo", linkAlunos({ p: "sem" }))}
    </section>
    <div class="colunas">
      <section>
        <h2 class="sec">🔔 Pedidos de treino novo ${contagem(pedidos.length)}</h2>
        ${pedidos.length ? `<div class="lista destaque">${pedidos.map(itemPedido).join("")}</div>` : `<div class="vazio">Nenhum pedido pendente ✓</div>`}
      </section>
      <section>
        <h2 class="sec">Precisam de atenção ${contagem(atencao.length)}</h2>
        ${atencao.length ? `<div class="lista">${atencao.map(itemAtencao).join("")}</div>` : `<div class="vazio">Todos os alunos estão em dia ✓</div>`}
      </section>
    </div>`;
}

function itemPedido(a) {
  const p = a.pedido;
  return `<div class="item">
    ${avatarEdita("editar-aluno", a.id, a.nome)}
    <div class="txt"><b>${esc(a.nome)}</b> <span class="mudo">pediu em ${data(p.criado_em)}</span>
      <span class="sub">${[a.personal || "Sem personal", p.situacao].filter(Boolean).map(esc).join(" · ")}</span>
      ${p.mensagem ? `<p class="msg">“${esc(p.mensagem)}”</p>` : ""}</div>
    <div class="acoes">
      ${grupoArquivo("registros", a)}
      ${botaoIcone("dispensar", a.id, "fechar", "Dispensar o pedido sem importar treino")}
      ${botao("importar", a.id, "Importar treino", "pri pequeno")}
    </div>
  </div>`;
}

function itemAtencao(a) {
  return `<div class="item">
    <div class="txt">${pessoa(a, esc(a.personal || "Sem personal"))}</div>
    ${chip(a.situacao[0], a.situacao[1])}
    <div class="acoes">${grupoArquivo("registros", a)}${botao("importar", a.id, "Importar treino", "pri pequeno")}</div>
  </div>`;
}

// ---------- Alunos
function telaAlunos(params) {
  const opcoesPersonal = [["", "Todos os personais"], ["sem", "Sem personal"], ...S.personais.map((p) => [p.id, p.nome])];
  const opcoesSituacao = [["", "Todas as situações"], ...Object.entries(SITUACOES).map(([k, [rotulo]]) => [k, rotulo])];
  return cabecalho("Alunos", `<span id="contagem"></span>`, `
      <input id="busca" type="search" placeholder="Buscar nome ou e-mail…" value="${esc(S.busca)}">
      ${select("filtro-p", opcoesPersonal, params.get("p") || "")}
      ${select("filtro-s", opcoesSituacao, params.get("s") || "")}
      <button class="btn pri" data-acao="novo-aluno">${ic("mais")} Novo aluno</button>`) + `
    <div class="grade" role="table" aria-label="Alunos">
      <div class="linha cab" role="row">
        <span role="columnheader">Aluno</span><span role="columnheader">Personal</span><span role="columnheader">Treino</span>
        <span role="columnheader">Situação</span><span role="columnheader">Atividade</span><span role="columnheader"></span>
      </div>
      <div id="linhas-alunos" style="display:contents"></div>
    </div>`;
}

/** Só a lista (a busca redesenha isto sem perder o foco do campo). */
function listarAlunos() {
  const { params } = rota();
  const fp = params.get("p") || "", fs = params.get("s") || "", q = S.busca.trim().toLowerCase();
  const lista = S.alunos
    .filter((a) => !fp || (fp === "sem" ? !a.personal_id : a.personal_id === fp))
    .filter((a) => !SITUACOES[fs] || SITUACOES[fs][1](a))
    .filter((a) => !q || `${a.nome} ${a.email}`.toLowerCase().includes(q))
    .sort((a, b) => !!b.pedido - !!a.pedido || a.nome.localeCompare(b.nome, "pt-BR"));
  $("#contagem").textContent = lista.length === S.alunos.length
    ? plural(S.alunos.length, "aluno cadastrado", "alunos cadastrados")
    : `${lista.length} de ${S.alunos.length} alunos`;
  $("#linhas-alunos").innerHTML = lista.map(linhaAluno).join("") ||
    `<div class="vazia">${S.alunos.length ? "Nenhum aluno com esses filtros." : "Nenhum aluno ainda. Clique em <b>Novo aluno</b>."}</div>`;
}

function linhaAluno(a) {
  return `<div class="linha" role="row">
    <div role="cell" class="c-aluno" data-rot="Aluno">${pessoa(a)}</div>
    <div role="cell" data-rot="Personal">${a.personal_id ? `<span class="corta">${esc(a.personal)}</span>` : chip("semp", "Sem personal")}</div>
    <div role="cell" data-rot="Treino">${treino(a)}</div>
    <div role="cell" data-rot="Situação"><div class="chips">${a.pedido ? chip("pedido", "Pediu treino") : ""}${chip(a.situacao[0], a.situacao[1])}</div></div>
    <div role="cell" data-rot="Atividade">${atividade(a)}</div>
    <div role="cell" class="c-acoes"><div class="acoes">
      ${grupoArquivo("registros", a)}
      ${a.plano ? grupoArquivo("treino", a) : ""}
      ${botao("importar", a.id, "Importar treino", "pri pequeno")}
    </div></div>
  </div>`;
}

function ligarAlunos() {
  listarAlunos();
  $("#busca").addEventListener("input", (e) => { S.busca = e.target.value; listarAlunos(); });
  const filtrar = () => { location.hash = linkAlunos({ p: $("#filtro-p").value, s: $("#filtro-s").value }); };
  $("#filtro-p").addEventListener("change", filtrar);
  $("#filtro-s").addEventListener("change", filtrar);
}

// ---------- Personais
function telaPersonais() {
  const semPersonal = S.alunos.filter((a) => !a.personal_id).length;
  const vazio = S.aviso ? "Crie a tabela de personais (aviso acima) para começar." : "Nenhum personal ainda. Clique em <b>Novo personal</b>.";
  return cabecalho("Personais", "Quem monta os treinos. O nome aparece no app dos alunos de cada um.",
      `<button class="btn pri" data-acao="novo-personal" ${S.aviso ? "disabled" : ""}>${ic("mais")} Novo personal</button>`) +
    (semPersonal ? `<div class="aviso">${plural(semPersonal, "aluno está", "alunos estão")} sem personal. <a href="${linkAlunos({ p: "sem" })}">Ver e vincular</a></div>` : "") +
    (S.personais.length ? `<div class="cards">${S.personais.map(cartaoPersonal).join("")}</div>` : `<div class="vazio">${vazio}</div>`);
}

function cartaoPersonal(p) {
  const alunos = alunosDe(p.id), pedidos = alunos.filter((a) => a.pedido).length, atencao = alunos.filter(precisaAtencao).length;
  const contato = [p.email && `<div>${ic("email")}<span class="corta">${esc(p.email)}</span></div>`, p.telefone && `<div>${ic("fone")}<span>${esc(p.telefone)}</span></div>`].filter(Boolean);
  const numero = (n, um, varios, cor, s) => `<a href="${linkAlunos({ p: p.id, s })}"><b class="${n ? cor : ""}">${n}</b><span>${n === 1 ? um : varios}</span></a>`;
  return `<article class="card">
    <header>${avatarEdita("editar-personal", p.id, p.nome, "pers")}
      <div class="txt"><b class="corta">${esc(p.nome)}</b><span class="sub">Desde ${data(p.criado_em)}</span></div>
    </header>
    <div class="contato">${contato.join("") || `<div>Sem contato cadastrado</div>`}</div>
    <footer>
      ${numero(alunos.length, "aluno", "alunos", "", "")}
      ${numero(pedidos, "pedido", "pedidos", "c-azul", "pedido")}
      ${numero(atencao, "atenção", "atenção", "c-amarelo", "atencao")}
    </footer>
  </article>`;
}

// ---------- Exercícios (catálogo)
function telaExercicios(params) {
  if (S.catalogo === null) return cabecalho("Exercícios", "Catálogo com ID fixo e categorias") +
    `<div class="aviso">Falta a tabela de exercícios no Supabase: rode de novo o <b>site/supabase/schema.sql</b> no SQL Editor (pode rodar quantas vezes quiser) e clique em Atualizar.</div>`;
  const grupos = [["", "Todos os grupos"], ...(S.opcoes_ex.grupo || []).map((g) => [g, g])];
  const semente = !S.catalogo.length && S.semente ? `<div class="aviso semente"><span>Catálogo vazio. O arquivo <b>catalogo/exercicios.json</b> tem ${plural(S.semente, "exercício categorizado", "exercícios categorizados")}: envie e os treinos atuais já ficam ligados a ele.</span>${botao("semente", "", "Enviar catálogo inicial", "pri")}</div>` : "";
  return cabecalho("Exercícios", `<span id="contagem-ex"></span>`, `
      <input id="busca-ex" type="search" placeholder="Buscar nome ou ID…" value="${esc(S.buscaEx)}">
      ${select("filtro-pe", [["", "Todos os personais"], ...S.personais.map((p) => [p.id, p.nome]), ...(S.alunos.some((a) => !a.personal_id) ? [["sem", "Sem personal"]] : [])], params.get("p") || "")}
      ${select("filtro-a", [["", "Todos os alunos"], ...alunosDoFiltro(params.get("p") || "").map((a) => [a.id, a.nome])], params.get("a") || "")}
      ${select("filtro-g", grupos, params.get("g") || "")}
      <button class="btn pri" data-acao="novo-exercicio">${ic("mais")} Novo exercício</button>`) + semente + `
    <div class="grade ex" role="table" aria-label="Exercícios">
      <div class="linha cab" role="row"><span role="columnheader">Exercício</span><span role="columnheader">Grupo</span>
        <span role="columnheader">Equipamento · padrão</span><span role="columnheader">Treinos</span><span role="columnheader"></span></div>
      <div id="linhas-ex" style="display:contents"></div>
    </div>`;
}

// alunos do personal escolhido no filtro ("sem" = sem personal), em ordem de nome
const alunosDoFiltro = (p) => S.alunos.filter((a) => !p || (p === "sem" ? !a.personal_id : a.personal_id === p))
  .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

function listarExercicios() {
  const { params } = rota();
  const g = params.get("g") || "", p = params.get("p") || "", al = params.get("a") || "", q = S.buscaEx.trim().toLowerCase();
  // personal: exercícios do treino ativo de algum aluno dele; aluno: só os do treino dele
  const quem = al ? new Set([al]) : p ? new Set(alunosDoFiltro(p).map((a) => a.id)) : null;
  const lista = S.catalogo.filter((c) => !g || c.grupo === g)
    .filter((c) => !quem || (c.alunos || []).some((id) => quem.has(id)))
    .filter((c) => !q || `${c.nome} ${c.id} ${(c.apelidos || []).join(" ")}`.toLowerCase().includes(q));
  const nf = S.catalogo.filter((c) => (c.imagens_f || []).length).length;
  $("#contagem-ex").textContent = (lista.length === S.catalogo.length ? plural(S.catalogo.length, "exercício", "exercícios") : `${lista.length} de ${S.catalogo.length}`)
    + ` · ${nf} com fotos de mulher`;
  $("#linhas-ex").innerHTML = lista.map((c) => `<div class="linha" role="row">
      <div role="cell" class="c-aluno"><div class="pessoa">${c.imagens && c.imagens[0] ? `<img class="thumb" src="${esc(foto(c.imagens[0]))}" alt="" loading="lazy">` : `<span class="thumb"></span>`}
        <div><div class="nome"><span class="corta">${esc(c.nome)}</span></div><span class="sub corta">${esc(c.id)}${c.unilateral ? " · unilateral" : ""}${(c.imagens_f || []).length ? " · ♀ fotos" : ""}</span></div></div></div>
      <div role="cell" data-rot="Grupo"><span class="corta">${esc(c.grupo)}</span>${c.secundarios && c.secundarios.length ? `<span class="sub corta">+ ${esc(c.secundarios.join(", "))}</span>` : ""}</div>
      <div role="cell" data-rot="Equipamento"><span class="corta">${esc(c.equipamento || "—")}</span><span class="sub corta">${esc([c.padrao, c.tipo].filter(Boolean).join(" · "))}</span></div>
      <div role="cell" data-rot="Treinos">${c.usos ? plural(c.usos, "treino", "treinos") : `<span class="mudo">nenhum</span>`}</div>
      <div role="cell" class="c-acoes"><div class="acoes">${botaoIcone("editar-exercicio", c.id, "editar", "Editar " + c.nome)}</div></div>
    </div>`).join("") || `<div class="vazia">${S.catalogo.length ? "Nenhum exercício com esses filtros." : "Catálogo vazio."}</div>`;
}

function ligarExercicios() {
  if (S.catalogo === null) return;
  listarExercicios();
  $("#busca-ex").addEventListener("input", (e) => { S.buscaEx = e.target.value; listarExercicios(); });
  // filtros no endereço (#/exercicios?p=&a=&g=); trocar o personal limpa o aluno
  const filtrar = (muda) => {
    const ps = new URLSearchParams(rota().params);
    for (const [k, v] of Object.entries(muda)) v ? ps.set(k, v) : ps.delete(k);
    location.hash = "#/exercicios" + (ps.toString() ? "?" + ps : "");
  };
  $("#filtro-pe").addEventListener("change", (e) => filtrar({ p: e.target.value, a: "" }));
  $("#filtro-a").addEventListener("change", (e) => filtrar({ a: e.target.value }));
  $("#filtro-g").addEventListener("change", (e) => filtrar({ g: e.target.value }));
}

// ============================================================ 6. Carregar e desenhar
function desenharMenu(atual) {
  const np = comPedido().length;
  const contagem = { geral: np ? `<span class="n alerta">${np}</span>` : "", alunos: S.alunos.length, personais: S.personais.length, exercicios: (S.catalogo || []).length || "" };
  $("#menu").innerHTML = Object.entries(TELAS).map(([k, titulo]) =>
    `<a href="#/${k}" class="${k === atual ? "on" : ""}" ${k === atual ? 'aria-current="page"' : ""}>${ic(k)}<span>${titulo}</span><span class="n">${contagem[k]}</span></a>`).join("");
  document.title = (np ? `(${np}) ` : "") + "BFIT Admin";
}

function render() {
  const { nome, params } = rota();
  desenharMenu(nome);
  $("#aviso").innerHTML = S.aviso ? `<div class="aviso">${esc(S.aviso)}</div>` : "";
  $("#tela").innerHTML = { geral: telaGeral, alunos: telaAlunos, personais: telaPersonais, exercicios: telaExercicios }[nome](params);
  if (nome === "alunos") ligarAlunos();
  if (nome === "exercicios") ligarExercicios();
}

async function carregar() {
  try {
    Object.assign(S, await api("/api/painel"));
    mostrarErro();
  } catch (e) {
    mostrarErro(e.message);
    return;
  }
  $("#quando").textContent = "Atualizado às " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  render();
  avisarPedidosNovos();
}

/** Pedido que chegou desde a última atualização: toast (e aviso do Windows, se ativado). */
function avisarPedidosNovos() {
  const pedidos = comPedido();
  if (S.pedidosVistos) for (const a of pedidos) if (!S.pedidosVistos.has(a.pedido.id)) {
    toast(`🔔 ${a.nome} pediu um treino novo`);
    if ("Notification" in window && Notification.permission === "granted") new Notification("BFIT: pedido de treino", { body: `${a.nome} pediu um treino novo` });
  }
  S.pedidosVistos = new Set(pedidos.map((a) => a.pedido.id));
}

// ============================================================ 7. Diálogos
// Cada diálogo tem um <form>; enviar() roda a função dele, mostra o erro dentro do diálogo e fecha se der certo.
function abrir(dlg, id = "") {
  dlg.dataset.id = id;
  $(".erro", dlg).textContent = "";
  dlg.showModal();
}
/** Botão "Excluir" no rodapé do diálogo: só aparece ao editar um cadastro que já existe. */
function mostrarExcluir(dlg, item) {
  const b = $("[data-excluir]", dlg);
  b.hidden = !item;
  b.dataset.id = item ? item.id : "";
}
function enviar(seletor, fn) {
  const dlg = $(seletor), form = $("form", dlg), ok = $("[type=submit]", dlg);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    $(".erro", dlg).textContent = "";
    ok.disabled = true;
    try {
      if ((await fn(Object.fromEntries(new FormData(form)), dlg.dataset.id)) !== false) dlg.close();
    } catch (err) {
      $(".erro", dlg).textContent = err.message;
    } finally {
      ok.disabled = seletor === "#dlg-excluir";
    }
  });
}

// ---------- Aluno (novo / editar)
function abrirAluno(a) {
  const dlg = $("#dlg-aluno"), f = $("form", dlg);
  f.reset();
  $("h3", dlg).textContent = a ? `Editar ${a.nome}` : "Novo aluno";
  $(".desc", dlg).textContent = a ? "Altere os dados ou troque o personal." : "Cria a conta do aluno no app. Depois passe para ele o e-mail e a senha para entrar.";
  $("[data-senha-rot]", dlg).textContent = a ? "Nova senha (opcional)" : "Senha provisória";
  $("[data-senha-dica]", dlg).textContent = a ? "Deixe a senha em branco para manter a atual." : "Senha com pelo menos 6 caracteres.";
  f.personal_id.innerHTML = `<option value="">Sem personal</option>` + S.personais.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join("");
  const filtro = rota().params.get("p");
  f.nome.value = a ? a.nome : "";
  f.email.value = a ? a.email : "";
  f.personal_id.value = a ? a.personal_id || "" : acharPersonal(filtro) ? filtro : personalSugerido();
  f.beta_guia.checked = !!(a && (a.beta || []).includes("guia"));
  f.fotos.value = (a && a.fotos) || "";
  mostrarExcluir(dlg, a);
  abrir(dlg, a ? a.id : "");
  f.nome.focus();
}
enviar("#dlg-aluno", async (d, id) => {
  d.beta_guia = !!d.beta_guia;
  if (id) await api(urlAluno("editar", id), d);
  else await api("/api/aluno/criar", d);
  toast(id ? "Aluno atualizado" : `Conta criada: ${d.email}`);
  carregar();
});

// ---------- Personal (novo / editar)
function abrirPersonal(p) {
  const dlg = $("#dlg-personal"), f = $("form", dlg);
  f.reset();
  $("h3", dlg).textContent = p ? `Editar ${p.nome}` : "Novo personal";
  if (p) { f.nome.value = p.nome; f.email.value = p.email || ""; f.telefone.value = p.telefone || ""; }
  mostrarExcluir(dlg, p);
  abrir(dlg, p ? p.id : "");
  f.nome.focus();
}
enviar("#dlg-personal", async (d, id) => {
  await api("/api/personal/salvar", { ...d, id: id || undefined });
  toast(id ? "Personal atualizado" : "Personal cadastrado");
  carregar();
});

// ---------- Importar treino
const lerPlano = (txt) => JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Data de início sugerida: a do treino, se ainda não passou ou se é o treino que o aluno já está fazendo
 *  (correção); senão começa do zero (semanal: na próxima segunda, ou hoje se for segunda; rodízio: hoje).
 *  Dá para trocar no campo. */
function sugerirInicio() {
  const dlg = $("#dlg-importar"), f = $("form", dlg), dica = $("[data-inicio-dica]");
  let p = null;
  try { p = lerPlano(f.json.value); } catch {}
  if (!p || !/^\d{4}-\d{2}-\d{2}$/.test(p.inicio || "")) { f.inicio.value = ""; dica.textContent = ""; return; }
  const a = acharAluno(dlg.dataset.id);
  const mesmo = a && a.plano && p.id_plano && a.plano.id === p.id_plano;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const seg = new Date(hoje); seg.setDate(seg.getDate() + (8 - (seg.getDay() || 7)) % 7);
  const rod = p.modo === "rodizio";
  f.inicio.value = mesmo || p.inicio >= isoLocal(hoje) ? p.inicio : isoLocal(rod ? hoje : seg);
  dica.textContent = mesmo ? "(o treino que o aluno já está fazendo: mantenha a data)"
    : f.inicio.value === p.inicio ? "(a data do treino)"
    : `(o treino colado começava em ${data(p.inicio)}: aqui ele começa do zero${rod ? "" : "; sempre numa segunda"})`;
}

function abrirImportar(a) {
  const dlg = $("#dlg-importar");
  $("form", dlg).reset();
  limparNovos();
  $("h3", dlg).textContent = "Importar treino · " + a.nome;
  abrir(dlg, a.id);
  sugerirInicio();
}
$("#arquivo").addEventListener("change", async (e) => {
  const arq = e.target.files[0];
  if (arq) $("#dlg-importar textarea").value = await arq.text();
  sugerirInicio();
});
$("#dlg-importar textarea").addEventListener("input", () => { sugerirInicio(); limparNovos(); });

// Exercícios do treino que não estão no catálogo: uma linha para cada, com "ligar a um existente" ou "criar novo".
const IMP = { novos: null };
function limparNovos() { IMP.novos = null; const box = $("[data-novos]"); box.hidden = true; box.innerHTML = ""; }
function mostrarNovos(novos) {
  IMP.novos = novos;
  const grupos = S.opcoes_ex.grupo || [];
  const todos = (S.catalogo || []).map((c) => `<option value="ligar:${esc(c.id)}">${esc(c.nome)}</option>`).join("");
  const box = $("[data-novos]");
  box.innerHTML = `<h4>${plural(novos.length, "exercício novo", "exercícios novos")}: o que fazer com ${novos.length === 1 ? "ele" : "cada um"}?</h4>` + novos.map((n, k) => `
    <div class="novo" data-k="${k}">
      <div><b>${esc(n.nome)}</b><span class="sub">${esc(n.id_sugerido)}</span></div>
      <select data-destino>
        <option value="criar">Criar no catálogo (${esc(n.id_sugerido)})</option>
        <optgroup label="Parecidos">${n.sugestoes.map((c) => `<option value="ligar:${esc(c.id)}">É o mesmo que: ${esc(c.nome)}</option>`).join("")}</optgroup>
        <optgroup label="Todos">${todos}</optgroup>
      </select>
      <select data-grupo>${[["", "Grupo principal…"], ...grupos.map((g) => [g, g])].map(([v, t]) => `<option value="${esc(v)}"${v === n.grupo ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
    </div>`).join("");
  box.hidden = false;
  box.querySelectorAll("[data-destino]").forEach((s) => s.addEventListener("change", () => { s.closest(".novo").querySelector("[data-grupo]").hidden = s.value !== "criar"; }));
}
function mapaNovos() {
  const mapa = {};
  for (const linha of document.querySelectorAll("[data-novos] .novo")) {
    const n = IMP.novos[+linha.dataset.k], dest = $("[data-destino]", linha).value;
    if (dest.startsWith("ligar:")) { mapa[n.chave] = { ligar: dest.slice(6) }; continue; }
    const grupo = $("[data-grupo]", linha).value;
    if (!grupo) throw new Error(`Escolha o grupo principal de "${n.nome}" (ou ligue a um exercício que já existe).`);
    mapa[n.chave] = { criar: { id: n.id_sugerido, nome: n.nome.replace(/\s*\(.*?\)\s*/g, " ").trim() || n.nome, grupo,
      ...Object.fromEntries(["equipamento", "padrao", "tipo", "unilateral", "secundarios"].filter((k) => n[k] != null).map((k) => [k, n[k]])) } };
  }
  return mapa;
}
enviar("#dlg-importar", async (d, id) => {
  const a = acharAluno(id);
  let plano;
  try { plano = lerPlano(d.json); }
  catch { throw new Error("O texto não é um JSON válido."); }
  if (!d.inicio) throw new Error("Escolha a data em que o treino começa.");
  if (plano.modo !== "rodizio" && new Date(d.inicio + "T12:00").getDay() !== 1) throw new Error("O treino semanal começa numa segunda-feira: escolha uma segunda.");
  if (!IMP.novos) {  // 1ª vez: confere os exercícios no catálogo; se houver novos, pergunta antes de importar
    const v = await api("/api/treino/verificar", plano);
    if (v.novos.length) { mostrarNovos(v.novos); return false; }
    IMP.novos = [];
  }
  const mapa = mapaNovos();
  if (a.plano && !confirm(`Trocar "${a.plano.titulo}" por "${plano.titulo || "novo treino"}" para ${a.nome}?\nO treino atual fica no histórico.`)) return false;
  const r = await api(urlAluno("importar", id) + "&inicio=" + encodeURIComponent(d.inicio), { plano, mapa });
  limparNovos();
  toast(`Treino importado para ${a.nome}` + (r.pedidos_atendidos ? " · pedido atendido ✓" : ""));
  carregar();
});

// ---------- Exercício do catálogo (novo / editar)
// Dois pares de fotos por exercício: imagens (com homem, o padrão) e imagens_f (com mulher, nos treinos femininos).
const EX = { imagens: [], imagens_f: [], base: "", conj: "imagens" };
const POSICOES = ["Início", "Fim"];
function desenharThumbs() {
  const l = EX[EX.conj];
  const vagas = Math.max(2, l.length);
  $("[data-thumbs]").innerHTML = Array.from({ length: vagas }, (_, k) => `<figure>
      ${l[k] ? `<img src="${esc(foto(l[k]))}" alt=""><button type="button" data-tirar="${k}" aria-label="Tirar foto">✕</button>` : `<span class="vazio">sem foto</span>`}
      <figcaption>${k + 1}. ${POSICOES[k] || "Extra"}<label class="btn">${l[k] ? "Trocar" : "Enviar"}<input type="file" accept="image/*" data-foto="${k}" hidden></label></figcaption>
    </figure>`).join("")
    + (EX.conj === "imagens_f" && !l.length ? `<span class="dica">Sem par com mulher: o treino feminino mostra o par padrão.</span>` : "");
  document.querySelectorAll("[data-conjunto]").forEach((b) => b.classList.toggle("on", b.dataset.conjunto === EX.conj));
}
document.querySelectorAll("[data-conjunto]").forEach((b) => b.addEventListener("click", () => { EX.conj = b.dataset.conjunto; desenharThumbs(); }));
function abrirExercicio(c) {
  const dlg = $("#dlg-exercicio"), f = $("form", dlg), o = S.opcoes_ex;
  f.reset();
  const opcoes = (lista, vazio) => [["", vazio], ...lista.map((v) => [v, v])].map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
  f.grupo.innerHTML = opcoes(o.grupo, "Escolha…");
  f.equipamento.innerHTML = opcoes(o.equipamento, "—");
  f.padrao.innerHTML = opcoes(o.padrao, "—");
  f.tipo.innerHTML = opcoes(o.tipo, "—");
  $("[data-secundarios]", dlg).innerHTML = o.grupo.map((g) => `<label><input type="checkbox" value="${esc(g)}" ${c && (c.secundarios || []).includes(g) ? "checked" : ""}> ${esc(g)}</label>`).join("");
  $("h3", dlg).textContent = c ? `Editar ${c.nome}` : "Novo exercício";
  for (const k of ["nome", "id", "grupo", "equipamento", "padrao", "tipo", "musculo", "explicacao"]) f[k].value = c ? c[k] || "" : "";
  f.unilateral.checked = !!(c && c.unilateral);
  f.id.readOnly = !!c;
  EX.imagens = c ? [...(c.imagens || [])] : [];
  EX.imagens_f = c ? [...(c.imagens_f || [])] : [];
  EX.base = c ? c.base || "" : "";
  EX.conj = "imagens";
  $("[data-apelidos]", dlg).textContent = c && c.apelidos && c.apelidos.length ? "Nomes nos treinos: " + c.apelidos.join(" · ") : "";
  $("[data-base-res]", dlg).innerHTML = "";
  $("[data-base-q]", dlg).value = "";
  desenharThumbs();
  mostrarExcluir(dlg, c);
  abrir(dlg, c ? c.id : "");
  f.nome.focus();
}
// novo exercício: o ID sai do nome
$("#dlg-exercicio [name=nome]").addEventListener("input", (e) => {
  const f = e.target.form;
  if (!f.id.readOnly) f.id.value = e.target.value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
});
$("[data-thumbs]").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tirar]");
  if (b) { EX[EX.conj].splice(+b.dataset.tirar, 1); desenharThumbs(); }
});
async function buscarBase() {
  const q = $("[data-base-q]").value.trim(), res = $("[data-base-res]");
  if (!q) return;
  res.innerHTML = `<span class="dica">Buscando…</span>`;
  try {
    const lista = await api("/api/base?q=" + encodeURIComponent(q));
    res.innerHTML = lista.map((b, k) => `<button type="button" data-base="${k}"><img src="${esc(foto(b.imagens[0] || ""))}" alt="" loading="lazy">${esc(b.nome)}</button>`).join("")
      || `<span class="dica">Nada encontrado. Tente outra palavra em inglês.</span>`;
    res.onclick = (e) => {
      const b = e.target.closest("[data-base]");
      if (!b) return;
      const item = lista[+b.dataset.base];
      EX[EX.conj] = item.imagens.slice(0, 2);
      if (EX.conj === "imagens") EX.base = item.id;
      desenharThumbs();
      toast("Imagens trocadas: salve para valer em todos os treinos");
    };
  } catch (err) { res.innerHTML = `<span class="dica">${esc(err.message)}</span>`; }
}
$("[data-base-buscar]").addEventListener("click", buscarBase);
$("[data-base-q]").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscarBase(); } });
// foto própria: vai para a posição (início/fim) do par que está aberto
$("[data-thumbs]").addEventListener("change", async (e) => {
  if (!e.target.matches("[data-foto]")) return;
  const arq = e.target.files[0], f = $("#dlg-exercicio form"), k = +e.target.dataset.foto, conj = EX.conj;
  e.target.value = "";
  if (!arq) return;
  if (!f.id.value) return toast("Digite o nome (ou o ID) antes de enviar a foto");
  const dataurl = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(arq); });
  try {
    const r = await api("/api/exercicio/foto?id=" + encodeURIComponent(f.id.value), { dataurl });
    const l = EX[conj];
    if (k < l.length) l[k] = r.url; else l.push(r.url);
    desenharThumbs();
    toast("Foto enviada: salve para valer em todos os treinos");
  } catch (err) { $("#dlg-exercicio .erro").textContent = err.message; }
});
enviar("#dlg-exercicio", async (d, id) => {
  const secundarios = [...document.querySelectorAll("[data-secundarios] input:checked")].map((i) => i.value);
  const atual = acharEx(id);
  await api("/api/exercicio/salvar", { ...d, unilateral: !!d.unilateral, secundarios, imagens: EX.imagens, imagens_f: EX.imagens_f, base: EX.base,
    apelidos: atual ? atual.apelidos : [], novo: !id });
  toast(id ? "Exercício atualizado" : "Exercício criado");
  carregar();
});

// ---------- Excluir aluno (pede o e-mail para confirmar)
function abrirExcluir(a) {
  const dlg = $("#dlg-excluir");
  $("form", dlg).reset();
  $("[data-nome]", dlg).textContent = a.nome;
  $("[data-email]", dlg).textContent = a.email;
  $("[type=submit]", dlg).disabled = true;
  abrir(dlg, a.id);
  $("input", dlg).focus();
}
$("#dlg-excluir input").addEventListener("input", (e) => {
  const a = acharAluno($("#dlg-excluir").dataset.id);
  $("#dlg-excluir [type=submit]").disabled = e.target.value.trim().toLowerCase() !== a.email.toLowerCase();
});
enviar("#dlg-excluir", async (d, id) => {
  const a = acharAluno(id);
  await api(urlAluno("excluir", id), {});
  toast(`${a.nome} foi excluído`);
  carregar();
});

// ============================================================ 8. Ações dos botões
const ACOES = {
  "novo-aluno": () => abrirAluno(),
  "editar-aluno": (id) => abrirAluno(acharAluno(id)),
  "excluir-aluno": (id) => { $("#dlg-aluno").close(); abrirExcluir(acharAluno(id)); },
  "importar": (id) => abrirImportar(acharAluno(id)),
  "copiar-registros": (id) => copiar(urlAluno("registros", id), "Registros copiados ✓"),
  "copiar-treino": (id) => copiar(urlAluno("treino", id), "Treino copiado ✓"),
  "dispensar": async (id) => {
    const a = acharAluno(id);
    if (!confirm(`Dispensar o pedido de ${a.nome} sem importar treino?`)) return;
    await api(urlAluno("dispensar", id), {});
    toast("Pedido dispensado");
    carregar();
  },
  "novo-exercicio": () => abrirExercicio(),
  "editar-exercicio": (id) => abrirExercicio(acharEx(id)),
  "excluir-exercicio": async (id) => {
    const c = acharEx(id);
    if (!confirm(`Excluir ${c.nome} do catálogo?`)) return;
    await api("/api/exercicio/excluir?id=" + encodeURIComponent(id), {});
    $("#dlg-exercicio").close();
    toast("Exercício excluído");
    carregar();
  },
  "semente": async () => {
    const r = await api("/api/exercicio/semente", {});
    toast(`Catálogo enviado: ${plural(r.exercicios, "exercício", "exercícios")} · ${plural(r.treinos_ligados, "treino ligado", "treinos ligados")}`);
    carregar();
  },
  "novo-personal": () => abrirPersonal(),
  "editar-personal": (id) => abrirPersonal(acharPersonal(id)),
  "excluir-personal": async (id) => {
    const p = acharPersonal(id), n = alunosDe(id).length;
    if (n) {  // avisa dentro do modal, sem fechar
      $("#dlg-personal .erro").textContent = `${p.nome} tem ${plural(n, "aluno", "alunos")}. Troque o personal deles antes de excluir.`;
      return;
    }
    if (!confirm(`Excluir o personal ${p.nome}?`)) return;
    $("#dlg-personal").close();
    await api("/api/personal/excluir?id=" + encodeURIComponent(id), {});
    toast("Personal excluído");
    carregar();
  },
};

/** Copia para a área de transferência o texto que o servidor devolve (JSON). */
async function copiar(url, msg) {
  const r = await fetch(url);
  const texto = await r.text();
  if (!r.ok) throw new Error(JSON.parse(texto).erro);
  await navigator.clipboard.writeText(texto);
  toast(msg);
}

document.addEventListener("click", async (e) => {
  const fechar = e.target.closest("[data-fechar]");
  if (fechar) return fechar.closest("dialog").close();
  const b = e.target.closest("[data-acao]");
  if (!b || b.disabled) return;
  try {
    await ACOES[b.dataset.acao](b.dataset.id);
  } catch (err) {
    mostrarErro(err.message);
    toast(err.message);
  }
});

// ============================================================ 9. Início
$("#atualizar").addEventListener("click", carregar);
window.addEventListener("hashchange", render);
if ("Notification" in window && Notification.permission === "default") {
  $("#avisos").hidden = false;
  $("#avisos").addEventListener("click", async () => { if ((await Notification.requestPermission()) !== "default") $("#avisos").hidden = true; });
}
// atualiza a cada minuto, menos com um diálogo aberto ou alguém digitando na busca
setInterval(() => { if (!$("dialog[open]") && document.activeElement?.id !== "busca") carregar(); }, 60000);
carregar();
