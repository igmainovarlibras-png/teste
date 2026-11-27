import type { BadgeTone } from "@/components/ui/badge";

/**
 * REGRAS DE DINHEIRO — espelho do banco para a tela.
 * A regra que vale é SEMPRE a do banco (migração ganhos_carteira_saques):
 * aqui só repetimos para avisar o editor/admin antes de enviar.
 */

/** Saque mínimo decidido pelo dono (o banco guarda em app_settings). */
export const SAQUE_MINIMO_CENTAVOS = 2000;

export type TipoChavePix = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

export const TIPOS_CHAVE_PIX: { id: TipoChavePix; label: string; placeholder: string }[] = [
  { id: "cpf", label: "CPF", placeholder: "000.000.000-00" },
  { id: "cnpj", label: "CNPJ", placeholder: "00.000.000/0000-00" },
  { id: "email", label: "E-mail", placeholder: "voce@exemplo.com" },
  { id: "telefone", label: "Celular", placeholder: "(11) 98765-4321" },
  { id: "aleatoria", label: "Chave aleatória", placeholder: "123e4567-e89b-12d3-a456-426614174000" },
];

export const ROTULO_TIPO_CHAVE: Record<TipoChavePix, string> = {
  cpf: "CPF",
  cnpj: "CNPJ",
  email: "E-mail",
  telefone: "Celular",
  aleatoria: "Chave aleatória",
};

export function ehTipoChavePix(v: string): v is TipoChavePix {
  return TIPOS_CHAVE_PIX.some((t) => t.id === v);
}

const soDigitos = (s: string) => s.replace(/\D/g, "");

export function cpfValido(cpf: string): boolean {
  const d = soDigitos(cpf);
  if (!/^\d{11}$/.test(d) || d === d[0].repeat(11)) return false;
  const n = [...d].map(Number);
  const dv = (ate: number) => {
    let s = 0;
    for (let i = 0; i < ate; i++) s += n[i] * (ate + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === n[9] && dv(10) === n[10];
}

export function cnpjValido(cnpj: string): boolean {
  const d = soDigitos(cnpj);
  if (!/^\d{14}$/.test(d) || d === d[0].repeat(14)) return false;
  const n = [...d].map(Number);
  const dv = (pesos: number[]) => {
    const s = pesos.reduce((acc, p, i) => acc + n[i] * p, 0) % 11;
    return s < 2 ? 0 : 11 - s;
  };
  return dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === n[12] && dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === n[13];
}

/** Mesmo formato que o banco grava (ou null se a chave não serve para o tipo). */
export function normalizarChavePix(tipo: TipoChavePix, chave: string): string | null {
  const texto = chave.trim();
  if (tipo === "cpf") return cpfValido(texto) ? soDigitos(texto) : null;
  if (tipo === "cnpj") return cnpjValido(texto) ? soDigitos(texto) : null;
  if (tipo === "email") {
    const e = texto.toLowerCase();
    return e.length <= 77 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
  }
  if (tipo === "telefone") {
    let d = soDigitos(texto);
    if (d.length === 10 || d.length === 11) d = `55${d}`;
    return /^55[1-9]\d9?\d{8}$/.test(d) ? `+${d}` : null;
  }
  const a = texto.toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(a) ? a : null;
}

/** Chave Pix para mostrar na tela ("529.982.247-25", "+55 (11) 98765-4321"…). */
export function formatarChavePix(tipo: string, chave: string): string {
  if (tipo === "cpf" && /^\d{11}$/.test(chave)) return chave.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (tipo === "cnpj" && /^\d{14}$/.test(chave)) {
    return chave.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  }
  if (tipo === "telefone" && /^\+55\d{10,11}$/.test(chave)) {
    const d = chave.slice(3);
    return `+55 (${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`;
  }
  return chave;
}

/**
 * "20" · "20,00" · "R$ 1.234,56" · "1234.5" → centavos (inteiro).
 * Recusa negativos, mais de 2 casas e valores absurdos.
 */
export function parseReais(entrada: string): number | null {
  let t = entrada.replace(/R\$|\s/gi, "");
  if (t === "") return null;
  if (t.includes(",")) {
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, ""); // "1.234" = mil duzentos e trinta e quatro
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [inteiro, frac = ""] = t.split(".");
  const centavos = Number(inteiro) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(centavos) && centavos <= 100_000_000 ? centavos : null;
}

/* ------------------------------ Rótulos ------------------------------ */

export type SituacaoGanho = "pendente" | "aprovado" | "pago" | "cancelado";
export type SituacaoSaque = "solicitado" | "aprovado" | "pago" | "recusado";
export type TipoMovimento = "credito_ganho" | "debito_saque" | "estorno_saque" | "ajuste_admin";

export const ROTULO_GANHO: Record<SituacaoGanho, { label: string; tone: BadgeTone; explicacao: string }> = {
  pendente: { label: "Pendente", tone: "warn", explicacao: "Calculado e reservado. Entra no saldo quando a equipe aprovar." },
  aprovado: { label: "Aprovado", tone: "ok", explicacao: "Já está no seu saldo disponível." },
  pago: { label: "Pago", tone: "ok", explicacao: "Já está no seu saldo disponível." },
  cancelado: { label: "Cancelado", tone: "neutral", explicacao: "A equipe cancelou este cálculo (veja o motivo)." },
};

export const ROTULO_SAQUE: Record<SituacaoSaque, { label: string; tone: BadgeTone }> = {
  solicitado: { label: "Aguardando pagamento", tone: "warn" },
  aprovado: { label: "Aguardando pagamento", tone: "warn" },
  pago: { label: "Pago", tone: "ok" },
  recusado: { label: "Não pago (valor devolvido)", tone: "neutral" },
};

export const ROTULO_MOVIMENTO: Record<TipoMovimento, string> = {
  credito_ganho: "Ganho aprovado",
  debito_saque: "Pedido de saque",
  estorno_saque: "Saque devolvido ao saldo",
  ajuste_admin: "Ajuste da equipe",
};

/** Por que uma publicação não gera ganho agora (prévia do admin). */
export const ROTULO_MOTIVO: Record<string, { label: string; tone: BadgeTone }> = {
  pronto: { label: "Pronto para calcular", tone: "gold" },
  sem_conferencia: { label: "Sem conferência", tone: "neutral" },
  abaixo_da_meta: { label: "Abaixo da meta mínima", tone: "neutral" },
  sem_aumento: { label: "Nada novo", tone: "neutral" },
  valor_pequeno: { label: "Menos de 1 centavo novo", tone: "neutral" },
  divergente: { label: "Divergência aberta", tone: "warn" },
  views_cairam: { label: "Views abaixo do já calculado", tone: "danger" },
  cancelado_nesta_leitura: { label: "Cancelado: aguarda nova conferência", tone: "neutral" },
  orcamento_esgotado: { label: "Orçamento esgotado", tone: "info" },
  limite_atingido: { label: "Limite individual atingido", tone: "info" },
  propria: { label: "Publicação sua (outro admin calcula)", tone: "neutral" },
  nao_aprovada: { label: "Não aprovada", tone: "neutral" },
};

export const ROTULO_LIMITE: Record<string, string> = {
  orcamento: "limitado pelo orçamento da campanha",
  limite_individual: "limitado pelo limite individual",
};
