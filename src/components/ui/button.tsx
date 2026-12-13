import * as React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-emerald-700 text-white hover:bg-emerald-800 active:bg-emerald-900 disabled:bg-slate-300 disabled:text-slate-600",
      secondary:
        "bg-slate-900 text-white hover:bg-slate-800 active:bg-slate-950 disabled:bg-slate-300 disabled:text-slate-600",
      outline:
        "border border-slate-500 bg-white text-slate-800 hover:bg-slate-100 active:bg-slate-200 disabled:border-slate-300 disabled:text-slate-500",
      danger:
        "bg-rose-700 text-white hover:bg-rose-800 active:bg-rose-900 disabled:bg-slate-300 disabled:text-slate-600",
      ghost:
        "text-slate-700 hover:bg-slate-200/70 active:bg-slate-200 disabled:text-slate-400",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "min-h-11 px-3.5 text-xs rounded-lg",
      md: "min-h-11 px-4 text-sm rounded-xl",
      lg: "min-h-12 px-5 text-base rounded-xl",
    };

    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-semibold transition-colors",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
