"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(`/api/v1${path}`, {
    method, credentials: "same-origin", cache: "no-store",
    headers: body !== undefined && !form ? { "Content-Type": "application/json" } : undefined,
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "服务暂不可用，请重试。" }));
    const fields = error.fieldErrors ? Object.entries(error.fieldErrors).map(([key, value]) => `${key}：${Array.isArray(value) ? value.join("、") : String(value)}`).join("；") : "";
    throw new ApiError(response.status, response.status === 409 ? "数据已在其他地方更新。请刷新数据后重新编辑并重试；当前输入仍保留。" : `${error.message || "请求失败"}${fields ? `（${fields}）` : ""}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><span aria-hidden="true">✧</span><h3>{title}</h3>{children}</div>;
}
export function Dialog({ title, children, close, wide = false }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className="overlay" aria-label={title} onCancel={event => { event.preventDefault(); close(); }}><section className={wide ? "dialog dialog-wide" : "dialog"}><header className="section-heading"><h2>{title}</h2><button type="button" className="icon-button" onClick={close} aria-label="关闭" autoFocus>×</button></header>{children}</section></dialog>;
}
export function useSubmission() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "请求失败，请重试。"); }
    finally { setBusy(false); }
  }
  return { busy, error, setError, submit };
}
export function FormFeedback({ busy, error }: { busy: boolean; error: string }) {
  return <>{error && <p className="error" role="alert">{error}</p>}<button className="primary" type="submit" disabled={busy}>{busy ? "正在保存…" : "保存"}</button></>;
}
export const amountPattern = "[0-9]+(\\.[0-9]+)?";
export const currencies = ["CNY", "JPY", "USD", "EUR", "GBP", "HKD", "TWD", "KRW", "AUD", "CAD", "CHF", "SGD", "THB"];
export function CurrencyInput({ value, onChange, required = true }: { value: string; onChange: (value: string) => void; required?: boolean }) {
  return <input value={value} onChange={e => onChange(e.target.value.toUpperCase())} placeholder="CNY / JPY / USD / EUR" required={required} pattern="[A-Z]{3}" maxLength={3} list="currency-codes" aria-label="币种" />;
}
