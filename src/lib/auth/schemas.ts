import { z } from "zod";

/** Regras de validação dos formulários (usadas no servidor). */

export const loginSchema = z.object({
  email: z.email("Informe um e-mail válido.").max(254),
  senha: z.string().min(1, "Informe sua senha.").max(72),
});

export const signupSchema = z
  .object({
    nome: z
      .string()
      .trim()
      .min(3, "Digite seu nome completo.")
      .max(80, "Use no máximo 80 caracteres."),
    email: z.email("Informe um e-mail válido.").max(254),
    senha: z
      .string()
      .min(8, "Use pelo menos 8 caracteres.")
      .max(72, "Use no máximo 72 caracteres.")
      .regex(/[A-Za-zÀ-ÿ]/, "Inclua pelo menos uma letra.")
      .regex(/\d/, "Inclua pelo menos um número."),
    confirmarSenha: z.string(),
    termos: z.literal("on", { error: "Você precisa aceitar os termos para continuar." }),
  })
  .refine((d) => d.senha === d.confirmarSenha, {
    path: ["confirmarSenha"],
    message: "As senhas não são iguais.",
  });

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Partial<Record<string, string>>;
  values?: Partial<Record<string, string>>;
};

/** Pega só a primeira mensagem de erro de cada campo. */
export function fieldErrors(error: z.ZodError): Partial<Record<string, string>> {
  const flat = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
  return Object.fromEntries(
    Object.entries(flat).map(([campo, msgs]) => [campo, msgs?.[0]]),
  );
}
