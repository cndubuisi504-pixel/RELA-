"use client";

import { useId, useState, type InputHTMLAttributes } from "react";

function EyeIcon({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499A10.75 10.75 0 0 1 2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 2.899-4.26" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  showPasswordToggle?: boolean;
};

export function Field({
  label,
  hint,
  error,
  className = "",
  id,
  type = "text",
  showPasswordToggle = true,
  ...props
}: FieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const isPassword = type === "password";
  const [showPassword, setShowPassword] = useState(false);

  const describedBy = [hint ? `${fieldId}-hint` : null, error ? `${fieldId}-error` : null]
    .filter(Boolean)
    .join(" ");

  const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

  return (
    <div>
      <label htmlFor={fieldId} className="mb-1.5 block text-[13.5px] font-medium text-ink">
        {label}
        {props.required && <span className="ml-0.5 text-[var(--accent-text)]">*</span>}
      </label>
      <div className="relative flex items-center">
        <input
          id={fieldId}
          type={resolvedType}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            "min-h-12 w-full rounded-xl border bg-surface px-3.5 text-[15.5px] text-ink",
            "placeholder:text-ink-3/70 transition-colors",
            isPassword && showPasswordToggle ? "pr-11" : "",
            error ? "border-[var(--danger)]" : "border-line hover:border-[var(--border-strong)]",
            className,
          ].join(" ")}
          {...props}
        />
        {isPassword && showPasswordToggle && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            title={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 rounded-lg p-1.5 text-ink-3 hover:text-ink hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] active:scale-95 transition-all cursor-pointer"
          >
            {showPassword ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
          </button>
        )}
      </div>
      {hint && !error && (
        <p id={`${fieldId}-hint`} className="mt-1.5 text-[12.5px] leading-snug text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fieldId}-error`} className="mt-1.5 text-[12.5px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextArea({
  label,
  hint,
  error,
  rows = 3,
  className = "",
  id,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string }) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = [hint ? `${fieldId}-hint` : null, error ? `${fieldId}-error` : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div>
      <label htmlFor={fieldId} className="mb-1.5 block text-[13.5px] font-medium text-ink">
        {label}
        {props.required && <span className="ml-0.5 text-[var(--accent-text)]">*</span>}
      </label>
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={[
          "w-full rounded-xl border bg-surface px-3.5 py-3 text-[15.5px] leading-relaxed text-ink transition-colors placeholder:text-ink-3/70",
          error ? "border-[var(--danger)]" : "border-line hover:border-[var(--border-strong)]",
          className,
        ].join(" ")}
        {...props}
      />
      {hint && !error && (
        <p id={`${fieldId}-hint`} className="mt-1.5 text-[12.5px] leading-snug text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${fieldId}-error`} className="mt-1.5 text-[12.5px] font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
