/**
 * ⚠️ DADOS DEMONSTRATIVOS — usuários fictícios do modo demonstração.
 * Só são usados quando o Supabase NÃO está configurado (ou no modo
 * demonstração forçado em desenvolvimento).
 */
import type { DemoPersona } from "@/lib/auth/constants";
import type { SessionUser } from "@/lib/auth/session";

export const DEMO_USERS: Record<DemoPersona, SessionUser> = {
  gratuito: {
    id: "demo-gratuito",
    name: "Editor Novo",
    email: "novo@demo.local",
    role: "editor",
    isDemo: true,
    demoPersona: "gratuito",
  },
  assinante: {
    id: "demo-assinante",
    name: "Editor Exemplo",
    email: "exemplo@demo.local",
    role: "editor",
    isDemo: true,
    demoPersona: "assinante",
  },
  vencido: {
    id: "demo-vencido",
    name: "Editor Antigo",
    email: "antigo@demo.local",
    role: "editor",
    isDemo: true,
    demoPersona: "vencido",
  },
  admin: {
    id: "demo-admin",
    name: "Admin Demonstração",
    email: "admin@demo.local",
    role: "admin",
    isDemo: true,
    demoPersona: "admin",
  },
};
