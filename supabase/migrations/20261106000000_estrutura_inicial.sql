-- =====================================================================
--  LABIA CLIPS · Lábia de Cachorro
--  Migração 1 — Estrutura inicial do banco (PostgreSQL / Supabase)
--
--  Princípios:
--   • Dinheiro sempre em CENTAVOS (bigint) — nada de decimal.
--   • RLS ligado em TODAS as tabelas: cada editor só vê o que é dele.
--   • Editor NUNCA escreve em tabelas financeiras. Ganhos, saldos,
--     extrato e saques só mudam pelo servidor (service_role / funções).
--   • O próprio banco impede: orçamento estourado, limite individual
--     estourado, saldo negativo, pagamento duplicado e extrato alterado.
--   • Toda mudança importante fica registrada em audit_log.
-- =====================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.user_role as enum ('editor', 'admin');
create type public.social_network as enum ('tiktok', 'instagram', 'youtube');
create type public.subscription_status as enum ('pendente', 'ativa', 'expirada', 'cancelada');
create type public.campaign_status as enum ('rascunho', 'ativa', 'pausada', 'encerrada');
create type public.submission_status as enum ('em_analise', 'aprovada', 'recusada');
create type public.earning_status as enum ('pendente', 'aprovado', 'pago', 'cancelado');
create type public.withdrawal_status as enum ('solicitado', 'aprovado', 'pago', 'recusado');
create type public.transaction_type as enum ('credito_ganho', 'debito_saque', 'estorno_saque', 'ajuste_admin');

-- ---------------------------------------------------------------------
-- Utilitários
-- ---------------------------------------------------------------------
create function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

/** Bloqueia UPDATE/DELETE/TRUNCATE em tabelas de registro permanente. */
create function public.prevent_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Registro permanente: % não é permitido em %.', tg_op, tg_table_name
    using errcode = '42501';
end;
$$;

-- =====================================================================
-- 1. USUÁRIOS (perfis)
-- =====================================================================
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(full_name) between 2 and 120),
  role        public.user_role not null default 'editor',
  avatar_url  text check (avatar_url is null or char_length(avatar_url) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

/** É administrador? (security definer evita recursão nas regras RLS) */
create function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- =====================================================================
-- 2. PLANOS E ASSINATURAS
-- =====================================================================
create table public.plans (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name           text not null check (char_length(name) between 2 and 60),
  price_cents    bigint not null check (price_cents > 0),
  duration_days  integer not null check (duration_days between 1 and 366),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create trigger plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

-- Preços iniciais (o administrador pode alterar depois).
insert into public.plans (slug, name, price_cents, duration_days) values
  ('mensal',    'Plano Mensal',    20000, 30),
  ('bimestral', 'Plano Bimestral', 42500, 60);

create table public.subscriptions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles (id) on delete restrict,
  plan_id            uuid not null references public.plans (id) on delete restrict,
  status             public.subscription_status not null default 'pendente',
  -- Preço e duração "congelados" no momento da compra:
  price_cents        bigint not null check (price_cents > 0),
  duration_days      integer not null check (duration_days > 0),
  starts_at          timestamptz,
  ends_at            timestamptz,
  payment_provider   text,
  payment_reference  text unique, -- id do pagamento no gateway: impede processar 2x
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint subscriptions_period_valid
    check (ends_at is null or (starts_at is not null and ends_at > starts_at)),
  constraint subscriptions_active_has_period
    check (status <> 'ativa' or (starts_at is not null and ends_at is not null))
);
create index subscriptions_user_idx on public.subscriptions (user_id);
-- No máximo UMA assinatura ativa por editor.
create unique index subscriptions_one_active_per_user
  on public.subscriptions (user_id) where status = 'ativa';
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

/** O usuário logado tem assinatura ativa e dentro do prazo? */
create function public.has_active_subscription()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = (select auth.uid())
      and s.status = 'ativa'
      and now() >= s.starts_at and now() < s.ends_at
  );
$$;

-- =====================================================================
-- 3. CAMPANHAS, VÍDEOS E PARTICIPANTES
-- =====================================================================
create table public.campaigns (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null check (char_length(name) between 3 and 120),
  cover_path              text,
  description             text,
  rules                   text,
  requirements            text,
  networks                public.social_network[] not null check (cardinality(networks) > 0),
  -- Remuneração: rate_cents a cada views_per_unit views válidas (ex.: 1000 a cada 10000)
  rate_cents              bigint not null check (rate_cents > 0),
  views_per_unit          bigint not null check (views_per_unit > 0),
  min_views               bigint not null default 0 check (min_views >= 0),
  budget_total_cents      bigint not null check (budget_total_cents > 0),
  budget_committed_cents  bigint not null default 0 check (budget_committed_cents >= 0),
  per_editor_limit_cents  bigint check (per_editor_limit_cents is null or per_editor_limit_cents > 0),
  starts_at               timestamptz not null,
  ends_at                 timestamptz not null,
  status                  public.campaign_status not null default 'rascunho',
  created_by              uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint campaigns_dates_valid check (ends_at > starts_at),
  -- 🔒 O orçamento NUNCA pode ser ultrapassado.
  constraint campaigns_budget_not_exceeded check (budget_committed_cents <= budget_total_cents)
);
create index campaigns_status_idx on public.campaigns (status);
create trigger campaigns_updated_at before update on public.campaigns
  for each row execute function public.set_updated_at();

create table public.campaign_videos (
  id                uuid primary key default gen_random_uuid(),
  campaign_id       uuid not null references public.campaigns (id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 160),
  storage_path      text not null unique,
  thumbnail_path    text,
  duration_seconds  integer check (duration_seconds is null or duration_seconds > 0),
  created_at        timestamptz not null default now()
);
create index campaign_videos_campaign_idx on public.campaign_videos (campaign_id);

create table public.campaign_participants (
  campaign_id   uuid not null references public.campaigns (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete restrict,
  earned_cents  bigint not null default 0 check (earned_cents >= 0),
  joined_at     timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
create index campaign_participants_user_idx on public.campaign_participants (user_id);

/** 🔒 Limite individual: um editor não recebe mais que o teto da campanha. */
create function public.check_participant_limit()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_limit bigint;
begin
  select per_editor_limit_cents into v_limit
  from public.campaigns where id = new.campaign_id;
  if v_limit is not null and new.earned_cents > v_limit then
    raise exception 'Limite individual da campanha excedido (% > %).', new.earned_cents, v_limit
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger campaign_participants_limit
  before insert or update of earned_cents on public.campaign_participants
  for each row execute function public.check_participant_limit();

-- =====================================================================
-- 4. PUBLICAÇÕES E MÉTRICAS
-- =====================================================================
create table public.submissions (
  id                uuid primary key default gen_random_uuid(),
  campaign_id       uuid not null,
  user_id           uuid not null,
  network           public.social_network not null,
  post_url          text not null check (post_url ~ '^https://' and char_length(post_url) <= 500),
  external_post_id  text, -- id do post na API oficial (TikTok/Instagram/YouTube)
  status            public.submission_status not null default 'em_analise',
  rejection_reason  text,
  reviewed_by       uuid references public.profiles (id) on delete set null,
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Só quem participa da campanha pode publicar nela.
  foreign key (campaign_id, user_id)
    references public.campaign_participants (campaign_id, user_id) on delete restrict,
  -- O mesmo post não pode ser enviado duas vezes.
  constraint submissions_unique_url unique (network, post_url),
  -- Necessário para a chave composta em earnings.
  constraint submissions_id_campaign_user unique (id, campaign_id, user_id)
);
create unique index submissions_unique_external
  on public.submissions (network, external_post_id) where external_post_id is not null;
create index submissions_user_idx on public.submissions (user_id);
create index submissions_campaign_status_idx on public.submissions (campaign_id, status);
create trigger submissions_updated_at before update on public.submissions
  for each row execute function public.set_updated_at();

/** Registra automaticamente QUEM validou e QUANDO. */
create function public.stamp_submission_review()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;
create trigger submissions_review_stamp before update of status on public.submissions
  for each row execute function public.stamp_submission_review();

-- Fotos das métricas coletadas pelas APIs oficiais (histórico, só cresce).
create table public.submission_metrics (
  id             bigint generated always as identity primary key,
  submission_id  uuid not null references public.submissions (id) on delete restrict,
  views_total    bigint not null check (views_total >= 0),
  views_valid    bigint not null check (views_valid >= 0 and views_valid <= views_total),
  source         text not null check (source in ('tiktok_api', 'instagram_api', 'youtube_api', 'ajuste_admin')),
  raw            jsonb,
  collected_at   timestamptz not null default now()
);
create index submission_metrics_submission_idx
  on public.submission_metrics (submission_id, collected_at desc);

-- =====================================================================
-- 5. GANHOS
-- =====================================================================
create table public.earnings (
  id               uuid primary key default gen_random_uuid(),
  submission_id    uuid not null,
  campaign_id      uuid not null,
  user_id          uuid not null,
  -- Faixa de views remuneradas por este ganho: [views_from, views_to)
  views_from       bigint not null check (views_from >= 0),
  views_to         bigint not null,
  amount_cents     bigint not null check (amount_cents > 0),
  status           public.earning_status not null default 'pendente',
  idempotency_key  text not null unique,
  approved_by      uuid references public.profiles (id) on delete set null,
  approved_at      timestamptz,
  paid_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint earnings_views_range check (views_to > views_from),
  -- Ganho sempre coerente com a publicação (mesma campanha e mesmo editor).
  foreign key (submission_id, campaign_id, user_id)
    references public.submissions (id, campaign_id, user_id) on delete restrict,
  -- 🔒 A MESMA faixa de views nunca é paga duas vezes.
  constraint earnings_no_overlap exclude using gist (
    submission_id with =,
    int8range(views_from, views_to) with &&
  ) where (status <> 'cancelado')
);
create index earnings_user_status_idx on public.earnings (user_id, status);
create index earnings_campaign_idx on public.earnings (campaign_id);
create trigger earnings_updated_at before update on public.earnings
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 6. CARTEIRAS, SAQUES E EXTRATO (transações)
-- =====================================================================
create table public.wallets (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  -- 🔒 Saldos nunca negativos.
  available_cents  bigint not null default 0 check (available_cents >= 0),
  pending_cents    bigint not null default 0 check (pending_cents >= 0),
  paid_out_cents   bigint not null default 0 check (paid_out_cents >= 0),
  updated_at       timestamptz not null default now()
);
create trigger wallets_updated_at before update on public.wallets
  for each row execute function public.set_updated_at();

create table public.withdrawals (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles (id) on delete restrict,
  amount_cents       bigint not null check (amount_cents > 0),
  pix_key_type       text not null check (pix_key_type in ('cpf', 'cnpj', 'email', 'telefone', 'aleatoria')),
  pix_key            text not null check (char_length(pix_key) between 3 and 140),
  status             public.withdrawal_status not null default 'solicitado',
  idempotency_key    text not null unique,
  payment_reference  text unique, -- comprovante do Pix: impede pagar 2x
  failure_reason     text,
  reviewed_by        uuid references public.profiles (id) on delete set null,
  reviewed_at        timestamptz,
  paid_at            timestamptz,
  requested_at       timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index withdrawals_user_idx on public.withdrawals (user_id);
-- Um pedido de saque em aberto por vez.
create unique index withdrawals_one_open_per_user
  on public.withdrawals (user_id) where status in ('solicitado', 'aprovado');
create trigger withdrawals_updated_at before update on public.withdrawals
  for each row execute function public.set_updated_at();

-- Extrato: livro-razão PERMANENTE de toda movimentação de dinheiro.
create table public.transactions (
  id                   bigint generated always as identity primary key,
  user_id              uuid not null references public.profiles (id) on delete restrict,
  type                 public.transaction_type not null,
  amount_cents         bigint not null check (amount_cents <> 0), -- + crédito / − débito
  balance_after_cents  bigint not null check (balance_after_cents >= 0),
  earning_id           uuid references public.earnings (id) on delete restrict,
  withdrawal_id        uuid references public.withdrawals (id) on delete restrict,
  description          text,
  created_by           uuid references public.profiles (id) on delete restrict,
  idempotency_key      text not null unique,
  created_at           timestamptz not null default now(),
  constraint transactions_sign check (
    (type in ('credito_ganho', 'estorno_saque') and amount_cents > 0)
    or (type = 'debito_saque' and amount_cents < 0)
    or type = 'ajuste_admin'
  ),
  constraint transactions_links check (
    (type <> 'credito_ganho' or earning_id is not null)
    and (type not in ('debito_saque', 'estorno_saque') or withdrawal_id is not null)
    and (type <> 'ajuste_admin' or (created_by is not null and description is not null))
  )
);
create index transactions_user_idx on public.transactions (user_id, created_at desc);
-- 🔒 Um ganho só vira crédito UMA vez; um saque só é debitado UMA vez.
create unique index transactions_one_credit_per_earning
  on public.transactions (earning_id) where type = 'credito_ganho';
create unique index transactions_one_debit_per_withdrawal
  on public.transactions (withdrawal_id) where type = 'debito_saque';
-- 🔒 O extrato não pode ser alterado nem apagado.
create trigger transactions_immutable before update or delete on public.transactions
  for each row execute function public.prevent_mutation();
create trigger transactions_no_truncate before truncate on public.transactions
  for each statement execute function public.prevent_mutation();

-- =====================================================================
-- 7. CONFIGURAÇÕES E AUDITORIA
-- =====================================================================
create table public.app_settings (
  key         text primary key check (key ~ '^[a-z0-9_.]+$'),
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

create table public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text not null,
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  actor_id    uuid, -- sem FK: o registro sobrevive mesmo se o usuário sair
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_table_record_idx on public.audit_log (table_name, record_id);
create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function public.prevent_mutation();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.prevent_mutation();

create function public.audit_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
begin
  insert into public.audit_log (table_name, record_id, action, actor_id, old_data, new_data)
  values (
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id', v_new ->> 'key', v_old ->> 'key', '?'),
    tg_op,
    (select auth.uid()),
    v_old,
    v_new
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_profiles after update of role on public.profiles
  for each row execute function public.audit_changes();
create trigger audit_plans after insert or update or delete on public.plans
  for each row execute function public.audit_changes();
create trigger audit_subscriptions after insert or update or delete on public.subscriptions
  for each row execute function public.audit_changes();
create trigger audit_campaigns after insert or update or delete on public.campaigns
  for each row execute function public.audit_changes();
create trigger audit_submissions after update of status on public.submissions
  for each row execute function public.audit_changes();
create trigger audit_earnings after insert or update or delete on public.earnings
  for each row execute function public.audit_changes();
create trigger audit_wallets after update on public.wallets
  for each row execute function public.audit_changes();
create trigger audit_withdrawals after insert or update or delete on public.withdrawals
  for each row execute function public.audit_changes();
create trigger audit_app_settings after insert or update or delete on public.app_settings
  for each row execute function public.audit_changes();

-- =====================================================================
-- 8. NOVOS USUÁRIOS E PAPÉIS
-- =====================================================================
/** Todo cadastro vira EDITOR com carteira zerada. Nunca confia no que o usuário enviou como papel. */
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120);
begin
  if char_length(v_name) < 2 then
    v_name := 'Editor';
  end if;
  insert into public.profiles (id, full_name, role) values (new.id, v_name, 'editor');
  insert into public.wallets (user_id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

/** Só administradores mudam papéis — e ninguém remove o próprio acesso de admin. */
create function public.set_user_role(p_user_id uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem alterar papéis.' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) and p_role <> 'admin' then
    raise exception 'Você não pode remover seu próprio acesso de administrador.' using errcode = '42501';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
end;
$$;

-- =====================================================================
-- 9. CÁLCULO DE GANHOS (fonte oficial)
-- =====================================================================
/** Proporcional, arredondando PARA BAIXO. Ex.: (15000, 1000, 10000) → 1500. */
create function public.calcular_ganho_centavos(p_views bigint, p_rate_cents bigint, p_views_per_unit bigint)
returns bigint language plpgsql immutable set search_path = '' as $$
begin
  if p_views is null or p_views < 0 then
    raise exception 'views deve ser >= 0' using errcode = '22023';
  end if;
  if p_rate_cents is null or p_rate_cents <= 0 or p_views_per_unit is null or p_views_per_unit <= 0 then
    raise exception 'valor e quantidade de views devem ser > 0' using errcode = '22023';
  end if;
  return floor((p_views::numeric * p_rate_cents) / p_views_per_unit)::bigint;
end;
$$;

-- =====================================================================
-- 10. PERMISSÕES (privilégios + RLS)
-- =====================================================================
-- Plataforma privada: visitante anônimo não acessa NENHUMA tabela.
revoke all on all tables in schema public from anon;
-- TRUNCATE ignora RLS → ninguém além do dono pode usar.
revoke truncate on all tables in schema public from authenticated;

-- Funções internas não podem ser chamadas diretamente.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.audit_changes() from public, anon, authenticated;
revoke execute on function public.set_user_role(uuid, public.user_role) from public, anon;

-- Liga RLS em tudo.
alter table public.profiles               enable row level security;
alter table public.plans                  enable row level security;
alter table public.subscriptions          enable row level security;
alter table public.campaigns              enable row level security;
alter table public.campaign_videos        enable row level security;
alter table public.campaign_participants  enable row level security;
alter table public.submissions            enable row level security;
alter table public.submission_metrics     enable row level security;
alter table public.earnings               enable row level security;
alter table public.wallets                enable row level security;
alter table public.withdrawals            enable row level security;
alter table public.transactions           enable row level security;
alter table public.app_settings           enable row level security;
alter table public.audit_log              enable row level security;

-- ---------- profiles ----------
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated; -- papel NÃO
create policy "perfil: ver o próprio ou admin vê todos" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.is_admin());
create policy "perfil: editar o próprio" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------- plans ----------
revoke delete on public.plans from authenticated; -- desative em vez de apagar
create policy "planos: ver ativos (admin vê todos)" on public.plans
  for select to authenticated using (is_active or public.is_admin());
create policy "planos: admin cria" on public.plans
  for insert to authenticated with check (public.is_admin());
create policy "planos: admin altera preços" on public.plans
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- subscriptions (escritas só pelo servidor após pagamento) ----------
revoke insert, update, delete on public.subscriptions from authenticated;
create policy "assinaturas: ver a própria ou admin" on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());

-- ---------- campaigns ----------
revoke insert, update on public.campaigns from authenticated;
-- budget_committed_cents e created_by ficam de fora: só o servidor mexe.
grant insert (name, cover_path, description, rules, requirements, networks, rate_cents, views_per_unit,
              min_views, budget_total_cents, per_editor_limit_cents, starts_at, ends_at, status)
  on public.campaigns to authenticated;
grant update (name, cover_path, description, rules, requirements, networks, rate_cents, views_per_unit,
              min_views, budget_total_cents, per_editor_limit_cents, starts_at, ends_at, status)
  on public.campaigns to authenticated;
create policy "campanhas: assinante vê publicadas, admin vê todas" on public.campaigns
  for select to authenticated
  using (public.is_admin() or (status <> 'rascunho' and public.has_active_subscription()));
create policy "campanhas: admin cria" on public.campaigns
  for insert to authenticated with check (public.is_admin());
create policy "campanhas: admin edita" on public.campaigns
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "campanhas: admin apaga só rascunho" on public.campaigns
  for delete to authenticated using (public.is_admin() and status = 'rascunho');

-- ---------- campaign_videos ----------
create policy "vídeos: quem vê a campanha vê os vídeos" on public.campaign_videos
  for select to authenticated
  using (exists (select 1 from public.campaigns c where c.id = campaign_id));
create policy "vídeos: admin gerencia" on public.campaign_videos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- campaign_participants ----------
revoke insert, update, delete on public.campaign_participants from authenticated;
grant insert (campaign_id, user_id) on public.campaign_participants to authenticated; -- earned_cents NÃO
create policy "participação: ver a própria ou admin" on public.campaign_participants
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "participação: assinante entra em campanha ativa" on public.campaign_participants
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.has_active_subscription()
    and exists (
      select 1 from public.campaigns c
      where c.id = campaign_id and c.status = 'ativa' and now() >= c.starts_at and now() < c.ends_at
    )
  );

-- ---------- submissions ----------
revoke insert, update, delete on public.submissions from authenticated;
grant insert (campaign_id, user_id, network, post_url) on public.submissions to authenticated;
grant update (status, rejection_reason) on public.submissions to authenticated; -- (só admin, pela regra abaixo)
create policy "publicações: ver as próprias ou admin" on public.submissions
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "publicações: assinante envia em campanha ativa e rede aceita" on public.submissions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.has_active_subscription()
    and exists (
      select 1 from public.campaigns c
      where c.id = campaign_id and c.status = 'ativa'
        and network = any (c.networks)
        and now() >= c.starts_at and now() < c.ends_at
    )
  );
create policy "publicações: admin valida" on public.submissions
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Tabelas financeiras: SOMENTE LEITURA para usuários ----------
revoke insert, update, delete on public.submission_metrics from authenticated;
revoke insert, update, delete on public.earnings           from authenticated;
revoke insert, update, delete on public.wallets            from authenticated;
revoke insert, update, delete on public.withdrawals        from authenticated;
revoke insert, update, delete on public.transactions       from authenticated;
revoke insert, update, delete on public.audit_log          from authenticated;

create policy "métricas: ver as próprias ou admin" on public.submission_metrics
  for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.submissions s where s.id = submission_id and s.user_id = (select auth.uid())
  ));
create policy "ganhos: ver os próprios ou admin" on public.earnings
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "carteira: ver a própria ou admin" on public.wallets
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "saques: ver os próprios ou admin" on public.withdrawals
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "extrato: ver o próprio ou admin" on public.transactions
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "auditoria: só admin" on public.audit_log
  for select to authenticated using (public.is_admin());

-- ---------- app_settings ----------
revoke delete on public.app_settings from authenticated;
create policy "configurações: só admin lê" on public.app_settings
  for select to authenticated using (public.is_admin());
create policy "configurações: só admin cria" on public.app_settings
  for insert to authenticated with check (public.is_admin());
create policy "configurações: só admin altera" on public.app_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
