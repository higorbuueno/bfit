# -*- coding: utf-8 -*-
"""Tira o par de fotos (início e fim do movimento) de um vídeo e grava no catálogo de exercícios.

    python admin/fotos_video.py EX_ID VIDEO INICIO FIM [--recorte X,Y,L,A] [--homem] [--previa] [--credito TEXTO]

VIDEO   arquivo ou link (.mp4 ou página de download do Pexels); o link não é baixado inteiro.
INICIO  segundo do vídeo na posição inicial (ex.: 3.2); FIM = segundo na posição final.
        INICIO igual a FIM: uma foto só (posição parada, como a prancha).
--recorte  caixa X,Y,L,A em pixels do vídeo, a MESMA nas duas fotos (padrão: quadrado no centro).
           Use --previa para ver o quadro inteiro com a grade e escolher a caixa.
--recorte2 caixa só da foto final, quando a câmera se mexe entre os dois momentos.
--previa   não grava nada: salva admin/.cache/previa.jpg (as duas fotos lado a lado) e
           admin/.cache/quadro.jpg (o quadro inteiro com grade de 100 px) para conferir.
--homem    grava como par padrão (imagens); sem ele, é o par com mulher (imagens_f).
--credito  texto pequeno no canto (para foto com licença que pede crédito).

Padrão das fotos: quadradas 640x640 (o app mostra quadrado), mesma caixa nas duas, sem texto/logo.
Use só vídeo com licença que permita uso (Pexels, Pixabay, Mixkit) ou gravado por você com autorização.
"""
import os, sys, re, argparse, subprocess, tempfile, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import admin  # noqa: E402

CACHE = os.path.join(AQUI, ".cache")
LADO = 640


def resolver(video):
    """Link de página de download (ex.: pexels.com/download/video/ID/) vira o link final do .mp4.
    O ffmpeg lê direto do link e baixa só o trecho de cada quadro (vídeo 4K não precisa vir inteiro)."""
    if not re.match(r"^https?://", video):
        return video
    req = urllib.request.Request(video, method="HEAD", headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.geturl()


def tamanho(video):
    s = subprocess.run(["ffprobe", "-v", "error", "-user_agent", "Mozilla/5.0", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", video], capture_output=True, text=True, check=True).stdout.strip()
    w, h = s.split(",")[:2]
    return int(w), int(h)


def quadro(video, t, saida, filtro):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", str(t), "-user_agent", "Mozilla/5.0", "-i", video, "-frames:v", "1",
                    "-vf", filtro, "-q:v", "3", saida], check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ex_id"); ap.add_argument("video"); ap.add_argument("inicio", type=float); ap.add_argument("fim", type=float)
    ap.add_argument("--recorte"); ap.add_argument("--recorte2"); ap.add_argument("--homem", action="store_true")
    ap.add_argument("--previa", action="store_true"); ap.add_argument("--credito", default="")
    a = ap.parse_args()

    cat = admin.catalogo()
    if not a.previa and (cat is None or a.ex_id not in cat):
        sys.exit("Exercício não está no catálogo: %s" % a.ex_id)
    video = resolver(a.video)
    w, h = tamanho(video)
    def caixa(txt):
        if txt:
            x, y, l, al = [int(v) for v in txt.split(",")]
        else:
            l = al = min(w, h)
            x, y = (w - l) // 2, (h - al) // 2
        if x < 0 or y < 0 or x + l > w or y + al > h:
            sys.exit("Recorte fora do vídeo (%dx%d): %d,%d,%d,%d" % (w, h, x, y, l, al))
        return x, y, l, al

    def montar(x, y, l, al):
        # caixa não quadrada: completa com o fundo desfocado (não corta mão nem pé)
        f = ("crop=%d:%d:%d:%d,split[a][b];[a]scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,boxblur=25:2[f];"
             "[b]scale=%d:%d:force_original_aspect_ratio=decrease[p];[f][p]overlay=(W-w)/2:(H-h)/2"
             % (l, al, x, y, LADO, LADO, LADO, LADO, LADO, LADO))
        if a.credito:
            f += (",drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='%s':fontsize=15:fontcolor=white@0.9:"
                  "box=1:boxcolor=black@0.45:boxborderw=5:x=w-tw-10:y=h-th-10" % a.credito.replace(":", "\\:").replace("'", ""))
        return f

    c1 = caixa(a.recorte)
    c2 = caixa(a.recorte2) if a.recorte2 else c1
    x, y, l, al = c1

    tmp = tempfile.mkdtemp()
    fotos = [os.path.join(tmp, "%d.jpg" % k) for k in (0, 1)]
    for t, f, c in zip((a.inicio, a.fim), fotos, (c1, c2)):
        quadro(video, t, f, montar(*c))
    if a.inicio == a.fim:  # posição parada (prancha, isometria): uma foto só
        fotos = fotos[:1]

    if a.previa:
        os.makedirs(CACHE, exist_ok=True)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y"] + sum((["-i", f] for f in fotos), []) + ["-filter_complex",
                        "[0][1]hstack=2" if len(fotos) > 1 else "[0]null", os.path.join(CACHE, "previa.jpg")], check=True)
        grade = ("drawgrid=w=100:h=100:t=1:c=yellow@0.5,drawbox=x=%d:y=%d:w=%d:h=%d:c=red:t=4" % (x, y, l, al))
        quadro(video, a.inicio, os.path.join(CACHE, "quadro.jpg"), grade + ",scale='min(1280,iw)':-2")
        print("Prévia: %s | vídeo %dx%d | recorte %d,%d,%d,%d" % (os.path.join(CACHE, "previa.jpg"), w, h, x, y, l, al))
        return

    pre = "m" if a.homem else "f"
    urls = [admin.enviar_storage("%s/%s-%d.jpg" % (a.ex_id, pre, k), open(f, "rb").read(), "image/jpeg") + "?v=%d" % os.path.getsize(f)
            for k, f in enumerate(fotos)]
    campo = "imagens" if a.homem else "imagens_f"
    print(admin.salvar_exercicio({**cat[a.ex_id], campo: urls, "id": a.ex_id, "novo": False}), campo, urls)


if __name__ == "__main__":
    main()
