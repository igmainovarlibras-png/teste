-- =====================================================================
--  LABIA CLIPS · Migração 4 — Gestão de campanhas (Etapa 02)
--
--  • Participação registra data E situação (ativa / removida).
--  • Vídeos originais: só assinante ativo QUE PARTICIPA da campanha (ou admin).
--  • Capas num bucket PRIVADO próprio (todo usuário logado vê as capas das
--    campanhas publicadas; rascunho só o admin).
--  • Ciclo de vida da campanha garantido pelo banco:
--      rascunho → ativa → pausada ⇄ ativa → encerrada (encerrada não volta)
--  • Depois que alguém entra, os termos de pagamento ficam travados.
--  • Sem orçamento disponível, ninguém novo entra.
--  Nada aqui apaga dados, altera preços de planos ou o cálculo de ganhos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Situação da participação
-- ---------------------------------------------------------------------
create type public.participation_status as enum ('ativa', 'removida');
alter table public.campaign_participants
  add column status public.participation_status not null default 'ativa';
-- O editor continua enviando só campaign_id e user_id (status e earned_cents
-- ficam fora do GRANT): ele nunca escolhe a própria situação.

-- ---------------------------------------------------------------------
-- 2. Integridade dos dados da campanha e dos arquivos
-- ---------------------------------------------------------------------
alter table public.campaigns
  add constraint campaigns_limit_within_budget
    check (per_editor_limit_cents is null or per_editor_limit_cents <= budget_total_cents),
  add constraint campaigns_text_sizes check (
    coalesce(char_length(description), 0) <= 2000
    and coalesce(char_length(rules), 0) <= 4000
    and coalesce(char_length(requirements), 0) <= 4000
  ),
  -- A capa sempre mora na pasta da própria campanha: <id>/<arquivo>
  add constraint campaigns_cover_in_folder
    check (cover_path is null or cover_path like id::text || '/%');

alter table public.campaign_videos
  add column size_bytes bigint check (size_bytes is null or size_bytes > 0),
  add constraint campaign_videos_in_folder
    check (storage_path like campaign_id::text || '/%');

-- Toda campanha nasce como RASCUNHO: o admin não cria uma já publicada
-- (e a capa só entra depois, porque precisa do id da campanha).
revoke insert (status, cover_path) on public.campaigns from authenticated;

-- ---------------------------------------------------------------------
-- 3. Ciclo de vida e travas da campanha
-- ---------------------------------------------------------------------
create function public.check_campaign_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- 3.1 Só mudanças de situação permitidas.
  if new.status is distinct from old.status then
    if not (
         (old.status = 'rascunho' and new.status = 'ativa')
      or (old.status = 'ativa'    and new.status in ('pausada', 'encerrada'))
      or (old.status = 'pausada'  and new.status in ('ativa', 'encerrada'))
    ) then
      raise exception 'Mudança de situação não permitida: % → %.', old.status, new.status
        using errcode = '23514';
    end if;
    if new.status = 'ativa' and new.ends_at <= now() then
      raise exception 'A data de encerramento já passou. Ajuste as datas antes de publicar.'
        using errcode = '23514';
    end if;
  end if;

  -- 3.2 Campanha encerrada: só textos e capa podem mudar.
  if old.status = 'encerrada' and (
       new.networks, new.rate_cents, new.views_per_unit, new.min_views,
       new.per_editor_limit_cents, new.budget_total_cents, new.starts_at, new.ends_at
     ) is distinct from (
       old.networks, old.rate_cents, old.views_per_unit, old.min_views,
       old.per_editor_limit_cents, old.budget_total_cents, old.starts_at, old.ends_at
     ) then
    raise exception 'Campanha encerrada: só os textos e a capa podem ser alterados.'
      using errcode = '23514';
  end if;

  -- 3.3 Quem já entrou aceitou estas condições: elas não mudam mais.
  if (new.networks, new.rate_cents, new.views_per_unit, new.min_views,
      new.per_editor_limit_cents, new.starts_at)
     is distinct from
     (old.networks, old.rate_cents, old.views_per_unit, old.min_views,
      old.per_editor_limit_cents, old.starts_at)
     and exists (select 1 from public.campaign_participants p where p.campaign_id = old.id) then
    raise exception 'Já há editores participando: valor, views por pagamento, meta mínima, limite individual, redes e data de início ficam travados.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;
revoke execute on function public.check_campaign_update() from public, anon, authenticated;
create trigger campaigns_check_update before update on public.campaigns
  for each row execute function public.check_campaign_update();

-- ---------------------------------------------------------------------
-- 4. Regra de assinatura em UM lugar só (agora também por usuário)
-- ---------------------------------------------------------------------
create function private.assinatura_ativa_de(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = p_user_id
      and s.status = 'ativa'
      and now() >= s.starts_at and now() < s.ends_at
  );
$$;
revoke execute on function private.assinatura_ativa_de(uuid) from public, anon, authenticated;

create or replace function private.has_active_subscription()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.assinatura_ativa_de((select auth.uid()));
$$;

-- ---------------------------------------------------------------------
-- 5. Participação: assinante ativo, campanha aberta E com orçamento
-- ---------------------------------------------------------------------
drop policy "participação: assinante entra em campanha ativa" on public.campaign_participants;
create policy "participação: assinante entra em campanha aberta" on public.campaign_participants
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.has_active_subscription()
    and exists (
      select 1 from public.campaigns c
      where c.id = campaign_id
        and c.status = 'ativa'
        and now() >= c.starts_at and now() < c.ends_at
        and c.budget_committed_cents < c.budget_total_cents
    )
  );

-- Publicação: além de assinante, precisa ser participante ATIVO da campanha.
drop policy "publicações: assinante envia em campanha ativa e rede aceita" on public.submissions;
create policy "publicações: participante assinante envia em campanha ativa" on public.submissions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.has_active_subscription()
    and exists (
      select 1
      from public.campaigns c
      join public.campaign_participants p on p.campaign_id = c.id
      where c.id = submissions.campaign_id
        and p.user_id = (select auth.uid())
        and p.status = 'ativa'
        and c.status = 'ativa'
        and submissions.network = any (c.networks)
        and now() >= c.starts_at and now() < c.ends_at
    )
  );

-- ---------------------------------------------------------------------
-- 6. Vídeos originais: assinante ativo QUE PARTICIPA (ou admin)
--    Recebe o id da campanha como TEXTO porque, no Storage, ele vem do
--    nome da pasta (e um nome inválido não pode quebrar a consulta).
-- ---------------------------------------------------------------------
create function private.pode_acessar_materiais(p_campaign_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or (
    private.has_active_subscription()
    and exists (
      select 1
      from public.campaign_participants p
      join public.campaigns c on c.id = p.campaign_id
      where p.campaign_id::text = p_campaign_id
        and p.user_id = (select auth.uid())
        and p.status = 'ativa'
        and c.status <> 'rascunho'
    )
  );
$$;
revoke execute on function private.pode_acessar_materiais(text) from public, anon;
grant execute on function private.pode_acessar_materiais(text) to authenticated;

drop policy "vídeos: só assinante ativo (ou admin)" on public.campaign_videos;
create policy "vídeos: assinante ativo que participa (ou admin)" on public.campaign_videos
  for select to authenticated
  using (private.pode_acessar_materiais(campaign_id::text));

drop policy "materiais: assinante ativo lê (ou admin)" on storage.objects;
create policy "materiais: assinante que participa lê (ou admin)" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'campaign-materials'
    and private.pode_acessar_materiais((storage.foldername(objects.name))[1])
  );

-- Limites do bucket de vídeos (o plano gratuito do Supabase aceita até 50 MB por arquivo).
update storage.buckets
set file_size_limit = 52428800, allowed_mime_types = array['video/*']
where id = 'campaign-materials';

-- ---------------------------------------------------------------------
-- 7. Capas: bucket PRIVADO "campaign-covers" (<id-da-campanha>/<arquivo>)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campaign-covers', 'campaign-covers', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "capas: logado vê as de campanhas publicadas (ou admin)" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'campaign-covers'
    and (
      private.is_admin()
      or exists (
        select 1 from public.campaigns c
        where c.id::text = (storage.foldername(objects.name))[1] and c.status <> 'rascunho'
      )
    )
  );
create policy "capas: admin envia" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'campaign-covers' and private.is_admin());
create policy "capas: admin substitui" on storage.objects
  for update to authenticated
  using (bucket_id = 'campaign-covers' and private.is_admin())
  with check (bucket_id = 'campaign-covers' and private.is_admin());
create policy "capas: admin apaga" on storage.objects
  for delete to authenticated
  using (bucket_id = 'campaign-covers' and private.is_admin());

-- ---------------------------------------------------------------------
-- 8. Participantes de uma campanha (só admin; inclui o e-mail do login)
-- ---------------------------------------------------------------------
create function public.admin_participantes_campanha(p_campaign_id uuid)
returns table (
  user_id           uuid,
  nome              text,
  email             text,
  situacao          public.participation_status,
  entrou_em         timestamptz,
  ganho_centavos    bigint,
  assinatura_ativa  boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver os participantes.' using errcode = '42501';
  end if;
  return query
    select
      p.user_id,
      pr.full_name,
      u.email::text,
      p.status,
      p.joined_at,
      p.earned_cents,
      private.assinatura_ativa_de(p.user_id)
    from public.campaign_participants p
    join public.profiles pr on pr.id = p.user_id
    left join auth.users u on u.id = p.user_id
    where p.campaign_id = p_campaign_id
    order by p.joined_at;
end;
$$;
revoke execute on function public.admin_participantes_campanha(uuid) from public, anon;
grant execute on function public.admin_participantes_campanha(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Histórico (auditoria) também para vídeos e participações
-- ---------------------------------------------------------------------
create trigger audit_campaign_videos after insert or update or delete on public.campaign_videos
  for each row execute function public.audit_changes();
create trigger audit_campaign_participants after insert or update or delete on public.campaign_participants
  for each row execute function public.audit_changes();
