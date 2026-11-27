-- =====================================================================
--  LABIA CLIPS · Migração 2 — Ajustes pedidos pelo verificador do Supabase
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Funções auxiliares das regras RLS saem da API pública.
--    Elas continuam funcionando nas regras, mas ninguém mais consegue
--    chamá-las por /rest/v1/rpc (o Supabase só expõe o schema "public").
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

alter function public.is_admin() set schema private;
alter function public.has_active_subscription() set schema private;

revoke execute on function private.is_admin() from public, anon;
revoke execute on function private.has_active_subscription() from public, anon;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.has_active_subscription() to authenticated;

-- set_user_role continua público DE PROPÓSITO (será usado pelo painel admin),
-- mas agora chama a função no novo endereço.
create or replace function public.set_user_role(p_user_id uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem alterar papéis.' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) and p_role <> 'admin' then
    raise exception 'Você não pode remover seu próprio acesso de administrador.' using errcode = '42501';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
end;
$$;
revoke execute on function public.set_user_role(uuid, public.user_role) from public, anon;
grant execute on function public.set_user_role(uuid, public.user_role) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Vídeos: uma regra de leitura só (antes eram duas sobrepostas).
-- ---------------------------------------------------------------------
drop policy "vídeos: admin gerencia" on public.campaign_videos;
create policy "vídeos: admin cria" on public.campaign_videos
  for insert to authenticated with check (private.is_admin());
create policy "vídeos: admin edita" on public.campaign_videos
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "vídeos: admin apaga" on public.campaign_videos
  for delete to authenticated using (private.is_admin());

-- ---------------------------------------------------------------------
-- 3. Índices nas chaves estrangeiras (consultas e exclusões mais rápidas).
-- ---------------------------------------------------------------------
create index campaigns_created_by_idx     on public.campaigns (created_by);
create index earnings_approved_by_idx     on public.earnings (approved_by);
create index earnings_submission_fk_idx   on public.earnings (submission_id, campaign_id, user_id);
create index submissions_participant_idx  on public.submissions (campaign_id, user_id);
create index submissions_reviewed_by_idx  on public.submissions (reviewed_by);
create index subscriptions_plan_idx       on public.subscriptions (plan_id);
create index transactions_created_by_idx  on public.transactions (created_by);
create index withdrawals_reviewed_by_idx  on public.withdrawals (reviewed_by);
