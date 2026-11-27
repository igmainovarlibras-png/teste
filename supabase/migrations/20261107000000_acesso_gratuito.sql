-- =====================================================================
--  LABIA CLIPS · Migração 3 — Novo modelo de acesso
--
--  • Cadastro e login gratuitos (já eram).
--  • Qualquer usuário LOGADO vê as campanhas publicadas (vitrine).
--  • Materiais exclusivos (vídeos originais) → só assinantes ativos e admin.
--  • Participar e enviar publicação → só assinantes ativos (já era; mantido).
--  • Assinatura vencida bloqueia novas participações/envios, mas NUNCA
--    apaga ganhos, publicações, extrato ou saques.
--  • Arquivos exclusivos ficam num bucket PRIVADO (sem URL pública).
--  Nada aqui apaga dados nem altera valores de planos ou remuneração.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Campanhas: vitrine aberta para todo usuário logado
-- ---------------------------------------------------------------------
drop policy "campanhas: assinante vê publicadas, admin vê todas" on public.campaigns;
create policy "campanhas: logado vê publicadas, admin vê todas" on public.campaigns
  for select to authenticated
  using (status <> 'rascunho' or private.is_admin());

-- ---------------------------------------------------------------------
-- 2. Vídeos originais = material exclusivo de assinantes
-- ---------------------------------------------------------------------
drop policy "vídeos: quem vê a campanha vê os vídeos" on public.campaign_videos;
create policy "vídeos: só assinante ativo (ou admin)" on public.campaign_videos
  for select to authenticated
  using (
    private.is_admin()
    or (
      private.has_active_subscription()
      and exists (select 1 from public.campaigns c where c.id = campaign_id and c.status <> 'rascunho')
    )
  );

-- ---------------------------------------------------------------------
-- 3. Função CENTRAL de consulta de assinatura para o app.
--    A regra "está ativa?" mora em UM lugar só: private.has_active_subscription().
--    Esta função apenas expõe o resultado para o próprio usuário logado.
-- ---------------------------------------------------------------------
create function public.minha_assinatura()
returns table (
  ativa        boolean,
  status       public.subscription_status,
  plano        text,
  inicia_em    timestamptz,
  termina_em   timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select
    private.has_active_subscription() as ativa,
    s.status,
    p.name,
    s.starts_at,
    s.ends_at
  from (select 1) as sempre
  left join lateral (
    select * from public.subscriptions
    where user_id = (select auth.uid())
    order by (status = 'ativa') desc, ends_at desc nulls last, created_at desc
    limit 1
  ) s on true
  left join public.plans p on p.id = s.plan_id;
$$;
revoke execute on function public.minha_assinatura() from public, anon;
grant execute on function public.minha_assinatura() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Arquivos exclusivos: bucket PRIVADO "campaign-materials".
--    Caminho dos arquivos: <id-da-campanha>/<nome-do-arquivo>
--    Sem URL pública: o app gera links temporários (assinados) e o
--    Storage só permite gerar para quem pode LER o arquivo (regras abaixo).
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('campaign-materials', 'campaign-materials', false)
on conflict (id) do update set public = false;

create policy "materiais: assinante ativo lê (ou admin)" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'campaign-materials'
    and (
      private.is_admin()
      or (
        private.has_active_subscription()
        and exists (
          select 1 from public.campaigns c
          -- "objects.name" (caminho do arquivo), NÃO "c.name" (nome da campanha)
          where c.id::text = (storage.foldername(objects.name))[1] and c.status <> 'rascunho'
        )
      )
    )
  );
create policy "materiais: admin envia" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'campaign-materials' and private.is_admin());
create policy "materiais: admin substitui" on storage.objects
  for update to authenticated
  using (bucket_id = 'campaign-materials' and private.is_admin())
  with check (bucket_id = 'campaign-materials' and private.is_admin());
create policy "materiais: admin apaga" on storage.objects
  for delete to authenticated
  using (bucket_id = 'campaign-materials' and private.is_admin());
