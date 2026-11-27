-- =====================================================================
--  LABIA CLIPS · Migração 12 — Plataforma 100% gratuita
--
--  Decisão definitiva do dono (2026-11-27): nenhum editor paga para usar a
--  plataforma. Não existe mais plano, mensalidade nem contratação.
--   • Todo usuário LOGADO tem o acesso que antes era de assinante:
--     participar de campanhas, baixar vídeos (de quem participa) e enviar
--     publicações. As demais regras continuam iguais (campanha aberta,
--     orçamento, participação ativa, rede aceita, dono dos dados, RLS).
--   • Nenhum plano pode ser ativado e nenhuma assinatura nova é criada.
--   • O histórico de assinaturas fica guardado só para auditoria.
--  Não apaga contas, campanhas, publicações, views, ganhos nem extrato.
-- =====================================================================

-- 1. A regra central de acesso deixa de olhar assinatura.
--    Ela é usada nas políticas de participação, envio de publicações,
--    vídeos/materiais e em minha_assinatura(); mudando aqui, TODAS as
--    travas por assinatura somem de uma vez (no app e em chamadas diretas).
create or replace function private.has_active_subscription()
returns boolean language sql stable security definer set search_path = '' as $$
  -- Plataforma gratuita: basta estar logado.
  select (select auth.uid()) is not null;
$$;

-- 2. Nenhum plano à venda.
update public.plans set is_active = false where is_active;

drop trigger plans_sem_mensal on public.plans;
drop function public.travar_plano_mensal();
create function public.travar_planos()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_active then
    raise exception 'A plataforma é gratuita: planos de assinatura não podem ser ativados.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.travar_planos() from public, anon, authenticated;
create trigger plans_desativados before insert or update on public.plans
  for each row execute function public.travar_planos();

-- 3. Ninguém (nem o admin pelo app) cria ou mexe em assinaturas.
--    As funções continuam existindo só para não quebrar o histórico.
revoke execute on function public.admin_ativar_assinatura(uuid, text, text, text, text) from authenticated;
revoke execute on function public.admin_cancelar_assinatura(uuid, text) from authenticated;
