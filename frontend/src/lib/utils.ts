import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(val);
}

export function formatHectares(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(val)} ha`;
}

export function getStatusColor(status: string): string {
  switch (status.toUpperCase()) {
    case "HEALTHY":
    case "HIGH":
    case "IMPROVEMENT":
      return "#21B58A";
    case "MODERATE":
    case "GOOD":
    case "STABLE":
      return "#E4B84A";
    case "WARNING":
    case "MIXED":
      return "#E58B45";
    case "CRITICAL":
    case "DECLINE":
    case "LOW_CLOUD_AFFECTED":
      return "#D9534F";
    default:
      return "#718096";
  }
}

export function getStatusBadgeClasses(status: string): string {
  switch (status.toUpperCase()) {
    case "HEALTHY":
    case "HIGH":
    case "IMPROVEMENT":
      return "bg-[#21B58A]/12 text-[#187A5A] border-[#21B58A]/30";
    case "MODERATE":
    case "GOOD":
    case "STABLE":
      return "bg-[#E4B84A]/15 text-[#9A7414] border-[#E4B84A]/40";
    case "WARNING":
    case "MIXED":
      return "bg-[#E58B45]/15 text-[#B45309] border-[#E58B45]/40";
    case "CRITICAL":
    case "DECLINE":
      return "bg-[#D9534F]/15 text-[#B91C1C] border-[#D9534F]/40";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}
