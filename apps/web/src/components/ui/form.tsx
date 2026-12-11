"use client";

/**
 * Accessible form building blocks wired to server actions.
 *
 *   <ActionForm action={createThing}>
 *     <Field name="title" label="Title" required />
 *     <SubmitButton>Save</SubmitButton>
 *   </ActionForm>
 *
 * - errors are announced in a summary (role="alert") and next to each field,
 *   with aria-invalid / aria-describedby set for assistive technology;
 * - typed values survive a failed submit;
 * - the submit button shows progress and cannot be double-submitted.
 */
import { createContext, useActionState, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { IDLE, type ActionState, type FormAction } from "@/lib/action-state";
import { cx } from "@/lib/format";

const FormStateContext = createContext<ActionState>(IDLE);

export function useFormState(): ActionState {
  return useContext(FormStateContext);
}

export function ActionForm({
  action,
  children,
  className,
  successMessage,
  resetOnSuccess = false,
  hideSummary = false,
  onSuccess,
  id,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  /** Shown when the action succeeds without redirecting. */
  successMessage?: string;
  resetOnSuccess?: boolean;
  hideSummary?: boolean;
  /** Called once each time the action succeeds without redirecting. */
  onSuccess?: (state: ActionState) => void;
  id?: string;
}) {
  const [state, formAction] = useActionState(action, IDLE);
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    if (state.ok && resetOnSuccess) formRef.current?.reset();
    if (state.ok) onSuccessRef.current?.(state);
    // Move focus to the summary so keyboard and screen-reader users land on the problem.
    if (!state.ok && state.message) summaryRef.current?.focus();
  }, [state, resetOnSuccess]);

  const fieldErrors = Object.entries(state.fields ?? {});
  return (
    <FormStateContext value={state}>
      <form ref={formRef} action={formAction} className={className} id={id} noValidate>
        {!hideSummary && !state.ok && state.message ? (
          <div
            ref={summaryRef}
            tabIndex={-1}
            role="alert"
            className="mb-5 rounded-md border border-[#7A2E36] bg-danger-soft px-4 py-3 text-danger-ink"
          >
            <p className="font-bold">{state.message}</p>
            {fieldErrors.length > 1 ? (
              <ul className="mt-1 list-disc pl-5 text-sm">
                {fieldErrors.map(([name, message]) => (
                  <li key={name}>{message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {state.ok && (state.message || successMessage) ? (
          <div role="status" className="mb-5 rounded-md border border-lime bg-lime-soft px-4 py-3 font-semibold text-success-ink">
            {state.message ?? successMessage}
          </div>
        ) : null}
        {children}
      </form>
    </FormStateContext>
  );
}

interface FieldBase {
  name: string;
  label: string;
  hint?: ReactNode;
  required?: boolean;
  defaultValue?: string | number | null;
  className?: string;
  /** Hides the visible label for compact inline controls. The label is still read by screen readers. */
  labelHidden?: boolean;
}

function useField(name: string, defaultValue: string | number | null | undefined) {
  const state = useFormState();
  const id = useId();
  const error = state.fields?.[name];
  const value = state.values?.[name] ?? (defaultValue ?? "").toString();
  return { id, error, value, hintId: `${id}-hint`, errorId: `${id}-error` };
}

function FieldFrame({
  id,
  label,
  hint,
  error,
  required,
  hintId,
  errorId,
  className,
  labelHidden,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  hintId: string;
  errorId: string;
  className?: string;
  labelHidden?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className={cx("field-label", labelHidden && "sr-only")}>
        {label}
        {required ? null : <span className="ml-1.5 font-normal text-muted-ink">(optional)</span>}
      </label>
      {children}
      {hint ? (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (hint: unknown, error: unknown, hintId: string, errorId: string) =>
  [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

export function Field({
  type = "text",
  autoComplete,
  placeholder,
  inputMode,
  min,
  max,
  step,
  maxLength,
  prefix,
  ...base
}: FieldBase & {
  type?: "text" | "email" | "password" | "url" | "number" | "date" | "datetime-local" | "search" | "tel";
  autoComplete?: string;
  placeholder?: string;
  inputMode?: "text" | "numeric" | "decimal" | "email" | "url" | "search";
  min?: number | string;
  max?: number | string;
  step?: number | string;
  maxLength?: number;
  /** A short unit shown inside the input, such as "£". */
  prefix?: string;
}) {
  const field = useField(base.name, base.defaultValue);
  return (
    <FieldFrame {...field} {...base}>
      <div className="relative">
        {prefix ? (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-semibold text-muted-ink">
            {prefix}
          </span>
        ) : null}
        <input
          id={field.id}
          name={base.name}
          type={type}
          defaultValue={type === "password" ? undefined : field.value}
          key={type === "password" ? undefined : field.value}
          required={base.required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          inputMode={inputMode}
          min={min}
          max={max}
          step={step}
          maxLength={maxLength}
          aria-invalid={field.error ? true : undefined}
          aria-describedby={describedBy(base.hint, field.error, field.hintId, field.errorId)}
          className={cx("input", prefix && "pl-8")}
        />
      </div>
    </FieldFrame>
  );
}

export function TextArea({ rows = 5, placeholder, maxLength, ...base }: FieldBase & { rows?: number; placeholder?: string; maxLength?: number }) {
  const field = useField(base.name, base.defaultValue);
  return (
    <FieldFrame {...field} {...base}>
      <textarea
        id={field.id}
        name={base.name}
        rows={rows}
        defaultValue={field.value}
        key={field.value}
        required={base.required}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={describedBy(base.hint, field.error, field.hintId, field.errorId)}
        className="input"
      />
    </FieldFrame>
  );
}

export function Select({
  options,
  placeholder,
  ...base
}: FieldBase & { options: ReadonlyArray<{ value: string; label: string; group?: string }>; placeholder?: string }) {
  const field = useField(base.name, base.defaultValue);
  const groups = new Map<string, Array<{ value: string; label: string }>>();
  for (const option of options) {
    const key = option.group ?? "";
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return (
    <FieldFrame {...field} {...base}>
      <select
        id={field.id}
        name={base.name}
        defaultValue={field.value}
        key={field.value}
        required={base.required}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={describedBy(base.hint, field.error, field.hintId, field.errorId)}
        className="input"
      >
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {[...groups.entries()].map(([group, items]) =>
          group ? (
            <optgroup key={group} label={group}>
              {items.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          ) : (
            items.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))
          ),
        )}
      </select>
    </FieldFrame>
  );
}

export function Checkbox({
  name,
  label,
  hint,
  defaultChecked,
  value = "on",
  className,
}: {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  defaultChecked?: boolean;
  value?: string;
  className?: string;
}) {
  const state = useFormState();
  const id = useId();
  const error = state.fields?.[name];
  const wasChecked = state.values ? state.values[name] === value : defaultChecked;
  return (
    <div className={className}>
      <div className="flex items-start gap-3">
        <input
          id={id}
          name={name}
          type="checkbox"
          value={value}
          defaultChecked={wasChecked}
          key={String(wasChecked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className="check"
        />
        <label htmlFor={id} className="leading-snug">
          {label}
          {hint ? (
            <span id={`${id}-hint`} className="mt-0.5 block text-sm text-muted-ink">
              {hint}
            </span>
          ) : null}
        </label>
      </div>
      {error ? (
        <p id={`${id}-error`} className="field-error ml-[34px]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  size,
  pendingLabel = "Working…",
  className,
  name,
  value,
}: {
  children: ReactNode;
  variant?: "primary" | "lime" | "secondary" | "danger" | "quiet";
  size?: "sm";
  pendingLabel?: string;
  className?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} aria-busy={pending} className={cx("btn", `btn-${variant}`, size === "sm" && "btn-sm", className)}>
      {pending ? pendingLabel : children}
    </button>
  );
}
