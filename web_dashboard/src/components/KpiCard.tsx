import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone?: "blue" | "green" | "amber" | "red" | "slate";
  helper?: string;
}

const TONE_MAP = {
  blue: "bg-blue-50 text-thf-blue",
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-700",
  slate: "bg-slate-100 text-slate-700",
};

export function KpiCard({ label, value, icon, tone = "blue", helper }: KpiCardProps) {
  return (
    <div className="thf-card flex items-start justify-between p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
        {helper && <p className="mt-1 text-xs text-slate-500">{helper}</p>}
      </div>
      <div className={cn("flex h-11 w-11 items-center justify-center rounded-xl", TONE_MAP[tone])}>
        {icon}
      </div>
    </div>
  );
}
