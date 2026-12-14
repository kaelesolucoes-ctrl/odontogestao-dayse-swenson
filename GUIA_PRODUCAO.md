# Guia de Publicação e Operação em Produção — OdontoGestão v1.0 MVP

Este guia reúne o passo a passo para colocar o sistema no ar com **custo R$ 0/mês**, acessando tanto no **PC do consultório (Windows)** quanto no **celular** dos dentistas e administradores.

---

## 1. Ambiente de Testes vs. Produção

Você já tem um projeto no Supabase com os 3 usuários de teste (`admin@clinica.com`, `dentista@clinica.com`, `secretaria@clinica.com`).

- **Recomendação:** quando for começar a cadastrar pacientes reais, crie um **segundo projeto no Supabase** só para **Produção** (deixando o primeiro apenas para testes futuros), ou limpe todos os dados de teste e troque os usuários pelos e-mails reais da sua equipe.
- **Incerteza para verificar antes:** confirme na página oficial `supabase.com/pricing` se o plano gratuito vigente continua permitindo **2 projetos gratuitos ativos** simultaneamente e qual é o limite atual de espaço em banco (historicamente 500 MB) e regra de pausa por inatividade (~7 dias sem acesso).

### Montando o banco de Produção do zero
1. No novo projeto de Produção no Supabase, abra **SQL Editor → New query**.
2. Cole todo o conteúdo de `supabase/PRODUCAO_COMPLETO.sql` e clique em **Run**.
3. Em **Authentication → Users → Add user**, crie os usuários reais da clínica (marcando **Auto Confirm User**).
4. Vincule a sua clínica real e os usuários reais usando o modelo comentado no final de `supabase/PRODUCAO_COMPLETO.sql`.
5. (Opcional) Rode `supabase/migrations/008_etapa7_auditoria_e_hardening.sql` para confirmar que todas as 10 tabelas aparecem com `status = OK`.

---

## 2. Publicar na Cloudflare Pages (para acessar do PC e do Celular)

### Passo prévio: gerar a pasta `dist/` atualizada
Se for publicar apontando para o banco de Produção, atualize o `.env.local` com a URL e a chave pública do projeto de Produção antes de gerar o build, ou defina essas variáveis no painel da Cloudflare.

No terminal do projeto (sempre usando `npm.cmd` no PowerShell do Windows):

```powershell
npm.cmd run build
```

Isso gera a pasta `dist/` pronta (já com `sw.js`, `manifest.webmanifest`, `_redirects` e `_headers` de segurança).

### Método A — Direct Upload (mais rápido, sem precisar de Git instalado)
1. Acesse `dash.cloudflare.com` (usando o e-mail específico do projeto).
2. No menu lateral, vá em **Workers & Pages → Create → Pages → Upload assets**.
3. Dê um nome ao projeto (ex.: `odontogestao-clinica`).
4. Arraste a pasta **`dist/`** inteira para a tela de upload e clique em **Deploy site**.
5. Ao finalizar, a Cloudflare gera um endereço `https://...pages.dev` com cadeado HTTPS pronto para abrir no PC e no celular!

### Método B — Deploy Automático via GitHub (recomendado para evoluções futuras)
1. Instale o Git no Windows (`git-scm.com`) e crie um repositório privado no GitHub com o e-mail do projeto.
2. Suba o código para o GitHub (o `.gitignore` já protege `.env.local` para não vazar chaves).
3. Na Cloudflare (**Workers & Pages → Create → Pages → Connect to Git**), selecione o repositório e configure:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variables (Production):**
     - `VITE_SUPABASE_URL` = URL do seu Supabase de Produção
     - `VITE_SUPABASE_PUBLISHABLE_KEY` = chave pública (`sb_publishable_...` ou `anon`) do seu Supabase de Produção

---

## 3. Instalar como Aplicativo (PWA)

- **No PC do Consultório (Windows — Chrome ou Edge):**
  1. Acesse o link `https://...pages.dev` da clínica.
  2. Clique no ícone **"Instalar aplicativo"** no canto direito da barra de endereço (ou menu `⋮ → Salvar e compartilhar → Instalar página como aplicativo`).
  3. Será criado um ícone na Área de Trabalho e o sistema abrirá em janela própria.

- **No Celular (Android Chrome / iPhone Safari):**
  - **Android (Chrome):** abra o link → menu `⋮` → **Adicionar à tela inicial / Instalar aplicativo**.
  - **iPhone (Safari):** abra o link → botão **Compartilhar** (quadrado com seta) → **Adicionar à Tela de Início**.

---

## 4. Rotina Semanal de Segurança, LGPD e Plano Gratuito

1. **Backup semanal (obrigatório):** toda sexta-feira, o Administrador entra na tela **Início**, clica em **Baixar Backup Completo (.JSON)** no cartão **Backup de Segurança** e salva o arquivo em um Google Drive ou pen drive fora do PC da recepção.
2. **PC compartilhado na recepção:**
   - Cada pessoa deve usar seu próprio login (Secretária nunca deve ficar logada na conta do Administrador ou Dentista).
   - Ao sair do balcão, usar o botão **Sair / Trocar usuário** (ao sair sem pendências offline, o sistema limpa o cache local de pacientes e agenda por privacidade/LGPD).
   - Por segurança adicional, o sistema encerra a sessão automaticamente após **60 minutos de inatividade** (desde que não haja pendências offline aguardando envio).
3. **Evitar pausa do plano gratuito (férias/feriados):** no plano gratuito do Supabase, projetos sem acesso por cerca de 7 dias podem pausar automaticamente. Em semanas de recesso, acesse o sistema 1 vez pelo celular ou reative com 1 clique no painel do Supabase ao retornar.
4. **Contingência offline:** se a internet cair na recepção, não limpe o histórico/cache do navegador enquanto o aviso amarelo mostrar pendências não enviadas. Assim que a internet voltar, aguarde a sincronização automática antes de fechar a janela.
