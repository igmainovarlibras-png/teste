-- =====================================================================
--  LABIA CLIPS · Migração 11 — Fim do Plano Mensal
--
--  Decisão do dono (2026-11-27): novas contratações só no Plano Bimestral
--  (R$ 425,00 por 60 dias). O Plano Mensal fica DESATIVADO, não apagado:
--   • assinaturas mensais antigas (ativas ou não) continuam como estão;
--   • histórico, preços pagos e auditoria ficam intactos;
--   • admin_ativar_assinatura já só aceita planos ativos → mensal recusado;
--   • o plano mensal não pode ser reativado (nem pelo admin pelo app).
-- =====================================================================

update public.plans set is_active = false where slug = 'mensal' and is_active;

create function public.travar_plano_mensal()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.slug = 'mensal' and new.is_active then
    raise exception 'O Plano Mensal foi descontinuado e não pode ser reativado.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.travar_plano_mensal() from public, anon, authenticated;
create trigger plans_sem_mensal before insert or update on public.plans
  for each row execute function public.travar_plano_mensal();

-- Quem já assinou o mensal continua vendo o nome do próprio plano no histórico
-- (e na assinatura ainda ativa). Para contratar, só aparecem planos ativos.
drop policy "planos: ver ativos (admin vê todos)" on public.plans;
create policy "planos: ver ativos, os já assinados (admin vê todos)" on public.plans
  for select to authenticated
  using (
    is_active
    or private.is_admin()
    or exists (select 1 from public.subscriptions s where s.plan_id = plans.id and s.user_id = (select auth.uid()))
  );
