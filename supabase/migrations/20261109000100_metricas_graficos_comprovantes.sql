-- =====================================================================
--  LABIA CLIPS · Migração 8 — Finalização das métricas (Passo 04)
--
--  • Comprovante (print) das views INFORMADAS: bucket PRIVADO, ligado à
--    leitura e à publicação. É só evidência: NÃO vira view verificada.
--  • Origem de cada leitura explícita: editor · manual (equipe) · api.
--    Leituras de API (futuras) só da mesma rede e com a resposta original.
--  • Regras de situação também na própria tabela de leituras.
--  • Série diária para os gráficos do admin (só leituras VERIFICADAS reais).
--  Regras existentes preservadas; nada é apagado; nenhum ganho é calculado.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Comprovante ligado à leitura + origem explícita de cada leitura
-- ---------------------------------------------------------------------
alter table public.submission_metrics
  add column proof_path text,
  add column source_kind text generated always as (
    case source when 'informado_editor' then 'editor' when 'ajuste_admin' then 'manual' else 'api' end
  ) stored,
  add constraint submission_metrics_proof_only_reported
    check (proof_path is null or source = 'informado_editor'),
  add constraint submission_metrics_proof_in_folder
    check (proof_path is null or split_part(proof_path, '/', 2) = submission_id::text);
create unique index submission_metrics_proof_unique on public.submission_metrics (proof_path) where proof_path is not null;
create index submission_metrics_verified_idx on public.submission_metrics (submission_id, collected_at)
  where source <> 'informado_editor';

-- ---------------------------------------------------------------------
-- 1. Bucket PRIVADO de comprovantes: <id-do-editor>/<id-da-publicação>/<arquivo>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('view-proofs', 'view-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

/** O usuário logado pode enviar este arquivo? (pasta dele + publicação dele que ainda recebe leituras) */
create function private.pode_enviar_comprovante(p_nome text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_nome))[1] = (select auth.uid())::text
     and exists (
       select 1 from public.submissions s
       where s.id::text = (storage.foldername(p_nome))[2]
         and s.user_id = (select auth.uid())
         and s.status in ('aguardando', 'em_analise', 'aprovada')
     );
$$;
revoke execute on function private.pode_enviar_comprovante(text) from public, anon;
grant execute on function private.pode_enviar_comprovante(text) to authenticated;

/** O arquivo já está ligado a uma leitura? (aí vira evidência permanente) */
create function private.comprovante_em_uso(p_nome text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.submission_metrics m where m.proof_path = p_nome);
$$;
revoke execute on function private.comprovante_em_uso(text) from public, anon;
grant execute on function private.comprovante_em_uso(text) to authenticated;

create policy "comprovantes: o dono vê os seus (ou admin)" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'view-proofs'
    and ((storage.foldername(objects.name))[1] = (select auth.uid())::text or private.is_admin())
  );
create policy "comprovantes: o dono envia para a própria publicação" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'view-proofs' and private.pode_enviar_comprovante(objects.name));
-- Só dá para apagar um arquivo que ainda NÃO foi ligado a uma leitura (envio que falhou).
create policy "comprovantes: o dono apaga só o que ainda não foi usado" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'view-proofs'
    and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and not private.comprovante_em_uso(objects.name)
  );
-- Sem política de UPDATE: um comprovante nunca é substituído.

-- ---------------------------------------------------------------------
-- 2. Regras de cada leitura
-- ---------------------------------------------------------------------
/** Regras de cada leitura, valendo também para gravações futuras (APIs). */
create function public.conferir_leitura_metrica()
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
  end if;
  return new;
end;
$$;
revoke execute on function public.conferir_leitura_metrica() from public, anon, authenticated;
create trigger submission_metrics_regras before insert on public.submission_metrics
  for each row execute function public.conferir_leitura_metrica();

-- ---------------------------------------------------------------------
-- 3. Informar visualizações agora aceita um comprovante (opcional).
--    Mesmas regras de antes + o arquivo precisa ser do próprio editor,
--    da própria publicação, imagem JPG/PNG/WEBP de até 5 MB.
-- ---------------------------------------------------------------------
drop function public.informar_visualizacoes(uuid, bigint, text);
create function public.informar_visualizacoes(
  p_publicacao_id uuid, p_views bigint, p_observacao text default null, p_comprovante text default null
)
returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pub   public.submissions%rowtype;
  v_nota  text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_prova text := nullif(btrim(coalesce(p_comprovante, '')), '');
  v_meta  jsonb;
  v_em    timestamptz;
begin
  select * into v_pub from public.submissions where id = p_publicacao_id for update;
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
  if v_prova is not null then
    if split_part(v_prova, '/', 1) <> (select auth.uid())::text or split_part(v_prova, '/', 2) <> p_publicacao_id::text then
      raise exception 'Comprovante inválido para esta publicação.' using errcode = '22023';
    end if;
    select o.metadata into v_meta from storage.objects o where o.bucket_id = 'view-proofs' and o.name = v_prova;
    if not found then
      raise exception 'O comprovante não foi encontrado. Envie a imagem de novo.' using errcode = '22023';
    end if;
    if coalesce(v_meta ->> 'mimetype', '') not in ('image/jpeg', 'image/png', 'image/webp')
       or coalesce((v_meta ->> 'size')::bigint, 0) not between 1 and 5242880 then
      raise exception 'O comprovante precisa ser uma imagem JPG, PNG ou WEBP de até 5 MB.' using errcode = '22023';
    end if;
  end if;
  if exists (
    select 1 from public.submission_metrics m
    where m.submission_id = p_publicacao_id and m.source = 'informado_editor'
      and m.collected_at > now() - interval '6 hours'
  ) then
    raise exception 'Você já informou as visualizações desta publicação há pouco. Tente de novo em algumas horas.'
      using errcode = '22023';
  end if;

  insert into public.submission_metrics (submission_id, views_total, views_valid, source, recorded_by, note, proof_path)
  values (p_publicacao_id, p_views, 0, 'informado_editor', (select auth.uid()), v_nota, v_prova)
  returning collected_at into v_em;
  return v_em;
end;
$$;
revoke execute on function public.informar_visualizacoes(uuid, bigint, text, text) from public, anon;
grant execute on function public.informar_visualizacoes(uuid, bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Série diária para os gráficos do admin (só admin)
--    Para cada dia (horário de Brasília) e campanha: soma da ÚLTIMA leitura
--    VERIFICADA de cada publicação aprovada até o fim daquele dia.
--    Informadas nunca entram. Sem leitura verificada → não aparece (zero).
-- ---------------------------------------------------------------------
create function public.admin_serie_visualizacoes(
  p_inicio    date,
  p_fim       date,
  p_campanha  uuid default null,
  p_editor    uuid default null,
  p_rede      public.social_network default null
)
returns table (dia date, campanha_id uuid, campanha text, views_verificadas bigint, publicacoes bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then
    raise exception 'Apenas administradores podem ver os gráficos gerais.' using errcode = '42501';
  end if;
  if p_inicio is null or p_fim is null or p_fim < p_inicio or p_fim - p_inicio > 366 then
    raise exception 'Período inválido (o fim precisa ser depois do início, no máximo 1 ano).' using errcode = '22023';
  end if;
  return query
    with dias as (
      select generate_series(p_inicio, p_fim, interval '1 day')::date as d
    ),
    pubs as (
      select s.id, s.campaign_id, c.name
      from public.submissions s
      join public.campaigns c on c.id = s.campaign_id
      where s.status = 'aprovada'
        and (p_campanha is null or s.campaign_id = p_campanha)
        and (p_editor is null or s.user_id = p_editor)
        and (p_rede is null or s.network = p_rede)
    )
    select dias.d, pubs.campaign_id, pubs.name, sum(ult.views_valid)::bigint, count(*)::bigint
    from dias
    cross join pubs
    join lateral (
      select m.views_valid
      from public.submission_metrics m
      where m.submission_id = pubs.id
        and m.source <> 'informado_editor'
        and m.collected_at < ((dias.d + 1)::timestamp at time zone 'America/Sao_Paulo')
      order by m.collected_at desc
      limit 1
    ) ult on true
    group by dias.d, pubs.campaign_id, pubs.name
    order by dias.d, pubs.name;
end;
$$;
revoke execute on function public.admin_serie_visualizacoes(date, date, uuid, uuid, public.social_network) from public, anon;
grant execute on function public.admin_serie_visualizacoes(date, date, uuid, uuid, public.social_network) to authenticated;
