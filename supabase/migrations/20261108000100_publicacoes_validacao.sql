-- =====================================================================
--  LABIA CLIPS · Migração 6 — Publicações e validação (Etapa 03)
--
--  • 5 situações: aguardando → em_analise → aprovada / recusada / removida.
--  • Situação só muda por uma função do ADMIN, com regras de transição,
--    motivo obrigatório para reprovar/invalidar e registro de quem e quando.
--  • Histórico PERMANENTE de cada mudança de situação.
--  • O mesmo vídeo não entra duas vezes, nem com link "diferente"
--    (parâmetros extras, www/m., etc.): chave canônica por rede.
--  • O link precisa ser da rede social escolhida.
--  • Estrutura pronta para visualizações (informadas e verificadas), sem
--    nenhum número inventado e sem gerar ganhos.
--  Nada aqui apaga dados, altera planos, login ou regras de participação.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Novas situações da publicação
--    (troca o tipo inteiro; a tabela não tem publicações em produção)
-- ---------------------------------------------------------------------
drop trigger submissions_review_stamp on public.submissions;
drop trigger audit_submissions on public.submissions;
alter table public.submissions alter column status drop default;

alter type public.submission_status rename to submission_status_v1;
create type public.submission_status as enum ('aguardando', 'em_analise', 'aprovada', 'recusada', 'removida');
alter table public.submissions
  alter column status type public.submission_status using status::text::public.submission_status,
  alter column status set default 'aguardando';
drop type public.submission_status_v1;

-- ---------------------------------------------------------------------
-- 2. Chave canônica do vídeo: o mesmo post nunca entra duas vezes
--    TikTok: id numérico do vídeo · Instagram: código do post/reel
--    YouTube: id do vídeo · links curtos/outros: link sem parâmetros
-- ---------------------------------------------------------------------
create function public.chave_da_publicacao(p_rede public.social_network, p_url text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    case p_rede
      when 'youtube' then 'yt:' || substring(p_url from
        '(?:youtube\.com/(?:shorts|live|embed)/|youtube\.com/watch\?(?:[^#]*&)?v=|youtu\.be/)([A-Za-z0-9_-]{6,20})')
      when 'tiktok' then coalesce(
        'tt:' || substring(p_url from 'tiktok\.com/@[^/?#]+/(?:video|photo)/([0-9]+)'),
        'tts:' || substring(p_url from '(?:vm|vt)\.tiktok\.com/([A-Za-z0-9]+)'))
      when 'instagram' then 'ig:' || substring(p_url from
        'instagram\.com/(?:[A-Za-z0-9_.]+/)?(?:p|reels?|tv)/([A-Za-z0-9_-]+)')
    end,
    lower(regexp_replace(regexp_replace(p_url, '[?#].*$', ''), '/+$', ''))
  );
$$;

-- ---------------------------------------------------------------------
-- 3. Título, link compatível com a rede, motivo obrigatório, métricas
-- ---------------------------------------------------------------------
alter table public.submissions
  add column title text not null check (char_length(btrim(title)) between 2 and 150),
  add column post_key text generated always as (public.chave_da_publicacao(network, post_url)) stored,
  -- Resumo das visualizações (preenchido SÓ pelo histórico de métricas, nunca pelo editor):
  add column views_reported bigint check (views_reported is null or views_reported >= 0),
  add column views_verified bigint check (views_verified is null or views_verified >= 0),
  add column metrics_updated_at timestamptz,
  add column metrics_source text,
  add constraint submissions_url_matches_network check (
       (network = 'tiktok'    and post_url ~* '^https://([a-z0-9-]+\.)?tiktok\.com/')
    or (network = 'instagram' and post_url ~* '^https://(www\.)?instagram\.com/')
    or (network = 'youtube'   and post_url ~* '^https://(([a-z0-9-]+\.)?youtube\.com/|youtu\.be/)')
  ),
  add constraint submissions_reason_when_rejected
    check ((status in ('recusada', 'removida')) = (rejection_reason is not null)),
  add constraint submissions_reason_size
    check (rejection_reason is null or char_length(rejection_reason) between 5 and 500);

create unique index submissions_unique_post_key on public.submissions (network, post_key);

-- ---------------------------------------------------------------------
-- 4. Quem pode enviar: participante ATIVO, assinatura ativa, campanha
--    aberta (situação, prazo e orçamento) e rede aceita. O editor envia
--    só campanha, rede, link e título — situação e revisão ficam de fora.
-- ---------------------------------------------------------------------
revoke insert, update on public.submissions from authenticated;
grant insert (campaign_id, user_id, network, post_url, title) on public.submissions to authenticated;
drop policy "publicações: admin valida" on public.submissions;  -- agora só pela função do admin

drop policy "publicações: participante assinante envia em campanha ativa" on public.submissions;
create policy "publicações: participante assinante envia em campanha aberta" on public.submissions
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
        and c.budget_committed_cents < c.budget_total_cents
    )
  );

-- ---------------------------------------------------------------------
-- 5. Histórico PERMANENTE das mudanças de situação
-- ---------------------------------------------------------------------
create table public.submission_status_history (
  id             bigint generated always as identity primary key,
  submission_id  uuid not null references public.submissions (id) on delete restrict,
  from_status    public.submission_status,
  to_status      public.submission_status not null,
  reason         text,
  changed_by     uuid, -- sem FK: o registro sobrevive mesmo se a conta sair
  changed_at     timestamptz not null default now()
);
create index submission_status_history_submission_idx
  on public.submission_status_history (submission_id, changed_at);
create trigger submission_status_history_immutable before update or delete on public.submission_status_history
  for each row execute function public.prevent_mutation();
create trigger submission_status_history_no_truncate before truncate on public.submission_status_history
  for each statement execute function public.prevent_mutation();

alter table public.submission_status_history enable row level security;
revoke all on public.submission_status_history from anon;
revoke insert, update, delete, truncate on public.submission_status_history from authenticated;
create policy "histórico de publicação: o dono ou admin" on public.submission_status_history
  for select to authenticated
  using (
    private.is_admin()
    or exists (select 1 from public.submissions s where s.id = submission_id and s.user_id = (select auth.uid()))
  );

create function public.registrar_status_publicacao()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.submission_status_history (submission_id, from_status, to_status, changed_by)
    values (new.id, null, new.status, (select auth.uid()));
  elsif new.status is distinct from old.status then
    insert into public.submission_status_history (submission_id, from_status, to_status, reason, changed_by)
    values (new.id, old.status, new.status, new.rejection_reason, (select auth.uid()));
  end if;
  return new;
end;
$$;
revoke execute on function public.registrar_status_publicacao() from public, anon, authenticated;

create trigger submissions_status_history after insert or update of status on public.submissions
  for each row execute function public.registrar_status_publicacao();
create trigger submissions_review_stamp before update of status on public.submissions
  for each row execute function public.stamp_submission_review();
create trigger audit_submissions after update of status on public.submissions
  for each row execute function public.audit_changes();

-- ---------------------------------------------------------------------
-- 6. Avaliar publicação — SÓ admin, com regras de transição
--      aguardando → em_analise | aprovada | recusada | removida
--      em_analise → aguardando | aprovada | recusada | removida
--      aprovada   → removida (invalidar; nunca com ganhos registrados)
--      recusada   → aguardando (reabrir a análise)
--      removida   → (definitivo)
--    Aprovar NÃO gera ganho: ganhos dependem de views verificadas.
-- ---------------------------------------------------------------------
create function public.admin_avaliar_publicacao(
  p_publicacao_id uuid,
  p_novo_status   public.submission_status,
  p_motivo        text default null
)
returns table (situacao public.submission_status, revisada_em timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_atual  public.submissions%rowtype;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem avaliar publicações.' using errcode = '42501';
  end if;

  select * into v_atual from public.submissions where id = p_publicacao_id for update;
  if not found then
    raise exception 'Publicação não encontrada.' using errcode = '22023';
  end if;
  if v_atual.user_id = (select auth.uid()) then
    raise exception 'Você não pode avaliar a própria publicação.' using errcode = '42501';
  end if;

  if not (
       (v_atual.status = 'aguardando' and p_novo_status in ('em_analise', 'aprovada', 'recusada', 'removida'))
    or (v_atual.status = 'em_analise' and p_novo_status in ('aguardando', 'aprovada', 'recusada', 'removida'))
    or (v_atual.status = 'aprovada'   and p_novo_status = 'removida')
    or (v_atual.status = 'recusada'   and p_novo_status = 'aguardando')
  ) then
    raise exception 'Mudança não permitida: % → %.', v_atual.status, p_novo_status using errcode = '22023';
  end if;

  if p_novo_status in ('recusada', 'removida') and (v_motivo is null or char_length(v_motivo) < 5) then
    raise exception 'Escreva o motivo (pelo menos 5 caracteres). O editor vai ver essa explicação.' using errcode = '22023';
  end if;

  if p_novo_status = 'removida' and exists (
    select 1 from public.earnings e where e.submission_id = p_publicacao_id and e.status <> 'cancelado'
  ) then
    raise exception 'Esta publicação já tem ganhos registrados. Resolva os ganhos antes de invalidar.' using errcode = '22023';
  end if;

  update public.submissions
  set status = p_novo_status,
      rejection_reason = case when p_novo_status in ('recusada', 'removida') then left(v_motivo, 500) end,
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
  where id = p_publicacao_id;

  return query select s.status, s.reviewed_at from public.submissions s where s.id = p_publicacao_id;
end;
$$;
revoke execute on function public.admin_avaliar_publicacao(uuid, public.submission_status, text) from public, anon;
grant execute on function public.admin_avaliar_publicacao(uuid, public.submission_status, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Lista e contagem para o painel de validação (só admin)
-- ---------------------------------------------------------------------
create function public.admin_listar_publicacoes(
  p_campanha      uuid default null,
  p_editor        uuid default null,
  p_rede          public.social_network default null,
  p_status        public.submission_status default null,
  p_limite        int default 100,
  p_deslocamento  int default 0
)
returns table (
  id                 uuid,
  campanha_id        uuid,
  campanha           text,
  editor_id          uuid,
  editor             text,
  email              text,
  rede               public.social_network,
  link               text,
  titulo             text,
  situacao           public.submission_status,
  motivo             text,
  enviada_em         timestamptz,
  revisada_em        timestamptz,
  revisada_por       text,
  views_verificadas  bigint,
  metricas_em        timestamptz,
  total              bigint
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver as publicações.' using errcode = '42501';
  end if;
  return query
    select
      s.id, s.campaign_id, c.name, s.user_id, p.full_name, u.email::text, s.network, s.post_url, s.title,
      s.status, s.rejection_reason, s.created_at, s.reviewed_at, r.full_name, s.views_verified,
      s.metrics_updated_at, count(*) over ()
    from public.submissions s
    join public.campaigns c on c.id = s.campaign_id
    join public.profiles p on p.id = s.user_id
    left join auth.users u on u.id = s.user_id
    left join public.profiles r on r.id = s.reviewed_by
    where (p_campanha is null or s.campaign_id = p_campanha)
      and (p_editor is null or s.user_id = p_editor)
      and (p_rede is null or s.network = p_rede)
      and (p_status is null or s.status = p_status)
    order by (s.status in ('aguardando', 'em_analise')) desc, s.created_at desc
    limit least(greatest(coalesce(p_limite, 100), 1), 200)
    offset greatest(coalesce(p_deslocamento, 0), 0);
end;
$$;
revoke execute on function public.admin_listar_publicacoes(uuid, uuid, public.social_network, public.submission_status, int, int) from public, anon;
grant execute on function public.admin_listar_publicacoes(uuid, uuid, public.social_network, public.submission_status, int, int) to authenticated;

create function public.admin_contar_publicacoes()
returns table (situacao public.submission_status, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver as publicações.' using errcode = '42501';
  end if;
  return query select s.status, count(*) from public.submissions s group by s.status;
end;
$$;
revoke execute on function public.admin_contar_publicacoes() from public, anon;
grant execute on function public.admin_contar_publicacoes() to authenticated;

-- ---------------------------------------------------------------------
-- 8. Preparação para visualizações (nenhum número é inventado aqui)
--    submission_metrics = histórico PERMANENTE de cada leitura:
--      • 'informado_editor' → visualizações INFORMADAS (não contam até verificar)
--      • '*_api' / 'ajuste_admin' → visualizações VERIFICADAS
--    O resumo na publicação é atualizado sozinho a cada nova leitura.
--    Ninguém pelo app grava métricas ainda (sem integração com as APIs).
-- ---------------------------------------------------------------------
alter table public.submission_metrics drop constraint submission_metrics_source_check;
alter table public.submission_metrics
  add constraint submission_metrics_source_check
    check (source in ('informado_editor', 'tiktok_api', 'instagram_api', 'youtube_api', 'ajuste_admin')),
  add constraint submission_metrics_reported_not_valid
    check (source <> 'informado_editor' or views_valid = 0),
  add column recorded_by uuid references public.profiles (id) on delete set null,
  add column note text check (note is null or char_length(note) <= 500);
create index submission_metrics_recorded_by_idx on public.submission_metrics (recorded_by);
create trigger submission_metrics_immutable before update or delete on public.submission_metrics
  for each row execute function public.prevent_mutation();
create trigger submission_metrics_no_truncate before truncate on public.submission_metrics
  for each statement execute function public.prevent_mutation();

create function public.atualizar_resumo_metricas()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.submissions
  set views_reported     = case when new.source = 'informado_editor' then new.views_total else views_reported end,
      views_verified     = case when new.source <> 'informado_editor' then new.views_valid else views_verified end,
      metrics_updated_at = new.collected_at,
      metrics_source     = new.source
  where id = new.submission_id;
  return new;
end;
$$;
revoke execute on function public.atualizar_resumo_metricas() from public, anon, authenticated;
create trigger submission_metrics_resumo after insert on public.submission_metrics
  for each row execute function public.atualizar_resumo_metricas();
