# LABIA CLIPS · Lábia de Cachorro

Plataforma privada de monetização para editores de vídeos curtos
(codinome interno: **LABDOG**).

**Tecnologias:** Next.js 16 · TypeScript · Tailwind CSS 4 · Supabase · PostgreSQL

---

## Etapa 1 — o que está pronto

| # | Item | Onde fica |
|---|------|-----------|
| 1 | Estrutura do projeto | `src/` (app, componentes, lib) e `supabase/` (banco) |
| 2 | Design system (preto, grafite e dourado + mascote) | `src/app/globals.css`, `src/components/ui`, `src/components/brand` |
| 3 | Menu lateral (computador e celular) | `src/components/layout/sidebar.tsx` |
| 4 | Login e cadastro | `src/app/(auth)`, `src/lib/auth` |
| 5 | Dashboard do editor | `src/app/painel/page.tsx` |
| 6 | Dashboard administrativo | `src/app/admin/page.tsx` |
| + | Banco de dados com RLS e travas financeiras | `supabase/migrations/` |

Os dashboards (`/painel` e `/admin`) usam **somente dados reais do Supabase**: sem dados,
mostram zero ou “ainda não existem dados” — nunca números inventados. As contas ficam em
`src/lib/dashboard/resumo.ts` (com testes). Dados de exemplo só aparecem no **modo
demonstração** (`npm run dev:demo`), sempre com a faixa azul “Dados demonstrativos”.

---

## Como rodar

```bash
npm install
npm run dev
```

Abra http://localhost:3000.

Sem Supabase configurado, o app entra em **modo demonstração**: a tela de login
mostra os botões “Entrar como editor” e “Entrar como admin”. Nada é salvo.

### Ligar o Supabase de verdade

1. Crie um projeto em supabase.com.
2. Copie `.env.example` para `.env.local` e preencha a URL e a chave *publishable*.
3. Rode, em ordem, as migrações da pasta `supabase/migrations/`
   (pelo SQL Editor do painel ou com `supabase db push`).
4. Cadastre-se pelo app e confirme o e-mail.
5. Torne sua conta administradora (uma única vez, no SQL Editor):

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'SEU_EMAIL');
   ```

Assim que as variáveis existem, o modo demonstração desliga sozinho.

---

## Modelo de acesso — plataforma 100% gratuita (migração `20261127000100_plataforma_gratuita.sql`)

**Regra definitiva do dono (2026-11-27): nenhum editor paga nada.** Não existe plano, mensalidade nem contratação.

| Todo editor logado (novo ou antigo) | |
|---|---|
| Dashboard, campanhas, regras, perfil, ranking | ✅ |
| Participar de campanhas abertas (no prazo e com orçamento) | ✅ |
| Vídeos originais das campanhas em que participa | ✅ |
| Enviar publicações e acompanhar views | ✅ |
| Carteira, ganhos, saques e histórico | ✅ |

- **Banco:** a regra central `private.has_active_subscription()` agora é só "está logado" — todas as políticas
  (participar, enviar, vídeos/arquivos) seguem com as outras travas (dono dos dados, participação ativa, campanha
  aberta, orçamento, rede aceita). Todos os planos estão desativados e um gatilho impede reativá-los;
  `admin_ativar_assinatura` e `admin_cancelar_assinatura` não podem mais ser chamadas pelo app.
- **Histórico:** as assinaturas antigas ficam guardadas só para auditoria (admin vê em `/admin/editores/[id]`).
- **Arquivos dos vídeos:** bucket privado `campaign-materials`, links temporários de 1 hora só para quem participa
  da campanha (ou admin). Regra única: `private.pode_acessar_materiais`.
- **Capas:** bucket privado `campaign-covers` (até 5 MB, JPG/PNG/WEBP).
- **Testar as telas sem senha:** `npm run dev:demo` (só em desenvolvimento) com os perfis "Editor novo",
  "Editor com dados", "Editor antigo" e "Administrador".

---

## Etapa 2 — gestão de campanhas

| Onde | O que faz |
|---|---|
| `/admin/campanhas` | Lista todas as campanhas (inclusive rascunhos) com situação, participantes, vídeos e orçamento |
| `/admin/campanhas/nova` | Formulário completo; a campanha nasce como **rascunho** |
| `/admin/campanhas/[id]` | Editar, Publicar · Pausar · Retomar · Encerrar · Excluir rascunho, capa, vídeos originais e participantes |
| `/admin/videos` | Atalho para escolher a campanha e enviar vídeos |
| `/painel/campanhas` e `/painel/campanhas/[id]` | Vitrine com capa, remuneração, prazo, redes e orçamento; botão Participar |
| `/painel/biblioteca` | Vídeos das campanhas em que o editor participa |

Regras garantidas pelo banco (migração `20261107000100_gestao_campanhas.sql`):

- Ciclo de vida: rascunho → aberta → pausada ⇄ aberta → encerrada. Encerrada não volta; publicada não vira rascunho.
- Só rascunho pode ser excluído (rascunho nunca tem participantes).
- Depois que alguém entra, **valor, views por pagamento, meta mínima, limite por editor, redes e início ficam travados**.
- Participar (gratuito) exige campanha aberta, dentro do prazo e **com orçamento disponível**. Duplicada é recusada.
- A participação registra data e situação (`ativa` / `removida`).
- Upload: o servidor confere se é admin e gera um link de envio de uso único; o arquivo vai direto do navegador
  para o Storage privado; o servidor confere que chegou e registra.
- Toda mudança em campanhas, vídeos e participações fica na auditoria.

---

## Etapa 3 — ativação de assinaturas pelo admin (ENCERRADA)

> ⚠️ Desde 2026-11-27 a plataforma é gratuita: as telas abaixo foram removidas e as funções não podem mais ser
> chamadas pelo app. A lista de editores virou `/admin/editores`. O texto fica só como registro do que existiu.

Enquanto o pagamento online não existia, o admin ativava a assinatura depois de receber o pagamento (ex.: Pix).

| Onde | O que faz |
|---|---|
| `/admin/assinaturas` | Todos os editores com situação (Ativa · Vence em breve · Vencida · Sem assinatura), busca por nome/e-mail e filtros |
| `/admin/assinaturas/[userId]` | Ativar ou renovar (escolhe o plano, comprovante e observação opcionais), histórico completo e Cancelar com motivo |
| `/painel/assinatura` | O editor vê o próprio histórico de períodos |

Regras garantidas pelo banco (migração `20261108000000_ativar_assinaturas.sql`, funções `admin_ativar_assinatura`,
`admin_cancelar_assinatura`, `admin_listar_assinantes` — todas recusam quem não é admin):

- Preço e duração são **copiados do plano** no momento da ativação (mudar o preço depois não altera o que já foi pago).
- **Renovação antecipada** começa quando a assinatura atual acaba: ninguém perde dias.
- **Clique duplo não ativa duas vezes** (cada formulário tem uma chave única) e **o mesmo comprovante não serve duas vezes**.
- Períodos ativos do mesmo editor **nunca se sobrepõem**.
- Cancelar exige motivo, corta o acesso na hora e **não apaga** ganhos, publicações nem histórico.
- Toda ativação e cancelamento fica na auditoria (quem fez e quando).

---

## Etapa 4 — publicações e validação

| Onde | O que faz |
|---|---|
| `/painel/enviar` | Editor escolhe a campanha em que participa, a rede, cola o link e dá um título; vê "Minhas publicações" com situação e motivo |
| `/admin/validacao` | Lista com filtros (campanha, editor, rede, situação), link original, data de envio e botões Iniciar análise · Aprovar · Reprovar · Invalidar · Reabrir |
| `/admin/validacao/[id]` | Detalhes, visualizações (só verificadas) e histórico permanente |

Situações: **Aguardando análise → Em análise → Aprovada / Reprovada / Removida**. Regras garantidas pelo banco
(migração `20261108000100_publicacoes_validacao.sql`):

- Enviar (gratuito) exige participação ativa, campanha aberta (situação, prazo e orçamento) e rede aceita.
- O link precisa ser da rede escolhida; o servidor também confere o formato (vídeo, não perfil) e tira parâmetros extras.
- **O mesmo vídeo não entra duas vezes**, nem com link diferente: chave canônica por rede (`post_key`: id do vídeo).
- Situação só muda pela função `admin_avaliar_publicacao` (só admin; editor não muda nada, nem o admin muda por fora).
- Reprovar ou invalidar exige motivo (o editor vê); reabrir limpa o motivo; Removida é definitiva; não invalida
  publicação que já tenha ganhos.
- Quem avaliou e quando fica na publicação; cada mudança fica em `submission_status_history` (permanente).
- Visualizações: `submission_metrics` é o histórico (informadas pelo editor × verificadas por API/ajuste) e atualiza
  o resumo da publicação sozinho. **Nada é inventado e aprovar não gera ganho.**

---

## Etapa 5 — visualizações (sem APIs ainda)

| Onde | O que faz |
|---|---|
| `/painel/views` | Editor vê, por publicação, as views **informadas** e **verificadas**, o histórico e informa as próprias views |
| `/admin/visualizacoes` | Lista "Para conferir" (com filtros), resumo e o botão **Registrar conferência** |
| `/admin/validacao/[id]` | Bloco de visualizações com histórico completo (quem registrou e quando) |

Regras garantidas pelo banco (migração `20261109000000_visualizacoes.sql`):

- **Informadas** (`informar_visualizacoes`): só o dono, em publicação aguardando/em análise/aprovada, no máximo a cada
  6 horas. **Nunca contam como válidas.**
- **Verificadas** (`admin_registrar_visualizacoes`): só admin, só publicação **aprovada**, válidas ≤ total e explicação
  obrigatória de como conferiu.
- "Para conferir" = nunca conferida, conferida há mais de 7 dias, ou o editor informou números novos depois.
- Cada leitura é **permanente** em `submission_metrics`. Nenhuma API é chamada, nada é estimado e **nenhum ganho é
  calculado** — isso fica para a etapa de ganhos.

### Passo 04 — gráficos, comprovantes e fontes (migração `20261109000100_metricas_graficos_comprovantes.sql`)

- **Gráficos** (só dados reais; sem dados suficientes → aviso, nunca número inventado; no modo demonstração ficam vazios):
  - Editor (`/painel/views`): evolução das suas views verificadas + gráfico por publicação (verificadas × informadas,
    com a última conferência marcada) e histórico por data.
  - Admin (`/admin/visualizacoes/graficos`): geral, por campanha e comparação entre campanhas, com filtros de
    período, campanha, editor e rede. Fonte: `admin_serie_visualizacoes` (última conferência de cada publicação aprovada
    até o fim de cada dia, horário de Brasília).
- **Comprovantes (print)**: bucket privado `view-proofs` (`<editor>/<publicação>/<arquivo>`, JPG/PNG/WEBP até 5 MB).
  O servidor confere tamanho, tipo **e o conteúdo real** do arquivo; o banco confere de novo e liga o print à leitura
  informada. Só o dono e o admin abrem. O print **não** transforma nada em verificada; depois de ligado, não pode ser
  apagado nem trocado.
- **Origem de cada leitura**: `source_kind` = `editor` · `manual` · `api`. Leituras de API (futuras) só da mesma rede,
  em publicação aprovada e guardando a resposta original (`raw`). Contrato dos conectores em `src/lib/views/fontes.ts`
  (nenhum conectado; sem simulação nem scraping).

### Base de views para pagamento (migração `20261109000200_base_pagavel_views.sql`)

Decisão do dono: **conferência manual da equipe e APIs oficiais podem valer para pagamento**; o número informado pelo
editor **nunca** vale. Ainda é só o número de views: nenhum valor em dinheiro é calculado aqui.

- **Uma fonte por publicação, nunca a soma:** vale a leitura verificada mais recente (manual ou API).
- **Divergência:** manual × API com até **48 h** entre si e diferença acima de **10%**, ou leitura nova mais de **10%
  menor** que a da outra fonte → a publicação **sai da base** e aparece em **Visualizações → Divergências**. O admin
  escolhe UMA leitura e escreve a justificativa (`admin_resolver_divergencia`); a decisão é permanente. Se chegar leitura
  nova depois, o sistema reavalia sozinho. (Os limites 10% e 48 h ficam em `private.base_pagavel` e podem ser ajustados.)
- **Toda leitura guarda origem, data e responsável:** pessoa (`recorded_by`) ou integração (`integration_id` +
  `external_reading_id`). A mesma leitura de API não entra duas vezes.
- **APIs (para depois, sem reconstruir nada):** cadastrar a integração em `metric_integrations` e ativá-la; o conector
  roda num servidor confiável e grava com `registrar_leitura_api(...)` usando a chave de serviço. O banco exige
  integração ativa da mesma rede, publicação aprovada, vídeo igual ao da publicação, data válida (até 30 dias, nunca no
  futuro) e a resposta original guardada. Hoje **nenhuma** integração está cadastrada.
- Onde aparece: resumo e coluna "Base p/ pagamento" em `/admin/visualizacoes`, quadro completo + decisões em
  `/admin/validacao/[id]`, cartão "Base p/ pagamento" em `/painel/views`, integrações cadastradas em
  `/admin/visualizacoes/graficos`.

## Etapa 6 — ganhos, carteira e saques (migração `20261109000300_ganhos_carteira_saques.sql`)

Decisões do dono: o ganho **só entra no saldo depois que o admin aprova**; saque mínimo **R$ 20,00**; as views contam
**até a campanha ser encerrada**; se as views **caírem** depois de um ganho, **nada é descontado sozinho** (o admin é
avisado e pode fazer um ajuste manual justificado). **Nenhum dinheiro sai pelo app**: o Pix é feito pela equipe e só
registrado aqui.

| Onde | O que faz |
|---|---|
| `/admin/ganhos` | Prévia por publicação → **Calcular** (ganhos ficam PENDENTES e reservam orçamento) → **Aprovar** em lote (crédito no saldo) ou **Cancelar** com motivo; ajuste manual de saldo |
| `/admin/saques` | Pedidos em aberto com a chave Pix (botão copiar) → **Registrar pagamento** (código do Pix + comprovante opcional) ou **Recusar** (valor volta) |
| `/admin/relatorios` | Orçamento por campanha, ganhos aprovados e saques pagos no período, exportação **CSV** |
| `/painel/carteira` | Saldo disponível / pendente / já sacado, pedido de saque via Pix e cancelamento do pedido em aberto |
| `/painel/ganhos` | Cada ganho: campanha, publicação, faixa de views paga, valor e situação |
| `/painel/pagamentos` | Saques (código do Pix e comprovante) e o **extrato** permanente com o saldo após cada movimento |

Regras garantidas pelo banco:

- **Cálculo** (`admin_gerar_ganhos`, só admin): usa a **base para pagamento** (uma leitura, nunca a soma); divergência,
  publicação sem conferência ou abaixo da meta não geram nada. Paga só a **diferença** desde o último cálculo (sem
  perder centavos no arredondamento) e respeita **orçamento** e **limite individual** — quando limita, a faixa de views
  paga acompanha o dinheiro. Calcular de novo não duplica. Ninguém calcula/aprova/paga o próprio dinheiro.
- **Aprovação** (`admin_aprovar_ganhos`): vira crédito **uma única vez** no extrato. Cancelar (`admin_cancelar_ganho`)
  só ganho pendente, com motivo; devolve a reserva e não volta sozinho até uma nova conferência.
- **Saque** (`solicitar_saque`): mínimo R$ 20 (em `app_settings`), saldo suficiente, chave Pix validada (CPF/CNPJ com
  dígito verificador, e-mail, celular, aleatória), **um pedido por vez**, clique duplo não duplica. O valor sai do saldo
  na hora (débito no extrato) e **volta** (estorno) se o editor cancelar ou a equipe recusar. Pagamento
  (`admin_pagar_saque`) exige código do Pix **único**; comprovante fica no bucket privado `withdrawal-proofs`.
- **Campanha encerrada**: data registrada (`closed_at`) e nenhuma conferência nova é aceita.
- **Permanente**: ganhos e saques não podem ser apagados; valor/faixa de um ganho e dados de um pedido não mudam; saldo
  nunca negativo; o saldo sempre bate com a soma do extrato (testado).

## Plano Mensal descontinuado (migração `20261127000000_remover_plano_mensal.sql`) — superado

> Logo depois, a plataforma virou 100% gratuita (migração `20261127000100_plataforma_gratuita.sql`): o bimestral
> também foi desativado. Veja "Modelo de acesso".

- Novas contratações: **só o Plano Bimestral** (R$ 425,00 por 60 dias).
- O mensal foi **desativado, não apagado**: assinaturas mensais antigas (ativas ou vencidas), preços pagos e
  auditoria ficam intactos. Quem ainda tem mensal ativo continua com acesso até o fim do período.
- `admin_ativar_assinatura` já recusa plano desativado; um gatilho impede reativar o mensal (nem o admin consegue).
- O editor vê para contratar só planos ativos; continua vendo o nome dos planos que já assinou no próprio histórico.

---

## Testes

```bash
npm run check      # tudo abaixo de uma vez
npm run typecheck  # tipos TypeScript
npm run lint       # padrões de código
npm test           # ganhos, Pix, campanhas, histórico de assinaturas, links, visualizações, gráficos e relatórios (35 testes)
npm run test:db    # segurança do banco (79 testes, PostgreSQL embutido)
```

`test:db` roda a migração num PostgreSQL de verdade (PGlite) e tenta burlar as
regras: editor tentando virar admin, alterar saldo, ver dados de outro editor,
estourar orçamento, receber duas vezes pelas mesmas views, apagar o extrato, etc.

---

## Segurança financeira (já garantida pelo banco)

- **Dinheiro em centavos** (inteiros), nunca em decimal.
- **RLS em todas as tabelas:** cada editor só enxerga os próprios dados; visitante anônimo não lê nada.
- **Editor não escreve em tabelas financeiras** (ganhos, carteiras, extrato, saques).
- **Papel (editor/admin) vem do banco**, nunca do formulário; ninguém se promove sozinho.
- **Orçamento nunca ultrapassado** (`budget_committed_cents <= budget_total_cents`).
- **Limite individual por editor** verificado no banco.
- **Sem pagamento duplicado:** a mesma faixa de views não pode gerar dois ganhos; cada ganho vira crédito uma única vez; cada saque é debitado uma única vez; chaves de idempotência únicas.
- **Saldo nunca negativo.**
- **Extrato e auditoria permanentes:** não podem ser alterados nem apagados.
- **Auditoria** de mudanças em planos, campanhas, assinaturas, ganhos, carteiras e saques (quem, quando, antes/depois).

## Redes sociais

TikTok, Instagram e YouTube estão modelados (`social_network`, `external_post_id`,
`submission_metrics.source`). A integração com as APIs oficiais entra numa etapa
própria; nada aqui simula acesso às APIs.

---

## Próximas etapas sugeridas

2. ✅ Campanhas (CRUD do admin, upload de vídeos no Supabase Storage, participação) — etapa 2.
3. ✅ Assinaturas — etapa 3, depois **removidas**: a plataforma é 100% gratuita (histórico guardado para auditoria).
4. ✅ Envio de publicações e validação pelo admin — etapa 4.
5. ✅ Visualizações informadas e conferidas manualmente — etapa 5 + base para pagamento (manual ou API, nunca soma,
   divergências decididas pelo admin). (Falta: conectar as APIs oficiais.)
6. ✅ Ganhos, carteira, saques e relatórios — etapa 6 (Pix feito fora do app e registrado pela equipe).
7. ✅ Dashboards com dados reais (2026-11-27). Falta: ranking e conquistas.
8. Conexão com as APIs oficiais.
