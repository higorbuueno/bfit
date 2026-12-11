// Lê o JSON do plano (o mesmo do PDF, preparado com preparar_app.py) e calcula semanas, datas e cargas.

const DIA_MS = 86400000;
export const DIAS_CURTO = ["", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const DIAS_LONGO = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const NOMES = { segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6, domingo: 7 };
const PADRAO_12_10_8 = [
  { alvo: "12", nota: "carga moderada: pega o ritmo e a técnica" },
  { alvo: "10", nota: "sobe a carga em relação à 1ª" },
  { alvo: "8", nota: "a mais pesada, perto da falha (sobram 0 a 2), técnica limpa" },
];

const semAcento = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ---- datas (sempre em dia local, sem hora)
export function dataISO(d) {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function deISO(s) { const [a, m, d] = s.split("-").map(Number); return new Date(a, m - 1, d); }
export function hoje() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
const diasEntre = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DIA_MS);
export const diaSemanaISO = (d) => ((d.getDay() + 6) % 7) + 1;
export const fmtData = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

// ---- validação e normalização
export function validar(p) {
  if (!p || typeof p !== "object") throw new Error("Arquivo vazio ou inválido.");
  if (p.formato === "treino-registros") throw new Error("Esse arquivo é de registros (exportado do site). Para importar treino, cole o treino que seu personal mandou.");
  if (!Array.isArray(p.dias) || !p.dias.length) throw new Error("O arquivo não tem a lista de dias de treino.");
  if (!p.inicio || !/^\d{4}-\d{2}-\d{2}$/.test(p.inicio)) throw new Error("O plano não tem a data de início (campo \"inicio\", AAAA-MM-DD).");
  for (const d of p.dias) {
    if (!rodizio(p) && !d.dia_semana && !NOMES[semAcento(d.nome).split(/[\s-]/)[0]]) throw new Error("Dia sem dia da semana: " + d.nome);
    if (!Array.isArray(d.exercicios)) throw new Error("Dia sem exercícios: " + d.nome);
  }
  return true;
}

export function descansoSeg(txt) {
  const t = semAcento(txt);
  const nums = (t.match(/\d+(?:[.,]\d+)?/g) || []).map((n) => parseFloat(n.replace(",", ".")));
  if (!nums.length) return 90;
  const media = nums.length > 1 ? (nums[0] + nums[1]) / 2 : nums[0];
  const seg = /min/.test(t) ? media * 60 : media;
  return Math.max(15, Math.round(seg / 15) * 15);
}

function series(ex) {
  if (!ex.series) return PADRAO_12_10_8.map((s, i) => ({ ...s, meta: meta(s.alvo, ex.unidade, i) }));
  const n = parseInt(ex.series, 10);
  const reps = Array.isArray(ex.reps) ? ex.reps : Array(n).fill(ex.reps || "");
  const notas = ex.notas_series || [];
  return Array.from({ length: n }, (_, i) => {
    const alvo = String(reps[i] ?? reps[reps.length - 1] ?? "");
    return { alvo, nota: notas[i] || "", meta: meta(alvo, ex.unidade, i) };
  });
}

// Fotos: o .app.json guarda só "Pasta/0.jpg" (texto mais curto para caber numa mensagem do WhatsApp).
const FOTOS = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";
const foto = (src) => (/^(https?:|data:|\/)/.test(src) ? src : FOTOS + src);

// ---- meta da série ("8–12 por perna", "20–30 s por lado", "40 s a 1 min"): número em destaque,
// complemento curto embaixo e o texto inteiro numa linha à parte quando não cabe.
// tempo = exercício por tempo (segundos no lugar de reps, sem RIR); seg = metas em segundos (para o cronômetro).
const CURTOS = { "por perna": "/perna", "por lado": "/lado", "por braço": "/braço", "cada lado": "/lado", "cada perna": "/perna" };
export function meta(alvo, unidade, j = 0) {
  const txt = String(alvo ?? "").trim();
  const lista = txt.match(/^(\d+(?:\s*,\s*\d+)*\s+e\s+\d+)\b/);  // "8, 6 e 4": uma meta por série
  if (lista) {
    const nums = lista[1].split(/\s*,\s*|\s+e\s+/);
    return { num: nums[Math.min(j, nums.length - 1)], rot: "reps", nota: txt, tempo: false, seg: [] };
  }
  const m = txt.match(/^(\d+(?:[.,]\d+)?(?:\s*(?:[–-]|a)\s*\d+(?:[.,]\d+)?)?(?:\s*\+\s*\d+)*)\s*(.*)$/);
  if (!m) return { num: txt ? "•" : "–", rot: txt ? "meta" : "reps", nota: txt, tempo: unidade === "s", seg: [] };
  let num = m[1].replace(/\s*-\s*/g, "–").replace(/\s+a\s+/g, "–"), resto = m[2];
  const un = num.includes("+") ? null : resto.match(/^(s|seg|segundos?|min|minutos?)\b\.?\s*/i);  // "12+3s" = reps + pausa
  const tempo = unidade === "s" || !!un;
  if (un) resto = resto.slice(un[0].length);
  const mult = un && /^min/i.test(un[1]) ? 60 : 1;
  const seg = tempo ? num.split(/[–+]/).map((n) => Math.round(parseFloat(n.replace(",", ".")) * mult)).filter((n) => n > 0) : [];
  const curto = CURTOS[semAcento(resto).replace(/[.,;]$/, "")] || (resto.length <= 7 && /^[\p{L} ]*$/u.test(resto) ? resto : "");
  const base = tempo ? (mult === 60 ? "min" : "seg") : "reps";
  return {
    num, tempo, seg,
    rot: curto ? (curto.startsWith("/") ? (tempo ? "s" : "") + curto : curto) : base,  // "8–12" + "/perna"
    nota: resto && !curto ? txt : "",   // complemento comprido: vai inteiro numa linha embaixo
  };
}

// ---- ritmo da repetição (modo guia): "sobe 3, segura 1, desce 1" -> fases com nome, segundos e direção
export function cadencia(txt) {
  if (!txt) return null;
  const fases = [...String(txt).matchAll(/([\p{L}]+)\s*(\d+(?:[.,]\d+)?)\s*s?/gu)].map(([, nome, s]) => {
    const n = semAcento(nome);
    const dir = /^(sob|sub|empurr|pux|levant|contra|estend|flexion)/.test(n) ? 1
      : /^(desc|volt|abaix|baix|solt|along)/.test(n) ? -1 : 0;
    return { nome: nome[0].toUpperCase() + nome.slice(1).toLowerCase(), seg: parseFloat(s.replace(",", ".")), dir };
  }).filter((f) => f.seg > 0);
  return fases.length ? fases : null;
}

// cat = catálogo de exercícios ({ex_id: dados}): as imagens vêm de lá (trocou no painel, muda em todos os treinos);
// nome, músculo e explicação ficam os do treino, e o catálogo só completa o que faltar.
// fem: treino feminino usa o par de fotos com mulher (imagens_f) quando o exercício tem; senão, o par padrão.
function exercicio(ex, extra = {}, cat = {}, fem = false) {
  const ss = series(ex);
  const c = (ex.ex_id && cat[ex.ex_id]) || {};
  const fotosCat = fem && c.imagens_f && c.imagens_f.length ? c.imagens_f : c.imagens;
  return {
    ex_id: ex.ex_id || null,
    unidade: ex.unidade === "s" ? "s" : null,
    cadencia: ex.cadencia || "",
    nome: ex.nome,
    musculo: ex.musculo || c.musculo || "",
    descanso: ex.descanso || "",
    descansoSeg: descansoSeg(ex.descanso || ""),
    explicacao: ex.explicacao || c.explicacao || "",
    imagens: ((fotosCat && fotosCat.length ? fotosCat : ex.imagens) || []).map(foto),
    biset: !!ex.biset,
    series: ss,
    tempo: ex.unidade === "s" || ss.every((x) => x.meta.tempo),  // por tempo: segundos no lugar de reps, sem RIR
    ...extra,
  };
}

// Rodízio: os treinos (A, B, C...) seguem em sequência, sem dia fixo da semana.
// Cada treino feito é uma "sessão" numerada; no lugar do dia da semana, usa-se a posição do treino (1 = primeiro).
export const rodizio = (p) => p.modo === "rodizio";
const letraDe = (d, i) => d.letra || (String(d.nome || "").match(/\b([A-Z])\s*$/) || [])[1] || String.fromCharCode(65 + i);

// Treino feminino: campo "sexo": "f" (o agente e o painel põem) ou "feminino" no título.
export const ehFeminino = (p) => (p.sexo ? p.sexo === "f" : /feminin/i.test(p.titulo || ""));

export function normalizar(p, cat = {}, fotos = "") {
  const fem = fotos ? fotos === "f" : ehFeminino(p);
  const rod = rodizio(p);
  const dias = p.dias.map((d, idx) => {
    const ds = rod ? idx + 1 : d.dia_semana || NOMES[semAcento(d.nome).split(/[\s-]/)[0]];
    const itens = [...d.exercicios, ...(d.abs || [])].map((e) => exercicio(e, {}, cat, fem));
    const c = d.circuito;
    if (c && c.itens) {
      const rod = c.rodadas || 2;
      c.itens.forEach((it, i) => {
        const ultimo = i === c.itens.length - 1;
        itens.push(exercicio(
          { ex_id: it.ex_id, unidade: it.unidade, cadencia: it.cadencia, nome: it.nome, imagens: it.imagens, musculo: "Circuito", explicacao: c.explicacao, series: rod, reps: it.reps, descanso: ultimo ? "1 min" : "0 s" },
          { circuito: c.nome, circuitoPos: `${i + 1}/${c.itens.length}`, descansoSeg: ultimo ? 60 : 0 },
          cat, fem,
        ));
      });
    }
    if (rod) return { dia_semana: ds, nome: d.nome || `Treino ${letraDe(d, idx)}`, letra: letraDe(d, idx), foco: d.foco || "", itens };
    return { dia_semana: ds, nome: DIAS_LONGO[ds], foco: d.foco || "", itens };
  });
  if (!rod) dias.sort((a, b) => a.dia_semana - b.dia_semana);
  const per = p.periodizacao || null;
  const r = p.rodizio || {};
  const prim = rod ? Math.max(0, dias.findIndex((d) => semAcento(d.letra) === semAcento(r.proximo || ""))) + 1 : null;
  return {
    modo: rod ? "rodizio" : "semanal",
    rodizio: rod ? {
      total: parseInt(r.sessoes_total, 10) || null,          // ex.: 50 sessões no contrato da academia
      antes: parseInt(r.sessoes_feitas_antes, 10) || 0,      // sessões feitas antes de usar o site
      primeiro: prim,                                        // posição do treino que vem primeiro no site
      validade: r.validade && /^\d{4}-\d{2}-\d{2}$/.test(r.validade) ? deISO(r.validade) : null,
    } : null,
    id: p.id_plano || `${semAcento(p.titulo || "plano").replace(/[^a-z0-9]+/g, "-").slice(0, 40)}-${p.inicio}`,
    titulo: p.titulo || "Treino",
    subtitulo: p.subtitulo || "",
    inicio: deISO(p.inicio),
    semanas: p.semanas || (per ? per.linhas.length : 12),
    regras: p.regras || [],
    periodizacao: per,
    dias,
  };
}

// ---- semanas e datas
export function semanaDe(plano, d = hoje()) { return Math.floor(diasEntre(plano.inicio, d) / 7) + 1; }
export function dataDoDia(plano, semana, ds) {
  const d = new Date(plano.inicio);
  d.setDate(d.getDate() + (semana - 1) * 7 + (ds - 1));
  return d;
}
export function linhaPeriodizacao(plano, semana) {
  const per = plano.periodizacao;
  if (!per) return null;
  const linha = per.linhas.find((l) => parseInt(l[0], 10) === semana) || per.linhas[semana - 1];
  if (!linha) return null;
  return per.colunas.map((c, i) => ({ coluna: c, valor: linha[i] ?? "" }));
}
// No rodízio, "semana" é o número da sessão e "ds" a posição do treino.
export const idSessao = (plano, semana, ds) => plano.modo === "rodizio" ? `${plano.id}_n${semana}_t${ds}` : `${plano.id}_s${semana}_d${ds}`;

// Onde o rodízio está: sessão em andamento hoje, número da próxima sessão e qual treino vem.
// Uma sessão "conta" quando foi concluída ou quando ficou pela metade num dia que já passou.
export function estadoRodizio(plano, sessoes) {
  const r = plano.rodizio, n = plano.dias.length, hj = dataISO(hoje());
  const doPlano = sessoes.filter((s) => s.dados.plano_id === plano.id && s.dados.sessao);
  const comSerie = (s) => s.dados.exercicios.some((e) => e.series.some((x) => x.feito));
  const contam = doPlano
    .filter((s) => s.dados.status === "concluido" || (comSerie(s) && s.dados.data < hj))
    .sort((a, b) => a.dados.sessao - b.dados.sessao || (a.dados.fim || a.dados.inicio || "").localeCompare(b.dados.fim || b.dados.inicio || ""));
  const atual = doPlano.filter((s) => s.dados.status !== "concluido" && comSerie(s) && s.dados.data === hj)
    .sort((a, b) => b.dados.sessao - a.dados.sessao)[0] || null;
  const ultima = contam[contam.length - 1] || null;
  const numeros = new Set(contam.map((s) => s.dados.sessao));
  const ultimaPorTreino = {};
  for (const s of contam) ultimaPorTreino[s.dados.dia_semana] = s.dados.data;
  return {
    atual,
    numero: atual ? atual.dados.sessao : Math.max(r.antes, ...numeros) + 1,
    ds: atual ? atual.dados.dia_semana : ultima ? (ultima.dados.dia_semana % n) + 1 : r.primeiro,
    feitas: r.antes + numeros.size,
    hoje: contam.filter((s) => s.dados.status === "concluido" && s.dados.data === hj),
    ultimaPorTreino,
  };
}

// ---- histórico de cargas
// Última vez em que o exercício foi feito com carga anotada, antes da sessão atual.
// exId (catálogo): acha o mesmo exercício mesmo com outro nome no treino ("Cadeira abdutora (aparelho 27)").
export function ultimaVez(sessoes, nome, idAtual, exId = null) {
  const n = semAcento(nome);
  const lista = sessoes
    .filter((s) => s.id !== idAtual)
    .map((s) => ({ s, ex: (s.dados.exercicios || []).find((e) => (exId && e.ex_id === exId) || semAcento(e.nome) === n) }))
    .filter((x) => x.ex && x.ex.series.some((r) => r.feito && (r.kg != null || r.reps != null)))
    .sort((a, b) => (b.s.dados.fim || b.s.dados.data || "").localeCompare(a.s.dados.fim || a.s.dados.data || ""));
  if (!lista.length) return null;
  const { s, ex } = lista[0];
  return { semana: s.dados.semana, sessao: s.dados.sessao || null, data: s.dados.data, series: ex.series.filter((r) => r.feito) };
}

// Estimativa de 1RM (Epley), usada só para comparar progresso entre semanas.
export const e1rm = (kg, reps) => (kg && reps ? kg * (1 + reps / 30) : 0);
