import { AppShell } from "@/components/layout/app-shell";

export default function EditorLayout({ children }: LayoutProps<"/painel">) {
  return <AppShell area="editor">{children}</AppShell>;
}
