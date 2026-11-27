-- =====================================================================
--  LABIA CLIPS · Migração 9 — Base de views para pagamento
--
--  Decisão do dono: conferência MANUAL e APIs OFICIAIS podem valer para
--  pagamento; informadas pelo editor nunca valem. Regras:
--   • UMA fonte por publicação, nunca soma (vale a leitura verificada mais
--     recente, manual ou API).
--   • Manual × API com até 48h entre si e diferença > 10% → DIVERGENTE:
--     sai da base até o admin resolver (escolhendo a leitura + justificativa).
--   • Leitura mais nova > 10% MENOR que a anterior (outra fonte) → DIVERGENTE.
--   • Cada leitura guarda origem, data e responsável (pessoa) ou integração.
--   • Leituras de API: só pelo servidor de integração (chave de serviço),
--     integração ATIVA da mesma rede, vídeo conferido, sem repetir leitura.
--  Nenhum valor em dinheiro é calculado aqui.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cadastro das integrações oficiais (nenhuma ativa ainda)
-- ---------------------------------------------------------------------
create table public.metric_integrations (
  id          uuid primary key default gen_random_uuid(),
  network     public.social_network not null,
  name        text not null check (char_length(btrim(name)) between 3 and 80),
  status      text not null default 'inativa' check (status in ('inativa', 'ativa', 'suspensa')),
  notes       text check (notes is null or char_length(notes) <= 500),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index metric_integrations_created_by_idx on public.metric_integrations (created_by);
create trigger metric_integrations_updated_at before update on public.metric_integrations
  for each row execute function public.set_updated_at();
create trigger audit_metric_integrations after insert or update or delete on public.metric_integrations
  for each row execute function public.audit_changes();
alter table public.metric_integrations enable row level security;
revoke all on public.metric_integrations from anon;
revoke insert, update, delete, truncate on public.metric_integrations from authenticated;
create policy "integrações: só admin vê" on public.metric_integrations
  for select to authenticated using (private.is_admin());

-- ---------------------------------------------------------------------
-- 2. Responsável ou integração em TODA leitura
-- ---------------------------------------------------------------------
alter table public.submission_metrics
  add column integration_id uuid references public.metric_integrations (id) on delete restrict,
  add column external_reading_id text
    check (external_reading_id is null or char_length(external_reading_id) between 1 and 200),
  add constraint submission_metrics_responsavel check (
       (source in ('informado_editor', 'ajuste_admin') and recorded_by is not null and integration_id is null)
    or (source like '%\_api' and integration_id is not null and external_reading_id is not null)
  );
create unique index submission_metrics_api_unica
  on public.submission_metrics (integration_id, external_reading_id) where integration_id is not null;
create index submission_metrics_integration_idx on public.submission_metrics (integration_id);

-- Regras de cada leitura: as de antes + integração ATIVA e da mesma rede.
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

-- O resumo só avança com leituras MAIS NOVAS (leitura de API com data antiga não volta o número).
create or replace function public.atualizar_resumo_metricas()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source = 'informado_editor' then
    update public.submissions
    set views_reported = new.views_total,
        views_reported_at = new.collected_at,
        metrics_updated_at = greatest(metrics_updated_at, new.collected_at),
        metrics_source = new.source
    where id = new.submission_id and (views_reported_at is null or new.collected_at >= views_reported_at);
  else
    update public.submissions
    set views_verified = new.views_valid,
        views_verified_at = new.collected_at,
        metrics_updated_at = greatest(metrics_updated_at, new.collected_at),
        metrics_source = new.source
    where id = new.submission_id and (views_verified_at is null or new.collected_at >= views_verified_at);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Entrada das leituras de API — SÓ o servidor de integração
--    (chave de serviço). Ninguém logado no app consegue chamar.
-- ---------------------------------------------------------------------
create function public.registrar_leitura_api(
  p_integracao          uuid,
  p_publicacao          uuid,
  p_views_total         bigint,
  p_views_validas       bigint,
  p_id_leitura_externa  text,
  p_id_video_externo    text,
  p_resposta            jsonb,
  p_coletado_em         timestamptz
)
returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_int public.metric_integrations%rowtype;
  v_pub public.submissions%rowtype;
  v_id  bigint;
begin
  select * into v_int from public.metric_integrations where id = p_integracao;
  if not found or v_int.status <> 'ativa' then
    raise exception 'Integração inexistente ou inativa.' using errcode = '22023';
  end if;
  select * into v_pub from public.submissions where id = p_publicacao;
  if not found then
    raise exception 'Publicação não encontrada.' using errcode = '22023';
  end if;
  if v_pub.network <> v_int.network then
    raise exception 'A integração é de outra rede social.' using errcode = '22023';
  end if;
  if v_pub.status <> 'aprovada' then
    raise exception 'Só publicações aprovadas recebem leituras da API.' using errcode = '22023';
  end if;
  -- A API precisa ter lido o MESMO vídeo da publicação.
  if v_pub.post_key !~ '^(tt|ig|yt):' or p_id_video_externo is distinct from split_part(v_pub.post_key, ':', 2) then
    raise exception 'O vídeo lido pela API não é o vídeo desta publicação.' using errcode = '22023';
  end if;
  if p_views_total is null or p_views_validas is null or p_views_total < 0 or p_views_validas < 0
     or p_views_validas > p_views_total or p_views_total > 100000000000 then
    raise exception 'Números de visualizações inválidos.' using errcode = '22023';
  end if;
  if p_resposta is null or p_id_leitura_externa is null then
    raise exception 'A leitura precisa da resposta original e do identificador da API.' using errcode = '22023';
  end if;
  if p_coletado_em is null or p_coletado_em > now() + interval '5 minutes' or p_coletado_em < now() - interval '30 days' then
    raise exception 'Data da leitura inválida.' using errcode = '22023';
  end if;

  insert into public.submission_metrics (
    submission_id, views_total, views_valid, source, raw, collected_at, integration_id, external_reading_id
  ) values (
    p_publicacao, p_views_total, p_views_validas, v_int.network::text || '_api', p_resposta, p_coletado_em,
    p_integracao, p_id_leitura_externa
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.registrar_leitura_api(uuid, uuid, bigint, bigint, text, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.registrar_leitura_api(uuid, uuid, bigint, bigint, text, text, jsonb, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------
-- 4. Decisões do admin sobre divergências (histórico PERMANENTE)
-- ---------------------------------------------------------------------
create table public.metric_resolutions (
  id                bigint generated always as identity primary key,
  submission_id     uuid not null references public.submissions (id) on delete restrict,
  chosen_metric_id  bigint not null references public.submission_metrics (id) on delete restrict,
  last_metric_id    bigint not null, -- última leitura verificada que existia na hora da decisão
  justification     text not null check (char_length(btrim(justification)) between 10 and 500),
  resolved_by       uuid not null,
  resolved_at       timestamptz not null default now()
);
create index metric_resolutions_submission_idx on public.metric_resolutions (submission_id, id);
create index metric_resolutions_chosen_idx on public.metric_resolutions (chosen_metric_id);
create trigger metric_resolutions_immutable before update or delete on public.metric_resolutions
  for each row execute function public.prevent_mutation();
create trigger metric_resolutions_no_truncate before truncate on public.metric_resolutions
  for each statement execute function public.prevent_mutation();
alter table public.metric_resolutions enable row level security;
revoke all on public.metric_resolutions from anon;
revoke insert, update, delete, truncate on public.metric_resolutions from authenticated;
create policy "resoluções: o dono da publicação ou admin" on public.metric_resolutions
  for select to authenticated
  using (
    private.is_admin()
    or exists (select 1 from public.submissions s where s.id = submission_id and s.user_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------
-- 5. Base de views para pagamento — a regra mora AQUI, em um lugar só
-- ---------------------------------------------------------------------
create function private.base_pagavel(p_publicacao uuid)
returns table (
  situacao        text,     -- sem_dados · ok · divergente · resolvida
  base_views      bigint,   -- views que podem valer para pagamento (null se divergente/sem dados)
  base_origem     text,     -- manual · api
  base_leitura    bigint,   -- id da leitura usada
  manual_leitura  bigint,
  manual_views    bigint,
  manual_em       timestamptz,
  api_leitura     bigint,
  api_views       bigint,
  api_em          timestamptz,
  diferenca       numeric   -- diferença relativa entre manual e API (0 a 1)
)
language plpgsql stable security definer set search_path = '' as $$
declare
  c_tolerancia  constant numeric := 0.10;       -- 10%
  c_janela      constant interval := interval '48 hours';
  v_r_escolhida bigint;
  v_r_ultima    bigint;
  v_r_views     bigint;
  v_r_fonte     text;
  v_ultima      bigint;
begin
  select m.id, m.views_valid, m.collected_at into manual_leitura, manual_views, manual_em
  from public.submission_metrics m
  where m.submission_id = p_publicacao and m.source = 'ajuste_admin'
  order by m.collected_at desc, m.id desc limit 1;

  select m.id, m.views_valid, m.collected_at into api_leitura, api_views, api_em
  from public.submission_metrics m
  where m.submission_id = p_publicacao and m.source like '%\_api'
  order by m.collected_at desc, m.id desc limit 1;

  if manual_leitura is null and api_leitura is null then
    situacao := 'sem_dados';
    return next;
    return;
  end if;

  if manual_leitura is not null and api_leitura is not null then
    diferenca := round(abs(api_views - manual_views)::numeric / greatest(api_views, manual_views, 1), 4);
  end if;

  -- Decisão do admin vale enquanto não chegar leitura verificada nova depois dela.
  select r.chosen_metric_id, r.last_metric_id, m.views_valid, m.source
    into v_r_escolhida, v_r_ultima, v_r_views, v_r_fonte
  from public.metric_resolutions r
  join public.submission_metrics m on m.id = r.chosen_metric_id
  where r.submission_id = p_publicacao
  order by r.id desc limit 1;
  select max(m.id) into v_ultima
  from public.submission_metrics m
  where m.submission_id = p_publicacao and m.source <> 'informado_editor';
  if v_r_escolhida is not null and v_r_ultima >= v_ultima then
    situacao := 'resolvida';
    base_views := v_r_views;
    base_origem := case when v_r_fonte = 'ajuste_admin' then 'manual' else 'api' end;
    base_leitura := v_r_escolhida;
    return next;
    return;
  end if;

  if api_leitura is null then
    situacao := 'ok'; base_views := manual_views; base_origem := 'manual'; base_leitura := manual_leitura;
    return next;
    return;
  end if;
  if manual_leitura is null then
    situacao := 'ok'; base_views := api_views; base_origem := 'api'; base_leitura := api_leitura;
    return next;
    return;
  end if;

  -- As duas fontes existem: compara, nunca soma.
  if abs(extract(epoch from (api_em - manual_em))) <= extract(epoch from c_janela) then
    if diferenca > c_tolerancia then
      situacao := 'divergente';
      return next;
      return;
    end if;
  elsif (api_em > manual_em and api_views < manual_views * (1 - c_tolerancia))
     or (manual_em > api_em and manual_views < api_views * (1 - c_tolerancia)) then
    situacao := 'divergente'; -- a leitura mais nova caiu demais em relação à outra fonte
    return next;
    return;
  end if;

  situacao := 'ok';
  if api_em >= manual_em then
    base_views := api_views; base_origem := 'api'; base_leitura := api_leitura;
  else
    base_views := manual_views; base_origem := 'manual'; base_leitura := manual_leitura;
  end if;
  return next;
end;
$$;
revoke execute on function private.base_pagavel(uuid) from public, anon, authenticated;

/** Base das publicações pedidas — o editor só recebe as dele; o admin, todas. */
create function public.base_pagavel_publicacoes(p_ids uuid[])
returns table (
  publicacao_id uuid, situacao text, base_views bigint, base_origem text, base_leitura bigint,
  manual_leitura bigint, manual_views bigint, manual_em timestamptz,
  api_leitura bigint, api_views bigint, api_em timestamptz, diferenca numeric
)
language sql stable security definer set search_path = '' as $$
  select s.id, b.situacao, b.base_views, b.base_origem, b.base_leitura,
         b.manual_leitura, b.manual_views, b.manual_em, b.api_leitura, b.api_views, b.api_em, b.diferenca
  from public.submissions s
  cross join lateral private.base_pagavel(s.id) b
  where s.id = any (p_ids)
    and cardinality(p_ids) <= 500
    and (s.user_id = (select auth.uid()) or private.is_admin());
$$;
revoke execute on function public.base_pagavel_publicacoes(uuid[]) from public, anon;
grant execute on function public.base_pagavel_publicacoes(uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Admin resolve uma divergência escolhendo QUAL leitura vale
-- ---------------------------------------------------------------------
create function public.admin_resolver_divergencia(p_publicacao uuid, p_leitura bigint, p_justificativa text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_dono  uuid;
  v_base  record;
  v_nota  text := nullif(btrim(coalesce(p_justificativa, '')), '');
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem resolver divergências.' using errcode = '42501';
  end if;
  select s.user_id into v_dono from public.submissions s where s.id = p_publicacao for update;
  if not found then
    raise exception 'Publicação não encontrada.' using errcode = '22023';
  end if;
  if v_dono = (select auth.uid()) then
    raise exception 'Você não pode resolver a própria publicação.' using errcode = '42501';
  end if;
  select * into v_base from private.base_pagavel(p_publicacao);
  if v_base.situacao <> 'divergente' then
    raise exception 'Não há divergência aberta nesta publicação.' using errcode = '22023';
  end if;
  if p_leitura is null or p_leitura not in (v_base.manual_leitura, v_base.api_leitura) then
    raise exception 'Escolha a última conferência manual ou a última leitura da API desta publicação.' using errcode = '22023';
  end if;
  if v_nota is null or char_length(v_nota) < 10 then
    raise exception 'Explique por que esta leitura vale (pelo menos 10 caracteres).' using errcode = '22023';
  end if;

  insert into public.metric_resolutions (submission_id, chosen_metric_id, last_metric_id, justification, resolved_by)
  values (
    p_publicacao, p_leitura,
    (select max(m.id) from public.submission_metrics m where m.submission_id = p_publicacao and m.source <> 'informado_editor'),
    left(v_nota, 500), (select auth.uid())
  );
end;
$$;
revoke execute on function public.admin_resolver_divergencia(uuid, bigint, text) from public, anon;
grant execute on function public.admin_resolver_divergencia(uuid, bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Lista e resumo do admin passam a mostrar a base e as divergências
-- ---------------------------------------------------------------------
drop function public.admin_listar_visualizacoes(uuid, uuid, public.social_network, text, int, int);
create function public.admin_listar_visualizacoes(
  p_campanha      uuid default null,
  p_editor        uuid default null,
  p_rede          public.social_network default null,
  p_filtro        text default 'para_conferir',
  p_limite        int default 50,
  p_deslocamento  int default 0
)
returns table (
  id                 uuid,
  titulo             text,
  link               text,
  rede               public.social_network,
  campanha_id        uuid,
  campanha           text,
  editor_id          uuid,
  editor             text,
  email              text,
  aprovada_em        timestamptz,
  views_informadas   bigint,
  informadas_em      timestamptz,
  views_verificadas  bigint,
  verificadas_em     timestamptz,
  para_conferir      boolean,
  base_situacao      text,
  base_views         bigint,
  base_origem        text,
  diferenca          numeric,
  total              bigint
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver as visualizações.' using errcode = '42501';
  end if;
  if p_filtro not in ('para_conferir', 'sem_verificacao', 'divergentes', 'todas') then
    raise exception 'Filtro inválido.' using errcode = '22023';
  end if;
  return query
    select
      s.id, s.title, s.post_url, s.network, s.campaign_id, c.name, s.user_id, p.full_name, u.email::text,
      s.reviewed_at, s.views_reported, s.views_reported_at, s.views_verified, s.views_verified_at,
      (b.situacao = 'divergente' or private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at)),
      b.situacao, b.base_views, b.base_origem, b.diferenca,
      count(*) over ()
    from public.submissions s
    join public.campaigns c on c.id = s.campaign_id
    join public.profiles p on p.id = s.user_id
    left join auth.users u on u.id = s.user_id
    cross join lateral private.base_pagavel(s.id) b
    where s.status = 'aprovada'
      and (p_campanha is null or s.campaign_id = p_campanha)
      and (p_editor is null or s.user_id = p_editor)
      and (p_rede is null or s.network = p_rede)
      and (
        p_filtro = 'todas'
        or (p_filtro = 'sem_verificacao' and s.views_verified is null)
        or (p_filtro = 'divergentes' and b.situacao = 'divergente')
        or (p_filtro = 'para_conferir' and (b.situacao = 'divergente'
            or private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at)))
      )
    order by
      (b.situacao = 'divergente') desc,
      private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at) desc,
      s.views_verified_at asc nulls first,
      s.reviewed_at desc
    limit least(greatest(coalesce(p_limite, 50), 1), 200)
    offset greatest(coalesce(p_deslocamento, 0), 0);
end;
$$;
revoke execute on function public.admin_listar_visualizacoes(uuid, uuid, public.social_network, text, int, int) from public, anon;
grant execute on function public.admin_listar_visualizacoes(uuid, uuid, public.social_network, text, int, int) to authenticated;

drop function public.admin_resumo_visualizacoes();
create function public.admin_resumo_visualizacoes()
returns table (
  aprovadas bigint, sem_verificacao bigint, para_conferir bigint, views_verificadas bigint,
  divergentes bigint, base_pagavel bigint
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver as visualizações.' using errcode = '42501';
  end if;
  return query
    select
      count(*),
      count(*) filter (where s.views_verified is null),
      count(*) filter (where b.situacao = 'divergente'
                          or private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at)),
      coalesce(sum(s.views_verified), 0)::bigint,
      count(*) filter (where b.situacao = 'divergente'),
      coalesce(sum(b.base_views) filter (where b.situacao in ('ok', 'resolvida')), 0)::bigint
    from public.submissions s
    cross join lateral private.base_pagavel(s.id) b
    where s.status = 'aprovada';
end;
$$;
revoke execute on function public.admin_resumo_visualizacoes() from public, anon;
grant execute on function public.admin_resumo_visualizacoes() to authenticated;
