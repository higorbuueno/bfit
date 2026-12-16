# Migração: bworld.com.br para a Cloudflare + bfit em fit.bworld.com.br

Objetivo final:

| Endereço | O que é | Onde roda |
|---|---|---|
| `bworld.com.br` | página inicial (depois) | Cloudflare Pages |
| `fit.bworld.com.br` | o bfit (pasta `site/`) | Cloudflare Pages, deploy automático a cada push na `main` |
| `finance.` / `agenda.` | próximos apps | um projeto Pages cada |

O domínio **continua sendo seu e continua registrado** (Registro.br, via HostGator). Só muda **quem responde o DNS**: sai a HostGator e entra a Cloudflare. Não tem custo e não precisa transferir nada.

Tempo total: uns 30 a 60 minutos de cliques, mais a espera da propagação (de minutos a algumas horas).

> Os nomes de botões podem estar um pouco diferentes, porque a Cloudflare e a HostGator mudam os painéis de vez em quando. Se não achar algo, procure pelo nome parecido no mesmo menu.

---

## Parte 0: antes de começar (5 min)

1. **Você usa e-mail @bworld.com.br na HostGator?**
   - Se **não**: pode seguir.
   - Se **sim**: anote os registros **MX** e **TXT** que estão na HostGator (Parte 2, passo 3 mostra onde). A Cloudflare costuma copiar tudo sozinha, mas é bom conferir depois.
2. Deixe abertas duas abas: o painel da HostGator e https://dash.cloudflare.com.

---

## Parte 1: criar a conta na Cloudflare (5 min)

1. Abra **https://dash.cloudflare.com/sign-up**.
2. Coloque seu e-mail e uma senha **nova** (não reaproveite outra) e clique em **Sign up**/**Create account**.
3. Abra o e-mail de confirmação da Cloudflare e clique no link para verificar.
4. Recomendado: no canto superior direito, clique no ícone do seu perfil, depois em **My Profile → Authentication** e ative o **Two-Factor Authentication**. Essa conta vai mandar no seu domínio inteiro.

---

## Parte 2: colocar o bworld.com.br na Cloudflare (10 min)

1. No painel da Cloudflare, na página inicial (**Account Home**), clique em **+ Add** e depois em **Connect a domain** (ou **Add a site/domain**).
2. Digite `bworld.com.br` (sem `www`, sem `https://`).
   - Deixe marcado **Quick scan for DNS records**.
   - Clique em **Continue**.
   - Se aparecer *"We can't register this TLD, but you can still connect it to Cloudflare..."*, **é normal**. A Cloudflare só não *vende* `.com.br`, mas cuida do DNS normalmente. Siga pela opção de **conectar** o domínio (Continue / Connect).
3. Escolha o plano **Free** (role a página até o fim; ele fica embaixo dos pagos) e clique em **Continue**.
4. A Cloudflare mostra os **registros DNS que achou** na HostGator.
   - Se você usa e-mail lá, confira se os **MX** vieram. Se faltar algum, clique em **Add record** e copie da HostGator.
   - Registros antigos apontando para outro lugar (Netlify: A `75.2.60.5` ou CNAME `*.netlify.app`) podem ser apagados. O fit vai ganhar um registro novo na Parte 4.
   - Clique em **Continue to activation**.
5. A Cloudflare mostra **2 nameservers**, algo como:
   ```
   alguma-coisa.ns.cloudflare.com
   outra-coisa.ns.cloudflare.com
   ```
   **Copie os dois exatamente como aparecem.** Os nomes mudam de conta para conta. Deixe essa aba aberta.

---

## Parte 3: trocar os nameservers na HostGator (10 min)

### 3a. Desligar o DNSSEC (só se estiver ligado)

Com DNSSEC ligado, trocar os nameservers **derruba o domínio**.

- Na HostGator: **Domínios → bworld.com.br**. Se aparecer **DNSSEC** ativado, desative.
- Se tiver acesso ao **https://registro.br** (login com o CPF/CNPJ do titular): **Painel → bworld.com.br → DNS → DNSSEC**. Se tiver chave cadastrada, remova.
- Se não aparecer nada de DNSSEC em nenhum dos dois, provavelmente está desligado. Pode seguir.

### 3b. Trocar os servidores DNS

**Caminho pela HostGator:**

1. Entre em **https://cliente.hostgator.com.br** (Portal do Cliente).
2. No menu, clique em **Domínios**.
3. Clique em **bworld.com.br** (ou em **Gerenciar**, ao lado dele).
4. Procure **Servidores DNS** / **Alterar servidores DNS** / **Nameservers**.
5. Escolha a opção de **usar servidores personalizados** (não os "da HostGator").
6. Apague os que estão lá (`ns...hostgator...`) e cole:
   - Servidor 1: o primeiro nameserver da Cloudflare
   - Servidor 2: o segundo
7. Clique em **Salvar**/**Alterar**.

**Caminho alternativo pelo Registro.br** (se a HostGator não deixar mudar e você tiver o login do titular):

1. Entre em **https://registro.br** → **Painel**.
2. Clique em **bworld.com.br** → **Alterar servidores DNS**.
3. Marque **Utilizar outros servidores DNS**, cole os dois da Cloudflare e clique em **Salvar dados**.

### 3c. Avisar a Cloudflare

1. Volte na aba da Cloudflare e clique em **Check nameservers now**.
2. Espere. O `.br` costuma atualizar em minutos, mas pode levar algumas horas. Quando ativar, a Cloudflare manda um e-mail ("**bworld.com.br is now active on a Cloudflare Free plan**") e o domínio aparece como **Active** no painel.

Você pode fazer a Parte 4 enquanto espera. Só o passo do domínio próprio (4c) depende disso.

### 3d. Ajustes rápidos depois de ativar

Em **bworld.com.br** no painel da Cloudflare:

1. **SSL/TLS → Overview**: deixe em **Full** (ou **Full (strict)**).
2. **SSL/TLS → Edge Certificates**: ligue **Always Use HTTPS**.
3. Se você desligou o DNSSEC no passo 3a: **DNS → Settings → DNSSEC → Enable DNSSEC**. A Cloudflare mostra os dados para cadastrar no Registro.br/HostGator. É opcional, pode deixar para depois.

---

## Parte 4: subir o bfit no Cloudflare Pages (10 min)

O bfit é um site estático: a pasta `site/` vai como está, sem build.

### 4a. Criar o projeto

1. No menu da esquerda da Cloudflare: **Compute (Workers) → Workers & Pages** (ou só **Workers & Pages**).
2. Clique em **Create** (ou **Create application**).
3. Clique na aba **Pages**. Se não tiver aba, procure o link "**Looking to deploy Pages? Get started**".
4. Clique em **Import an existing Git repository** (ou **Connect to Git**).
5. Clique em **Connect GitHub**. Abre uma janela do GitHub:
   - Escolha **Only select repositories** → marque **bfit** (depois dá para adicionar os outros apps).
   - Clique em **Install & Authorize**.
6. De volta na Cloudflare, selecione **higorbuueno/bfit** e clique em **Begin setup**.

### 4b. Configurar o build

**Se a tela pedir "Deploy command: npx wrangler deploy"** (é o fluxo de **Workers**, que a Cloudflare abre por padrão): está tudo certo, use esse mesmo.

| Campo | Valor |
|---|---|
| Project name | `fit` (tem que ser igual ao `"name"` do `wrangler.jsonc`) |
| Build command | *(deixe vazio)* |
| Deploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` (pode deixar) |

O arquivo `wrangler.jsonc` na raiz do repositório diz à Cloudflare para publicar **só a pasta `site/`**. Ele precisa estar no GitHub (commit + push) **antes** de clicar em **Deploy**. O endereço provisório fica `https://fit.<sua-conta>.workers.dev`.

**Se, em vez disso, aparecer a tela antiga do Pages** (com "Build output directory"), preencha assim:

| Campo | Valor |
|---|---|
| Project name | `bfit` (vira `bfit.pages.dev`) |
| Production branch | `main` |
| Framework preset | **None** |
| Build command | *(deixe vazio)* |
| Build output directory | `site` |
| Root directory (em *Advanced*) | *(deixe vazio)* |

Não precisa de variável de ambiente: a configuração do bfit fica no `site/config.js`, e ela é pública.

Clique em **Save and Deploy**. Em menos de 1 minuto deve aparecer **Success**. Abra o link `https://bfit.pages.dev` e teste o login.

> A partir de agora, todo `git push` na `main` publica sozinho.

### 4c. Ligar o fit.bworld.com.br (depois que o domínio estiver Active)

**Workers:** em **Workers & Pages → fit → Settings → Domains & Routes → + Add → Custom domain**, digite `fit.bworld.com.br` e clique em **Add domain**. A Cloudflare cria o DNS e o SSL sozinha.

**Pages:**

1. Em **Workers & Pages → bfit**, clique na aba **Custom domains**.
2. Clique em **Set up a custom domain**.
3. Digite `fit.bworld.com.br` → **Continue**.
4. Como o DNS já está na Cloudflare, ela mostra o registro que vai criar (CNAME `fit` → `bfit.pages.dev`). Clique em **Activate domain**.
5. Espere o status ficar **Active**. Leva de alguns minutos até ~1 hora por causa do certificado SSL.
6. Abra **https://fit.bworld.com.br**. 🎉

---

## Parte 5: ajustes no Supabase (3 min)

1. Entre em **https://supabase.com/dashboard** → projeto do bfit.
2. **Authentication → URL Configuration**:
   - **Site URL**: `https://fit.bworld.com.br`
   - **Redirect URLs** → **Add URL**: `https://fit.bworld.com.br/**` (e, se quiser, o endereço provisório: `https://fit.<sua-conta>.workers.dev/**` no Workers ou `https://bfit.pages.dev/**` no Pages)
   - **Save**.

Isso afeta os links dos e-mails do Supabase (confirmar conta, trocar senha). O login com e-mail e senha funciona sem esse ajuste, mas é melhor deixar certo.

---

## Parte 6: avisar os alunos (importante)

Para o navegador, endereço novo é **outro site**. Quem usava o endereço antigo precisa:

1. Abrir **fit.bworld.com.br** e **entrar de novo** (os dados estão no Supabase, nada se perde).
2. **Reativar o aviso de descanso.** A inscrição de notificação é presa ao endereço, então a antiga para de servir.
3. **Instalar de novo na tela inicial** e apagar o ícone antigo.

Mensagem pronta para mandar:

> O app de treino mudou de endereço: **https://fit.bworld.com.br** 💪
> Abre por esse link, entra com o mesmo e-mail e senha, ativa de novo o aviso de descanso e adiciona na tela inicial (pode apagar o ícone antigo).

Deixe o endereço antigo da Netlify (`*.netlify.app`) no ar por umas semanas. Depois dá para desligar na Netlify: **site do bfit → Site configuration → General → Danger zone → Delete this site**.

---

## Parte 7 (depois): os próximos apps

Para cada app novo (finance, agenda...):

1. Repositório próprio no GitHub.
2. **Workers & Pages → Create → Pages → Connect to Git**, como na Parte 4. Se o repositório não aparecer: **Add account / Configure GitHub app** e marque o repositório novo.
3. **Custom domains → `finance.bworld.com.br`**.
4. Chaves secretas (Pluggy etc.) **nunca** no código: **Settings → Variables and Secrets → Add → tipo Secret**, usadas só por Pages Functions/Workers ou por Supabase Edge Functions.
5. Para o banco, use o **mesmo projeto Supabase** com um schema por app (`fit`, `finance`, `agenda`). No plano grátis são 2 projetos no total, e um projeto parado por 7 dias é pausado.

---

## Checklist

- [ ] Conta Cloudflare criada + 2FA
- [ ] bworld.com.br adicionado no plano Free
- [ ] DNSSEC conferido/desligado
- [ ] Nameservers trocados na HostGator (ou no Registro.br)
- [ ] Domínio **Active** na Cloudflare
- [ ] SSL em Full + Always Use HTTPS
- [ ] Projeto Pages `bfit` (output `site`) funcionando em bfit.pages.dev
- [ ] `fit.bworld.com.br` ligado e com cadeado
- [ ] Site URL / Redirect URLs no Supabase
- [ ] Alunos avisados do link novo
