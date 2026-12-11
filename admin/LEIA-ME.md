# BFIT Admin (só no seu PC)

Mostra os alunos, a semana em que cada um está, se o treino está vencendo, quantos treinos fez e o último treino. Por aqui você baixa os registros de cada aluno (para mandar ao Claude) e importa o treino novo direto na conta dele: o aluno não precisa exportar nem colar nada.

## Configurar (uma vez)
1. No Supabase: **Project Settings → API Keys → Secret keys**, copie a chave `sb_secret_...`.
2. Cole em `config.local.json`, no campo `secret_key`.

**A Secret key dá acesso total ao banco.** Ela fica só neste arquivo, no seu PC. Nunca coloque dentro da pasta `site`, não mande no chat e não suba no Netlify.

## Usar
```powershell
python E:\Trabalho\MEU-MUNDO\bfit\admin\admin.py
```
O painel abre em http://127.0.0.1:8790 e só funciona nesse computador. Para parar, use Ctrl+C.

- **Menu**: o painel tem três telas no menu lateral. **Visão geral** mostra os pedidos de treino e quem precisa de atenção. **Alunos** tem a lista completa, busca e filtro por personal. **Personais** tem o cadastro dos personais.
- **Cadastro de personal** (tela Personais, botão Novo personal): nome, com e-mail e telefone opcionais. O nome aparece no app dos alunos dele ("Solicitar treino para Higor"). Se você renomear, o app dos alunos dele atualiza junto. Só dá para excluir um personal que não tem alunos.
- **Cadastro de aluno** (tela Alunos, botão Novo aluno): nome, e-mail, senha provisória e personal. A conta já sai pronta: passe o e-mail e a senha para o aluno entrar no app. O lápis da linha edita os dados, troca o personal ou define uma senha nova. Alunos que criam a conta sozinhos pelo app aparecem como "Sem personal": é só editar e vincular.
- **Tabela de personais**: na primeira vez, rode o `site/supabase/schema.sql` no SQL Editor do Supabase (pode rodar de novo sem problema). Sem a tabela, o painel avisa no topo. Os personais só o painel acessa; o aluno vê apenas o nome do personal dele, gravado no cadastro dele (`app_metadata`), que só a Secret key altera.
- **Pedidos de treino novo**: quando o aluno toca em "Solicitar treino novo" no app, o pedido aparece no topo do painel, com a mensagem dele (se escreveu) e em que ponto do treino está. O título da aba mostra quantos pedidos há, e o painel se atualiza sozinho a cada minuto. Com **Ativar avisos do Windows**, chega uma notificação quando entra pedido novo com o painel aberto. **Dispensar** fecha o pedido sem importar treino.
- **Baixar registros**: gera o `registros-nome-data.json` (com o pedido e a mensagem do aluno). Mande ao Claude para ele montar o próximo bloco.
- **Importar treino**: cole o `.app.json` que o Claude devolveu (ou escolha o arquivo). O treino atual vira histórico, o pedido do aluno fecha sozinho, e o treino novo aparece no celular dele na próxima vez que ele abrir o app.

Os pedidos ficam na tabela `pedidos` do Supabase. Se ela ainda não existe, rode de novo o `site/supabase/schema.sql` no SQL Editor (pode rodar quantas vezes quiser).

Situação: **Em dia** · **Vence em N dias** (faltam 14 dias ou menos) · **Vencido** · **Começa em** · **Sem treino**.

## Arquivos

- `admin.py`: servidor local e tudo que fala com o Supabase, dividido em seções (configuração, personais, alunos, pedidos, treinos, dados da página, rotas HTTP). As rotas ficam no fim do arquivo.
- `web/index.html`: estrutura da página e os diálogos (novo aluno, novo personal, importar, excluir).
- `web/painel.css`: visual. Em tela larga, os alunos aparecem numa grade; em tela menor, viram cartões. Nada rola para o lado.
- `web/painel.js`: as telas (Visão geral, Alunos, Personais), os diálogos e o que cada botão faz (lista `ACOES`). Na linha de cada aluno: Registros (baixar/copiar), Treino (baixar/copiar o treino atual) e Importar treino. Clique na foto do aluno ou do personal para editar; excluir fica dentro dessa janela.
- `config.local.json`: url e Secret key. Fica só no seu PC.
