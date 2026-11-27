-- =====================================================================
--  LABIA CLIPS · Migração 7 — Visualizações (Etapa 05)
--
--  Enquanto as APIs oficiais não estão ligadas:
--   • INFORMADAS: o editor diz quantas views o vídeo tem. Ficam no
--     histórico, mas NUNCA contam como válidas (não geram ganho).
--   • VERIFICADAS: o admin confere no post e registra, explicando como
--     conferiu. Só em publicações APROVADAS.
--   • Cada leitura é PERMANENTE (submission_metrics não muda nem apaga).
--  Nenhuma API é chamada, nenhum número é inventado e nenhum ganho é
--  calculado aqui.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Data separada para a última informada e a última verificada
-- ---------------------------------------------------------------------
alter table public.submissions
  add column views_reported_at timestamptz,
  add column views_verified_at timestamptz;

create or replace function public.atualizar_resumo_metricas()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source = 'informado_editor' then
    update public.submissions
    set views_reported = new.views_total,
        views_reported_at = new.collected_at,
        metrics_updated_at = new.collected_at,
        metrics_source = new.source
    where id = new.submission_id;
  else
    update public.submissions
    set views_verified = new.views_valid,
        views_verified_at = new.collected_at,
        metrics_updated_at = new.collected_at,
        metrics_source = new.source
    where id = new.submission_id;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Precisa conferir? Nunca verificada, verificação com mais de 7 dias
--    ou o editor informou números novos depois da última conferência.
-- ---------------------------------------------------------------------
create function private.precisa_conferir(
  p_verificadas bigint, p_verificadas_em timestamptz, p_informadas_em timestamptz
)
returns boolean language sql stable set search_path = '' as $$
  select p_verificadas is null
      or p_verificadas_em < now() - interval '7 days'
      or (p_informadas_em is not null and p_informadas_em > p_verificadas_em);
$$;
revoke execute on function private.precisa_conferir(bigint, timestamptz, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Editor informa as visualizações da PRÓPRIA publicação
--    (no máximo uma vez a cada 6 horas por publicação)
-- ---------------------------------------------------------------------
create function public.informar_visualizacoes(p_publicacao_id uuid, p_views bigint, p_observacao text default null)
returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pub  public.submissions%rowtype;
  v_nota text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_em   timestamptz;
begin
  select * into v_pub from public.submissions where id = p_publicacao_id for update;
  -- Não diz se a publicação existe: só o dono pode informar.
  if not found or v_pub.user_id is distinct from (select auth.uid()) then
    raise exception 'Você só pode informar visualizações das suas próprias publicações.' using errcode = '42501';
  end if;
  if v_pub.status not in ('aguardando', 'em_analise', 'aprovada') then
    raise exception 'Esta publicação foi reprovada ou removida e não recebe mais visualizações.' using errcode = '22023';
  end if;
  if p_views is null or p_views < 0 or p_views > 100000000000 then
    raise exception 'Informe um número de visualizações válido.' using errcode = '22023';
  end if;
  if v_nota is not null and char_length(v_nota) > 500 then
    raise exception 'Use no máximo 500 caracteres na observação.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.submission_metrics m
    where m.submission_id = p_publicacao_id and m.source = 'informado_editor'
      and m.collected_at > now() - interval '6 hours'
  ) then
    raise exception 'Você já informou as visualizações desta publicação há pouco. Tente de novo em algumas horas.'
      using errcode = '22023';
  end if;

  insert into public.submission_metrics (submission_id, views_total, views_valid, source, recorded_by, note)
  values (p_publicacao_id, p_views, 0, 'informado_editor', (select auth.uid()), v_nota)
  returning collected_at into v_em;
  return v_em;
end;
$$;
revoke execute on function public.informar_visualizacoes(uuid, bigint, text) from public, anon;
grant execute on function public.informar_visualizacoes(uuid, bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Admin registra as visualizações CONFERIDAS (só publicação aprovada)
-- ---------------------------------------------------------------------
create function public.admin_registrar_visualizacoes(
  p_publicacao_id uuid, p_views_total bigint, p_views_validas bigint, p_observacao text
)
returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pub  public.submissions%rowtype;
  v_nota text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_em   timestamptz;
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem registrar visualizações verificadas.' using errcode = '42501';
  end if;
  select * into v_pub from public.submissions where id = p_publicacao_id for update;
  if not found then
    raise exception 'Publicação não encontrada.' using errcode = '22023';
  end if;
  if v_pub.user_id = (select auth.uid()) then
    raise exception 'Você não pode conferir a própria publicação.' using errcode = '42501';
  end if;
  if v_pub.status <> 'aprovada' then
    raise exception 'Só publicações aprovadas recebem visualizações verificadas.' using errcode = '22023';
  end if;
  if p_views_total is null or p_views_total < 0 or p_views_total > 100000000000
     or p_views_validas is null or p_views_validas < 0 or p_views_validas > p_views_total then
    raise exception 'Confira os números: as visualizações válidas não podem passar do total.' using errcode = '22023';
  end if;
  if v_nota is null or char_length(v_nota) < 10 then
    raise exception 'Explique como você conferiu (pelo menos 10 caracteres). Isso fica no histórico.' using errcode = '22023';
  end if;
  if char_length(v_nota) > 500 then
    raise exception 'Use no máximo 500 caracteres na explicação.' using errcode = '22023';
  end if;

  insert into public.submission_metrics (submission_id, views_total, views_valid, source, recorded_by, note)
  values (p_publicacao_id, p_views_total, p_views_validas, 'ajuste_admin', (select auth.uid()), v_nota)
  returning collected_at into v_em;
  return v_em;
end;
$$;
revoke execute on function public.admin_registrar_visualizacoes(uuid, bigint, bigint, text) from public, anon;
grant execute on function public.admin_registrar_visualizacoes(uuid, bigint, bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Lista e resumo do painel de visualizações (só admin)
-- ---------------------------------------------------------------------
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
  total              bigint
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver as visualizações.' using errcode = '42501';
  end if;
  if p_filtro not in ('para_conferir', 'sem_verificacao', 'todas') then
    raise exception 'Filtro inválido.' using errcode = '22023';
  end if;
  return query
    select
      s.id, s.title, s.post_url, s.network, s.campaign_id, c.name, s.user_id, p.full_name, u.email::text,
      s.reviewed_at, s.views_reported, s.views_reported_at, s.views_verified, s.views_verified_at,
      private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at),
      count(*) over ()
    from public.submissions s
    join public.campaigns c on c.id = s.campaign_id
    join public.profiles p on p.id = s.user_id
    left join auth.users u on u.id = s.user_id
    where s.status = 'aprovada'
      and (p_campanha is null or s.campaign_id = p_campanha)
      and (p_editor is null or s.user_id = p_editor)
      and (p_rede is null or s.network = p_rede)
      and (
        p_filtro = 'todas'
        or (p_filtro = 'sem_verificacao' and s.views_verified is null)
        or (p_filtro = 'para_conferir' and private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at))
      )
    order by
      private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at) desc,
      s.views_verified_at asc nulls first,
      s.reviewed_at desc
    limit least(greatest(coalesce(p_limite, 50), 1), 200)
    offset greatest(coalesce(p_deslocamento, 0), 0);
end;
$$;
revoke execute on function public.admin_listar_visualizacoes(uuid, uuid, public.social_network, text, int, int) from public, anon;
grant execute on function public.admin_listar_visualizacoes(uuid, uuid, public.social_network, text, int, int) to authenticated;

create function public.admin_resumo_visualizacoes()
returns table (aprovadas bigint, sem_verificacao bigint, para_conferir bigint, views_verificadas bigint)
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
      count(*) filter (where private.precisa_conferir(s.views_verified, s.views_verified_at, s.views_reported_at)),
      coalesce(sum(s.views_verified), 0)::bigint
    from public.submissions s
    where s.status = 'aprovada';
end;
$$;
revoke execute on function public.admin_resumo_visualizacoes() from public, anon;
grant execute on function public.admin_resumo_visualizacoes() to authenticated;
