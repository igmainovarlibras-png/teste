import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/cn";

export function FormMessage({ tone, children }: { tone: "ok" | "error"; children: React.ReactNode }) {
  const Icon = tone === "ok" ? CircleCheck : CircleAlert;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm",
        tone === "ok"
          ? "border-ok-400/30 bg-ok-900 text-ok-400"
          : "border-danger-400/30 bg-danger-900 text-danger-400",
      )}
    >
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{children}</p>
    </div>
  );
}
