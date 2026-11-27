import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { agoraISO, formatDataHoraBR, paraDataLocal } from "@/lib/dates";
import { movimentosDoPeriodo, relatorioCampanhas } from "@/lib/finance/admin";
import { celulaCsv, reaisCsv, resolverPeriodo } from "@/lib/finance/periodo";

/**
 * Exportação em CSV (abre no Excel/Planilhas). SÓ admin — confere no servidor.
 *   ?tipo=campanhas                 → orçamento por campanha
 *   ?tipo=movimentos&de=…&ate=…     → ganhos aprovados e saques pagos no período
 * Separador ";" e vírgula decimal (padrão brasileiro).
 */
export async function GET(request: NextRequest) {
  await requireAdmin();
  const q = request.nextUrl.searchParams;
  const tipo = q.get("tipo");
  const linhas: string[] = [];
  let nome = "relatorio";

  if (tipo === "campanhas") {
    nome = `orcamento-campanhas-${paraDataLocal(agoraISO())}`;
    linhas.push(["Campanha", "Situação", "Orçamento (R$)", "Pendente (R$)", "Aprovado (R$)", "Disponível (R$)", "Editores", "Publicações"].map(celulaCsv).join(";"));
    for (const c of await relatorioCampanhas()) {
      linhas.push(
        [celulaCsv(c.nome), celulaCsv(c.situacao), reaisCsv(c.orcamento), reaisCsv(c.pendente), reaisCsv(c.aprovado), reaisCsv(c.disponivel), c.editores, c.publicacoes].join(";"),
      );
    }
  } else if (tipo === "movimentos") {
    const p = resolverPeriodo({ de: q.get("de") ?? undefined, ate: q.get("ate") ?? undefined }, paraDataLocal(agoraISO()));
    nome = `movimentos-${p.inicio}-a-${p.fim}`;
    linhas.push(["Data", "Tipo", "Editor", "Detalhe", "Código do Pix", "Valor (R$)"].map(celulaCsv).join(";"));
    for (const m of await movimentosDoPeriodo(p.inicioISO, p.fimISO)) {
      linhas.push(
        [
          celulaCsv(formatDataHoraBR(m.em)),
          celulaCsv(m.tipo === "saque_pago" ? "Saque pago" : "Ganho aprovado"),
          celulaCsv(m.editor),
          celulaCsv(m.descricao),
          celulaCsv(m.referencia),
          reaisCsv(m.valor),
        ].join(";"),
      );
    }
  } else {
    return new Response("Tipo de relatório inválido.", { status: 400 });
  }

  // "﻿" faz o Excel abrir os acentos certinho.
  return new Response(`﻿${linhas.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nome}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
