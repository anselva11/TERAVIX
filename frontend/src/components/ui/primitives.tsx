"use client";

import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-[#E1E6EC] bg-white shadow-[0_1px_2px_rgba(11,20,36,0.04)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-b border-[#E1E6EC] px-4 py-3",
        className
      )}
    >
      <div>
        <h3 className="text-sm font-semibold text-[#172334] tracking-tight">{title}</h3>
        {subtitle && <p className="text-xs text-[#718096] mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}) {
  const variants = {
    primary: "bg-[#21B58A] text-white hover:bg-[#187A5A] border border-transparent",
    secondary: "bg-[#142B45] text-white hover:bg-[#0B1424] border border-transparent",
    outline: "bg-white text-[#172334] border border-[#E1E6EC] hover:bg-[#F4F6F8]",
    danger: "bg-[#D9534F] text-white hover:bg-[#b83f3c] border border-transparent",
    ghost: "bg-transparent text-[#718096] hover:bg-[#F4F6F8] hover:text-[#172334] border border-transparent",
  };
  const sizes = {
    sm: "h-8 px-2.5 text-xs",
    md: "h-9 px-3.5 text-sm",
    lg: "h-10 px-4 text-sm",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider",
        className
      )}
    >
      {children}
    </span>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-md border border-[#E1E6EC] bg-white px-3 text-sm text-[#172334] placeholder:text-[#718096] focus:border-[#21B58A] focus:outline-none focus:ring-2 focus:ring-[#21B58A]/20",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-md border border-[#E1E6EC] bg-white px-3 text-sm text-[#172334] focus:border-[#21B58A] focus:outline-none focus:ring-2 focus:ring-[#21B58A]/20",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E1E6EC] bg-white px-6 py-12 text-center">
      {icon && <div className="mb-3 text-[#718096]">{icon}</div>}
      <h4 className="text-sm font-semibold text-[#172334]">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-[#718096]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-[#D9534F]/40 bg-[#D9534F]/10 px-4 py-3 text-xs font-medium text-[#B91C1C]">
      {message}
    </div>
  );
}

export function DemoModeBanner({ demoMode }: { demoMode: boolean }) {
  if (!demoMode) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-[#E4B84A]/50 bg-[#E4B84A]/12 px-4 py-2 text-xs text-[#78590C]">
      <span>
        <strong>DEMO MODE ACTIVE:</strong> Sentinel Hub credentials are not configured on the backend.
        Satellite scenes and raster calculations are generated using isolated synthetic Sentinel-2 test data
        and tagged <span className="font-mono-data font-semibold">DEMO</span>.
      </span>
    </div>
  );
}
