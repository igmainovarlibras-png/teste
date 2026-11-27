/**
 * Testes de segurança do banco.
 * Roda a migração num PostgreSQL de verdade (PGlite, embutido — não precisa
 * instalar nada) e tenta "quebrar" as regras como editor, admin e anônimo.
 *
 *   npm run test:db
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { calcularGanhoCentavos } from "../../src/lib/finance/earnings.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "migrations");

// Imita o que o Supabase já traz pronto: papéis, schema auth e auth.uid().
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create schema extensions;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid,
    metadata jsonb
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant select on storage.buckets to authenticated;
  grant usage on schema auth, public, extensions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const ADMIN = "aaaaaaaa-0000-4000-8000-000000000001";
const E1 = "eeeeeeee-0000-4000-8000-000000000001"; // editor com assinatura
const E2 = "eeeeeeee-0000-4000-8000-000000000002"; // editor sem assinatura (gratuito)
const E3 = "eeeeeeee-0000-4000-8000-000000000003"; // editor com assinatura VENCIDA
let db;
let campanhaId;
let campanhaDoisId;
let submissionId;
let novaId; // campanha criada pelo admin nos testes de gestão

/** Executa como um usuário logado (RLS valendo). */
async function as(userId, fn, role = "authenticated") {
  await db.exec(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? ""]);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

before(async () => {
  db = await PGlite.create({ extensions: { btree_gist } });
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }

  // Usuários (o gatilho cria perfil + carteira). E2 tenta se cadastrar já como "admin".
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'admin@teste.local', '{"full_name":"Admin Teste"}'),
       ($2, 'e1@teste.local',    '{"full_name":"Editor Um"}'),
       ($3, 'e2@teste.local',    '{"full_name":"Editor Dois","role":"admin"}'),
       ($4, 'e3@teste.local',    '{"full_name":"Editor Vencido"}')`,
    [ADMIN, E1, E2, E3],
  );
  await db.query(`update public.profiles set role = 'admin' where id = $1`, [ADMIN]);

  const plano = await one(`select id from public.plans where slug = 'mensal'`);
  await db.query(
    `insert into public.subscriptions (user_id, plan_id, status, price_cents, duration_days, starts_at, ends_at)
     values ($1, $2, 'ativa', 20000, 30, now() - interval '1 day', now() + interval '29 days')`,
    [E1, plano.id],
  );

  campanhaId = (
    await one(
      `insert into public.campaigns (name, networks, rate_cents, views_per_unit, min_views,
         budget_total_cents, per_editor_limit_cents, starts_at, ends_at, status)
       values ('Campanha Teste', '{tiktok,instagram}', 1000, 10000, 5000, 10000, 5000,
               now() - interval '1 day', now() + interval '30 days', 'ativa')
       returning id`,
    )
  ).id;

  campanhaDoisId = (
    await one(
      `insert into public.campaigns (name, networks, rate_cents, views_per_unit, budget_total_cents, starts_at, ends_at, status)
       values ('Campanha Dois', '{tiktok}', 800, 10000, 50000, now() - interval '1 day', now() + interval '30 days', 'ativa')
       returning id`,
    )
  ).id;
  await db.query(
    `insert into public.campaigns (name, networks, rate_cents, views_per_unit, budget_total_cents, starts_at, ends_at, status)
     values ('Rascunho Secreto', '{tiktok}', 800, 10000, 50000, now(), now() + interval '30 days', 'rascunho')`,
  );

  // Material exclusivo: registro do vídeo + arquivo no bucket privado.
  await db.query(
    `insert into public.campaign_videos (campaign_id, title, storage_path) values ($1, 'Vídeo original', $2)`,
    [campanhaId, `${campanhaId}/original.mp4`],
  );
  await db.query(
    `insert into storage.objects (bucket_id, name) values ('campaign-materials', $1)`,
    [`${campanhaId}/original.mp4`],
  );

  // E3: assinatura que JÁ VENCEU (status ainda 'ativa', mas a data passou),
  // com histórico feito enquanto era assinante.
  await db.query(
    `insert into public.subscriptions (user_id, plan_id, status, price_cents, duration_days, starts_at, ends_at)
     values ($1, $2, 'ativa', 20000, 30, now() - interval '40 days', now() - interval '10 days')`,
    [E3, plano.id],
  );
  await db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2)`, [campanhaId, E3]);
  const subE3 = await one(
    `insert into public.submissions (campaign_id, user_id, network, post_url, status, title)
     values ($1, $2, 'tiktok', 'https://tiktok.com/@e3/historico', 'aprovada', 'Histórico E3') returning id`,
    [campanhaId, E3],
  );
  const ganhoE3 = await one(
    `insert into public.earnings (submission_id, campaign_id, user_id, views_from, views_to, amount_cents, status, idempotency_key)
     values ($1, $2, $3, 0, 10000, 1000, 'pago', 'hist-e3') returning id`,
    [subE3.id, campanhaId, E3],
  );
  await db.query(
    `insert into public.transactions (user_id, type, amount_cents, balance_after_cents, earning_id, idempotency_key)
     values ($1, 'credito_ganho', 1000, 1000, $2, 'hist-e3-tx')`,
    [E3, ganhoE3.id],
  );
});

/* -------------------------------------------------------------------- */
test("cadastro sempre cria EDITOR com carteira zerada (ignora papel enviado)", async () => {
  const p = await one(`select role, full_name from public.profiles where id = $1`, [E2]);
  assert.equal(p.role, "editor");
  assert.equal(p.full_name, "Editor Dois");
  const w = await one(`select available_cents, pending_cents from public.wallets where user_id = $1`, [E2]);
  assert.deepEqual(w, { available_cents: 0, pending_cents: 0 });
});

test("editor NÃO consegue se promover a admin", async () => {
  await as(E1, () =>
    assert.rejects(db.query(`update public.profiles set role = 'admin' where id = $1`, [E1]), /permission denied/),
  );
  await as(E1, () =>
    assert.rejects(db.query(`select public.set_user_role($1, 'admin')`, [E1]), /Apenas administradores/),
  );
});

test("editor edita o próprio nome, mas não o de outro editor", async () => {
  await as(E1, async () => {
    const own = await db.query(`update public.profiles set full_name = 'Editor Um Novo' where id = $1`, [E1]);
    assert.equal(own.affectedRows, 1);
    const other = await db.query(`update public.profiles set full_name = 'Hackeado' where id = $1`, [E2]);
    assert.equal(other.affectedRows, 0);
  });
});

test("editor NÃO altera saldo, extrato, ganhos nem saques", async () => {
  await as(E1, async () => {
    await assert.rejects(db.query(`update public.wallets set available_cents = 999999`), /permission denied/);
    await assert.rejects(
      db.query(`insert into public.transactions (user_id, type, amount_cents, balance_after_cents, idempotency_key)
                values ($1, 'ajuste_admin', 999999, 999999, 'x')`, [E1]),
      /permission denied/,
    );
    await assert.rejects(db.query(`delete from public.earnings`), /permission denied/);
    await assert.rejects(
      db.query(`insert into public.withdrawals (user_id, amount_cents, pix_key_type, pix_key, idempotency_key)
                values ($1, 100, 'email', 'a@b.c', 'k')`, [E1]),
      /permission denied/,
    );
  });
});

test("visitante anônimo não lê nenhuma tabela", async () => {
  await as(null, () => assert.rejects(db.query(`select * from public.profiles`), /permission denied/), "anon");
  await as(null, () => assert.rejects(db.query(`select * from public.campaigns`), /permission denied/), "anon");
});

test("ACESSO · gratuito, assinante e vencido veem a vitrine (rascunho nunca)", async () => {
  for (const user of [E1, E2, E3]) {
    const r = await as(user, () => db.query(`select name from public.campaigns order by name`));
    assert.deepEqual(r.rows.map((x) => x.name), ["Campanha Dois", "Campanha Teste"], `usuário ${user}`);
  }
  const admin = await as(ADMIN, () => db.query(`select name from public.campaigns`));
  assert.equal(admin.rows.length, 3); // admin vê também o rascunho
});

/** Quantos vídeos (registros) e arquivos (Storage) exclusivos o usuário enxerga. */
const verMateriais = (user) =>
  as(user, async () => ({
    videos: (await db.query(`select id from public.campaign_videos`)).rows.length,
    arquivos: (await db.query(`select id from storage.objects where bucket_id = 'campaign-materials'`)).rows.length,
  }));

test("GRATUITO · vídeos: quem participa baixa (sem assinatura); quem não participa, não", async () => {
  assert.deepEqual(await verMateriais(E2), { videos: 0, arquivos: 0 }, "editor novo que ainda não participa");
  assert.deepEqual(await verMateriais(E1), { videos: 0, arquivos: 0 }, "editor que ainda não participa");
  // E3 tem assinatura antiga VENCIDA e participa: agora baixa normalmente.
  assert.deepEqual(await verMateriais(E3), { videos: 1, arquivos: 1 }, "editor antigo que participa");
  assert.deepEqual(await verMateriais(ADMIN), { videos: 1, arquivos: 1 }, "admin");
});

test("GRATUITO · editor novo (sem assinatura) e antigo (assinatura vencida) participam e enviam publicação", async () => {
  // E2 nunca assinou nada: entra na campanha normalmente.
  await as(E2, () =>
    db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2)`, [campanhaDoisId, E2]),
  );
  // E3 (assinatura vencida) envia publicação nova na campanha em que já participa.
  const nova = await as(E3, () =>
    one(
      `insert into public.submissions (campaign_id, user_id, network, post_url, title)
       values ($1, $2, 'tiktok', 'https://www.tiktok.com/@e3/video/7300000000000000333', 'Novo do E3') returning status`,
      [campanhaId, E3],
    ),
  );
  assert.equal(nova.status, "aguardando");
  // As outras regras continuam: ninguém entra em nome de outro nem envia sem participar.
  await as(E2, () =>
    assert.rejects(
      db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2)`, [campanhaDoisId, E1]),
      /row-level security/,
    ),
  );
  await as(E2, () =>
    assert.rejects(
      db.query(`insert into public.submissions (campaign_id, user_id, network, post_url, title)
                values ($1, $2, 'tiktok', 'https://www.tiktok.com/@e2/video/7300000000000000334', 'Sem participar')`, [campanhaId, E2]),
      /row-level security/,
    ),
  );
});

test("ACESSO · assinatura vencida NÃO apaga histórico: o dono continua vendo tudo", async () => {
  const hist = await as(E3, async () => ({
    publicacoes: (await db.query(`select id from public.submissions`)).rows.length,
    ganhos: (await db.query(`select id from public.earnings`)).rows.length,
    extrato: (await db.query(`select id from public.transactions`)).rows.length,
    participacoes: (await db.query(`select campaign_id from public.campaign_participants`)).rows.length,
  }));
  assert.deepEqual(hist, { publicacoes: 2, ganhos: 1, extrato: 1, participacoes: 1 });
});

test("GRATUITO · todo logado tem acesso; o registro antigo de assinatura continua só como histórico", async () => {
  const status = (user) => as(user, () => one(`select ativa, plano from public.minha_assinatura()`));
  assert.deepEqual(await status(E1), { ativa: true, plano: "Plano Mensal" }); // assinatura antiga ainda no prazo
  assert.deepEqual(await status(E2), { ativa: true, plano: null }); // nunca assinou
  assert.deepEqual(await status(E3), { ativa: true, plano: "Plano Mensal" }); // assinatura antiga vencida
  await as(null, () => assert.rejects(db.query(`select * from public.minha_assinatura()`), /permission denied/), "anon");
});

test("ACESSO · só o admin envia materiais para o bucket privado", async () => {
  await as(E1, () =>
    assert.rejects(
      db.query(`insert into storage.objects (bucket_id, name) values ('campaign-materials', $1)`, [`${campanhaId}/intruso.mp4`]),
      /row-level security/,
    ),
  );
  await as(ADMIN, () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('campaign-materials', $1)`, [`${campanhaId}/novo.mp4`]),
  );
  const bucket = await one(`select public, file_size_limit::int as limite from storage.buckets where id = 'campaign-materials'`);
  assert.deepEqual(bucket, { public: false, limite: 52428800 }); // sem URL pública; até 50 MB
});

test("CAPAS · logado vê a capa de campanha publicada, nunca a de rascunho; editor não envia", async () => {
  const rascunho = await one(`select id from public.campaigns where name = 'Rascunho Secreto'`);
  await db.query(
    `insert into storage.objects (bucket_id, name) values ('campaign-covers', $1), ('campaign-covers', $2)`,
    [`${campanhaId}/capa.jpg`, `${rascunho.id}/capa.jpg`],
  );
  const capas = (user) =>
    as(user, async () =>
      (await db.query(`select name from storage.objects where bucket_id = 'campaign-covers'`)).rows.map((r) => r.name),
    );
  assert.deepEqual(await capas(E2), [`${campanhaId}/capa.jpg`], "gratuito");
  assert.equal((await capas(ADMIN)).length, 2, "admin vê também a do rascunho");
  await as(E1, () =>
    assert.rejects(
      db.query(`insert into storage.objects (bucket_id, name) values ('campaign-covers', $1)`, [`${campanhaId}/intrusa.jpg`]),
      /row-level security/,
    ),
  );
  const bucket = await one(`select public, file_size_limit::int as limite from storage.buckets where id = 'campaign-covers'`);
  assert.deepEqual(bucket, { public: false, limite: 5242880 });
});

/* ------------------------- Gestão de campanhas ------------------------ */
const NOVA_CAMPANHA = `insert into public.campaigns (name, networks, rate_cents, views_per_unit, budget_total_cents, starts_at, ends_at)`;

test("ADMIN · cria campanha sempre como RASCUNHO (nunca já publicada)", async () => {
  const criada = await as(ADMIN, () =>
    one(`${NOVA_CAMPANHA} values ('Nova pelo admin', '{tiktok}', 1000, 10000, 100000, now(), now() + interval '10 days')
         returning id, status, created_by`),
  );
  assert.equal(criada.status, "rascunho");
  assert.equal(criada.created_by, ADMIN);
  novaId = criada.id;

  await as(ADMIN, () =>
    assert.rejects(
      db.query(`insert into public.campaigns (name, networks, rate_cents, views_per_unit, budget_total_cents, starts_at, ends_at, status)
                values ('Já publicada', '{tiktok}', 1000, 10000, 100000, now(), now() + interval '10 days', 'ativa')`),
      /permission denied/,
    ),
  );
  // Limite individual nunca maior que o orçamento.
  await as(ADMIN, () =>
    assert.rejects(
      db.query(`insert into public.campaigns (name, networks, rate_cents, views_per_unit, budget_total_cents, per_editor_limit_cents, starts_at, ends_at)
                values ('Limite errado', '{tiktok}', 1000, 10000, 1000, 5000, now(), now() + interval '10 days')`),
      /campaigns_limit_within_budget/,
    ),
  );
});

test("ADMIN · editor não cria, não edita e não publica campanhas", async () => {
  await as(E1, () =>
    assert.rejects(
      db.query(`${NOVA_CAMPANHA} values ('Do editor', '{tiktok}', 1, 1, 1, now(), now() + interval '1 day')`),
      /row-level security/,
    ),
  );
  const rascunho = await as(E1, () => db.query(`update public.campaigns set status = 'ativa' where id = $1`, [novaId]));
  assert.equal(rascunho.affectedRows, 0);
  const publicada = await as(E1, () =>
    db.query(`update public.campaigns set rate_cents = 999999, name = 'Hackeada' where id = $1`, [campanhaId]),
  );
  assert.equal(publicada.affectedRows, 0);
});

test("ADMIN · edita, publica, pausa, retoma e encerra (encerrada não volta)", async () => {
  const mudar = (status) => db.query(`update public.campaigns set status = $2 where id = $1`, [novaId, status]);
  await as(ADMIN, async () => {
    await db.query(`update public.campaigns set description = 'Descrição nova', rate_cents = 1200 where id = $1`, [novaId]);
    await assert.rejects(mudar("pausada"), /não permitida/); // rascunho → pausada
    await mudar("ativa");
    await assert.rejects(mudar("rascunho"), /não permitida/); // publicada não volta a rascunho
    await mudar("pausada");
    await mudar("ativa");
    await mudar("encerrada");
    await assert.rejects(mudar("ativa"), /não permitida/);
    await assert.rejects(
      db.query(`update public.campaigns set budget_total_cents = 1 where id = $1`, [novaId]),
      /encerrada/,
    );
    await db.query(`update public.campaigns set rules = 'Texto ajustado depois do fim' where id = $1`, [novaId]);
  });
  const final = await one(`select status, rate_cents::int as valor, rules from public.campaigns where id = $1`, [novaId]);
  assert.deepEqual(final, { status: "encerrada", valor: 1200, rules: "Texto ajustado depois do fim" });
  const log = await one(
    `select count(*)::int as n from public.audit_log where table_name = 'campaigns' and record_id = $1 and actor_id = $2`,
    [novaId, ADMIN],
  );
  assert.ok(log.n >= 6, "toda mudança fica na auditoria");
});

test("ADMIN · não publica com prazo vencido e só exclui rascunho", async () => {
  const vencida = await as(ADMIN, () =>
    one(`${NOVA_CAMPANHA} values ('Prazo vencido', '{tiktok}', 1000, 10000, 100000, now() - interval '10 days', now() - interval '1 day')
         returning id`),
  );
  await as(ADMIN, () =>
    assert.rejects(db.query(`update public.campaigns set status = 'ativa' where id = $1`, [vencida.id]), /já passou/),
  );
  const apagouRascunho = await as(ADMIN, () => db.query(`delete from public.campaigns where id = $1`, [vencida.id]));
  assert.equal(apagouRascunho.affectedRows, 1);
  const apagouPublicada = await as(ADMIN, () => db.query(`delete from public.campaigns where id = $1`, [campanhaDoisId]));
  assert.equal(apagouPublicada.affectedRows, 0);
});

test("ADMIN · capa e vídeos sempre na pasta da própria campanha", async () => {
  await as(ADMIN, async () => {
    await assert.rejects(
      db.query(`update public.campaigns set cover_path = $2 where id = $1`, [campanhaDoisId, `${campanhaId}/capa.jpg`]),
      /campaigns_cover_in_folder/,
    );
    await db.query(`update public.campaigns set cover_path = $2 where id = $1`, [campanhaId, `${campanhaId}/capa.jpg`]);
    await assert.rejects(
      db.query(`insert into public.campaign_videos (campaign_id, title, storage_path) values ($1, 'Errado', $2)`, [
        campanhaDoisId,
        `${campanhaId}/outro.mp4`,
      ]),
      /campaign_videos_in_folder/,
    );
  });
});

test("editor entra na campanha e envia publicação (só nas redes aceitas)", async () => {
  await as(E1, async () => {
    await assert.rejects(
      db.query(`insert into public.campaign_participants (campaign_id, user_id, earned_cents) values ($1, $2, 100)`, [campanhaId, E1]),
      /permission denied/,
    );
    await db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2)`, [campanhaId, E1]);

    await assert.rejects(
      db.query(`insert into public.submissions (campaign_id, user_id, network, post_url, title, status)
                values ($1, $2, 'tiktok', 'https://tiktok.com/@x/1', 'Corte 1', 'aprovada')`, [campanhaId, E1]),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`insert into public.submissions (campaign_id, user_id, network, post_url, title)
                values ($1, $2, 'youtube', 'https://youtube.com/shorts/1', 'Corte YT')`, [campanhaId, E1]),
      /row-level security/,
    );
    const ok = await db.query(
      `insert into public.submissions (campaign_id, user_id, network, post_url, title)
       values ($1, $2, 'tiktok', 'https://tiktok.com/@x/1', 'Corte 1') returning id, status`,
      [campanhaId, E1],
    );
    assert.equal(ok.rows[0].status, "aguardando");
  });
  submissionId = (await one(`select id from public.submissions where user_id = $1`, [E1])).id;

  // Ninguém entra numa campanha em nome de outro editor.
  await as(E2, () =>
    assert.rejects(
      db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2)`, [campanhaId, E1]),
      /row-level security|duplicate key/,
    ),
  );
});

test("PARTICIPAÇÃO · duplicada é recusada; data e situação ficam registradas", async () => {
  await as(E1, () =>
    assert.rejects(
      db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2)`, [campanhaId, E1]),
      /duplicate key/,
    ),
  );
  const p = await as(E1, () =>
    one(`select status, joined_at is not null as tem_data from public.campaign_participants where campaign_id = $1 and user_id = $2`, [
      campanhaId,
      E1,
    ]),
  );
  assert.deepEqual(p, { status: "ativa", tem_data: true });
  // O editor não escolhe a própria situação.
  await as(E1, () =>
    assert.rejects(
      db.query(`insert into public.campaign_participants (campaign_id, user_id, status) values ($1, $2, 'ativa')`, [campanhaDoisId, E1]),
      /permission denied/,
    ),
  );
  const log = await one(
    `select count(*)::int as n from public.audit_log where table_name = 'campaign_participants' and action = 'INSERT' and actor_id = $1`,
    [E1],
  );
  assert.equal(log.n, 1);
});

test("ACESSO · assinante que PARTICIPA baixa os vídeos; se for removido, perde o acesso", async () => {
  assert.deepEqual(await verMateriais(E1), { videos: 1, arquivos: 2 }); // original.mp4 + novo.mp4
  await db.query(`update public.campaign_participants set status = 'removida' where campaign_id = $1 and user_id = $2`, [campanhaId, E1]);
  assert.deepEqual(await verMateriais(E1), { videos: 0, arquivos: 0 });
  await as(E1, () =>
    assert.rejects(
      db.query(`insert into public.submissions (campaign_id, user_id, network, post_url, title)
                values ($1, $2, 'tiktok', 'https://tiktok.com/@x/removido', 'Removido')`, [campanhaId, E1]),
      /row-level security/,
    ),
  );
  await db.query(`update public.campaign_participants set status = 'ativa' where campaign_id = $1 and user_id = $2`, [campanhaId, E1]);
});

test("PARTICIPAÇÃO · sem orçamento disponível, ninguém novo entra", async () => {
  await db.query(`update public.campaigns set budget_committed_cents = budget_total_cents where id = $1`, [campanhaDoisId]);
  await as(E1, () =>
    assert.rejects(
      db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2)`, [campanhaDoisId, E1]),
      /row-level security/,
    ),
  );
  await db.query(`update public.campaigns set budget_committed_cents = 0 where id = $1`, [campanhaDoisId]);
});

test("ADMIN · termos de pagamento travam depois que alguém entra (textos continuam editáveis)", async () => {
  await as(ADMIN, async () => {
    await assert.rejects(db.query(`update public.campaigns set rate_cents = 2000 where id = $1`, [campanhaId]), /travados/);
    await assert.rejects(db.query(`update public.campaigns set networks = '{tiktok}' where id = $1`, [campanhaId]), /travados/);
    await db.query(`update public.campaigns set rules = 'Regras atualizadas', ends_at = ends_at + interval '1 day' where id = $1`, [
      campanhaId,
    ]);
  });
});

test("ADMIN · vê participantes com e-mail e situação; editor não", async () => {
  const lista = await as(ADMIN, () =>
    db.query(`select nome, email, situacao, assinatura_ativa from public.admin_participantes_campanha($1) order by nome`, [campanhaId]),
  );
  assert.deepEqual(lista.rows, [
    { nome: "Editor Um Novo", email: "e1@teste.local", situacao: "ativa", assinatura_ativa: true },
    { nome: "Editor Vencido", email: "e3@teste.local", situacao: "ativa", assinatura_ativa: false },
  ]);
  await as(E1, () =>
    assert.rejects(db.query(`select * from public.admin_participantes_campanha($1)`, [campanhaId]), /Apenas administradores/),
  );
});

test("mesmo post não pode ser enviado duas vezes", async () => {
  await as(E1, () =>
    assert.rejects(
      db.query(`insert into public.submissions (campaign_id, user_id, network, post_url, title)
                values ($1, $2, 'tiktok', 'https://tiktok.com/@x/1', 'De novo')`, [campanhaId, E1]),
      /duplicate key/,
    ),
  );
});

/* ------------------------- Publicações e validação ------------------------ */
const enviar = (user, campanha, rede, url, titulo = "Corte de teste") =>
  as(user, () =>
    db.query(
      `insert into public.submissions (campaign_id, user_id, network, post_url, title)
       values ($1, $2, $3, $4, $5) returning id, status, post_key`,
      [campanha, user, rede, url, titulo],
    ),
  );
const avaliar = (user, id, status, motivo = null) =>
  as(user, () => one(`select situacao, revisada_em from public.admin_avaliar_publicacao($1, $2, $3)`, [id, status, motivo]));

test("PUBLICAÇÃO · envio fica 'aguardando', guarda a chave do vídeo e abre o histórico", async () => {
  const r = (await enviar(E1, campanhaId, "tiktok", "https://www.tiktok.com/@corte/video/7300000000000000001?lang=pt")).rows[0];
  assert.equal(r.status, "aguardando");
  assert.equal(r.post_key, "tt:7300000000000000001");
  const h = await as(E1, () =>
    db.query(`select from_status, to_status, changed_by from public.submission_status_history where submission_id = $1`, [r.id]),
  );
  assert.deepEqual(h.rows, [{ from_status: null, to_status: "aguardando", changed_by: E1 }]);
});

test("PUBLICAÇÃO · o mesmo vídeo com outro formato de link é barrado", async () => {
  await assert.rejects(
    enviar(E1, campanhaId, "tiktok", "https://tiktok.com/@corte/video/7300000000000000001"),
    /submissions_unique_post_key/,
  );
  const ig = (await enviar(E1, campanhaId, "instagram", "https://www.instagram.com/reel/AbC123xyz/?igsh=abc")).rows[0];
  assert.equal(ig.post_key, "ig:AbC123xyz");
  await assert.rejects(enviar(E1, campanhaId, "instagram", "https://instagram.com/reel/AbC123xyz"), /submissions_unique_post_key/);
});

test("PUBLICAÇÃO · chave do vídeo igual para os vários formatos de link", async () => {
  const chave = async (rede, url) => (await one(`select public.chave_da_publicacao($1, $2) as k`, [rede, url])).k;
  assert.equal(await chave("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share"), "yt:dQw4w9WgXcQ");
  assert.equal(await chave("youtube", "https://youtu.be/dQw4w9WgXcQ"), "yt:dQw4w9WgXcQ");
  assert.equal(await chave("youtube", "https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ"), "yt:dQw4w9WgXcQ");
  assert.equal(await chave("tiktok", "https://vm.tiktok.com/ZMabc123/"), "tts:ZMabc123");
  assert.equal(await chave("instagram", "https://www.instagram.com/p/Cx9_ab-1/"), "ig:Cx9_ab-1");
});

test("PUBLICAÇÃO · o link precisa ser da rede escolhida (e com https)", async () => {
  await assert.rejects(
    enviar(E1, campanhaId, "instagram", "https://www.tiktok.com/@x/video/1"),
    /submissions_url_matches_network/,
  );
  await assert.rejects(enviar(E1, campanhaId, "tiktok", "http://www.tiktok.com/@x/video/2"), /check constraint/);
});

test("PUBLICAÇÃO · quem não participa da campanha não envia; ninguém envia em nome de outro", async () => {
  await assert.rejects(enviar(E2, campanhaId, "tiktok", "https://www.tiktok.com/@e2/video/91"), /row-level security/);
  await assert.rejects(enviar(E1, campanhaDoisId, "tiktok", "https://www.tiktok.com/@e1/video/93"), /row-level security/);
  await as(E1, () =>
    assert.rejects(
      db.query(
        `insert into public.submissions (campaign_id, user_id, network, post_url, title)
         values ($1, $2, 'tiktok', 'https://www.tiktok.com/@e3/video/94', 'Em nome de outro')`,
        [campanhaId, E3],
      ),
      /row-level security/,
    ),
  );
});

test("VALIDAÇÃO · só o admin avalia; editor não aprova nem muda a situação direto", async () => {
  await assert.rejects(avaliar(E1, submissionId, "aprovada"), /Apenas administradores/);
  await as(E1, () =>
    assert.rejects(db.query(`update public.submissions set status = 'aprovada' where id = $1`, [submissionId]), /permission denied/),
  );
  // Nem o admin muda a situação por fora da função (que tem as regras).
  await as(ADMIN, () =>
    assert.rejects(db.query(`update public.submissions set status = 'aprovada' where id = $1`, [submissionId]), /permission denied/),
  );
});

test("VALIDAÇÃO · admin põe em análise e aprova; o banco registra quem e quando; nenhum ganho é criado", async () => {
  assert.equal((await avaliar(ADMIN, submissionId, "em_analise")).situacao, "em_analise");
  assert.equal((await avaliar(ADMIN, submissionId, "aprovada")).situacao, "aprovada");
  const s = await one(
    `select status, reviewed_by, reviewed_at is not null as tem_data, rejection_reason from public.submissions where id = $1`,
    [submissionId],
  );
  assert.deepEqual(s, { status: "aprovada", reviewed_by: ADMIN, tem_data: true, rejection_reason: null });
  const h = await one(
    `select string_agg(coalesce(from_status::text, '-') || '>' || to_status, ' ' order by id) as trilha,
            bool_and(changed_by is not null) as todos_com_autor
     from public.submission_status_history where submission_id = $1`,
    [submissionId],
  );
  assert.deepEqual(h, { trilha: "->aguardando aguardando>em_analise em_analise>aprovada", todos_com_autor: true });
  const g = await one(`select count(*)::int as n from public.earnings where submission_id = $1`, [submissionId]);
  assert.equal(g.n, 0);
});

test("VALIDAÇÃO · reprovar exige motivo, o editor vê a explicação e transições erradas são barradas", async () => {
  const { id } = await one(`select id from public.submissions where post_key = 'ig:AbC123xyz'`);
  await assert.rejects(avaliar(ADMIN, id, "recusada"), /motivo/);
  await assert.rejects(avaliar(ADMIN, id, "recusada", "ruim"), /motivo/);
  await avaliar(ADMIN, id, "recusada", "O vídeo não usa o áudio original da campanha.");
  const visto = await as(E1, () => one(`select status, rejection_reason from public.submissions where id = $1`, [id]));
  assert.deepEqual(visto, { status: "recusada", rejection_reason: "O vídeo não usa o áudio original da campanha." });

  await avaliar(ADMIN, id, "aguardando"); // reabrir limpa o motivo
  assert.equal((await one(`select rejection_reason from public.submissions where id = $1`, [id])).rejection_reason, null);
  await avaliar(ADMIN, id, "removida", "O post foi apagado pelo autor.");
  await assert.rejects(avaliar(ADMIN, id, "aprovada"), /não permitida/); // removida é definitivo
  await assert.rejects(avaliar(ADMIN, submissionId, "recusada", "Mudei de ideia sobre esta"), /não permitida/); // aprovada → recusada
});

test("VALIDAÇÃO · editor não vê publicações nem histórico de outro; lista e filtros só para admin", async () => {
  const outro = await as(E2, async () => ({
    publicacoes: (await db.query(`select id from public.submissions`)).rows.length,
    historico: (await db.query(`select id from public.submission_status_history`)).rows.length,
  }));
  assert.deepEqual(outro, { publicacoes: 0, historico: 0 });
  await as(E2, () => assert.rejects(db.query(`select * from public.admin_listar_publicacoes()`), /Apenas administradores/));

  const aprovadas = await as(ADMIN, () =>
    db.query(`select situacao, email from public.admin_listar_publicacoes(p_status => 'aprovada')`),
  );
  assert.ok(aprovadas.rows.length >= 1 && aprovadas.rows.every((r) => r.situacao === "aprovada"));
  assert.ok(aprovadas.rows.some((r) => r.email === "e1@teste.local"));
  const instagram = await as(ADMIN, () => db.query(`select rede from public.admin_listar_publicacoes(p_rede => 'instagram')`));
  assert.ok(instagram.rows.length >= 1 && instagram.rows.every((r) => r.rede === "instagram"));
  const doEditor = await as(ADMIN, () => db.query(`select editor_id from public.admin_listar_publicacoes(p_editor => $1)`, [E3]));
  assert.ok(doEditor.rows.every((r) => r.editor_id === E3));
  const contagem = await as(ADMIN, () => db.query(`select situacao from public.admin_contar_publicacoes()`));
  assert.ok(contagem.rows.length >= 3);

  await assert.rejects(db.query(`update public.submission_status_history set reason = 'x'`), /Registro permanente/);
  await assert.rejects(db.query(`delete from public.submission_status_history`), /Registro permanente/);
});

test("orçamento da campanha NUNCA é ultrapassado", async () => {
  await db.query(`update public.campaigns set budget_committed_cents = 10000 where id = $1`, [campanhaId]);
  await assert.rejects(
    db.query(`update public.campaigns set budget_committed_cents = 10001 where id = $1`, [campanhaId]),
    /campaigns_budget_not_exceeded/,
  );
  await assert.rejects(
    db.query(`update public.campaigns set budget_total_cents = 9999 where id = $1`, [campanhaId]),
    /campaigns_budget_not_exceeded/,
  );
  // Nem o admin mexe no orçamento comprometido pelo app.
  await as(ADMIN, () =>
    assert.rejects(db.query(`update public.campaigns set budget_committed_cents = 0 where id = $1`, [campanhaId]), /permission denied/),
  );
});

test("limite individual por editor é respeitado", async () => {
  await db.query(`update public.campaign_participants set earned_cents = 5000 where user_id = $1`, [E1]);
  await assert.rejects(
    db.query(`update public.campaign_participants set earned_cents = 5001 where user_id = $1`, [E1]),
    /Limite individual/,
  );
});

test("a MESMA faixa de views nunca é paga duas vezes", async () => {
  const ins = (from, to, key) =>
    db.query(
      `insert into public.earnings (submission_id, campaign_id, user_id, views_from, views_to, amount_cents, idempotency_key)
       values ($1, $2, $3, $4, $5, 100, $6) returning id`,
      [submissionId, campanhaId, E1, from, to, key],
    );
  await ins(0, 10000, "g1");
  await assert.rejects(ins(5000, 15000, "g2"), /earnings_no_overlap/);
  await assert.rejects(ins(10000, 20000, "g1"), /duplicate key/); // idempotência
  await ins(10000, 20000, "g3");
  // Ganho de outro editor apontando para esta publicação é recusado.
  await assert.rejects(
    db.query(
      `insert into public.earnings (submission_id, campaign_id, user_id, views_from, views_to, amount_cents, idempotency_key)
       values ($1, $2, $3, 20000, 30000, 100, 'g4')`,
      [submissionId, campanhaId, E2],
    ),
    /foreign key/,
  );
});

test("um ganho vira crédito uma única vez; saldo nunca fica negativo", async () => {
  const ganho = await one(`select id from public.earnings where idempotency_key = 'g1'`);
  const credito = (key) =>
    db.query(
      `insert into public.transactions (user_id, type, amount_cents, balance_after_cents, earning_id, idempotency_key)
       values ($1, 'credito_ganho', 100, 100, $2, $3)`,
      [E1, ganho.id, key],
    );
  await credito("t1");
  await assert.rejects(credito("t2"), /transactions_one_credit_per_earning/);
  await assert.rejects(db.query(`update public.wallets set available_cents = -1 where user_id = $1`, [E1]), /check constraint/);
});

test("extrato e auditoria são permanentes (nem o dono do banco altera)", async () => {
  await assert.rejects(db.query(`update public.transactions set amount_cents = 1`), /Registro permanente/);
  await assert.rejects(db.query(`delete from public.transactions`), /Registro permanente/);
  await assert.rejects(db.query(`truncate public.transactions`), /Registro permanente/);
  await assert.rejects(db.query(`delete from public.audit_log`), /Registro permanente/);
});

test("períodos ativos de um editor nunca se sobrepõem", async () => {
  const plano = await one(`select id from public.plans where slug = 'bimestral'`);
  await assert.rejects(
    db.query(
      `insert into public.subscriptions (user_id, plan_id, status, price_cents, duration_days, starts_at, ends_at)
       values ($1, $2, 'ativa', 42500, 60, now(), now() + interval '60 days')`,
      [E1, plano.id],
    ),
    /subscriptions_no_overlap/,
  );
});

test("admin altera preço do plano e a auditoria registra quem fez", async () => {
  const editor = await as(E1, () => db.query(`update public.plans set price_cents = 1 where slug = 'mensal'`));
  assert.equal(editor.affectedRows, 0);
  await as(ADMIN, () => db.query(`update public.plans set price_cents = 22000 where slug = 'mensal'`));
  const log = await one(
    `select actor_id, old_data->>'price_cents' as antes, new_data->>'price_cents' as depois
     from public.audit_log where table_name = 'plans' and action = 'UPDATE' order by id desc limit 1`,
  );
  assert.deepEqual(log, { actor_id: ADMIN, antes: "20000", depois: "22000" });
});

test("editor só enxerga os próprios dados financeiros", async () => {
  const carteiras = await as(E1, () => db.query(`select user_id from public.wallets`));
  assert.deepEqual(carteiras.rows.map((r) => r.user_id), [E1]);
  const ganhosE2 = await as(E2, () => db.query(`select id from public.earnings`));
  assert.equal(ganhosE2.rows.length, 0);
  const todasAdmin = await as(ADMIN, () => db.query(`select user_id from public.wallets`));
  assert.equal(todasAdmin.rows.length, 4);
});

test("admin não pode remover o próprio acesso de admin", async () => {
  await as(ADMIN, () => assert.rejects(db.query(`select public.set_user_role($1, 'editor')`, [ADMIN]), /próprio acesso/));
});

test("funções internas das regras não ficam expostas na API pública", async () => {
  const expostas = await one(
    `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('is_admin', 'has_active_subscription')`,
  );
  assert.equal(expostas.n, 0);
  await as(null, () => assert.rejects(db.query(`select private.is_admin()`), /permission denied/), "anon");
});

test("cálculo de ganhos no banco é idêntico ao do TypeScript", async () => {
  const casos = [
    [10000, 1000, 10000],
    [15000, 1000, 10000],
    [9999, 1000, 10000],
    [1, 1000, 10000],
    [1284500, 800, 10000],
    [2_000_000_000, 99_999, 1_000],
  ];
  for (const [v, r, u] of casos) {
    const { valor } = await one(`select public.calcular_ganho_centavos($1, $2, $3)::text as valor`, [v, r, u]);
    assert.equal(Number(valor), calcularGanhoCentavos(v, r, u), `caso ${v}, ${r}, ${u}`);
  }
  await assert.rejects(db.query(`select public.calcular_ganho_centavos(-1, 1000, 10000)`), /views deve ser/);
});

/* ---------------- Plataforma gratuita: assinaturas encerradas ---------------- */
const ativar = (user, alvo, plano, chave, referencia = null) =>
  as(user, () =>
    one(`select assinatura_id, inicia_em, termina_em, renovacao from public.admin_ativar_assinatura($1, $2, $3, $4)`, [
      alvo,
      plano,
      chave,
      referencia,
    ]),
  );

test("GRATUITO · nenhum plano à venda e ninguém contrata ou mexe em assinatura (nem o admin, nem por chamada direta)", async () => {
  // Nenhum plano ativo; quem nunca assinou não vê plano nenhum.
  assert.equal((await one(`select count(*)::int as n from public.plans where is_active`)).n, 0);
  assert.equal((await as(E2, () => db.query(`select slug from public.plans`))).rows.length, 0);
  // Ativar/cancelar assinatura: fechado para todos os usuários do app.
  for (const user of [E2, ADMIN]) {
    for (const plano of ["mensal", "bimestral"]) {
      await assert.rejects(ativar(user, E2, plano, `chave-${plano}-0001`), /permission denied/);
    }
  }
  const antiga = await one(`select id from public.subscriptions where user_id = $1 limit 1`, [E1]);
  await as(ADMIN, () =>
    assert.rejects(db.query(`select public.admin_cancelar_assinatura($1, 'teste')`, [antiga.id]), /permission denied/),
  );
  await as(null, () => assert.rejects(ativar(null, E2, "bimestral", "chave-anonima-01"), /permission denied/), "anon");
  // Editor continua sem poder gravar assinaturas direto.
  await as(E2, () =>
    assert.rejects(
      db.query(
        `insert into public.subscriptions (user_id, plan_id, status, price_cents, duration_days, starts_at, ends_at)
         select $1, id, 'ativa', 1, 30, now(), now() + interval '30 days' from public.plans limit 1`,
        [E2],
      ),
      /permission denied/,
    ),
  );
  // Nem o admin nem o dono do banco reativam um plano.
  await as(ADMIN, () =>
    assert.rejects(db.query(`update public.plans set is_active = true where slug = 'bimestral'`), /gratuita/),
  );
  await assert.rejects(db.query(`update public.plans set is_active = true`), /gratuita/);
  assert.equal((await one(`select count(*)::int as n from public.subscriptions where user_id = $1`, [E2])).n, 0);
});

test("GRATUITO · histórico de assinaturas preservado só para auditoria (admin consulta; ninguém apaga)", async () => {
  const historico = await one(
    `select count(*)::int as n, sum(price_cents)::int as valores from public.subscriptions where user_id in ($1, $2)`,
    [E1, E3],
  );
  assert.deepEqual(historico, { n: 2, valores: 40000 });
  const lista = await as(ADMIN, () =>
    db.query(`select email, teve_assinatura, plano from public.admin_listar_assinantes() where email in ('e2@teste.local', 'e3@teste.local') order by email`),
  );
  assert.deepEqual(lista.rows, [
    { email: "e2@teste.local", teve_assinatura: false, plano: null },
    { email: "e3@teste.local", teve_assinatura: true, plano: "Plano Mensal" },
  ]);
  await as(E1, () => assert.rejects(db.query(`select * from public.admin_listar_assinantes()`), /Apenas administradores/));
  await as(E1, () => assert.rejects(db.query(`delete from public.subscriptions`), /permission denied/));
  // Os planos antigos continuam guardados (só desativados).
  const planos = await one(`select string_agg(slug || '=' || price_cents, ',' order by price_cents) as p from public.plans`);
  assert.ok(planos.p.includes("mensal=") && planos.p.includes("bimestral="));
});

/* --------------------- Publicações: casos que dependem do resto -------------------- */
test("VALIDAÇÃO · não invalida publicação que já tem ganhos registrados", async () => {
  await assert.rejects(avaliar(ADMIN, submissionId, "removida", "Tentando invalidar com ganhos"), /ganhos registrados/);
});

test("PUBLICAÇÃO · sem orçamento não entra envio novo; com tudo certo, entra", async () => {
  // Campanha Teste teve o orçamento todo comprometido no teste de orçamento.
  await assert.rejects(enviar(E1, campanhaId, "tiktok", "https://www.tiktok.com/@e1/video/777"), /row-level security/);
  // E2 (sem nenhuma assinatura) participa da Campanha Dois: ali o envio funciona.
  const ok = (await enviar(E2, campanhaDoisId, "tiktok", "https://www.tiktok.com/@e2/video/778")).rows[0];
  assert.equal(ok.status, "aguardando");
});

test("MÉTRICAS · histórico permanente atualiza o resumo; editor não grava views; nada vira ganho sozinho", async () => {
  const ganhosAntes = (await one(`select count(*)::int as n from public.earnings`)).n;
  await as(E1, () =>
    assert.rejects(
      db.query(
        `insert into public.submission_metrics (submission_id, views_total, views_valid, source)
         values ($1, 1000000, 1000000, 'informado_editor')`,
        [submissionId],
      ),
      /permission denied/,
    ),
  );
  const leitura = (total, validas, origem) =>
    db.query(
      `insert into public.submission_metrics (submission_id, views_total, views_valid, source, recorded_by) values ($1, $2, $3, $4, $5)`,
      [submissionId, total, validas, origem, origem === "informado_editor" ? E1 : ADMIN],
    );
  await assert.rejects(leitura(5000, 10, "informado_editor"), /submission_metrics_reported_not_valid/); // informada não é válida
  await leitura(5000, 0, "informado_editor");
  await leitura(4800, 4500, "ajuste_admin");
  const s = await one(
    `select views_reported::int as informadas, views_verified::int as verificadas, metrics_source, metrics_updated_at is not null as tem_data
     from public.submissions where id = $1`,
    [submissionId],
  );
  assert.deepEqual(s, { informadas: 5000, verificadas: 4500, metrics_source: "ajuste_admin", tem_data: true });
  await assert.rejects(db.query(`update public.submission_metrics set views_valid = 999999`), /Registro permanente/);
  assert.equal((await one(`select count(*)::int as n from public.earnings`)).n, ganhosAntes);
});

/* ------------------------------ Visualizações ------------------------------ */
const informar = (user, id, views, nota = null, comprovante = null) =>
  as(user, () => one(`select public.informar_visualizacoes($1, $2, $3, $4) as em`, [id, views, nota, comprovante]));
const conferir = (user, id, total, validas, nota) =>
  as(user, () => one(`select public.admin_registrar_visualizacoes($1, $2, $3, $4) as em`, [id, total, validas, nota]));
const idPorChave = async (chave) => (await one(`select id from public.submissions where post_key = $1`, [chave])).id;

test("VIEWS · editor informa as da própria publicação (nunca contam como válidas), no máximo a cada 6 horas", async () => {
  const id = await idPorChave("tt:778");
  await informar(E2, id, 12500, "Print do app às 10h");
  const s = await one(
    `select views_reported::int as informadas, views_reported_at is not null as com_data, views_verified from public.submissions where id = $1`,
    [id],
  );
  assert.deepEqual(s, { informadas: 12500, com_data: true, views_verified: null });
  const m = await one(`select views_valid::int as validas, source, recorded_by, note from public.submission_metrics where submission_id = $1`, [
    id,
  ]);
  assert.deepEqual(m, { validas: 0, source: "informado_editor", recorded_by: E2, note: "Print do app às 10h" });

  await assert.rejects(informar(E2, id, -1), /número de visualizações válido/);
  await assert.rejects(informar(E2, id, 13000), /há pouco/);
  await assert.rejects(informar(E1, id, 999999), /suas próprias publicações/); // outro editor
  await as(null, () => assert.rejects(db.query(`select public.informar_visualizacoes($1, 1)`, [id]), /permission denied/), "anon");
});

test("VIEWS · publicação reprovada ou removida não recebe visualizações", async () => {
  await assert.rejects(informar(E1, await idPorChave("ig:AbC123xyz"), 100), /reprovada ou removida/);
});

test("VIEWS · admin confere só publicação aprovada, com explicação e válidas ≤ total; editor não confere", async () => {
  const id = await idPorChave("tt:778");
  await assert.rejects(conferir(ADMIN, id, 12000, 11000, "Conferido no post às 14h"), /Só publicações aprovadas/);
  await avaliar(ADMIN, id, "aprovada");
  await assert.rejects(conferir(E2, id, 12000, 11000, "Eu mesmo conferi tudo"), /Apenas administradores/);
  await assert.rejects(conferir(ADMIN, id, 12000, 13000, "Conferido no post às 14h"), /não podem passar do total/);
  await assert.rejects(conferir(ADMIN, id, 12000, 11000, "ok"), /Explique como você conferiu/);
  await conferir(ADMIN, id, 12000, 11500, "Contagem vista no post às 14h; descontei 500 suspeitas.");

  const s = await one(
    `select views_verified::int as verificadas, views_verified_at is not null as com_data, metrics_source from public.submissions where id = $1`,
    [id],
  );
  assert.deepEqual(s, { verificadas: 11500, com_data: true, metrics_source: "ajuste_admin" });
  // O dono vê as próprias leituras (informada + conferida); outro editor não vê nada.
  assert.equal((await as(E2, () => db.query(`select id from public.submission_metrics where submission_id = $1`, [id]))).rows.length, 2);
  assert.equal((await as(E1, () => db.query(`select id from public.submission_metrics where submission_id = $1`, [id]))).rows.length, 0);
});

test("VIEWS · lista 'para conferir' e resumo só do admin; nada vira ganho sozinho", async () => {
  const ganhosAntes = (await one(`select count(*)::int as n from public.earnings`)).n;
  const id = await idPorChave("tt:778");
  const lista = (filtro) =>
    as(ADMIN, async () =>
      (await db.query(`select id, para_conferir from public.admin_listar_visualizacoes(p_filtro => $1)`, [filtro])).rows,
    );

  assert.equal((await lista("todas")).find((r) => r.id === id).para_conferir, false); // acabou de ser conferida
  // Números novos do editor DEPOIS da conferência (6 horas depois) → volta para "para conferir".
  await db.query(
    `insert into public.submission_metrics (submission_id, views_total, views_valid, source, recorded_by)
     values ($1, 20000, 0, 'informado_editor', $2)`,
    [id, E2],
  );
  assert.ok((await lista("para_conferir")).some((r) => r.id === id));
  assert.ok(!(await lista("sem_verificacao")).some((r) => r.id === id));
  await as(ADMIN, () => assert.rejects(db.query(`select * from public.admin_listar_visualizacoes(p_filtro => 'qualquer')`), /Filtro inválido/));

  const resumo = await as(ADMIN, () =>
    one(`select aprovadas::int, sem_verificacao::int, views_verificadas::text as soma from public.admin_resumo_visualizacoes()`),
  );
  const esperado = await one(
    `select count(*)::int as n, count(*) filter (where views_verified is null)::int as sem, coalesce(sum(views_verified), 0)::text as soma
     from public.submissions where status = 'aprovada'`,
  );
  assert.deepEqual(resumo, { aprovadas: esperado.n, sem_verificacao: esperado.sem, soma: esperado.soma });

  await as(E2, () => assert.rejects(db.query(`select * from public.admin_listar_visualizacoes()`), /Apenas administradores/));
  await as(E2, () => assert.rejects(db.query(`select * from public.admin_resumo_visualizacoes()`), /Apenas administradores/));
  assert.equal((await one(`select count(*)::int as n from public.earnings`)).n, ganhosAntes);
});

/* ------------------------- Comprovantes, origem e gráficos ------------------------- */
const guardarArquivo = (user, nome, mimetype = "image/png", size = 2048) =>
  as(user, () =>
    db.query(`insert into storage.objects (bucket_id, name, metadata) values ('view-proofs', $1, $2)`, [
      nome,
      JSON.stringify({ mimetype, size }),
    ]),
  );
let pubNovaE2;

test("COMPROVANTE · bucket privado; editor só envia na pasta da própria publicação", async () => {
  const bucket = await one(`select public, file_size_limit::int as limite, allowed_mime_types as tipos from storage.buckets where id = 'view-proofs'`);
  assert.deepEqual(bucket, { public: false, limite: 5242880, tipos: ["image/jpeg", "image/png", "image/webp"] });

  pubNovaE2 = (await enviar(E2, campanhaDoisId, "tiktok", "https://www.tiktok.com/@e2/video/779")).rows[0].id;
  await guardarArquivo(E2, `${E2}/${pubNovaE2}/print.png`);
  await assert.rejects(guardarArquivo(E2, `${E1}/${pubNovaE2}/x.png`), /row-level security/); // pasta de outro editor
  await assert.rejects(guardarArquivo(E2, `${E2}/${submissionId}/x.png`), /row-level security/); // publicação de outro
  await assert.rejects(guardarArquivo(E1, `${E1}/${await idPorChave("ig:AbC123xyz")}/x.png`), /row-level security/); // removida

  const ver = (user) =>
    as(user, async () => (await db.query(`select name from storage.objects where bucket_id = 'view-proofs'`)).rows.length);
  assert.equal(await ver(E2), 1, "dono");
  assert.equal(await ver(E1), 0, "outro editor");
  assert.equal(await ver(ADMIN), 1, "admin");
});

test("COMPROVANTE · fica ligado à leitura informada; arquivo inválido é recusado; NÃO vira verificada", async () => {
  await guardarArquivo(E2, `${E2}/${pubNovaE2}/falso.png`, "application/pdf", 900);
  await assert.rejects(informar(E2, pubNovaE2, 25000, null, `${E2}/${pubNovaE2}/falso.png`), /JPG, PNG ou WEBP/);
  await assert.rejects(informar(E2, pubNovaE2, 25000, null, `${E2}/${pubNovaE2}/nao-existe.png`), /não foi encontrado/);
  await assert.rejects(informar(E2, pubNovaE2, 25000, null, `${E1}/${pubNovaE2}/print.png`), /Comprovante inválido/);

  await as(E2, () =>
    db.query(`select public.informar_visualizacoes($1, 25000, 'print do app', $2)`, [pubNovaE2, `${E2}/${pubNovaE2}/print.png`]),
  );
  const leitura = await one(
    `select source, source_kind, views_valid::int as validas, proof_path from public.submission_metrics where submission_id = $1`,
    [pubNovaE2],
  );
  assert.deepEqual(leitura, {
    source: "informado_editor",
    source_kind: "editor",
    validas: 0,
    proof_path: `${E2}/${pubNovaE2}/print.png`,
  });
  assert.equal((await one(`select views_verified from public.submissions where id = $1`, [pubNovaE2])).views_verified, null);

  // O print usado vira evidência permanente; o que falhou pode ser apagado pelo dono.
  const apagar = (nome) => as(E2, () => db.query(`delete from storage.objects where bucket_id = 'view-proofs' and name = $1`, [nome]));
  assert.equal((await apagar(`${E2}/${pubNovaE2}/print.png`)).affectedRows, 0);
  assert.equal((await apagar(`${E2}/${pubNovaE2}/falso.png`)).affectedRows, 1);

  // Comprovante só em leitura informada, e nunca reaproveitado.
  await assert.rejects(
    db.query(
      `insert into public.submission_metrics (submission_id, views_total, views_valid, source, proof_path, recorded_by)
       values ($1, 10, 0, 'informado_editor', $2, $3)`,
      [pubNovaE2, `${E2}/${pubNovaE2}/print.png`, E2],
    ),
    /submission_metrics_proof_unique/,
  );
  await assert.rejects(
    db.query(
      `insert into public.submission_metrics (submission_id, views_total, views_valid, source, proof_path, recorded_by)
       values ($1, 10, 10, 'ajuste_admin', $2, $3)`,
      [submissionId, `${E1}/${submissionId}/qualquer.png`, ADMIN],
    ),
    /submission_metrics_proof_only_reported/,
  );
});

test("ORIGEM · leitura informada nunca vira verificada; API só da mesma rede e com resposta original", async () => {
  // Informada com views válidas: o banco recusa. E nada no histórico pode ser editado.
  await assert.rejects(
    db.query(
      `insert into public.submission_metrics (submission_id, views_total, views_valid, source, recorded_by) values ($1, 100, 100, 'informado_editor', $2)`,
      [pubNovaE2, E2],
    ),
    /submission_metrics_reported_not_valid/,
  );
  await assert.rejects(
    db.query(`update public.submission_metrics set source = 'ajuste_admin', views_valid = views_total where submission_id = $1`, [pubNovaE2]),
    /Registro permanente/,
  );
  // Verificada só em publicação aprovada (pubNovaE2 ainda está aguardando).
  await assert.rejects(
    db.query(`insert into public.submission_metrics (submission_id, views_total, views_valid, source) values ($1, 100, 90, 'ajuste_admin')`, [
      pubNovaE2,
    ]),
    /Só publicações aprovadas/,
  );
  // Removida não recebe leitura nenhuma.
  await assert.rejects(
    db.query(`insert into public.submission_metrics (submission_id, views_total, views_valid, source) values ($1, 100, 0, 'informado_editor')`, [
      await idPorChave("ig:AbC123xyz"),
    ]),
    /reprovada ou removida/,
  );
  // Preparação para APIs: origem precisa combinar com a rede e guardar a resposta original.
  await assert.rejects(
    db.query(`insert into public.submission_metrics (submission_id, views_total, views_valid, source, raw) values ($1, 1, 1, 'youtube_api', '{}')`, [
      submissionId,
    ]),
    /não combina com a rede/,
  );
  await assert.rejects(
    db.query(`insert into public.submission_metrics (submission_id, views_total, views_valid, source) values ($1, 1, 1, 'tiktok_api')`, [submissionId]),
    /resposta original/,
  );
  const tipos = await one(
    `select string_agg(distinct source_kind, ',' order by source_kind) as tipos from public.submission_metrics`,
  );
  assert.equal(tipos.tipos, "editor,manual");
});

test("GRÁFICO · série do admin usa só leituras VERIFICADAS reais, com filtros; editor não acessa", async () => {
  const serie = (filtros = {}) =>
    as(ADMIN, async () =>
      (
        await db.query(
          `select dia::text, campanha_id, views_verificadas::int as views, publicacoes::int
           from public.admin_serie_visualizacoes(current_date - 3, current_date, $1, $2, $3)`,
          [filtros.campanha ?? null, filtros.editor ?? null, filtros.rede ?? null],
        )
      ).rows,
    );
  const hoje = (await one(`select (now() at time zone 'America/Sao_Paulo')::date::text as d`)).d;
  const esperado = await one(
    `select coalesce(sum(ult.views_valid), 0)::int as soma
     from public.submissions s
     join lateral (select views_valid from public.submission_metrics m
                   where m.submission_id = s.id and m.source <> 'informado_editor'
                   order by collected_at desc limit 1) ult on true
     where s.status = 'aprovada'`,
  );
  const todas = await serie();
  const somaHoje = todas.filter((r) => r.dia === hoje).reduce((s, r) => s + r.views, 0);
  assert.equal(somaHoje, esperado.soma, "soma do dia = última verificada de cada publicação aprovada");
  assert.ok(somaHoje > 0);
  assert.ok(!todas.some((r) => r.views === 25000), "views informadas nunca entram no gráfico");

  assert.ok((await serie({ campanha: campanhaDoisId })).every((r) => r.campanha_id === campanhaDoisId));
  assert.ok((await serie({ editor: E2 })).every((r) => r.campanha_id === campanhaDoisId));
  assert.deepEqual(await serie({ rede: "youtube" }), []);

  await as(ADMIN, () =>
    assert.rejects(db.query(`select * from public.admin_serie_visualizacoes(current_date, current_date - 1)`), /Período inválido/),
  );
  await as(ADMIN, () =>
    assert.rejects(db.query(`select * from public.admin_serie_visualizacoes(current_date - 400, current_date)`), /Período inválido/),
  );
  await as(E2, () =>
    assert.rejects(db.query(`select * from public.admin_serie_visualizacoes(current_date - 1, current_date)`), /Apenas administradores/),
  );
});

/* -------------------- Base de views para pagamento (manual × API) -------------------- */
let integracaoTikTok;
const comoServico = (fn) => as(null, fn, "service_role");
const lerApi = (pub, total, validas, idLeitura, { video = "778", quando = "now()", integracao } = {}) =>
  comoServico(() =>
    one(
      `select public.registrar_leitura_api($1, $2, $3, $4, $5, $6, '{"fonte":"teste"}'::jsonb, ${quando}) as id`,
      [integracao ?? integracaoTikTok, pub, total, validas, idLeitura, video],
    ),
  );
const base = (user, pub) =>
  as(user, async () =>
    (
      await db.query(
        `select situacao, base_views::int as base, base_origem as origem, manual_leitura::int as manual, api_leitura::int as api
         from public.base_pagavel_publicacoes($1::uuid[])`,
        [`{${pub}}`],
      )
    ).rows[0],
  );

test("BASE · só conferência manual: ela vale; informadas nunca entram; outro editor não vê", async () => {
  const id = await idPorChave("tt:778"); // E2: manual 11.500 válidas + informadas 12.500 e 20.000
  const b = await base(E2, id);
  assert.deepEqual([b.situacao, b.base, b.origem], ["ok", 11500, "manual"]);
  assert.equal(await base(E1, id), undefined);
});

test("API · integração cadastrada; só o servidor de integração grava leituras, com tudo conferido", async () => {
  const id = await idPorChave("tt:778");
  integracaoTikTok = (
    await one(`insert into public.metric_integrations (network, name) values ('tiktok', 'TikTok oficial (teste)') returning id`)
  ).id;
  assert.equal((await as(E2, () => db.query(`select id from public.metric_integrations`))).rows.length, 0);
  assert.equal((await as(ADMIN, () => db.query(`select id from public.metric_integrations`))).rows.length, 1);
  await as(ADMIN, () =>
    assert.rejects(db.query(`insert into public.metric_integrations (network, name) values ('tiktok', 'Pelo app')`), /permission denied/),
  );

  await assert.rejects(lerApi(id, 100, 100, "x-0"), /inativa/); // integração ainda inativa
  await db.query(`update public.metric_integrations set status = 'ativa' where id = $1`, [integracaoTikTok]);
  await as(ADMIN, () =>
    assert.rejects(
      db.query(`select public.registrar_leitura_api($1, $2, 1, 1, 'x', '778', '{}', now())`, [integracaoTikTok, id]),
      /permission denied/,
    ),
  );
  await assert.rejects(lerApi(id, 100, 100, "x-1", { video: "999" }), /não é o vídeo desta publicação/);
  await assert.rejects(lerApi(id, 100, 100, "x-2", { quando: "now() - interval '40 days'" }), /Data da leitura inválida/);
  await assert.rejects(lerApi(id, 100, 200, "x-3"), /inválidos/);
  await assert.rejects(lerApi(pubNovaE2, 100, 100, "x-4", { video: "779" }), /aprovadas/); // ainda aguardando
  const youtube = (
    await one(`insert into public.metric_integrations (network, name, status) values ('youtube', 'YouTube (teste)', 'ativa') returning id`)
  ).id;
  await assert.rejects(lerApi(id, 100, 100, "x-5", { integracao: youtube }), /outra rede/);

  await lerApi(id, 12400, 11800, "leitura-1");
  await assert.rejects(lerApi(id, 12400, 11800, "leitura-1"), /submission_metrics_api_unica/); // a mesma leitura não entra 2x
  const l = await one(
    `select source, source_kind, integration_id, external_reading_id, recorded_by from public.submission_metrics where external_reading_id = 'leitura-1'`,
  );
  assert.deepEqual(l, {
    source: "tiktok_api",
    source_kind: "api",
    integration_id: integracaoTikTok,
    external_reading_id: "leitura-1",
    recorded_by: null,
  });

  // Toda leitura identifica quem registrou (pessoa) ou a integração.
  await assert.rejects(
    db.query(`insert into public.submission_metrics (submission_id, views_total, views_valid, source, raw) values ($1, 1, 1, 'tiktok_api', '{}')`, [id]),
    /Integração inexistente/,
  );
  await assert.rejects(
    db.query(`insert into public.submission_metrics (submission_id, views_total, views_valid, source) values ($1, 1, 1, 'ajuste_admin')`, [id]),
    /submission_metrics_responsavel/,
  );
});

test("BASE · manual e API parecidas: vale a mais recente, NUNCA a soma", async () => {
  const b = await base(E2, await idPorChave("tt:778"));
  assert.deepEqual([b.situacao, b.base, b.origem], ["ok", 11800, "api"]); // e não 11.500 + 11.800
});

test("BASE · diferença acima de 10% vira divergência: sai da base e aparece para o admin", async () => {
  const id = await idPorChave("tt:778");
  await lerApi(id, 25000, 20000, "leitura-2");
  const b = await base(ADMIN, id);
  assert.deepEqual([b.situacao, b.base, b.origem], ["divergente", null, null]);
  const divergentes = await as(ADMIN, () => db.query(`select id from public.admin_listar_visualizacoes(p_filtro => 'divergentes')`));
  assert.ok(divergentes.rows.some((r) => r.id === id));
  const resumo = await as(ADMIN, () => one(`select divergentes::int as d from public.admin_resumo_visualizacoes()`));
  assert.ok(resumo.d >= 1);
});

test("BASE · admin resolve escolhendo uma leitura e justificando; editor não resolve; decisão é permanente", async () => {
  const id = await idPorChave("tt:778");
  const b = await base(ADMIN, id);
  const resolver = (user, leitura, nota) =>
    as(user, () => db.query(`select public.admin_resolver_divergencia($1, $2, $3)`, [id, leitura, nota]));
  const informada = (await one(`select id::int from public.submission_metrics where submission_id = $1 and source = 'informado_editor' limit 1`, [id])).id;

  await assert.rejects(resolver(E2, b.manual, "Quero a manual, claro"), /Apenas administradores/);
  await assert.rejects(resolver(ADMIN, b.manual, "curto"), /pelo menos 10/);
  await assert.rejects(resolver(ADMIN, informada, "Usar o número do editor"), /Escolha a última conferência manual/);
  await resolver(ADMIN, b.manual, "API leu antes de remover views compradas; vale a conferência.");
  const depois = await base(E2, id);
  assert.deepEqual([depois.situacao, depois.base, depois.origem], ["resolvida", 11500, "manual"]);
  await assert.rejects(resolver(ADMIN, b.api, "Mudei de ideia sobre isso"), /Não há divergência aberta/);

  assert.equal((await as(E2, () => db.query(`select id from public.metric_resolutions`))).rows.length, 1);
  assert.equal((await as(E1, () => db.query(`select id from public.metric_resolutions`))).rows.length, 0);
  await assert.rejects(db.query(`update public.metric_resolutions set justification = 'alterada depois'`), /Registro permanente/);
});

test("BASE · leitura nova depois da decisão faz o sistema reavaliar sozinho", async () => {
  const id = await idPorChave("tt:778");
  await conferir(ADMIN, id, 21000, 20500, "Nova contagem vista no post às 18h.");
  const b = await base(E2, id);
  assert.deepEqual([b.situacao, b.base, b.origem], ["ok", 20500, "manual"]); // 20.500 × 20.000: diferença pequena
});

test("BASE · leitura mais nova caindo muito em relação à outra fonte também vira divergência", async () => {
  await avaliar(ADMIN, pubNovaE2, "aprovada");
  await conferir(ADMIN, pubNovaE2, 30000, 30000, "Contagem vista no post agora há pouco.");
  // API com data de 3 dias atrás dizendo 40.000: a conferência de hoje (30.000) caiu mais de 10%.
  await lerApi(pubNovaE2, 42000, 40000, "leitura-3", { video: "779", quando: "now() - interval '3 days'" });
  const b = await base(ADMIN, pubNovaE2);
  assert.equal(b.situacao, "divergente");
  // A leitura antiga da API não "volta" o número mais recente do resumo.
  assert.equal((await one(`select views_verified::int as v from public.submissions where id = $1`, [pubNovaE2])).v, 30000);
  assert.equal((await one(`select count(*)::int as n from public.earnings where submission_id = $1`, [pubNovaE2])).n, 0);
});

/* ---------------------- Ganhos, carteira e saques ---------------------- */
const F1 = "ffffffff-0000-4000-8000-000000000001";
const F2 = "ffffffff-0000-4000-8000-000000000002";
let campGanhos;
let pubA;
let pubB;
let pubC;

const gerar = (user, camp) =>
  as(user, () => one(`select gerados, valor_total::int as valor, sem_gerar from public.admin_gerar_ganhos($1)`, [camp]));
const ganhosDe = (pub) =>
  db.query(
    `select id, views_from::int as de, views_to::int as ate, amount_cents::int as valor, status, limited_by
     from public.earnings where submission_id = $1 order by created_at, views_from`,
    [pub],
  );
const carteira = async (user) =>
  one(
    `select available_cents::int as disponivel, pending_cents::int as pendente, paid_out_cents::int as sacado
     from public.wallets where user_id = $1`,
    [user],
  );
const extratoSoma = async (user) =>
  (await one(`select coalesce(sum(amount_cents), 0)::int as s from public.transactions where user_id = $1`, [user])).s;
const previa = (camp) =>
  as(ADMIN, () =>
    db.query(
      `select publicacao_id, motivo, valor_cents::int as valor, limitado_por from public.admin_previa_ganhos($1)`,
      [camp],
    ),
  );

test("GANHOS · preparação: campanha com meta, orçamento e limite individual", async () => {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'f1@teste.local', '{"full_name":"Financeiro Um"}'),
       ($2, 'f2@teste.local', '{"full_name":"Financeiro Dois"}')`,
    [F1, F2],
  );
  const plano = await one(`select id from public.plans where slug = 'mensal'`);
  for (const u of [F1, F2]) {
    await db.query(
      `insert into public.subscriptions (user_id, plan_id, status, price_cents, duration_days, starts_at, ends_at)
       values ($1, $2, 'ativa', 20000, 30, now() - interval '1 day', now() + interval '29 days')`,
      [u, plano.id],
    );
  }
  // R$ 10 a cada 10 mil views, meta 5 mil, orçamento R$ 100, limite R$ 60 por editor.
  campGanhos = (
    await one(
      `insert into public.campaigns (name, networks, rate_cents, views_per_unit, min_views, budget_total_cents,
         per_editor_limit_cents, starts_at, ends_at, status)
       values ('Campanha Ganhos', '{tiktok}', 1000, 10000, 5000, 10000, 6000, now() - interval '1 day', now() + interval '30 days', 'ativa')
       returning id`,
    )
  ).id;
  await db.query(`insert into public.campaign_participants (campaign_id, user_id) values ($1, $2), ($1, $3)`, [campGanhos, F1, F2]);
  pubA = (await enviar(F1, campGanhos, "tiktok", "https://www.tiktok.com/@f1/video/7400000000000000901")).rows[0].id;
  pubB = (await enviar(F1, campGanhos, "tiktok", "https://www.tiktok.com/@f1/video/7400000000000000902")).rows[0].id;
  pubC = (await enviar(F2, campGanhos, "tiktok", "https://www.tiktok.com/@f2/video/7400000000000000903")).rows[0].id;
  for (const p of [pubA, pubB, pubC]) await avaliar(ADMIN, p, "aprovada");
  assert.deepEqual(await carteira(F1), { disponivel: 0, pendente: 0, sacado: 0 });
});

test("GANHOS · abaixo da meta e sem conferência não geram nada; só admin calcula", async () => {
  await conferir(ADMIN, pubA, 4000, 4000, "Contagem vista no post (abaixo da meta).");
  await as(F1, () => assert.rejects(db.query(`select * from public.admin_gerar_ganhos($1)`, [campGanhos]), /Apenas administradores/));
  await as(F1, () => assert.rejects(db.query(`select * from public.admin_previa_ganhos()`), /Apenas administradores/));
  const r = await gerar(ADMIN, campGanhos);
  assert.equal(r.gerados, 0);
  const motivos = Object.fromEntries((await previa(campGanhos)).rows.map((l) => [l.publicacao_id, l.motivo]));
  assert.equal(motivos[pubA], "abaixo_da_meta");
  assert.equal(motivos[pubB], "sem_conferencia");
});

test("GANHOS · calcula sobre a base, fica PENDENTE e reserva orçamento; calcular de novo não duplica", async () => {
  await conferir(ADMIN, pubA, 16000, 15000, "Contagem vista no post; 1.000 views suspeitas descontadas.");
  const r = await gerar(ADMIN, campGanhos);
  assert.deepEqual([r.gerados, r.valor], [1, 1500]); // 15.000 válidas × R$ 10 / 10 mil (não o total de 16.000)
  const [g] = (await ganhosDe(pubA)).rows;
  assert.deepEqual([g.de, g.ate, g.valor, g.status], [0, 15000, 1500, "pendente"]);
  const extra = await one(`select base_metric_id, rate_cents::int as r, views_per_unit::int as u from public.earnings where id = $1`, [g.id]);
  const ultima = await one(`select max(id) as id from public.submission_metrics where submission_id = $1 and source = 'ajuste_admin'`, [pubA]);
  assert.deepEqual([extra.base_metric_id, extra.r, extra.u], [ultima.id, 1000, 10000]);

  assert.deepEqual(await carteira(F1), { disponivel: 0, pendente: 1500, sacado: 0 });
  assert.equal((await one(`select budget_committed_cents::int as c from public.campaigns where id = $1`, [campGanhos])).c, 1500);
  assert.equal(
    (await one(`select earned_cents::int as e from public.campaign_participants where campaign_id = $1 and user_id = $2`, [campGanhos, F1])).e,
    1500,
  );
  assert.equal((await gerar(ADMIN, campGanhos)).gerados, 0); // nada novo
  assert.equal((await ganhosDe(pubA)).rows.length, 1);

  // O editor vê os próprios ganhos (com campanha e título); outro editor não vê nada.
  const meus = await as(F1, () => db.query(`select campanha, titulo, valor::int as valor, situacao from public.meus_ganhos()`));
  assert.deepEqual(meus.rows, [{ campanha: "Campanha Ganhos", titulo: "Corte de teste", valor: 1500, situacao: "pendente" }]);
  assert.equal((await as(F2, () => db.query(`select id from public.meus_ganhos()`))).rows.length, 0);
});

test("GANHOS · aumento de views gera só a diferença, sem perder centavos no arredondamento", async () => {
  await conferir(ADMIN, pubA, 16005, 15005, "Nova contagem vista no post.");
  assert.equal((await gerar(ADMIN, campGanhos)).gerados, 0); // R$ 0,005 ainda não vira centavo
  const motivos = Object.fromEntries((await previa(campGanhos)).rows.map((l) => [l.publicacao_id, l.motivo]));
  assert.equal(motivos[pubA], "valor_pequeno");
  await conferir(ADMIN, pubA, 16010, 15010, "Nova contagem vista no post.");
  assert.deepEqual(await gerar(ADMIN, campGanhos), { gerados: 1, valor: 1, sem_gerar: 2 });
  const faixas = (await ganhosDe(pubA)).rows.map((g) => [g.de, g.ate, g.valor]);
  assert.deepEqual(faixas, [[0, 15000, 1500], [15000, 15010, 1]]); // soma = R$ 15,01 = cálculo de 15.010 de uma vez
});

test("GANHOS · limite individual e orçamento: paga só o que cabe e a faixa acompanha o dinheiro", async () => {
  await conferir(ADMIN, pubB, 100000, 100000, "Contagem vista no post às 10h.");
  await conferir(ADMIN, pubC, 80000, 80000, "Contagem vista no post às 10h05.");
  const r = await gerar(ADMIN, campGanhos);
  assert.deepEqual([r.gerados, r.valor], [2, 8499]);
  const [b] = (await ganhosDe(pubB)).rows;
  assert.deepEqual([b.de, b.ate, b.valor, b.limited_by], [0, 44990, 4499, "limite_individual"]); // F1 chega a R$ 60
  const [c] = (await ganhosDe(pubC)).rows;
  assert.deepEqual([c.de, c.ate, c.valor, c.limited_by], [0, 40000, 4000, "orcamento"]); // acabou o orçamento
  const camp = await one(`select budget_committed_cents::int as c, budget_total_cents::int as t from public.campaigns where id = $1`, [campGanhos]);
  assert.equal(camp.c, camp.t);
  const motivos = Object.fromEntries((await previa(campGanhos)).rows.map((l) => [l.publicacao_id, l.motivo]));
  assert.equal(motivos[pubB], "limite_atingido");
  assert.equal(motivos[pubC], "orcamento_esgotado");
});

let ganhosA;
test("GANHOS · só admin aprova (nunca o próprio); aprovar vira crédito UMA vez no extrato", async () => {
  ganhosA = (await ganhosDe(pubA)).rows.map((g) => g.id);
  await as(F1, () => assert.rejects(db.query(`select public.admin_aprovar_ganhos($1)`, [ganhosA]), /Apenas administradores/));
  const n = await as(ADMIN, () => one(`select public.admin_aprovar_ganhos($1) as n`, [ganhosA]));
  assert.equal(n.n, 2);
  assert.deepEqual(await carteira(F1), { disponivel: 1501, pendente: 4499, sacado: 0 });
  assert.equal((await as(ADMIN, () => one(`select public.admin_aprovar_ganhos($1) as n`, [ganhosA]))).n, 0); // já aprovados
  assert.equal(await extratoSoma(F1), 1501);
  const creditos = await as(F1, () => db.query(`select type, amount_cents::int as v from public.transactions order by id`));
  assert.deepEqual(creditos.rows, [{ type: "credito_ganho", v: 1500 }, { type: "credito_ganho", v: 1 }]);
  // O editor dono do ganho também não aprova.
  const [c] = (await ganhosDe(pubC)).rows;
  await as(F2, () => assert.rejects(db.query(`select public.admin_aprovar_ganhos($1)`, [[c.id]]), /Apenas administradores/));
});

test("GANHOS · cancelar devolve a reserva e não volta sozinho na mesma leitura; aprovado não se cancela", async () => {
  const [b] = (await ganhosDe(pubB)).rows;
  await as(ADMIN, () => assert.rejects(db.query(`select public.admin_cancelar_ganho($1, 'ok')`, [b.id]), /motivo/));
  await as(ADMIN, () => db.query(`select public.admin_cancelar_ganho($1, $2)`, [b.id, "Views suspeitas: vamos conferir de novo."]));
  assert.deepEqual(await carteira(F1), { disponivel: 1501, pendente: 0, sacado: 0 });
  assert.equal(
    (await one(`select earned_cents::int as e from public.campaign_participants where campaign_id = $1 and user_id = $2`, [campGanhos, F1])).e,
    1501,
  );
  // O orçamento liberado vai para quem cabe (F2 ainda tinha limite); pubB espera uma nova conferência.
  const r = await gerar(ADMIN, campGanhos);
  assert.deepEqual([r.gerados, r.valor], [1, 2000]);
  assert.deepEqual((await ganhosDe(pubC)).rows.map((g) => [g.de, g.ate, g.valor]), [[0, 40000, 4000], [40000, 60000, 2000]]);
  const motivos = Object.fromEntries((await previa(campGanhos)).rows.map((l) => [l.publicacao_id, l.motivo]));
  assert.equal(motivos[pubB], "cancelado_nesta_leitura");

  await as(ADMIN, () =>
    assert.rejects(db.query(`select public.admin_cancelar_ganho($1, 'Mudei de ideia')`, [ganhosA[0]]), /Só ganhos pendentes/),
  );
  // Nem o dono do banco altera valor ou apaga um ganho.
  await assert.rejects(db.query(`update public.earnings set amount_cents = 1 where id = $1`, [ganhosA[0]]), /não podem ser alterados/);
  await assert.rejects(db.query(`delete from public.earnings where id = $1`, [ganhosA[0]]), /Registro permanente/);
  await assert.rejects(db.query(`update public.earnings set status = 'pendente' where id = $1`, [ganhosA[0]]), /não permitida/);
});

test("GANHOS · views que caem depois do ganho não descontam nada: viram aviso para o admin", async () => {
  await conferir(ADMIN, pubA, 13000, 12000, "Recontagem: a rede removeu views.");
  assert.equal((await gerar(ADMIN, campGanhos)).gerados, 0);
  const motivos = Object.fromEntries((await previa(campGanhos)).rows.map((l) => [l.publicacao_id, l.motivo]));
  assert.equal(motivos[pubA], "views_cairam");
  assert.deepEqual(await carteira(F1), { disponivel: 1501, pendente: 0, sacado: 0 });
  const resumo = await as(ADMIN, () => one(`select alertas_views from public.admin_resumo_financeiro()`));
  assert.ok(resumo.alertas_views >= 1);
});

test("GANHOS · campanha encerrada: views contam só até o encerramento", async () => {
  await as(ADMIN, () => db.query(`update public.campaigns set status = 'encerrada' where id = $1`, [campGanhos]));
  const c = await one(`select closed_at is not null as ok from public.campaigns where id = $1`, [campGanhos]);
  assert.equal(c.ok, true);
  await assert.rejects(conferir(ADMIN, pubB, 120000, 120000, "Contagem depois do fim."), /Campanha encerrada/);
  await as(ADMIN, () =>
    assert.rejects(db.query(`update public.campaigns set closed_at = now() - interval '9 days' where id = $1`, [campGanhos]), /permission denied/),
  );
  assert.equal((await gerar(ADMIN, campGanhos)).gerados, 0);
});

test("AJUSTE · admin ajusta com justificativa; saldo nunca fica negativo; clique repetido não duplica", async () => {
  const ajustar = (user, alvo, valor, motivo, chave) =>
    as(user, () => one(`select public.admin_ajustar_saldo($1, $2, $3, $4) as id`, [alvo, valor, motivo, chave]));
  await assert.rejects(ajustar(F1, F1, 500, "Quero mais saldo, por favor", "chave-0001"), /Apenas administradores/);
  await assert.rejects(ajustar(ADMIN, ADMIN, 500, "Ajuste no próprio saldo", "chave-0002"), /próprio saldo/);
  await assert.rejects(ajustar(ADMIN, F1, -2000, "Correção de views removidas", "chave-0003"), /não pode ficar negativo/);
  await assert.rejects(ajustar(ADMIN, F1, 500, "curto", "chave-0004"), /motivo/);
  const a = await ajustar(ADMIN, F1, 500, "Bônus combinado pela equipe no grupo.", "chave-0005");
  const b = await ajustar(ADMIN, F1, 500, "Bônus combinado pela equipe no grupo.", "chave-0005");
  assert.equal(a.id, b.id);
  assert.deepEqual(await carteira(F1), { disponivel: 2001, pendente: 0, sacado: 0 });
  assert.equal(await extratoSoma(F1), 2001);
});

let saque1;
test("SAQUE · mínimo de R$ 20, saldo suficiente, chave Pix válida e um pedido por vez", async () => {
  const pedir = (user, valor, tipo, chave, idem) =>
    as(user, () => one(`select public.solicitar_saque($1, $2, $3, $4) as id`, [valor, tipo, chave, idem]));
  await assert.rejects(pedir(F1, 1999, "cpf", "529.982.247-25", "idem-0001"), /mínimo para saque é R\$ 20,00/);
  await assert.rejects(pedir(F1, 2002, "cpf", "529.982.247-25", "idem-0002"), /Saldo disponível insuficiente/);
  await assert.rejects(pedir(F1, 2000, "cpf", "111.111.111-11", "idem-0003"), /Chave Pix inválida/);
  await assert.rejects(pedir(F1, 2000, "cnpj", "529.982.247-25", "idem-0004"), /Chave Pix inválida/);
  saque1 = (await pedir(F1, 2000, "cpf", "529.982.247-25", "idem-0005")).id;
  assert.equal((await pedir(F1, 2000, "cpf", "529.982.247-25", "idem-0005")).id, saque1); // clique repetido
  await assert.rejects(pedir(F1, 2000, "email", "f1@teste.local", "idem-0006"), /já tem um pedido de saque/);

  const s = await one(`select pix_key, status, amount_cents::int as v from public.withdrawals where id = $1`, [saque1]);
  assert.deepEqual(s, { pix_key: "52998224725", status: "solicitado", v: 2000 });
  assert.deepEqual(await carteira(F1), { disponivel: 1, pendente: 0, sacado: 0 }); // o valor sai na hora
  assert.equal(await extratoSoma(F1), 1);
  assert.equal((await as(F2, () => db.query(`select id from public.withdrawals`))).rows.length, 0);
  const c = await as(F1, () => one(`select disponivel::int as d, saque_minimo::int as m, saque_aberto from public.minha_carteira()`));
  assert.deepEqual(c, { d: 1, m: 2000, saque_aberto: saque1 });
});

test("SAQUE · o editor cancela o próprio pedido em aberto e o valor volta (estorno no extrato)", async () => {
  await as(F2, () => assert.rejects(db.query(`select public.cancelar_saque($1)`, [saque1]), /não encontrado/));
  await as(F1, () => db.query(`select public.cancelar_saque($1)`, [saque1]));
  assert.deepEqual(await carteira(F1), { disponivel: 2001, pendente: 0, sacado: 0 });
  await as(F1, () => assert.rejects(db.query(`select public.cancelar_saque($1)`, [saque1]), /não pode mais ser cancelado/));
  const tipos = await as(F1, () => db.query(`select type from public.transactions where withdrawal_id = $1 order by id`, [saque1]));
  assert.deepEqual(tipos.rows.map((t) => t.type), ["debito_saque", "estorno_saque"]);
});

test("SAQUE · admin registra o pagamento com código do Pix e comprovante; recusa devolve o valor", async () => {
  const s2 = (await as(F1, () => one(`select public.solicitar_saque(2000, 'email', ' F1@Teste.local ', 'idem-0007') as id`))).id;
  await as(F1, () =>
    assert.rejects(db.query(`select public.admin_pagar_saque($1, 'E2E0000001')`, [s2]), /Apenas administradores/),
  );
  // Comprovante: só o admin anexa, na pasta do próprio saque.
  const caminho = `${F1}/${s2}/comprovante.pdf`;
  await as(F1, () =>
    assert.rejects(
      db.query(`insert into storage.objects (bucket_id, name, metadata) values ('withdrawal-proofs', $1, '{}')`, [caminho]),
      /row-level security/,
    ),
  );
  await as(ADMIN, () =>
    db.query(`insert into storage.objects (bucket_id, name, metadata) values ('withdrawal-proofs', $1, '{}')`, [caminho]),
  );
  await as(ADMIN, () =>
    assert.rejects(db.query(`select public.admin_pagar_saque($1, 'E2E0000001', 'outra/pasta/x.pdf')`, [s2]), /Comprovante inválido/),
  );
  await as(ADMIN, () => assert.rejects(db.query(`select public.admin_pagar_saque($1, '123')`, [s2]), /código do Pix/));
  await as(ADMIN, () => db.query(`select public.admin_pagar_saque($1, 'E2E0000001', $2)`, [s2, caminho]));
  const pago = await one(`select status, pix_key, payment_reference, proof_path from public.withdrawals where id = $1`, [s2]);
  assert.deepEqual(pago, { status: "pago", pix_key: "f1@teste.local", payment_reference: "E2E0000001", proof_path: caminho });
  assert.deepEqual(await carteira(F1), { disponivel: 1, pendente: 0, sacado: 2000 });
  await as(ADMIN, () => assert.rejects(db.query(`select public.admin_pagar_saque($1, 'E2E0000009')`, [s2]), /já foi finalizado/));
  await assert.rejects(db.query(`update public.withdrawals set amount_cents = 1 where id = $1`, [s2]), /não podem ser alterados/);
  await assert.rejects(db.query(`delete from public.withdrawals where id = $1`, [s2]), /Registro permanente/);
  assert.equal((await as(F1, () => db.query(`select name from storage.objects where bucket_id = 'withdrawal-proofs'`))).rows.length, 1);
  assert.equal((await as(F2, () => db.query(`select name from storage.objects where bucket_id = 'withdrawal-proofs'`))).rows.length, 0);
  // Comprovante já ligado ao pagamento não pode ser apagado (nem pelo admin).
  const apagou = await as(ADMIN, () => db.query(`delete from storage.objects where name = $1 returning name`, [caminho]));
  assert.equal(apagou.rows.length, 0);

  // F2: aprova os ganhos, pede, a equipe recusa e o valor volta; código do Pix repetido é barrado.
  const pendentesF2 = (await ganhosDe(pubC)).rows.map((g) => g.id);
  await as(ADMIN, () => db.query(`select public.admin_aprovar_ganhos($1)`, [pendentesF2]));
  assert.deepEqual(await carteira(F2), { disponivel: 6000, pendente: 0, sacado: 0 });
  const s3 = (await as(F2, () => one(`select public.solicitar_saque(3000, 'telefone', '(11) 98765-4321', 'idem-0008') as id`))).id;
  assert.equal((await one(`select pix_key from public.withdrawals where id = $1`, [s3])).pix_key, "+5511987654321");
  await as(ADMIN, () => assert.rejects(db.query(`select public.admin_pagar_saque($1, 'E2E0000001')`, [s3]), /já foi usado/));
  await as(ADMIN, () => assert.rejects(db.query(`select public.admin_recusar_saque($1, 'ok')`, [s3]), /motivo/));
  await as(ADMIN, () => db.query(`select public.admin_recusar_saque($1, 'Chave Pix não pertence ao editor.')`, [s3]));
  assert.deepEqual(await carteira(F2), { disponivel: 6000, pendente: 0, sacado: 0 });
  const recusado = await as(F2, () => one(`select status, failure_reason from public.withdrawals where id = $1`, [s3]));
  assert.deepEqual(recusado, { status: "recusado", failure_reason: "Chave Pix não pertence ao editor." });
});

test("CARTEIRA · saldo bate com o extrato e o pendente bate com os ganhos pendentes; relatórios só para admin", async () => {
  for (const u of [F1, F2]) {
    const w = await carteira(u);
    assert.equal(w.disponivel, await extratoSoma(u));
    const pend = await one(`select coalesce(sum(amount_cents), 0)::int as p from public.earnings where user_id = $1 and status = 'pendente'`, [u]);
    assert.equal(w.pendente, pend.p);
  }
  const rel = await as(ADMIN, () =>
    one(`select orcamento::int as o, comprometido::int as c, pendente::int as p, aprovado::int as a, editores
         from public.admin_relatorio_campanhas() where campanha_id = $1`, [campGanhos]),
  );
  assert.deepEqual(rel, { o: 10000, c: 7501, p: 0, a: 7501, editores: 2 });
  const resumo = await as(ADMIN, () => one(`select saques_abertos_qtd, sacado_cents::int as s from public.admin_resumo_financeiro()`));
  assert.equal(resumo.saques_abertos_qtd, 0);
  assert.ok(resumo.s >= 2000);
  const saques = await as(ADMIN, () => db.query(`select situacao, chave, email from public.admin_listar_saques('pago')`));
  assert.ok(saques.rows.some((s) => s.chave === "f1@teste.local" && s.email === "f1@teste.local"));
  for (const fn of ["admin_resumo_financeiro()", "admin_relatorio_campanhas()", "admin_listar_saques()", "admin_listar_ganhos()"]) {
    await as(F1, () => assert.rejects(db.query(`select * from public.${fn}`), /Apenas administradores/));
  }
  await as(null, () => assert.rejects(db.query(`select * from public.minha_carteira()`), /permission denied/), "anon");
});

test("PIX · CPF, CNPJ, e-mail, telefone e chave aleatória são conferidos no banco", async () => {
  const n = async (tipo, chave) => (await one(`select private.normalizar_chave_pix($1, $2) as v`, [tipo, chave])).v;
  assert.equal(await n("cpf", "529.982.247-25"), "52998224725");
  assert.equal(await n("cpf", "529.982.247-24"), null);
  assert.equal(await n("cnpj", "11.222.333/0001-81"), "11222333000181");
  assert.equal(await n("cnpj", "11.222.333/0001-80"), null);
  assert.equal(await n("email", "Nome@Exemplo.com"), "nome@exemplo.com");
  assert.equal(await n("email", "sem-arroba"), null);
  assert.equal(await n("telefone", "11 3333-4444"), "+551133334444");
  assert.equal(await n("telefone", "123"), null);
  assert.equal(await n("aleatoria", "123E4567-E89B-12D3-A456-426614174000"), "123e4567-e89b-12d3-a456-426614174000");
  assert.equal(await n("aleatoria", "nao-e-uuid"), null);
});
