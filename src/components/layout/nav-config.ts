import {
  BadgeDollarSign,
  Banknote,
  Clapperboard,
  CloudUpload,
  Coins,
  Eye,
  FileChartColumn,
  FileText,
  LayoutDashboard,
  Megaphone,
  PiggyBank,
  Receipt,
  ScrollText,
  Send,
  Settings,
  ShieldCheck,
  Trophy,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type Area = "editor" | "admin";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** false = tela ainda não construída (aparece como "em breve"). */
  ready: boolean;
};

export type NavGroup = { title: string; items: NavItem[] };

/**
 * Menu da ÁREA DO EDITOR. A plataforma é 100% gratuita: todo editor logado
 * usa todas as abas, sem plano nem pagamento.
 */
export const EDITOR_NAV: NavGroup[] = [
  {
    title: "Principal",
    items: [
      { label: "Dashboard", href: "/painel", icon: LayoutDashboard, ready: true },
      { label: "Campanhas disponíveis", href: "/painel/campanhas", icon: Megaphone, ready: true },
      { label: "Biblioteca de vídeos", href: "/painel/biblioteca", icon: Clapperboard, ready: true },
      { label: "Detalhes dos anúncios", href: "/painel/anuncios", icon: FileText, ready: true },
      { label: "Regras e requisitos", href: "/painel/regras", icon: ScrollText, ready: true },
    ],
  },
  {
    title: "Publicações",
    items: [
      { label: "Enviar publicação", href: "/painel/enviar", icon: Send, ready: true },
      { label: "Acompanhar views", href: "/painel/views", icon: Eye, ready: true },
    ],
  },
  {
    title: "Financeiro",
    items: [
      { label: "Carteira", href: "/painel/carteira", icon: Wallet, ready: true },
      { label: "Ganhos", href: "/painel/ganhos", icon: Coins, ready: true },
      { label: "Histórico de pagamentos", href: "/painel/pagamentos", icon: Receipt, ready: true },
    ],
  },
  {
    title: "Conta",
    items: [
      { label: "Ranking e conquistas", href: "/painel/ranking", icon: Trophy, ready: true },
      { label: "Perfil", href: "/painel/perfil", icon: UserRound, ready: true },
    ],
  },
];

/** Menu do PAINEL ADMINISTRATIVO (13 seções). */
export const ADMIN_NAV: NavGroup[] = [
  {
    title: "Visão geral",
    items: [{ label: "Dashboard geral", href: "/admin", icon: LayoutDashboard, ready: true }],
  },
  {
    title: "Operação",
    items: [
      { label: "Editores", href: "/admin/editores", icon: Users, ready: true },
      { label: "Campanhas", href: "/admin/campanhas", icon: Megaphone, ready: true },
      { label: "Upload de vídeos", href: "/admin/videos", icon: CloudUpload, ready: true },
      { label: "Validar publicações", href: "/admin/validacao", icon: ShieldCheck, ready: true },
      { label: "Visualizações", href: "/admin/visualizacoes", icon: Eye, ready: true },
    ],
  },
  {
    title: "Financeiro",
    items: [
      { label: "Remunerações", href: "/admin/remuneracoes", icon: BadgeDollarSign, ready: false },
      { label: "Orçamentos", href: "/admin/orcamentos", icon: PiggyBank, ready: false },
      { label: "Ganhos", href: "/admin/ganhos", icon: Coins, ready: true },
      { label: "Saques", href: "/admin/saques", icon: Banknote, ready: true },
      { label: "Relatórios financeiros", href: "/admin/relatorios", icon: FileChartColumn, ready: true },
    ],
  },
  {
    title: "Sistema",
    items: [{ label: "Configurações", href: "/admin/configuracoes", icon: Settings, ready: false }],
  },
];

export const NAV_BY_AREA: Record<Area, NavGroup[]> = { editor: EDITOR_NAV, admin: ADMIN_NAV };
