"use client";

import React, { useEffect } from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";

export interface ToastMessage {
  id: string;
  type: "success" | "error";
  text: string;
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((t) => setTimeout(() => onDismiss(t.id), 4500));
    return () => timers.forEach(clearTimeout);
  }, [toasts, onDismiss]);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-center gap-2.5 rounded-md border px-3.5 py-2.5 text-xs font-medium shadow-lg ${
            t.type === "success"
              ? "border-[#21B58A]/40 bg-[#0B1424] text-white"
              : "border-[#D9534F]/50 bg-[#0B1424] text-[#FCA5A5]"
          }`}
        >
          {t.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-[#21B58A] shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-[#D9534F] shrink-0" />
          )}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => onDismiss(t.id)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
