# BFIT: site de treino para o celular

Site feito para usar **na academia, no celular**: mostra a semana do plano, o treino do dia, as fotos e a explicação de cada exercício, as séries para anotar carga, repetições e RIR, e o timer de descanso. Funciona offline e guarda tudo no celular na hora. Com o login ligado, também sincroniza na nuvem.

Não precisa instalar nada nem compilar: são arquivos estáticos (HTML, CSS e JS).

## Como funciona o ciclo com o Claude

O aluno nunca vê arquivo nem JSON: tudo que é arquivo fica no painel admin (`admin/`).

O personal de cada aluno é cadastrado no painel admin (tabela `personais`, que só o painel acessa). O vínculo fica no cadastro do aluno (`app_metadata.personal_id` e `app_metadata.personal`, o nome), que só a Secret key altera. O app usa o nome nos textos ("Solicitar treino para Higor") e, sem personal, "seu personal".

1. O aluno toca em **Solicitar treino para (personal)** (aparece quando não tem treino, perto do fim do treino atual e em Ajustes) e, se quiser, escreve o que quer mudar.
2. O pedido aparece no **painel admin** (quadro "Pedidos de treino novo", com aviso). Ali o Higor baixa os registros do aluno e manda para o Claude.
3. O Claude analisa e devolve o próximo `.app.json` (feito com `preparar_app.py`).
4. No painel: **Importar treino**. O pedido fecha sozinho e o treino novo chega no celular do aluno na próxima sincronização.
5. Na academia: **Início → Começar treino**. Anote carga e repetições, toque em ✓ e o descanso começa sozinho.

Sem login (modo local, `site/config.js` vazio) não existe painel: aí o site mostra **Colar treino** e **Mandar para o Higor** como antes.

## Testar no computador

```powershell
python -m http.server 5173 --directory E:\Trabalho\MEU-MUNDO\bfit\site
```
Abra `http://localhost:5173` e use o modo celular do navegador (F12 → ícone de celular).

## Publicar de graça (com login)

### 1. Banco e login: Supabase (grátis)
1. Crie uma conta em supabase.com e um projeto novo (região São Paulo).
2. **SQL Editor → New query**: cole o conteúdo de `supabase/schema.sql` e clique em **Run**. As tabelas ficam no schema **`fit`** (o projeto é do bworld inteiro: cada app no seu schema, todos com o mesmo login).
   Depois, em **Project Settings → Data API → Exposed schemas**, adicione `fit` e salve. Sem isso o site recebe erro de "schema".
3. **Authentication → Sign In / Providers → Email**: deixe ligado. Para não precisar confirmar e-mail, desligue **Confirm email**.
4. **Project Settings → API Keys**: copie a **Publishable key** (`sb_publishable_...`). Em **Project Settings → Data API** (ou no botão Connect), copie a **Project URL**. Coloque as duas no `site/config.js`:
   ```js
   export const CONFIG = {
     SUPABASE_URL: "https://SEU-PROJETO.supabase.co",
     SUPABASE_KEY: "sb_publishable_...",
   };
   ```
   A publishable key é pública de propósito. Quem protege os dados é o RLS do `schema.sql`: cada pessoa só lê e grava as próprias linhas. **Nunca** coloque a **Secret key** (`sb_secret_...`) nem a antiga `service_role` no site. As chaves antigas (anon) serão desativadas no início de 2027, por isso o site usa a nova.
5. Depois de publicar, em **Authentication → URL Configuration**, coloque o endereço do site em **Site URL**.

### 2. Hospedagem: escolha uma (todas grátis)
- **Netlify Drop** (mais fácil): entre em app.netlify.com/drop e arraste a pasta `site`.
- **Cloudflare Pages**: Workers & Pages → Create → Pages → Upload assets → envie a pasta `site`.
- **GitHub Pages**: suba a pasta num repositório e ative Settings → Pages.

O site precisa de **HTTPS** para funcionar offline e "virar app". As três opções já dão HTTPS.

### 3. No celular
Abra o endereço e use **Adicionar à tela inicial** (Chrome: menu ⋮; iPhone/Safari: compartilhar). Ele abre em tela cheia, como um app.

## Sem login (modo local)
Com o `site/config.js` vazio, o site funciona com **perfis no próprio celular** (ex.: Higor e Bruna no mesmo aparelho). Os dados não saem do aparelho. Use **Mandar para o Higor** para fazer backup.

## Atualizar o site
Ao mudar arquivos, aumente a versão em `sw.js` (ex.: `treino-v2` → `treino-v3`) para os celulares pegarem a versão nova.

## Arquivos
| Arquivo | O que é |
|---|---|
| `site/index.html`, `css/app.css` | Telas e visual (claro, escuro e 8 cores) |
| `js/app.js` | Telas: início, dia, treino, fim, histórico, medidas, ajustes |
| `js/plano.js` | Lê o JSON do plano, semanas, datas e sugestão de carga |
| `js/store.js` | Dados no celular + sincronização com o Supabase |
| `site/config.js` | Liga o login (Supabase) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Funciona offline e instala como app |
| `supabase/schema.sql` | Tabelas e segurança do banco |
| `exemplos/` | Planos de exemplo (Higor e Bruna) |

## Formato dos arquivos
- **Plano** (`formato: "treino-plano"`): o mesmo JSON do PDF, mais `inicio` (segunda-feira da semana 1), `semanas`, `aluno`, `id_plano`, `dia_semana` em cada dia (1 = segunda) e `imagens` em cada exercício. Séries: `series` + `reps` (+ `notas_series`); sem eles, vale o padrão 12/10/8. `biset: true` junta dois exercícios na mesma tela; `circuito` vira uma tela com todos os itens.
- **Rodízio** (`modo: "rodizio"`): para treinos A, B, C, D... feitos em sequência, sem dia fixo da semana (o jeito comum das academias). Cada dia tem `nome` ("Treino A") ou `letra`, e não precisa de `dia_semana`; `inicio` é a data em que começou (não precisa ser segunda). Opcional: `rodizio: { sessoes_total: 50, sessoes_feitas_antes: 25, proximo: "C", validade: "2027-01-06" }`. O início mostra o contador de sessões, o próximo treino da fila (o seguinte ao último feito) e a lista para escolher outro. Cada treino feito vira uma sessão numerada (`sessao`, `letra` nos registros). Sessão deixada pela metade conta como feita no dia seguinte.
- **Registros** (`formato: "treino-registros"`): `sessoes` (cada treino com kg, reps, RIR e feito por série; no rodízio, também `sessao` e `treino`), `resumo_por_exercicio` (melhor carga e 1RM estimado por semana) e `medidas`.
