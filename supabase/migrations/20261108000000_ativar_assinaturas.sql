-- =====================================================================
--  LABIA CLIPS · Migração 5 — Ativação manual de assinaturas (Etapa 03)
--
--  Enquanto o pagamento online não existe, o ADMIN ativa a assinatura
--  depois de receber o pagamento (ex.: Pix). Tudo passa por funções do
--  banco, numa transação só:
--   • Só administrador ativa, renova ou cancela.
--   • Preço e duração são copiados do plano no momento da ativação.
--   • Renovação antecipada começa quando a atual acaba (ninguém perde dias).
--   • Clique duplo não ativa duas vezes (chave única por envio).
--   • O mesmo comprovante não é usado em duas ativações.
--   • Períodos ativos do mesmo editor nunca se sobrepõem.
--   • Cancelar exige motivo e nunca apaga histórico, ganhos ou publicações.
--  Nada aqui altera preços de planos nem apaga dados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Renovação antecipada: vários períodos "ativos", desde que em sequência
--    (antes: no máximo UMA linha ativa por editor).
-- ---------------------------------------------------------------------
drop index public.subscriptions_one_active_per_user;
alter table public.subscriptions
  add constraint subscriptions_no_overlap exclude using gist (
    user_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status = 'ativa');

-- ---------------------------------------------------------------------
-- 2. Quem ativou, observação, chave contra clique duplo e cancelamento
-- ---------------------------------------------------------------------
alter table public.subscriptions
  add column activated_by uuid references public.profiles (id) on delete set null,
  add column notes text check (notes is null or char_length(notes) <= 500),
  add column idempotency_key text unique check (idempotency_key is null or char_length(idempotency_key) between 8 and 100),
  add column canceled_at timestamptz,
  add column cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  add constraint subscriptions_payment_reference_size
    check (payment_reference is null or char_length(payment_reference) <= 120),
  add constraint subscriptions_cancel_consistent
    check ((status = 'cancelada') = (canceled_at is not null));
create index subscriptions_activated_by_idx on public.subscriptions (activated_by);

-- ---------------------------------------------------------------------
-- 3. Ativar (ou renovar) uma assinatura — só admin
-- ---------------------------------------------------------------------
create function public.admin_ativar_assinatura(
  p_user_id     uuid,
  p_plano       text,
  p_chave       text,
  p_referencia  text default null,
  p_observacao  text default null
)
returns table (assinatura_id uuid, inicia_em timestamptz, termina_em timestamptz, renovacao boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_plano   public.plans%rowtype;
  v_inicio  timestamptz;
  v_id      uuid;
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ativar assinaturas.' using errcode = '42501';
  end if;
  if p_chave is null or char_length(p_chave) not between 8 and 100 then
    raise exception 'Envio inválido. Atualize a página e tente de novo.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Editor não encontrado.' using errcode = '22023';
  end if;

  -- Uma ativação por vez para o mesmo editor (dois cliques ou dois admins ao mesmo tempo).
  perform pg_advisory_xact_lock(hashtextextended('assinatura:' || p_user_id::text, 0));

  -- Clique duplo / reenvio do mesmo formulário: devolve a ativação já feita.
  select s.id into v_id from public.subscriptions s where s.idempotency_key = p_chave;
  if found then
    return query
      select s.id, s.starts_at, s.ends_at, s.starts_at > s.created_at
      from public.subscriptions s where s.id = v_id;
    return;
  end if;

  select * into v_plano from public.plans where slug = p_plano and is_active;
  if not found then
    raise exception 'Plano não encontrado ou desativado.' using errcode = '22023';
  end if;

  -- Arruma períodos que já terminaram pela data.
  update public.subscriptions
  set status = 'expirada'
  where user_id = p_user_id and status = 'ativa' and ends_at <= now();

  -- Ainda tem dias? A nova começa quando a atual acabar.
  select greatest(now(), coalesce(max(ends_at), now())) into v_inicio
  from public.subscriptions
  where user_id = p_user_id and status = 'ativa';

  insert into public.subscriptions (
    user_id, plan_id, status, price_cents, duration_days, starts_at, ends_at,
    payment_provider, payment_reference, activated_by, notes, idempotency_key
  ) values (
    p_user_id, v_plano.id, 'ativa', v_plano.price_cents, v_plano.duration_days,
    v_inicio, v_inicio + make_interval(days => v_plano.duration_days),
    'manual', nullif(btrim(p_referencia), ''), (select auth.uid()), nullif(btrim(p_observacao), ''), p_chave
  )
  returning id into v_id;

  return query
    select s.id, s.starts_at, s.ends_at, s.starts_at > now()
    from public.subscriptions s where s.id = v_id;
end;
$$;
revoke execute on function public.admin_ativar_assinatura(uuid, text, text, text, text) from public, anon;
grant execute on function public.admin_ativar_assinatura(uuid, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Cancelar um período ativo — só admin, com motivo
-- ---------------------------------------------------------------------
create function public.admin_cancelar_assinatura(p_assinatura_id uuid, p_motivo text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem cancelar assinaturas.' using errcode = '42501';
  end if;
  if p_motivo is null or char_length(btrim(p_motivo)) < 3 then
    raise exception 'Escreva o motivo do cancelamento.' using errcode = '22023';
  end if;

  update public.subscriptions
  set status = 'cancelada', canceled_at = now(), cancel_reason = left(btrim(p_motivo), 500)
  where id = p_assinatura_id and status = 'ativa' and ends_at > now();

  if not found then
    raise exception 'Só dá para cancelar uma assinatura que ainda está valendo.' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.admin_cancelar_assinatura(uuid, text) from public, anon;
grant execute on function public.admin_cancelar_assinatura(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Editores e situação da assinatura (só admin; inclui o e-mail do login)
-- ---------------------------------------------------------------------
create function public.admin_listar_assinantes(p_user_id uuid default null)
returns table (
  user_id        uuid,
  nome           text,
  email          text,
  cadastrado_em  timestamptz,
  ativa          boolean,
  teve_assinatura boolean,
  plano          text,
  valida_ate     timestamptz,
  terminou_em    timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver as assinaturas.' using errcode = '42501';
  end if;
  return query
    select
      p.id,
      p.full_name,
      u.email::text,
      p.created_at,
      private.assinatura_ativa_de(p.id),
      exists (
        select 1 from public.subscriptions s
        where s.user_id = p.id and s.status in ('ativa', 'expirada', 'cancelada')
      ),
      (
        select pl.name from public.subscriptions s join public.plans pl on pl.id = s.plan_id
        where s.user_id = p.id and s.status in ('ativa', 'expirada', 'cancelada')
        order by (s.status = 'ativa' and now() >= s.starts_at and now() < s.ends_at) desc, s.ends_at desc
        limit 1
      ),
      -- Até quando está coberto (inclui renovações já agendadas).
      (
        select max(s.ends_at) from public.subscriptions s
        where s.user_id = p.id and s.status = 'ativa' and s.ends_at > now()
      ),
      -- Quando o último período terminou (vencimento ou cancelamento).
      (
        select max(case when s.status = 'cancelada' then least(s.canceled_at, s.ends_at) else s.ends_at end)
        from public.subscriptions s
        where s.user_id = p.id and s.status in ('ativa', 'expirada', 'cancelada')
          and (s.status <> 'ativa' or s.ends_at <= now())
      )
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.role = 'editor' and (p_user_id is null or p.id = p_user_id)
    order by p.full_name;
end;
$$;
revoke execute on function public.admin_listar_assinantes(uuid) from public, anon;
grant execute on function public.admin_listar_assinantes(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. minha_assinatura(): com renovação agendada, mostra o plano ATUAL e
--    até quando o editor está coberto. (A regra de "está ativa?" continua
--    em um lugar só: private.has_active_subscription.)
-- ---------------------------------------------------------------------
create or replace function public.minha_assinatura()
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
    case
      when private.has_active_subscription() then (
        select max(x.ends_at) from public.subscriptions x
        where x.user_id = (select auth.uid()) and x.status = 'ativa' and x.ends_at > now()
      )
      when s.status = 'cancelada' then least(s.canceled_at, s.ends_at)
      else s.ends_at
    end
  from (select 1) as sempre
  left join lateral (
    select * from public.subscriptions
    where user_id = (select auth.uid())
    order by
      (status = 'ativa' and now() >= starts_at and now() < ends_at) desc, -- o período valendo agora
      ends_at desc nulls last,                                            -- senão, o mais recente
      created_at desc
    limit 1
  ) s on true
  left join public.plans p on p.id = s.plan_id;
$$;
