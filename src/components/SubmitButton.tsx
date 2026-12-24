"use client";

import { useFormStatus } from "react-dom";

const VARIANTS = {
  primary: "rounded-lg bg-rose-600 px-4 py-3 font-semibold text-white hover:bg-rose-700",
  dark: "rounded-lg bg-gray-900 px-4 py-3 font-semibold text-white hover:bg-black",
  secondary: "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50",
  success: "rounded-lg bg-green-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-700",
  danger: "rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50",
};

export function SubmitButton({
  children,
  pendingText,
  className = "",
  variant = "primary",
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  variant?: keyof typeof VARIANTS;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`transition disabled:cursor-wait disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
    >
      {pending ? (pendingText ?? "Please wait…") : children}
    </button>
  );
}
