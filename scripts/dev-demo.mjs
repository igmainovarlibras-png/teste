// Sobe o app em MODO DEMONSTRAÇÃO (dados fictícios, sem tocar no Supabase),
// mesmo com o .env.local preenchido. Útil para testar as telas com os perfis
// "gratuito", "assinante", "vencido" e "admin". Só funciona em desenvolvimento.
import { spawn } from "node:child_process";

const child = spawn("npx", ["next", "dev"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, LABIA_FORCE_DEMO: "1" },
});
child.on("exit", (code) => process.exit(code ?? 0));
