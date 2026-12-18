# -*- coding: utf-8 -*-
"""Painel admin do BFIT, só no seu PC.
Uso:  python admin.py      (abre http://127.0.0.1:8790)

Fala com o Supabase usando a Secret key, que fica só aqui (config.local.json) e nunca vai para o navegador.
O Supabase recusa a Secret key vinda de navegador, por isso a página (pasta web/) conversa com este servidor.
Só a biblioteca padrão do Python.

Seções deste arquivo:
  1. Configuração e acesso ao Supabase
  2. Personais (tabela "personais", só o painel acessa)
  3. Alunos (contas do Supabase Auth; o personal fica em app_metadata)
  4. Pedidos de treino novo
  4b. Catálogo de exercícios (ID fixo, categorias, imagens; o treino aponta para ele pelo ex_id)
  5. Treinos: situação de cada aluno, registros e importação
  6. Dados da página
  7. Servidor HTTP (rotas no fim do arquivo)
"""
import json, os, re, sys, datetime, unicodedata, urllib.request, urllib.error, urllib.parse, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(AQUI, "web")
PORTA = 8790
CFG_PATH = os.path.join(AQUI, "config.local.json")


# ============================================================ 1. Configuração e acesso ao Supabase
def cfg():
    try:
        c = json.load(open(CFG_PATH, encoding="utf8"))
    except FileNotFoundError:
        raise RuntimeError("Falta o arquivo admin/config.local.json (veja o LEIA-ME.md).")
    if not c.get("url") or not str(c.get("secret_key", "")).startswith("sb_secret_"):
        raise RuntimeError("Preencha url e secret_key (sb_secret_...) em admin/config.local.json.")
    return c["url"].rstrip("/"), c["secret_key"]


SCHEMA = "fit"  # o projeto Supabase é do bworld inteiro; as tabelas do treino ficam no schema "fit"


def supa(metodo, caminho, corpo=None, extra=None):
    url, chave = cfg()
    h = {"apikey": chave, "Authorization": "Bearer " + chave, "Content-Type": "application/json"}
    if caminho.startswith("/rest/v1/"):  # tabelas: diz em qual schema (leitura usa Accept-, escrita Content-Profile)
        h["Accept-Profile" if metodo in ("GET", "HEAD") else "Content-Profile"] = SCHEMA
    h.update(extra or {})
    dados = json.dumps(corpo).encode() if corpo is not None else None
    req = urllib.request.Request(url + caminho, data=dados, headers=h, method=metodo)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            txt = r.read().decode()
            return json.loads(txt) if txt else None
    except urllib.error.HTTPError as e:
        raise RuntimeError("Supabase %s: %s" % (e.code, e.read().decode()[:300]))


Q = lambda s: urllib.parse.quote(str(s))
EMAIL_OK = lambda s: bool(re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", s or ""))
UPSERT = {"Prefer": "resolution=merge-duplicates,return=minimal"}
FALTA_TABELA = ("Falta a tabela de personais no Supabase: rode o supabase/schema.sql no SQL Editor "
                "(pode rodar quantas vezes quiser) e clique em Atualizar.")


def sem_tabela(e):
    """Erro do Supabase de tabela que ainda não existe (schema.sql não rodado)."""
    return "PGRST205" in str(e) or "42P01" in str(e)


def slug(s):
    """Texto seguro para nome de arquivo: "Naila Souza" -> "naila-souza"."""
    return "".join(c if c.isalnum() else "-" for c in (s or "aluno").lower())[:30]


def hoje():
    return datetime.date.today()


def agora():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def tabela(t, user_id=None):
    """Linhas de uma tabela do app (planos, sessoes, medidas, pedidos), de todos ou de um aluno."""
    q = "/rest/v1/%s?select=user_id,id,dados,atualizado_em&excluido=eq.false" % t
    if user_id:
        q += "&user_id=eq." + Q(user_id)
    try:
        return supa("GET", q) or []
    except RuntimeError as e:
        if t == "pedidos" and sem_tabela(e):  # pedidos ainda não criada: o painel segue sem pedidos
            return []
        raise


# ============================================================ 2. Personais
def personais_lista():
    try:
        return supa("GET", "/rest/v1/personais?select=id,nome,email,telefone,criado_em&excluido=eq.false&order=nome") or []
    except RuntimeError as e:
        raise RuntimeError(FALTA_TABELA) if sem_tabela(e) else e


def personal_por_id(pid):
    if not pid:
        return None
    r = supa("GET", "/rest/v1/personais?select=id,nome&excluido=eq.false&id=eq." + Q(pid))
    if not r:
        raise RuntimeError("Personal não encontrado.")
    return r[0]


def salvar_personal(d):
    """Cria (sem id) ou edita um personal. Se o nome mudou, atualiza o nome no app dos alunos dele."""
    nome = (d.get("nome") or "").strip()[:60]
    if not nome:
        raise RuntimeError("Digite o nome do personal.")
    email = (d.get("email") or "").strip().lower()
    if email and not EMAIL_OK(email):
        raise RuntimeError("E-mail inválido.")
    campos = {"nome": nome, "email": email or None, "telefone": (d.get("telefone") or "").strip()[:30] or None}
    rep = {"Prefer": "return=representation"}
    if not d.get("id"):
        personais_lista()  # se a tabela não existe, avisa o que fazer
        return supa("POST", "/rest/v1/personais", campos, rep)[0]
    p = (supa("PATCH", "/rest/v1/personais?id=eq." + Q(d["id"]), campos, rep) or [None])[0]
    if not p:
        raise RuntimeError("Personal não encontrado.")
    for u in usuarios():
        if app_meta(u).get("personal_id") == p["id"] and app_meta(u).get("personal") != p["nome"]:
            vincular(u["id"], p)
    return p


def excluir_personal(pid):
    n = sum(1 for u in usuarios() if app_meta(u).get("personal_id") == pid)
    if n:
        raise RuntimeError("Esse personal tem %d aluno%s. Troque o personal deles antes de excluir." % (n, "" if n == 1 else "s"))
    supa("PATCH", "/rest/v1/personais?id=eq." + Q(pid), {"excluido": True}, {"Prefer": "return=minimal"})
    return {"ok": True}


# ============================================================ 3. Alunos
def usuarios():
    return (supa("GET", "/auth/v1/admin/users?per_page=1000") or {}).get("users", [])


def app_meta(u):
    return u.get("app_metadata") or {}


def nome_aluno(user_id):
    u = supa("GET", "/auth/v1/admin/users/" + Q(user_id)) or {}
    return (u.get("user_metadata") or {}).get("nome") or u.get("email", "")


def vincular(user_id, p):
    """Grava no cadastro do aluno (app_metadata, que só a Secret key altera) o id e o nome do personal.
    O app do aluno mostra o nome; p=None desvincula."""
    supa("PUT", "/auth/v1/admin/users/" + Q(user_id),
         {"app_metadata": {"personal_id": p["id"] if p else None, "personal": p["nome"] if p else None}})


def dados_aluno(d, novo):
    nome = (d.get("nome") or "").strip()[:40]
    email = (d.get("email") or "").strip().lower()
    senha = d.get("senha") or ""
    if not nome:
        raise RuntimeError("Digite o nome do aluno.")
    if not EMAIL_OK(email):
        raise RuntimeError("Digite um e-mail válido.")
    if (novo or senha) and len(senha) < 6:
        raise RuntimeError("A senha precisa ter pelo menos 6 caracteres.")
    p = personal_por_id(d.get("personal_id"))
    corpo = {"email": email, "email_confirm": True, "user_metadata": {"nome": nome},
             "app_metadata": {"personal_id": p["id"] if p else None, "personal": p["nome"] if p else None,
                              # recursos em teste, ligados aluno por aluno no painel (ex.: ["guia"])
                              "beta": ["guia"] if d.get("beta_guia") else [],
                              # fotos dos exercícios: "f" (mulher), "m" (homem) ou "" (pelo treino: campo sexo/título)
                              "fotos": d.get("fotos") if d.get("fotos") in ("f", "m") else ""}}
    if senha:
        corpo["password"] = senha
    return corpo


def _conta(metodo, caminho, corpo):
    try:
        return supa(metodo, caminho, corpo)
    except RuntimeError as e:
        if "already" in str(e) or "email_exists" in str(e):
            raise RuntimeError("Já existe uma conta com esse e-mail.")
        raise


def criar_aluno(d):
    u = _conta("POST", "/auth/v1/admin/users", dados_aluno(d, True))
    return {"ok": True, "id": u["id"]}


def editar_aluno(user_id, d):
    _conta("PUT", "/auth/v1/admin/users/" + Q(user_id), dados_aluno(d, False))
    return {"ok": True}


def excluir_aluno(user_id):
    """Apaga a conta; as tabelas apagam os dados dela junto (on delete cascade)."""
    supa("DELETE", "/auth/v1/admin/users/" + Q(user_id))
    return {"ok": True}


# ============================================================ 4. Pedidos de treino novo
def pedidos_abertos(user_id=None):
    return sorted([p for p in tabela("pedidos", user_id) if (p["dados"] or {}).get("status") == "aberto"],
                  key=lambda p: p["dados"].get("criado_em") or "")


def fechar_pedidos(user_id, status, extra=None):
    """Marca os pedidos abertos do aluno: "atendido" ao importar treino, "dispensado" pelo botão."""
    t = agora()
    linhas = [{"user_id": user_id, "id": p["id"], "atualizado_em": t, "excluido": False,
               "dados": {**p["dados"], "status": status, status + "_em": t, **(extra or {})}}
              for p in pedidos_abertos(user_id)]
    if linhas:
        supa("POST", "/rest/v1/pedidos?on_conflict=user_id,id", linhas, UPSERT)
    return len(linhas)


# ============================================================ 4b. Catálogo de exercícios
# Cada exercício tem um ID fixo ("cadeira-abdutora") e categorias para estatísticas. O treino guarda o ex_id em
# cada exercício; o app troca as imagens pelas do catálogo (mudou aqui, muda em todos os treinos). O nome no
# treino continua o do treino ("Cadeira abdutora (aparelho 27)"). O agente que monta os treinos lê o arquivo
# catalogo/exercicios.json, que o painel reescreve a cada mudança, para usar sempre os mesmos IDs.
CATALOGO_ARQ = os.path.join(os.path.dirname(AQUI), "catalogo", "exercicios.json")
BASE_URL = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/"
BASE_CACHE = os.path.join(AQUI, ".cache", "free-exercise-db.json")
FALTA_CATALOGO = ("Falta a tabela de exercícios no Supabase: rode de novo o supabase/schema.sql no SQL Editor "
                  "(pode rodar quantas vezes quiser) e clique em Atualizar.")
GRUPOS = ["Quadríceps", "Glúteo", "Posterior de coxa", "Adutores", "Panturrilha", "Costas", "Peito", "Ombro anterior",
          "Ombro lateral", "Ombro posterior", "Bíceps", "Tríceps", "Antebraço", "Trapézio", "Abdômen", "Lombar", "Mobilidade"]
OPCOES_EX = {
    "grupo": GRUPOS,
    "equipamento": ["Barra", "Halter", "Máquina", "Polia", "Smith", "Peso corporal", "Kettlebell", "Elástico", "Outro"],
    "padrao": ["Agachar", "Afundo", "Dobradiça de quadril", "Extensão de quadril", "Abdução de quadril", "Adução de quadril",
               "Extensão de joelho", "Flexão de joelho", "Flexão plantar", "Empurrar horizontal", "Empurrar vertical",
               "Puxar horizontal", "Puxar vertical", "Adução horizontal", "Abdução horizontal", "Abdução de ombro",
               "Flexão de ombro", "Flexão de cotovelo", "Extensão de cotovelo", "Core", "Carregar", "Mobilidade"],
    "tipo": ["Composto", "Isolado"],
}
CAMPOS_EX = ("nome", "base", "imagens", "imagens_f", "musculo", "explicacao", "grupo", "secundarios", "equipamento", "padrao",
             "tipo", "unilateral", "apelidos")
ID_EX = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
chave_nome = lambda s: re.sub(r"\s+", " ", "".join(
    c for c in unicodedata.normalize("NFD", (s or "").lower()) if not unicodedata.combining(c))).strip()


def catalogo():
    """{id: exercício}; None se a tabela ainda não existe."""
    try:
        linhas = supa("GET", "/rest/v1/exercicios?select=id,dados&excluido=eq.false") or []
    except RuntimeError as e:
        if sem_tabela(e):
            return None
        raise
    return {r["id"]: {**r["dados"], "id": r["id"]} for r in linhas}


def exportar_catalogo(cat):
    """Arquivo que o agente lê para montar treinos com os IDs do catálogo.
    Catálogo vazio no Supabase não apaga o arquivo: ele é a semente que o painel envia na primeira vez."""
    if not cat:
        return
    os.makedirs(os.path.dirname(CATALOGO_ARQ), exist_ok=True)
    lista = [{"id": i, **{k: c.get(k) for k in CAMPOS_EX}} for i, c in sorted(cat.items())]
    with open(CATALOGO_ARQ, "w", encoding="utf8") as f:
        json.dump(lista, f, ensure_ascii=False, indent=1)


def limpar_exercicio(d):
    """Valida e normaliza um exercício (vindo do painel ou de um treino)."""
    eid = (d.get("id") or "").strip()
    if not ID_EX.match(eid):
        raise RuntimeError("ID inválido: use só letras minúsculas, números e hífen (ex.: cadeira-abdutora).")
    nome = (d.get("nome") or "").strip()[:80]
    if not nome:
        raise RuntimeError("Digite o nome do exercício.")
    if d.get("grupo") not in GRUPOS:
        raise RuntimeError("Escolha o grupo muscular principal de %s." % nome)
    for k in ("equipamento", "padrao", "tipo"):
        if d.get(k) and d[k] not in OPCOES_EX[k]:
            raise RuntimeError("Valor inválido em %s: %s" % (k, d[k]))
    lista = lambda v: [str(x).strip() for x in (v or []) if str(x).strip()]
    return eid, {
        # imagens = par padrão (posição inicial e final); imagens_f = par com mulher, usado nos treinos femininos
        "nome": nome, "base": (d.get("base") or "").strip(), "imagens": lista(d.get("imagens"))[:4],
        "imagens_f": lista(d.get("imagens_f"))[:2],
        "musculo": (d.get("musculo") or "").strip()[:120], "explicacao": (d.get("explicacao") or "").strip()[:2000],
        "grupo": d["grupo"], "secundarios": [g for g in lista(d.get("secundarios")) if g in GRUPOS and g != d["grupo"]],
        "equipamento": d.get("equipamento") or "", "padrao": d.get("padrao") or "", "tipo": d.get("tipo") or "",
        "unilateral": bool(d.get("unilateral")), "apelidos": sorted(set(lista(d.get("apelidos"))) - {nome}),
    }


def gravar_exercicios(itens):
    """itens = [(id, dados)]. Grava e reescreve o arquivo do catálogo."""
    t = agora()
    supa("POST", "/rest/v1/exercicios?on_conflict=id",
         [{"id": i, "dados": d, "atualizado_em": t, "excluido": False} for i, d in itens], UPSERT)
    exportar_catalogo(catalogo())


def salvar_exercicio(d):
    cat = catalogo()
    if cat is None:
        raise RuntimeError(FALTA_CATALOGO)
    eid, dados = limpar_exercicio(d)
    dados["imagens"], dados["imagens_f"] = espelhar(dados["imagens"]), espelhar(dados["imagens_f"])
    if d.get("novo") and eid in cat:
        raise RuntimeError("Já existe um exercício com o ID %s." % eid)
    if not d.get("novo") and eid not in cat:
        raise RuntimeError("Exercício não encontrado.")
    gravar_exercicios([(eid, dados)])
    return {"ok": True, "id": eid}


def exercicios_do_plano(plano):
    """Todos os exercícios de um treino (os do dia, os de abdômen e os itens de circuito)."""
    for d in plano.get("dias") or []:
        yield from d.get("exercicios") or []
        yield from d.get("abs") or []
        yield from (d.get("circuito") or {}).get("itens") or []


def usos_exercicios():
    """{ex_id: quantos treinos ativos usam}."""
    n = {}
    for p in tabela("planos"):
        if (p["dados"] or {}).get("ativo"):
            for i in {e.get("ex_id") for e in exercicios_do_plano(p["dados"]["plano"]) if e.get("ex_id")}:
                n[i] = n.get(i, 0) + 1
    return n


def excluir_exercicio(eid):
    n = usos_exercicios().get(eid, 0)
    if n:
        raise RuntimeError("Esse exercício está em %d treino%s ativo%s. Troque nos treinos antes de excluir." % (n, "" if n == 1 else "s", "" if n == 1 else "s"))
    supa("PATCH", "/rest/v1/exercicios?id=eq." + Q(eid), {"excluido": True, "atualizado_em": agora()}, {"Prefer": "return=minimal"})
    exportar_catalogo(catalogo())
    return {"ok": True}


def por_nome(cat):
    """Nome e apelidos (sem acento, minúsculo) -> id."""
    m = {}
    for i, c in cat.items():
        for n in [c.get("nome")] + (c.get("apelidos") or []):
            m.setdefault(chave_nome(n), i)
    return m


def ligar_treinos():
    """Põe o ex_id nos exercícios dos treinos ativos que ainda não têm (pelo nome ou apelido). Devolve quantos treinos mudaram."""
    cat = catalogo() or {}
    nomes, t, linhas = por_nome(cat), agora(), []
    for p in tabela("planos"):
        if not (p["dados"] or {}).get("ativo"):
            continue
        mudou = False
        for e in exercicios_do_plano(p["dados"]["plano"]):
            i = nomes.get(chave_nome(e.get("nome")))
            if i and e.get("ex_id") not in cat:
                e["ex_id"], mudou = i, True
        if mudou:
            linhas.append({"user_id": p["user_id"], "id": p["id"], "dados": p["dados"], "atualizado_em": t, "excluido": False})
    if linhas:
        supa("POST", "/rest/v1/planos?on_conflict=user_id,id", linhas, UPSERT)
    return len(linhas)


def enviar_semente():
    """Catálogo vazio no Supabase: envia o catalogo/exercicios.json (montado pelo agente) e liga os treinos ativos."""
    cat = catalogo()
    if cat is None:
        raise RuntimeError(FALTA_CATALOGO)
    if cat:
        raise RuntimeError("O catálogo já tem exercícios.")
    itens = [limpar_exercicio(d) for d in json.load(open(CATALOGO_ARQ, encoding="utf8"))]
    gravar_exercicios(itens)
    return {"ok": True, "exercicios": len(itens), "treinos_ligados": ligar_treinos()}


def base_exercicios(q):
    """Busca na base gratuita free-exercise-db (imagens). Baixa a lista uma vez e guarda em .cache/."""
    if not os.path.exists(BASE_CACHE):
        os.makedirs(os.path.dirname(BASE_CACHE), exist_ok=True)
        with urllib.request.urlopen(BASE_URL + "dist/exercises.json", timeout=60) as r:
            open(BASE_CACHE, "wb").write(r.read())
    base = json.load(open(BASE_CACHE, encoding="utf8"))
    termos = chave_nome(q).replace("_", " ").split()
    achou = [b for b in base if all(t in chave_nome(b["name"] + " " + b["id"].replace("_", " ")) for t in termos)] if termos else []
    return [{"id": b["id"], "nome": b["name"], "imagens": b.get("images", [])[:2], "equipamento": b.get("equipment"),
             "musculos": b.get("primaryMuscles", [])} for b in achou[:40]]


def enviar_storage(caminho, dados, tipo):
    """Grava um arquivo no bucket público "exercicios" e devolve o link público."""
    url, chave = cfg()
    req = urllib.request.Request(url + "/storage/v1/object/exercicios/" + caminho, data=dados, method="POST",
                                 headers={"apikey": chave, "Authorization": "Bearer " + chave, "Content-Type": tipo,
                                          "x-upsert": "true", "Cache-Control": "max-age=31536000"})
    try:
        urllib.request.urlopen(req, timeout=60).read()
    except urllib.error.HTTPError as e:
        txt = e.read().decode()[:300]
        if "Bucket not found" in txt:
            raise RuntimeError(FALTA_CATALOGO)
        raise RuntimeError("Supabase Storage %s: %s" % (e.code, txt))
    return url + "/storage/v1/object/public/exercicios/" + caminho


def espelhar(imagens):
    """Foto da free-exercise-db ("Pasta/0.jpg") vira cópia no nosso Storage: o app não depende do GitHub de outra pessoa."""
    saida = []
    for src in imagens:
        if re.match(r"^[\w.-]+/\d+\.jpg$", src):
            with urllib.request.urlopen(BASE_URL + "exercises/" + src, timeout=60) as r:
                src = enviar_storage("base/" + src, r.read(), "image/jpeg")
        saida.append(src)
    return saida


def espelhar_catalogo():
    """Copia para o Storage as fotos do catálogo que ainda apontam para o GitHub."""
    cat = catalogo() or {}
    itens = []
    for eid, c in cat.items():
        novas, novas_f = espelhar(c.get("imagens") or []), espelhar(c.get("imagens_f") or [])
        if novas != (c.get("imagens") or []) or novas_f != (c.get("imagens_f") or []):
            dados = {k: c.get(k) for k in CAMPOS_EX}
            dados["imagens"], dados["imagens_f"] = novas, novas_f
            itens.append((eid, dados))
    if itens:
        gravar_exercicios(itens)
    return {"ok": True, "exercicios": len(itens)}


def salvar_foto(eid, d):
    """Foto própria do exercício (data URL) vai para o Storage do Supabase (bucket público "exercicios")."""
    import base64, time
    m = re.match(r"^data:(image/(png|jpe?g|gif|webp));base64,(.+)$", d.get("dataurl") or "", re.S)
    if not m or not ID_EX.match(eid or ""):
        raise RuntimeError("Envie uma imagem PNG, JPG, GIF ou WEBP.")
    dados = base64.b64decode(m.group(3))
    if len(dados) > 5 * 1024 * 1024:
        raise RuntimeError("Imagem acima de 5 MB: diminua antes de enviar.")
    caminho = "%s/%d.%s" % (eid, time.time() * 1000, m.group(2).replace("jpeg", "jpg"))
    return {"ok": True, "url": enviar_storage(caminho, dados, m.group(1))}


def verificar_treino(plano):
    """Antes de importar: exercícios do treino que não estão no catálogo (ID novo ou sem ID), com sugestões.
    Nome igual ao de um exercício do catálogo (ou apelido) liga sozinho."""
    import difflib
    cat = catalogo()
    if cat is None:
        return {"sem_catalogo": True, "novos": []}
    nomes, novos = por_nome(cat), {}
    for e in exercicios_do_plano(plano):
        if e.get("ex_id") in cat or chave_nome(e.get("nome")) in nomes:
            continue
        chave = e.get("ex_id") or chave_nome(e.get("nome"))
        if chave in novos:
            continue
        sem_par = lambda n: re.sub(r"\(.*?\)", " ", chave_nome(n)).strip()  # "(aparelho 26)" não conta
        alvo = sem_par(e.get("nome"))
        palavras = set(alvo.split()) - {"com", "de", "na", "no", "e", "a", "o"}

        def parecido(n):
            n = sem_par(n)
            comum = len(palavras & set(n.split())) / max(1, len(palavras))
            return 0.6 * comum + 0.4 * difflib.SequenceMatcher(None, alvo, n).ratio()
        nota = lambda c: max(parecido(n) for n in [c["nome"]] + (c.get("apelidos") or [])) + (0.3 if e.get("id") and e.get("id") == c.get("base") else 0)
        sug = sorted(cat.values(), key=nota, reverse=True)[:5]
        sugerido = e.get("ex_id") if ID_EX.match(e.get("ex_id") or "") else slug(re.sub(r"\(.*?\)", "", e.get("nome") or "")).strip("-")
        novos[chave] = {"chave": chave, "nome": e.get("nome"), "id_sugerido": re.sub(r"-+", "-", sugerido),
                        "grupo": e.get("grupo") if e.get("grupo") in GRUPOS else "",
                        **{k: e.get(k) for k in ("equipamento", "padrao", "tipo", "unilateral", "secundarios") if e.get(k)},
                        "sugestoes": [{"id": c["id"], "nome": c["nome"], "nota": round(nota(c), 2)} for c in sug]}
    return {"sem_catalogo": False, "novos": list(novos.values())}


def aplicar_catalogo(plano, mapa):
    """Põe o ex_id em cada exercício do treino. mapa[chave] = {"ligar": id} ou {"criar": {id, nome, grupo, ...}}
    (escolhas do painel para os exercícios novos). Cria no catálogo os que foram marcados para criar."""
    cat = catalogo()
    if cat is None:
        return plano
    p, nomes, criar, criados = json.loads(json.dumps(plano)), por_nome(cat), {}, {}
    for e in exercicios_do_plano(p):
        if e.get("ex_id") in cat:
            continue
        chave = e.get("ex_id") or chave_nome(e.get("nome"))
        m = (mapa or {}).get(chave) or {}
        if chave in criados:  # o mesmo exercício novo aparece em mais de um dia
            e["ex_id"] = criados[chave]
        elif m.get("ligar") in cat:
            e["ex_id"] = m["ligar"]
        elif m.get("criar"):
            c = dict(m["criar"])
            c.setdefault("base", e.get("id") or "")
            c.setdefault("imagens", e.get("imagens") or [])
            c.setdefault("musculo", e.get("musculo") or "")
            c.setdefault("explicacao", e.get("explicacao") or "")
            c["apelidos"] = list(c.get("apelidos") or []) + [e.get("nome")]
            eid, dados = limpar_exercicio(c)
            if eid in cat:
                raise RuntimeError("Já existe um exercício com o ID %s: escolha ligar a ele." % eid)
            dados["imagens"] = espelhar(dados["imagens"])
            criar[eid] = dados
            e["ex_id"] = criados[chave] = eid
        elif chave_nome(e.get("nome")) in nomes:
            e["ex_id"] = nomes[chave_nome(e.get("nome"))]
        else:
            raise RuntimeError("Escolha o que fazer com o exercício novo: %s" % e.get("nome"))
    if criar:
        gravar_exercicios(list(criar.items()))
    return p


# ============================================================ 5. Treinos
def resumo(u, planos, sessoes, pedidos):
    """Um aluno para a página: dados, personal, pedido aberto, plano ativo e situação (chip)."""
    meta = u.get("user_metadata") or {}
    a = {"id": u["id"], "email": u.get("email", ""), "nome": meta.get("nome") or u.get("email", ""),
         "beta": app_meta(u).get("beta") or [], "fotos": app_meta(u).get("fotos") or "",
         "ultimo_login": u.get("last_sign_in_at"), "plano": None,
         "personal": (app_meta(u).get("personal") or "").strip(), "personal_id": app_meta(u).get("personal_id")}
    meus = [p for p in pedidos if p["user_id"] == u["id"]]
    a["pedido"] = ({"id": meus[-1]["id"], "criado_em": meus[-1]["dados"].get("criado_em"),
                    "mensagem": meus[-1]["dados"].get("mensagem") or "", "situacao": meus[-1]["dados"].get("situacao") or ""}
                   if meus else None)
    ativos = sorted([p for p in planos if p["user_id"] == u["id"] and (p["dados"] or {}).get("ativo")],
                    key=lambda p: p["atualizado_em"], reverse=True)
    # feito = salvo pelo aluno, ou com séries marcadas (esqueceu de tocar em "Salvar treino")
    feitas_tudo = [s["dados"] for s in sessoes if s["user_id"] == u["id"] and (s["dados"].get("status") == "concluido" or any(
        x.get("feito") for e in s["dados"].get("exercicios", []) for x in e.get("series", [])))]
    a["ultimo_treino"] = max((s.get("data") or "" for s in feitas_tudo), default=None)
    if not ativos:
        a["situacao"] = ("sem", "Sem treino")
        return a

    p, pid = ativos[0]["dados"]["plano"], ativos[0]["id"]
    ini = datetime.date.fromisoformat(p["inicio"])
    semanas = int(p.get("semanas") or 12)
    fim = ini + datetime.timedelta(days=semanas * 7 - 1)
    sem = (hoje() - ini).days // 7 + 1
    feitas = [s for s in feitas_tudo if s.get("plano_id") == pid]
    previstas = len(p.get("dias") or []) * max(0, min(sem - 1, semanas))  # semanas já fechadas
    a["plano"] = {"id": pid, "titulo": p.get("titulo", ""), "inicio": p["inicio"], "fim": fim.isoformat(),
                  "semana": sem, "semanas": semanas, "treinos_feitos": len(feitas),
                  "previstos_ate_semana_passada": previstas, "modo": p.get("modo") or "semanal"}
    sessoes_restam = None
    if p.get("modo") == "rodizio":  # treinos A, B, C... sem dia fixo: conta sessões e validade
        r = p.get("rodizio") or {}
        total = int(r.get("sessoes_total") or 0) or None
        feitas_rod = int(r.get("sessoes_feitas_antes") or 0) + len({s.get("sessao") for s in feitas if s.get("sessao")})
        if r.get("validade"):
            fim = datetime.date.fromisoformat(r["validade"])
            a["plano"]["fim"] = fim.isoformat()
        a["plano"].update({"sessoes_feitas": feitas_rod, "sessoes_total": total, "previstos_ate_semana_passada": 0})
        sessoes_restam = total - feitas_rod if total else None

    restam = (fim - hoje()).days
    if sem < 1:
        a["situacao"] = ("futuro", "Começa em %s" % ini.strftime("%d/%m"))
    elif restam < 0 or (sessoes_restam is not None and sessoes_restam <= 0):
        a["situacao"] = ("vencido", "Sessões acabaram" if restam >= 0 else "Vencido há %d dia%s" % (-restam, "" if restam == -1 else "s"))
    elif sessoes_restam is not None and sessoes_restam <= 5:
        a["situacao"] = ("vencendo", "Falta%s %d sess%s" % ("" if sessoes_restam == 1 else "m", sessoes_restam, "ão" if sessoes_restam == 1 else "ões"))
    elif restam <= 14:
        a["situacao"] = ("vencendo", "Vence em %d dia%s" % (restam, "" if restam == 1 else "s"))
    else:
        a["situacao"] = ("ok", "Em dia")
    return a


def registros(user_id):
    """Tudo do aluno num JSON para montar o próximo treino (formato treino-registros)."""
    us = supa("GET", "/auth/v1/admin/users/" + Q(user_id)) or {}
    planos = tabela("planos", user_id)
    ativo = next((p["dados"]["plano"] for p in sorted(planos, key=lambda p: p["atualizado_em"], reverse=True)
                  if (p["dados"] or {}).get("ativo")), None)
    sess = [s["dados"] for s in tabela("sessoes", user_id)]
    sess = [s for s in sess if any(x.get("feito") for e in s.get("exercicios", []) for x in e.get("series", []))]
    sess.sort(key=lambda s: (s.get("data") or "", s.get("inicio") or ""))
    pedido = next(({"criado_em": p["dados"].get("criado_em"), "mensagem": p["dados"].get("mensagem") or "",
                    "situacao": p["dados"].get("situacao") or ""} for p in reversed(pedidos_abertos(user_id))), None)
    return {
        "formato": "treino-registros", "versao": 1, "origem": "painel-admin",
        "gerado_em": datetime.datetime.now().isoformat(timespec="seconds"),
        "aluno": (us.get("user_metadata") or {}).get("nome") or us.get("email", ""),
        "personal": app_meta(us).get("personal") or "",
        "instrucoes": "Registros brutos do site BFIT: cada sessão tem kg, reps, RIR e feito por série. "
                      "Analise adesão, progressão de carga (e1RM), RIR e notas, e monte o próximo bloco.",
        "plano_atual": ativo,
        "pedido_do_aluno": pedido,
        "planos_anteriores": [{"id": p["id"], "titulo": p["dados"]["plano"].get("titulo"), "inicio": p["dados"]["plano"].get("inicio"),
                               "semanas": p["dados"]["plano"].get("semanas")}
                              for p in sorted(planos, key=lambda p: p["atualizado_em"]) if not (p["dados"] or {}).get("ativo")],
        "sessoes": sess,
        "medidas": sorted([m["dados"] for m in tabela("medidas", user_id)], key=lambda m: m.get("data") or ""),
    }


def treino_atual(user_id):
    """O plano ativo do aluno, como foi importado (.app.json), para copiar e revisar."""
    ativos = sorted([p for p in tabela("planos", user_id) if (p["dados"] or {}).get("ativo")],
                    key=lambda p: p["atualizado_em"], reverse=True)
    if not ativos:
        raise RuntimeError("Esse aluno não tem treino ativo.")
    return ativos[0]["dados"]["plano"]


def com_inicio(plano, novo):
    """O treino com outra data de início (o painel pergunta ao importar): um treino copiado de outro aluno
    começa do zero na data escolhida. As datas escritas no texto andam junto: o subtítulo, o "Semana 1: 07/12"
    de cada dia e a validade do rodízio. As notas da periodização (feriados) ficam como estão."""
    if not novo or novo == plano["inicio"]:
        return plano
    try:
        d1 = datetime.date.fromisoformat(novo)
    except ValueError:
        raise RuntimeError("Data de início inválida.")
    rodizio = plano.get("modo") == "rodizio"
    if not rodizio and d1.isoweekday() != 1:
        raise RuntimeError("O treino semanal começa numa segunda-feira: escolha uma segunda.")
    d0 = datetime.date.fromisoformat(plano["inicio"])
    delta = d1 - d0

    def mover(m):  # "07/12" ou "28/02/2027": sem ano, vale o ano que deixa a data mais perto do início antigo
        dia, mes, ano = int(m.group(1)), int(m.group(2)), m.group(3)
        try:
            opcoes = [datetime.date(int(ano), mes, dia)] if ano else \
                     [datetime.date(a, mes, dia) for a in (d0.year - 1, d0.year, d0.year + 1)]
        except ValueError:
            return m.group(0)
        d = min(opcoes, key=lambda x: abs((x - d0).days)) + delta
        return d.strftime("%d/%m/%Y" if ano else "%d/%m")

    datas = lambda s: re.sub(r"\b(\d{2})/(\d{2})(?:/(\d{4}))?\b", mover, s) if isinstance(s, str) else s
    p = json.loads(json.dumps(plano))
    p["inicio"] = novo
    for o, k in [(p, "subtitulo")] + [(dia, "data") for dia in p["dias"]]:
        if k in o:
            o[k] = datas(o[k])
    r = p.get("rodizio") or {}
    if r.get("validade"):
        r["validade"] = (datetime.date.fromisoformat(r["validade"]) + delta).isoformat()
    return p


def importar(user_id, plano, inicio=None):
    """Grava o plano (.app.json) como ativo; o anterior vira histórico e o pedido aberto fecha como atendido.
    inicio (AAAA-MM-DD, opcional): começa o treino nessa data. O painel manda {"plano": ..., "mapa": ...}:
    mapa diz o que fazer com os exercícios que não estão no catálogo (ver aplicar_catalogo)."""
    mapa = None
    if isinstance(plano, dict) and "plano" in plano and "dias" not in plano:
        plano, mapa = plano["plano"], plano.get("mapa")
    if not isinstance(plano, dict) or plano.get("formato") == "treino-registros":
        raise RuntimeError("Isso não é um treino (.app.json).")
    if not plano.get("inicio") or not plano.get("dias"):
        raise RuntimeError("O treino precisa ter inicio e dias (gere com preparar_app.py).")
    plano = aplicar_catalogo(com_inicio(plano, inicio), mapa)
    pid = plano.get("id_plano") or "plano-" + plano["inicio"]
    t = agora()
    linhas = [{"user_id": user_id, "id": p["id"], "dados": {**p["dados"], "ativo": False}, "atualizado_em": t, "excluido": False}
              for p in tabela("planos", user_id) if p["id"] != pid and (p["dados"] or {}).get("ativo")]
    linhas.append({"user_id": user_id, "id": pid, "atualizado_em": t, "excluido": False,
                   "dados": {"plano": plano, "ativo": True, "importado_em": t, "por": "admin"}})
    supa("POST", "/rest/v1/planos?on_conflict=user_id,id", linhas, UPSERT)
    return {"ok": True, "id": pid, "pedidos_atendidos": fechar_pedidos(user_id, "atendido", {"plano_id": pid})}


# ============================================================ 6. Dados da página
def migrar_personais(us, pers):
    """Aluno com só o nome do personal (versão anterior do painel) vira vínculo com o cadastro."""
    por_nome = {p["nome"].lower(): p for p in pers}
    for u in us:
        m = app_meta(u)
        nome = (m.get("personal") or "").strip()
        if nome and not m.get("personal_id"):
            p = por_nome.get(nome.lower())
            if not p:
                p = por_nome[nome.lower()] = salvar_personal({"nome": nome})
                pers.append(p)
            vincular(u["id"], p)
            u["app_metadata"] = {**m, "personal_id": p["id"], "personal": p["nome"]}


def painel():
    """Tudo que a página precisa: alunos (com situação e pedido), personais e um aviso, se faltar algo no banco."""
    us, aviso, pers = usuarios(), None, []
    try:
        pers = personais_lista()
        migrar_personais(us, pers)
    except RuntimeError as e:
        if str(e) != FALTA_TABELA:
            raise
        aviso = str(e)
    planos, sessoes, pedidos = tabela("planos"), tabela("sessoes"), pedidos_abertos()
    cat = catalogo()
    exportar_catalogo(cat)  # o arquivo do agente fica sempre igual ao Supabase
    usos = usos_exercicios() if cat else {}
    return {
        "catalogo": None if cat is None else sorted([{**c, "usos": usos.get(i, 0)} for i, c in cat.items()], key=lambda c: chave_nome(c["nome"])),
        "opcoes_ex": OPCOES_EX,
        "semente": len(json.load(open(CATALOGO_ARQ, encoding="utf8"))) if cat == {} and os.path.exists(CATALOGO_ARQ) else 0,
        "alunos": [resumo(u, planos, sessoes, pedidos) for u in sorted(us, key=lambda u: u.get("created_at", ""))],
        "personais": sorted(pers, key=lambda p: p["nome"].lower()),
        "aviso": aviso,
    }


# ============================================================ 7. Servidor HTTP
ARQUIVOS = {  # página (pasta web/)
    "/": ("index.html", "text/html; charset=utf-8"),
    "/painel.css": ("painel.css", "text/css; charset=utf-8"),
    "/painel.js": ("painel.js", "text/javascript; charset=utf-8"),
}
# ?user=<id do aluno> ou ?id=<id do personal>; d = corpo JSON
API_POST = {
    "/api/aluno/criar": lambda q, d: criar_aluno(d),
    "/api/aluno/editar": lambda q, d: editar_aluno(q["user"], d),
    "/api/aluno/excluir": lambda q, d: excluir_aluno(q["user"]),
    "/api/aluno/importar": lambda q, d: importar(q["user"], d, q.get("inicio")),
    "/api/aluno/dispensar": lambda q, d: {"ok": True, "n": fechar_pedidos(q["user"], "dispensado")},
    "/api/treino/verificar": lambda q, d: verificar_treino(d),
    "/api/exercicio/salvar": lambda q, d: salvar_exercicio(d),
    "/api/exercicio/excluir": lambda q, d: excluir_exercicio(q["id"]),
    "/api/exercicio/foto": lambda q, d: salvar_foto(q["id"], d),
    "/api/exercicio/semente": lambda q, d: enviar_semente(),
    "/api/personal/salvar": lambda q, d: salvar_personal(d),
    "/api/personal/excluir": lambda q, d: excluir_personal(q["id"]),
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def enviar(self, cod, obj, tipo="application/json; charset=utf-8", nome=None):
        b = obj if isinstance(obj, bytes) else json.dumps(obj, ensure_ascii=False, indent=1).encode()
        self.send_response(cod)
        self.send_header("Content-Type", tipo)
        self.send_header("Cache-Control", "no-store")  # painel sempre com a versão nova dos arquivos
        if nome:
            self.send_header("Content-Disposition", 'attachment; filename="%s"' % nome)
        self.end_headers()
        self.wfile.write(b)

    def rodar(self, f):
        try:
            f()
        except Exception as e:  # mostra o erro na página
            self.enviar(400, {"erro": str(e)})

    def host_ok(self):  # contra DNS rebinding: só aceita o próprio endereço local
        return self.headers.get("Host") in ("127.0.0.1:%d" % PORTA, "localhost:%d" % PORTA)

    def origem_ok(self):  # POST só da própria página
        return self.headers.get("Origin") in ("http://127.0.0.1:%d" % PORTA, "http://localhost:%d" % PORTA)

    def url(self):
        u = urllib.parse.urlparse(self.path)
        return u.path, dict(urllib.parse.parse_qsl(u.query))

    def do_GET(self):
        if not self.host_ok():
            return self.enviar(403, {"erro": "host não permitido"})
        caminho, q = self.url()
        if caminho in ARQUIVOS:
            nome, tipo = ARQUIVOS[caminho]
            return self.enviar(200, open(os.path.join(WEB, nome), "rb").read(), tipo)
        if caminho == "/api/painel":
            return self.rodar(lambda: self.enviar(200, painel()))
        if caminho == "/api/base":  # busca de imagens na free-exercise-db
            return self.rodar(lambda: self.enviar(200, base_exercicios(q.get("q", ""))))
        # registros e treino: ?baixar=1 vem como arquivo; sem ele, como texto (para o botão de copiar)
        if caminho == "/api/aluno/registros":
            def f():
                r = registros(q["user"])
                self.enviar(200, r, nome=q.get("baixar") and "registros-%s-%s.json" % (slug(r["aluno"]), hoje()))
            return self.rodar(f)
        if caminho == "/api/aluno/treino":
            def f():
                p = treino_atual(q["user"])
                self.enviar(200, p, nome=q.get("baixar") and "treino-%s-%s.app.json" % (slug(nome_aluno(q["user"])), hoje()))
            return self.rodar(f)
        self.enviar(404, {"erro": "não encontrado"})

    def do_POST(self):
        if not self.host_ok() or not self.origem_ok():
            return self.enviar(403, {"erro": "origem não permitida"})
        caminho, q = self.url()
        corpo = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode("utf8")
        if caminho not in API_POST:
            return self.enviar(404, {"erro": "não encontrado"})
        self.rodar(lambda: self.enviar(200, API_POST[caminho](q, json.loads(corpo or "{}"))))


if __name__ == "__main__":
    # sem reuse: no Windows ele deixaria um segundo painel dividir a porta com o primeiro sem erro
    ThreadingHTTPServer.allow_reuse_address = False
    srv = ThreadingHTTPServer(("127.0.0.1", PORTA), Handler)  # só no seu PC
    print("Painel BFIT: http://127.0.0.1:%d  (Ctrl+C para parar)" % PORTA)
    if "--sem-navegador" not in sys.argv:
        webbrowser.open("http://127.0.0.1:%d" % PORTA)
    srv.serve_forever()
