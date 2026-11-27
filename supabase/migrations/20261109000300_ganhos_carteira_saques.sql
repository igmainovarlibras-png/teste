-- =====================================================================
--  LABIA CLIPS · Migração 10 — Ganhos, carteira e saques
--
--  Decisões do dono (2026-11-09):
--   • O ganho é calculado sobre a BASE PARA PAGAMENTO (private.base_pagavel):
--     uma leitura verificada por publicação (manual ou API), nunca a soma.
--     Publicação com divergência aberta não gera ganho.
--   • O sistema calcula e RESERVA o ganho como PENDENTE (orçamento e limite
--     individual já ficam ocupados). Ele só entra no saldo quando um admin
--     APROVA. Nada é liberado sozinho.
--   • As views contam até a campanha ser ENCERRADA: depois disso nenhuma
--     leitura verificada nova é aceita.
--   • Saque mínimo: R$ 20,00 (app_settings 'saques.minimo_centavos').
--   • Views que caem depois de um ganho NÃO são descontadas: o admin vê o
--     aviso e pode fazer um ajuste manual justificado (fica no extrato).
--   • O pagamento do saque é feito FORA do app (Pix pela equipe). O admin
--     registra o código do Pix e, se quiser, o comprovante.
--  Não altera login, planos nem preços. Não apaga dados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Encerramento da campanha: data registrada e leituras travadas
-- ---------------------------------------------------------------------
alter table public.campaigns add column closed_at timestamptz;
update public.campaigns set closed_at = updated_at where status = 'encerrada' and closed_at is null;

create function public.carimbar_encerramento()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'encerrada' and old.status <> 'encerrada' then
    new.closed_at := now();
  else
    new.closed_at := old.closed_at; -- ninguém escolhe a data na mão
  end if;
  return new;
end;
$$;
revoke execute on function public.carimbar_encerramento() from public, anon, authenticated;
create trigger campaigns_closed_at before update on public.campaigns
  for each row execute function public.carimbar_encerramento();

-- Regras de cada leitura: as de antes + campanha encerrada não recebe leitura verificada.
create or replace function public.conferir_leitura_metrica()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_pub public.submissions%rowtype;
begin
  select * into v_pub from public.submissions where id = new.submission_id;
  if new.source = 'informado_editor' then
    if v_pub.status not in ('aguardando', 'em_analise', 'aprovada') then
      raise exception 'Esta publicação foi reprovada ou removida e não recebe mais visualizações.' using errcode = '23514';
    end if;
  else
    if v_pub.status <> 'aprovada' then
      raise exception 'Só publicações aprovadas recebem visualizações verificadas.' using errcode = '23514';
    end if;
    if exists (select 1 from public.campaigns c where c.id = v_pub.campaign_id and c.status = 'encerrada') then
      raise exception 'Campanha encerrada: as views contam só até o encerramento, então novas conferências não são aceitas.'
        using errcode = '23514';
    end if;
  end if;
  if new.source like '%\_api' then
    if new.source <> v_pub.network::text || '_api' then
      raise exception 'A leitura da origem % não combina com a rede da publicação (%).', new.source, v_pub.network
        using errcode = '23514';
    end if;
    if new.raw is null then
      raise exception 'Leitura de API precisa guardar a resposta original da API (raw).' using errcode = '23514';
    end if;
    if not exists (
      select 1 from public.metric_integrations i
      where i.id = new.integration_id and i.status = 'ativa' and i.network = v_pub.network
    ) then
      raise exception 'Integração inexistente, inativa ou de outra rede.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Configuração: saque mínimo
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value) values ('saques.minimo_centavos', '2000'::jsonb)
on conflict (key) do nothing;

create function private.saque_minimo_centavos()
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (s.value #>> '{}')::bigint from public.app_settings s where s.key = 'saques.minimo_centavos'),
    2000
  );
$$;
revoke execute on function private.saque_minimo_centavos() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Ganhos: rastreabilidade e proteção
-- ---------------------------------------------------------------------
alter table public.earnings
  add column base_metric_id  bigint references public.submission_metrics (id) on delete restrict,
  add column rate_cents      bigint check (rate_cents is null or rate_cents > 0),
  add column views_per_unit  bigint check (views_per_unit is null or views_per_unit > 0),
  add column limited_by      text check (limited_by is null or limited_by in ('orcamento', 'limite_individual')),
  add column created_by      uuid references public.profiles (id) on delete set null,
  add column cancel_reason   text check (cancel_reason is null or char_length(cancel_reason) between 5 and 500),
  add column cancelled_by    uuid references public.profiles (id) on delete set null,
  add column cancelled_at    timestamptz;
create index earnings_base_metric_idx on public.earnings (base_metric_id);
create index earnings_created_by_idx on public.earnings (created_by);
create index earnings_cancelled_by_idx on public.earnings (cancelled_by);
create index earnings_status_created_idx on public.earnings (status, created_at desc);

/** Valor e faixa de views nunca mudam; situação só anda para a frente. */
create function public.proteger_ganho()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.submission_id, new.campaign_id, new.user_id, new.views_from, new.views_to, new.amount_cents,
      new.idempotency_key, new.created_at, new.base_metric_id, new.rate_cents, new.views_per_unit)
     is distinct from
     (old.submission_id, old.campaign_id, old.user_id, old.views_from, old.views_to, old.amount_cents,
      old.idempotency_key, old.created_at, old.base_metric_id, old.rate_cents, old.views_per_unit) then
    raise exception 'O valor e a faixa de views de um ganho não podem ser alterados.' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'pendente' and new.status in ('aprovado', 'cancelado'))
    or (old.status = 'aprovado' and new.status = 'pago')
  ) then
    raise exception 'Mudança de situação do ganho não permitida: % → %.', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_ganho() from public, anon, authenticated;
create trigger earnings_protect before update on public.earnings
  for each row execute function public.proteger_ganho();
create trigger earnings_no_delete before delete on public.earnings
  for each row execute function public.prevent_mutation();

-- ---------------------------------------------------------------------
-- 4. Saques: comprovante, coerência e proteção
-- ---------------------------------------------------------------------
alter table public.withdrawals
  add column proof_path text check (proof_path is null or proof_path like user_id::text || '/' || id::text || '/%'),
  add constraint withdrawals_reason_size
    check (failure_reason is null or char_length(failure_reason) between 5 and 500),
  add constraint withdrawals_reference_size
    check (payment_reference is null or char_length(payment_reference) between 6 and 100),
  add constraint withdrawals_paid_coherent
    check (status <> 'pago' or (payment_reference is not null and paid_at is not null)),
  add constraint withdrawals_refused_coherent
    check (status <> 'recusado' or failure_reason is not null);
create index withdrawals_status_idx on public.withdrawals (status, requested_at desc);

create function public.proteger_saque()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.user_id, new.amount_cents, new.pix_key_type, new.pix_key, new.idempotency_key, new.requested_at)
     is distinct from
     (old.user_id, old.amount_cents, old.pix_key_type, old.pix_key, old.idempotency_key, old.requested_at) then
    raise exception 'Os dados de um pedido de saque não podem ser alterados.' using errcode = '23514';
  end if;
  if old.status in ('pago', 'recusado') and (
       new.status, new.payment_reference, new.proof_path, new.failure_reason, new.paid_at
     ) is distinct from (
       old.status, old.payment_reference, old.proof_path, old.failure_reason, old.paid_at
     ) then
    raise exception 'Saque finalizado não pode ser alterado.' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'solicitado' and new.status in ('aprovado', 'pago', 'recusado'))
    or (old.status = 'aprovado' and new.status in ('pago', 'recusado'))
  ) then
    raise exception 'Mudança de situação do saque não permitida: % → %.', old.status, new.status using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_saque() from public, anon, authenticated;
create trigger withdrawals_protect before update on public.withdrawals
  for each row execute function public.proteger_saque();
create trigger withdrawals_no_delete before delete on public.withdrawals
  for each row execute function public.prevent_mutation();

-- Bucket PRIVADO de comprovantes de pagamento: <id-do-editor>/<id-do-saque>/<arquivo>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('withdrawal-proofs', 'withdrawal-proofs', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

/** Admin pode anexar o comprovante a este saque? (saque em aberto, de outra pessoa) */
create function private.pode_enviar_comprovante_saque(p_nome text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() and exists (
    select 1 from public.withdrawals w
    where w.user_id::text = (storage.foldername(p_nome))[1]
      and w.id::text = (storage.foldername(p_nome))[2]
      and w.status in ('solicitado', 'aprovado')
      and w.user_id <> (select auth.uid())
  );
$$;
revoke execute on function private.pode_enviar_comprovante_saque(text) from public, anon;
grant execute on function private.pode_enviar_comprovante_saque(text) to authenticated;

create function private.comprovante_saque_em_uso(p_nome text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.withdrawals w where w.proof_path = p_nome);
$$;
revoke execute on function private.comprovante_saque_em_uso(text) from public, anon;
grant execute on function private.comprovante_saque_em_uso(text) to authenticated;

create policy "comprovantes de saque: o dono vê os seus (ou admin)" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'withdrawal-proofs'
    and ((storage.foldername(objects.name))[1] = (select auth.uid())::text or private.is_admin())
  );
create policy "comprovantes de saque: admin anexa ao saque em aberto" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'withdrawal-proofs' and private.pode_enviar_comprovante_saque(objects.name));
create policy "comprovantes de saque: admin apaga só o que não foi usado" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'withdrawal-proofs'
    and private.is_admin()
    and not private.comprovante_saque_em_uso(objects.name)
  );

-- ---------------------------------------------------------------------
-- 5. Chave Pix: validação no banco
-- ---------------------------------------------------------------------
create function private.cpf_valido(p text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  d int[];
  s int;
  r int;
begin
  if p is null or p !~ '^[0-9]{11}$' or p = repeat(substr(p, 1, 1), 11) then
    return false;
  end if;
  d := array(select substr(p, g.k, 1)::int from generate_series(1, 11) as g(k));
  s := 0;
  for j in 1..9 loop s := s + d[j] * (11 - j); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  if r <> d[10] then return false; end if;
  s := 0;
  for j in 1..10 loop s := s + d[j] * (12 - j); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  return r = d[11];
end;
$$;

create function private.cnpj_valido(p text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  d  int[];
  w1 int[] := array[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  w2 int[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  s  int;
  r  int;
begin
  if p is null or p !~ '^[0-9]{14}$' or p = repeat(substr(p, 1, 1), 14) then
    return false;
  end if;
  d := array(select substr(p, g.k, 1)::int from generate_series(1, 14) as g(k));
  s := 0;
  for j in 1..12 loop s := s + d[j] * w1[j]; end loop;
  r := s % 11;
  r := case when r < 2 then 0 else 11 - r end;
  if r <> d[13] then return false; end if;
  s := 0;
  for j in 1..13 loop s := s + d[j] * w2[j]; end loop;
  r := s % 11;
  r := case when r < 2 then 0 else 11 - r end;
  return r = d[14];
end;
$$;

/** Devolve a chave no formato padrão, ou null se for inválida para o tipo. */
create function private.normalizar_chave_pix(p_tipo text, p_chave text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_txt     text := btrim(coalesce(p_chave, ''));
  v_digitos text := regexp_replace(coalesce(p_chave, ''), '[^0-9]', '', 'g');
begin
  if p_tipo = 'cpf' then
    return case when private.cpf_valido(v_digitos) then v_digitos end;
  elsif p_tipo = 'cnpj' then
    return case when private.cnpj_valido(v_digitos) then v_digitos end;
  elsif p_tipo = 'email' then
    v_txt := lower(v_txt);
    return case when char_length(v_txt) <= 77 and v_txt ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then v_txt end;
  elsif p_tipo = 'telefone' then
    if char_length(v_digitos) in (10, 11) then
      v_digitos := '55' || v_digitos;
    end if;
    return case when v_digitos ~ '^55[1-9][0-9]9?[0-9]{8}$' then '+' || v_digitos end;
  elsif p_tipo = 'aleatoria' then
    v_txt := lower(v_txt);
    return case when v_txt ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_txt end;
  end if;
  return null;
end;
$$;
revoke execute on function private.cpf_valido(text) from public, anon, authenticated;
revoke execute on function private.cnpj_valido(text) from public, anon, authenticated;
revoke execute on function private.normalizar_chave_pix(text, text) from public, anon, authenticated;

/** "R$ 20,00" para as mensagens de erro. */
create function private.reais(p_centavos bigint)
returns text language sql immutable set search_path = '' as $$
  select 'R$ ' || replace(to_char(p_centavos / 100.0, 'FM999999999990.00'), '.', ',');
$$;
revoke execute on function private.reais(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Quanto uma publicação tem a receber AGORA (fonte única do cálculo)
--
--    pago_ate  = maior views_to já reservado (pendente/aprovado/pago)
--    alvo      = base para pagamento (uma leitura, nunca soma)
--    valor     = calcular(alvo) − calcular(pago_ate)  ← acumulado, sem perder centavos
--    limitado por orçamento restante e limite individual; quando limita,
--    a faixa de views paga acompanha o dinheiro (o resto pode ser pago se o
--    orçamento aumentar).
-- ---------------------------------------------------------------------
create function private.calcular_ganho_publicacao(p_pub uuid)
returns table (
  motivo        text,
  base_views    bigint,
  base_leitura  bigint,
  pago_ate      bigint,
  views_ate     bigint,
  valor_cents   bigint,
  limitado_por  text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_pub   public.submissions%rowtype;
  v_c     public.campaigns%rowtype;
  v_b     record;
  v_ja    bigint;
  v_bruto bigint;
  v_orc   bigint;
  v_lim   bigint;
  v_valor bigint;
  v_ate   bigint;
begin
  select * into v_pub from public.submissions s where s.id = p_pub;
  if not found then
    return;
  end if;
  select * into v_c from public.campaigns c where c.id = v_pub.campaign_id;
  select * into v_b from private.base_pagavel(p_pub);
  select coalesce(max(e.views_to), 0) into pago_ate
  from public.earnings e where e.submission_id = p_pub and e.status <> 'cancelado';
  base_views := v_b.base_views;
  base_leitura := v_b.base_leitura;
  views_ate := null;
  valor_cents := 0;
  limitado_por := null;

  if v_pub.status <> 'aprovada' then
    motivo := 'nao_aprovada'; return next; return;
  end if;
  if v_b.situacao = 'divergente' then
    motivo := 'divergente'; return next; return;
  end if;
  if v_b.base_views is null then
    motivo := 'sem_conferencia'; return next; return;
  end if;
  if v_b.base_views < pago_ate then
    motivo := 'views_cairam'; return next; return;
  end if;
  if v_b.base_views = pago_ate then
    motivo := 'sem_aumento'; return next; return;
  end if;
  if v_b.base_views < v_c.min_views then
    motivo := 'abaixo_da_meta'; return next; return;
  end if;
  -- Ganho cancelado pelo admin nesta mesma leitura: espera uma nova conferência.
  if exists (
    select 1 from public.earnings e
    where e.submission_id = p_pub and e.status = 'cancelado' and e.base_metric_id = v_b.base_leitura
  ) then
    motivo := 'cancelado_nesta_leitura'; return next; return;
  end if;

  v_ja := public.calcular_ganho_centavos(pago_ate, v_c.rate_cents, v_c.views_per_unit);
  v_bruto := public.calcular_ganho_centavos(v_b.base_views, v_c.rate_cents, v_c.views_per_unit) - v_ja;
  if v_bruto <= 0 then
    motivo := 'valor_pequeno'; return next; return;
  end if;

  v_orc := greatest(v_c.budget_total_cents - v_c.budget_committed_cents, 0);
  if v_c.per_editor_limit_cents is not null then
    select greatest(v_c.per_editor_limit_cents - p.earned_cents, 0) into v_lim
    from public.campaign_participants p
    where p.campaign_id = v_pub.campaign_id and p.user_id = v_pub.user_id;
  end if;
  v_valor := least(v_bruto, v_orc, coalesce(v_lim, v_bruto));
  if v_valor < v_bruto then
    limitado_por := case when v_lim is not null and v_lim <= v_orc then 'limite_individual' else 'orcamento' end;
  end if;
  if v_valor <= 0 then
    motivo := case when limitado_por = 'limite_individual' then 'limite_atingido' else 'orcamento_esgotado' end;
    return next; return;
  end if;

  if v_valor = v_bruto then
    v_ate := v_b.base_views;
  else
    v_ate := least(v_b.base_views, floor(((v_ja + v_valor)::numeric * v_c.views_per_unit) / v_c.rate_cents)::bigint);
    v_valor := public.calcular_ganho_centavos(v_ate, v_c.rate_cents, v_c.views_per_unit) - v_ja;
    if v_ate <= pago_ate or v_valor <= 0 then
      motivo := case when limitado_por = 'limite_individual' then 'limite_atingido' else 'orcamento_esgotado' end;
      valor_cents := 0;
      return next; return;
    end if;
  end if;

  motivo := 'pronto';
  views_ate := v_ate;
  valor_cents := v_valor;
  return next;
end;
$$;
revoke execute on function private.calcular_ganho_publicacao(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Admin: calcular ganhos (ficam PENDENTES), aprovar, cancelar
-- ---------------------------------------------------------------------
create function public.admin_gerar_ganhos(p_campanha uuid default null)
returns table (gerados int, valor_total bigint, sem_gerar int)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid  uuid := (select auth.uid());
  v_camp record;
  v_pub  record;
  v_g    record;
  v_n    int;
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem calcular ganhos.' using errcode = '42501';
  end if;
  gerados := 0;
  valor_total := 0;
  sem_gerar := 0;

  for v_camp in
    select c.id, c.rate_cents, c.views_per_unit
    from public.campaigns c
    where c.status <> 'rascunho' and (p_campanha is null or c.id = p_campanha)
    order by c.id
    for update
  loop
    for v_pub in
      select s.id, s.user_id
      from public.submissions s
      where s.campaign_id = v_camp.id and s.status = 'aprovada' and s.user_id <> v_uid
      order by s.reviewed_at nulls last, s.created_at, s.id
      for update
    loop
      select * into v_g from private.calcular_ganho_publicacao(v_pub.id);
      if v_g.motivo is distinct from 'pronto' then
        sem_gerar := sem_gerar + 1;
        continue;
      end if;
      select count(*) into v_n from public.earnings e where e.submission_id = v_pub.id;
      insert into public.earnings (
        submission_id, campaign_id, user_id, views_from, views_to, amount_cents, status, idempotency_key,
        base_metric_id, rate_cents, views_per_unit, limited_by, created_by
      ) values (
        v_pub.id, v_camp.id, v_pub.user_id, v_g.pago_ate, v_g.views_ate, v_g.valor_cents, 'pendente',
        'ganho:' || v_pub.id || ':' || v_g.pago_ate || '-' || v_g.views_ate || ':' || (v_n + 1),
        v_g.base_leitura, v_camp.rate_cents, v_camp.views_per_unit, v_g.limitado_por, v_uid
      );
      -- Reserva: orçamento, limite individual e saldo pendente do editor.
      update public.campaigns set budget_committed_cents = budget_committed_cents + v_g.valor_cents
      where id = v_camp.id;
      update public.campaign_participants set earned_cents = earned_cents + v_g.valor_cents
      where campaign_id = v_camp.id and user_id = v_pub.user_id;
      insert into public.wallets (user_id) values (v_pub.user_id) on conflict (user_id) do nothing;
      update public.wallets set pending_cents = pending_cents + v_g.valor_cents where user_id = v_pub.user_id;
      gerados := gerados + 1;
      valor_total := valor_total + v_g.valor_cents;
    end loop;
  end loop;
  return next;
end;
$$;
revoke execute on function public.admin_gerar_ganhos(uuid) from public, anon;
grant execute on function public.admin_gerar_ganhos(uuid) to authenticated;

create function public.admin_aprovar_ganhos(p_ids uuid[])
returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_e     record;
  v_saldo bigint;
  v_n     int := 0;
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem aprovar ganhos.' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 500 then
    raise exception 'Selecione de 1 a 500 ganhos.' using errcode = '22023';
  end if;
  if exists (select 1 from public.earnings e where e.id = any (p_ids) and e.user_id = v_uid) then
    raise exception 'Você não pode aprovar os próprios ganhos.' using errcode = '42501';
  end if;

  for v_e in
    select e.id, e.user_id, e.amount_cents
    from public.earnings e
    where e.id = any (p_ids) and e.status = 'pendente'
    order by e.user_id, e.created_at, e.id
    for update
  loop
    update public.earnings set status = 'aprovado', approved_by = v_uid, approved_at = now() where id = v_e.id;
    update public.wallets
    set pending_cents = pending_cents - v_e.amount_cents,
        available_cents = available_cents + v_e.amount_cents
    where user_id = v_e.user_id
    returning available_cents into v_saldo;
    insert into public.transactions (
      user_id, type, amount_cents, balance_after_cents, earning_id, description, created_by, idempotency_key
    ) values (
      v_e.user_id, 'credito_ganho', v_e.amount_cents, v_saldo, v_e.id, 'Ganho aprovado', v_uid, 'credito:' || v_e.id
    );
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.admin_aprovar_ganhos(uuid[]) from public, anon;
grant execute on function public.admin_aprovar_ganhos(uuid[]) to authenticated;

create function public.admin_cancelar_ganho(p_id uuid, p_motivo text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_e      public.earnings%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem cancelar ganhos.' using errcode = '42501';
  end if;
  if char_length(v_motivo) < 5 or char_length(v_motivo) > 500 then
    raise exception 'Escreva o motivo do cancelamento (de 5 a 500 caracteres).' using errcode = '22023';
  end if;
  select * into v_e from public.earnings where id = p_id for update;
  if not found then
    raise exception 'Ganho não encontrado.' using errcode = '22023';
  end if;
  if v_e.user_id = v_uid then
    raise exception 'Você não pode cancelar os próprios ganhos.' using errcode = '42501';
  end if;
  if v_e.status <> 'pendente' then
    raise exception 'Só ganhos pendentes podem ser cancelados. Para corrigir um ganho já aprovado, use um ajuste manual.'
      using errcode = '22023';
  end if;

  update public.earnings
  set status = 'cancelado', cancel_reason = v_motivo, cancelled_by = v_uid, cancelled_at = now()
  where id = p_id;
  -- Devolve a reserva.
  update public.campaigns set budget_committed_cents = budget_committed_cents - v_e.amount_cents
  where id = v_e.campaign_id;
  update public.campaign_participants set earned_cents = earned_cents - v_e.amount_cents
  where campaign_id = v_e.campaign_id and user_id = v_e.user_id;
  update public.wallets set pending_cents = pending_cents - v_e.amount_cents where user_id = v_e.user_id;
end;
$$;
revoke execute on function public.admin_cancelar_ganho(uuid, text) from public, anon;
grant execute on function public.admin_cancelar_ganho(uuid, text) to authenticated;

/** Ajuste manual do saldo disponível (positivo ou negativo), sempre justificado e no extrato. */
create function public.admin_ajustar_saldo(p_editor uuid, p_valor bigint, p_motivo text, p_chave text)
returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_chave  text := 'ajuste:' || coalesce(p_chave, '');
  v_w      public.wallets%rowtype;
  v_id     bigint;
  v_saldo  bigint;
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ajustar saldos.' using errcode = '42501';
  end if;
  if p_chave is null or char_length(p_chave) not between 8 and 100 then
    raise exception 'Pedido inválido. Recarregue a página e tente de novo.' using errcode = '22023';
  end if;
  select t.id into v_id from public.transactions t where t.idempotency_key = v_chave;
  if found then
    return v_id; -- clique repetido: nada muda
  end if;
  if p_editor = v_uid then
    raise exception 'Você não pode ajustar o próprio saldo.' using errcode = '42501';
  end if;
  if p_valor is null or p_valor = 0 or abs(p_valor) > 100000000 then
    raise exception 'Digite um valor diferente de zero (até R$ 1.000.000,00).' using errcode = '22023';
  end if;
  if char_length(v_motivo) < 10 or char_length(v_motivo) > 500 then
    raise exception 'Explique o motivo do ajuste (de 10 a 500 caracteres). O editor vai ver no extrato.' using errcode = '22023';
  end if;
  select * into v_w from public.wallets where user_id = p_editor for update;
  if not found then
    raise exception 'Editor não encontrado.' using errcode = '22023';
  end if;
  if v_w.available_cents + p_valor < 0 then
    raise exception 'O saldo disponível não pode ficar negativo (saldo atual: %).', private.reais(v_w.available_cents)
      using errcode = '22023';
  end if;

  update public.wallets set available_cents = available_cents + p_valor where user_id = p_editor
  returning available_cents into v_saldo;
  insert into public.transactions (user_id, type, amount_cents, balance_after_cents, description, created_by, idempotency_key)
  values (p_editor, 'ajuste_admin', p_valor, v_saldo, v_motivo, v_uid, v_chave)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.admin_ajustar_saldo(uuid, bigint, text, text) from public, anon;
grant execute on function public.admin_ajustar_saldo(uuid, bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Saques
--    Pedido: o valor sai do saldo disponível NA HORA (débito no extrato).
--    Recusado ou cancelado: o valor volta (estorno no extrato).
--    Pago: a equipe fez o Pix fora do app e registrou o código.
-- ---------------------------------------------------------------------
create function public.solicitar_saque(p_valor bigint, p_tipo text, p_chave text, p_idempotencia text)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_min   bigint := private.saque_minimo_centavos();
  v_chave text;
  v_w     public.wallets%rowtype;
  v_id    uuid;
  v_saldo bigint;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta para pedir um saque.' using errcode = '42501';
  end if;
  if p_idempotencia is null or char_length(p_idempotencia) not between 8 and 100 then
    raise exception 'Pedido inválido. Recarregue a página e tente de novo.' using errcode = '22023';
  end if;
  select w.id into v_id from public.withdrawals w where w.idempotency_key = 'saque:' || v_uid || ':' || p_idempotencia;
  if found then
    return v_id; -- clique repetido: o mesmo pedido
  end if;
  if p_tipo is null or p_tipo not in ('cpf', 'cnpj', 'email', 'telefone', 'aleatoria') then
    raise exception 'Escolha o tipo da chave Pix.' using errcode = '22023';
  end if;
  v_chave := private.normalizar_chave_pix(p_tipo, p_chave);
  if v_chave is null then
    raise exception 'Chave Pix inválida para o tipo escolhido. Confira e digite de novo.' using errcode = '22023';
  end if;
  if p_valor is null or p_valor < v_min then
    raise exception 'O valor mínimo para saque é %.', private.reais(v_min) using errcode = '22023';
  end if;

  select * into v_w from public.wallets where user_id = v_uid for update;
  if exists (select 1 from public.withdrawals w where w.user_id = v_uid and w.status in ('solicitado', 'aprovado')) then
    raise exception 'Você já tem um pedido de saque em andamento. Aguarde o pagamento ou cancele o pedido.'
      using errcode = '22023';
  end if;
  if v_w.user_id is null or p_valor > v_w.available_cents then
    raise exception 'Saldo disponível insuficiente (você tem %).', private.reais(coalesce(v_w.available_cents, 0))
      using errcode = '22023';
  end if;

  insert into public.withdrawals (user_id, amount_cents, pix_key_type, pix_key, idempotency_key)
  values (v_uid, p_valor, p_tipo, v_chave, 'saque:' || v_uid || ':' || p_idempotencia)
  returning id into v_id;
  update public.wallets set available_cents = available_cents - p_valor where user_id = v_uid
  returning available_cents into v_saldo;
  insert into public.transactions (user_id, type, amount_cents, balance_after_cents, withdrawal_id, description, created_by, idempotency_key)
  values (v_uid, 'debito_saque', -p_valor, v_saldo, v_id, 'Pedido de saque via Pix', v_uid, 'saque:' || v_id);
  return v_id;
end;
$$;
revoke execute on function public.solicitar_saque(bigint, text, text, text) from public, anon;
grant execute on function public.solicitar_saque(bigint, text, text, text) to authenticated;

/** Devolve o valor de um saque recusado/cancelado (uso interno). */
create function private.estornar_saque(p_saque public.withdrawals, p_por uuid, p_motivo text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_saldo bigint;
begin
  update public.withdrawals
  set status = 'recusado', failure_reason = p_motivo, reviewed_by = p_por, reviewed_at = now()
  where id = p_saque.id;
  update public.wallets set available_cents = available_cents + p_saque.amount_cents where user_id = p_saque.user_id
  returning available_cents into v_saldo;
  insert into public.transactions (user_id, type, amount_cents, balance_after_cents, withdrawal_id, description, created_by, idempotency_key)
  values (p_saque.user_id, 'estorno_saque', p_saque.amount_cents, v_saldo, p_saque.id, p_motivo, p_por, 'estorno:' || p_saque.id);
end;
$$;
revoke execute on function private.estornar_saque(public.withdrawals, uuid, text) from public, anon, authenticated;

create function public.cancelar_saque(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_s   public.withdrawals%rowtype;
begin
  select * into v_s from public.withdrawals where id = p_id and user_id = v_uid for update;
  if not found then
    raise exception 'Pedido de saque não encontrado.' using errcode = '22023';
  end if;
  if v_s.status <> 'solicitado' then
    raise exception 'Este pedido já foi analisado pela equipe e não pode mais ser cancelado.' using errcode = '22023';
  end if;
  perform private.estornar_saque(v_s, v_uid, 'Cancelado pelo próprio editor.');
end;
$$;
revoke execute on function public.cancelar_saque(uuid) from public, anon;
grant execute on function public.cancelar_saque(uuid) to authenticated;

create function public.admin_recusar_saque(p_id uuid, p_motivo text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_s      public.withdrawals%rowtype;
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem recusar saques.' using errcode = '42501';
  end if;
  if char_length(v_motivo) < 5 or char_length(v_motivo) > 500 then
    raise exception 'Escreva o motivo (de 5 a 500 caracteres). O editor vai ver essa explicação.' using errcode = '22023';
  end if;
  select * into v_s from public.withdrawals where id = p_id for update;
  if not found then
    raise exception 'Pedido de saque não encontrado.' using errcode = '22023';
  end if;
  if v_s.user_id = v_uid then
    raise exception 'Você não pode analisar o próprio saque.' using errcode = '42501';
  end if;
  if v_s.status not in ('solicitado', 'aprovado') then
    raise exception 'Este saque já foi finalizado.' using errcode = '22023';
  end if;
  perform private.estornar_saque(v_s, v_uid, v_motivo);
end;
$$;
revoke execute on function public.admin_recusar_saque(uuid, text) from public, anon;
grant execute on function public.admin_recusar_saque(uuid, text) to authenticated;

create function public.admin_pagar_saque(p_id uuid, p_referencia text, p_comprovante text default null)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid  uuid := (select auth.uid());
  v_ref  text := btrim(coalesce(p_referencia, ''));
  v_prova text := nullif(btrim(coalesce(p_comprovante, '')), '');
  v_s    public.withdrawals%rowtype;
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem registrar pagamentos.' using errcode = '42501';
  end if;
  if char_length(v_ref) < 6 or char_length(v_ref) > 100 then
    raise exception 'Digite o código do Pix (ID da transação, de 6 a 100 caracteres).' using errcode = '22023';
  end if;
  select * into v_s from public.withdrawals where id = p_id for update;
  if not found then
    raise exception 'Pedido de saque não encontrado.' using errcode = '22023';
  end if;
  if v_s.user_id = v_uid then
    raise exception 'Você não pode pagar o próprio saque.' using errcode = '42501';
  end if;
  if v_s.status not in ('solicitado', 'aprovado') then
    raise exception 'Este saque já foi finalizado.' using errcode = '22023';
  end if;
  if exists (select 1 from public.withdrawals w where w.payment_reference = v_ref) then
    raise exception 'Este código de pagamento já foi usado em outro saque.' using errcode = '22023';
  end if;
  if v_prova is not null and (
       v_prova not like v_s.user_id::text || '/' || v_s.id::text || '/%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'withdrawal-proofs' and o.name = v_prova)
     ) then
    raise exception 'Comprovante inválido. Envie o arquivo de novo.' using errcode = '22023';
  end if;

  update public.withdrawals
  set status = 'pago', payment_reference = v_ref, proof_path = v_prova, paid_at = now(),
      reviewed_by = v_uid, reviewed_at = now()
  where id = p_id;
  update public.wallets set paid_out_cents = paid_out_cents + v_s.amount_cents where user_id = v_s.user_id;
end;
$$;
revoke execute on function public.admin_pagar_saque(uuid, text, text) from public, anon;
grant execute on function public.admin_pagar_saque(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Leituras para as telas
-- ---------------------------------------------------------------------
create function public.minha_carteira()
returns table (
  disponivel          bigint,
  pendente            bigint,
  sacado              bigint,
  saque_minimo        bigint,
  saque_aberto        uuid,
  saque_aberto_valor  bigint,
  saque_aberto_em     timestamptz
)
language sql stable security definer set search_path = '' as $$
  select coalesce(w.available_cents, 0), coalesce(w.pending_cents, 0), coalesce(w.paid_out_cents, 0),
         private.saque_minimo_centavos(), s.id, s.amount_cents, s.requested_at
  from (select (select auth.uid()) as uid) u
  left join public.wallets w on w.user_id = u.uid
  left join lateral (
    select x.id, x.amount_cents, x.requested_at from public.withdrawals x
    where x.user_id = u.uid and x.status in ('solicitado', 'aprovado')
    order by x.requested_at desc limit 1
  ) s on true
  where u.uid is not null;
$$;
revoke execute on function public.minha_carteira() from public, anon;
grant execute on function public.minha_carteira() to authenticated;

/** Ganhos do editor logado, com campanha e publicação (mesmo com a assinatura vencida). */
create function public.meus_ganhos()
returns table (
  id                   uuid,
  campanha             text,
  publicacao_id        uuid,
  titulo               text,
  rede                 public.social_network,
  views_de             bigint,
  views_ate            bigint,
  valor                bigint,
  situacao             public.earning_status,
  limitado_por         text,
  motivo_cancelamento  text,
  criado_em            timestamptz,
  aprovado_em          timestamptz
)
language sql stable security definer set search_path = '' as $$
  select e.id, c.name, s.id, s.title, s.network, e.views_from, e.views_to, e.amount_cents, e.status,
         e.limited_by, e.cancel_reason, e.created_at, e.approved_at
  from public.earnings e
  join public.submissions s on s.id = e.submission_id
  join public.campaigns c on c.id = e.campaign_id
  where e.user_id = (select auth.uid())
  order by e.created_at desc, e.id
  limit 500;
$$;
revoke execute on function public.meus_ganhos() from public, anon;
grant execute on function public.meus_ganhos() to authenticated;

/** Prévia do próximo cálculo (estimativa: o cálculo de verdade respeita o orçamento na ordem). */
create function public.admin_previa_ganhos(p_campanha uuid default null)
returns table (
  publicacao_id  uuid,
  titulo         text,
  rede           public.social_network,
  campanha_id    uuid,
  campanha       text,
  editor_id      uuid,
  editor         text,
  motivo         text,
  base_views     bigint,
  pago_ate       bigint,
  views_ate      bigint,
  valor_cents    bigint,
  limitado_por   text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver a prévia de ganhos.' using errcode = '42501';
  end if;
  return query
  select s.id, s.title, s.network, c.id, c.name, s.user_id, p.full_name,
         case when s.user_id = (select auth.uid()) then 'propria' else g.motivo end,
         g.base_views, g.pago_ate, g.views_ate,
         case when s.user_id = (select auth.uid()) then 0::bigint else g.valor_cents end,
         g.limitado_por
  from public.submissions s
  join public.campaigns c on c.id = s.campaign_id
  join public.profiles p on p.id = s.user_id
  cross join lateral private.calcular_ganho_publicacao(s.id) g
  where s.status = 'aprovada' and c.status <> 'rascunho' and (p_campanha is null or c.id = p_campanha)
  order by c.name, s.reviewed_at nulls last, s.created_at
  limit 1000;
end;
$$;
revoke execute on function public.admin_previa_ganhos(uuid) from public, anon;
grant execute on function public.admin_previa_ganhos(uuid) to authenticated;

create function public.admin_listar_ganhos(
  p_status        public.earning_status default 'pendente',
  p_campanha      uuid default null,
  p_editor        uuid default null,
  p_limite        int default 100,
  p_deslocamento  int default 0
)
returns table (
  id                   uuid,
  campanha_id          uuid,
  campanha             text,
  editor_id            uuid,
  editor               text,
  publicacao_id        uuid,
  titulo               text,
  rede                 public.social_network,
  views_de             bigint,
  views_ate            bigint,
  valor                bigint,
  situacao             public.earning_status,
  limitado_por         text,
  criado_em            timestamptz,
  aprovado_em          timestamptz,
  aprovado_por         text,
  motivo_cancelamento  text,
  total                bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver os ganhos.' using errcode = '42501';
  end if;
  return query
  select e.id, c.id, c.name, e.user_id, p.full_name, s.id, s.title, s.network, e.views_from, e.views_to,
         e.amount_cents, e.status, e.limited_by, e.created_at, e.approved_at, ap.full_name, e.cancel_reason,
         count(*) over ()
  from public.earnings e
  join public.submissions s on s.id = e.submission_id
  join public.campaigns c on c.id = e.campaign_id
  join public.profiles p on p.id = e.user_id
  left join public.profiles ap on ap.id = e.approved_by
  where (p_status is null or e.status = p_status)
    and (p_campanha is null or e.campaign_id = p_campanha)
    and (p_editor is null or e.user_id = p_editor)
  order by e.created_at desc, e.id
  limit least(greatest(coalesce(p_limite, 100), 1), 500)
  offset greatest(coalesce(p_deslocamento, 0), 0);
end;
$$;
revoke execute on function public.admin_listar_ganhos(public.earning_status, uuid, uuid, int, int) from public, anon;
grant execute on function public.admin_listar_ganhos(public.earning_status, uuid, uuid, int, int) to authenticated;

create function public.admin_listar_saques(
  p_status        public.withdrawal_status default null,
  p_limite        int default 100,
  p_deslocamento  int default 0
)
returns table (
  id            uuid,
  editor_id     uuid,
  editor        text,
  email         text,
  valor         bigint,
  tipo_chave    text,
  chave         text,
  situacao      public.withdrawal_status,
  pedido_em     timestamptz,
  pago_em       timestamptz,
  referencia    text,
  comprovante   text,
  motivo        text,
  analisado_por text,
  analisado_em  timestamptz,
  total         bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver os saques.' using errcode = '42501';
  end if;
  return query
  select w.id, w.user_id, p.full_name, u.email::text, w.amount_cents, w.pix_key_type, w.pix_key, w.status,
         w.requested_at, w.paid_at, w.payment_reference, w.proof_path, w.failure_reason, r.full_name, w.reviewed_at,
         count(*) over ()
  from public.withdrawals w
  join public.profiles p on p.id = w.user_id
  left join auth.users u on u.id = w.user_id
  left join public.profiles r on r.id = w.reviewed_by
  where (p_status is null and w.status in ('solicitado', 'aprovado')) or w.status = p_status
  order by case when w.status in ('solicitado', 'aprovado') then w.requested_at end asc nulls last,
           coalesce(w.reviewed_at, w.requested_at) desc
  limit least(greatest(coalesce(p_limite, 100), 1), 500)
  offset greatest(coalesce(p_deslocamento, 0), 0);
end;
$$;
revoke execute on function public.admin_listar_saques(public.withdrawal_status, int, int) from public, anon;
grant execute on function public.admin_listar_saques(public.withdrawal_status, int, int) to authenticated;

create function public.admin_resumo_financeiro()
returns table (
  pendentes_cents         bigint,
  pendentes_qtd           int,
  aprovados_cents         bigint,
  saldo_disponivel_cents  bigint,
  saques_abertos_cents    bigint,
  saques_abertos_qtd      int,
  sacado_cents            bigint,
  alertas_views           int
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver o resumo financeiro.' using errcode = '42501';
  end if;
  return query
  select
    (select coalesce(sum(e.amount_cents), 0)::bigint from public.earnings e where e.status = 'pendente'),
    (select count(*)::int from public.earnings e where e.status = 'pendente'),
    (select coalesce(sum(e.amount_cents), 0)::bigint from public.earnings e where e.status in ('aprovado', 'pago')),
    (select coalesce(sum(w.available_cents), 0)::bigint from public.wallets w),
    (select coalesce(sum(x.amount_cents), 0)::bigint from public.withdrawals x where x.status in ('solicitado', 'aprovado')),
    (select count(*)::int from public.withdrawals x where x.status in ('solicitado', 'aprovado')),
    (select coalesce(sum(x.amount_cents), 0)::bigint from public.withdrawals x where x.status = 'pago'),
    (select count(*)::int
     from (
       select e.submission_id, max(e.views_to) as pago_ate
       from public.earnings e where e.status <> 'cancelado' group by e.submission_id
     ) g
     cross join lateral private.base_pagavel(g.submission_id) b
     where b.base_views is not null and b.base_views < g.pago_ate);
end;
$$;
revoke execute on function public.admin_resumo_financeiro() from public, anon;
grant execute on function public.admin_resumo_financeiro() to authenticated;

create function public.admin_relatorio_campanhas()
returns table (
  campanha_id      uuid,
  campanha         text,
  situacao         public.campaign_status,
  orcamento        bigint,
  comprometido     bigint,
  pendente         bigint,
  aprovado         bigint,
  disponivel       bigint,
  editores         int,
  publicacoes      int,
  encerrada_em     timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver os relatórios.' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, c.status, c.budget_total_cents, c.budget_committed_cents,
         coalesce(sum(e.amount_cents) filter (where e.status = 'pendente'), 0)::bigint,
         coalesce(sum(e.amount_cents) filter (where e.status in ('aprovado', 'pago')), 0)::bigint,
         (c.budget_total_cents - c.budget_committed_cents)::bigint,
         count(distinct e.user_id) filter (where e.status <> 'cancelado')::int,
         count(distinct e.submission_id) filter (where e.status <> 'cancelado')::int,
         c.closed_at
  from public.campaigns c
  left join public.earnings e on e.campaign_id = c.id
  where c.status <> 'rascunho'
  group by c.id
  order by c.starts_at desc;
end;
$$;
revoke execute on function public.admin_relatorio_campanhas() from public, anon;
grant execute on function public.admin_relatorio_campanhas() to authenticated;
