"use client";

import { useState, type FormEvent } from "react";
import type { PlanItem, TransitLeg, TravelLocation, TripPlan } from "../lib/types";
import { CustomLocationCreator, locationName } from "./destination-form";
import { amountPattern, api, CurrencyInput, Field, FormFeedback, useSubmission } from "./ui";

export function planName(plan: TripPlan, locations: TravelLocation[]) {
  return plan.name || plan.locationIds.map(id => locationName(locations.find(l => l.id === id))).join(" / ");
}
export function planGroup(plan: TripPlan) {
  if (plan.status === "COMPLETED") return 3;
  if (!plan.startDate && !plan.endDate) return 1;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: plan.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find(p => p.type === type)?.value || "";
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  return plan.endDate && plan.endDate < today ? 2 : 0;
}
export function affectedLegIds(plan: TripPlan, itemIds: string[]) {
  const pairs = new Set(itemIds.slice(1).map((id, index) => `${itemIds[index]}:${id}`));
  return plan.legs.filter(leg => !pairs.has(`${leg.fromItemId}:${leg.toItemId}`)).map(leg => leg.id);
}
export function PlanForm({ plan, locations, initialLocationId, onLocationCreated, saved }: { plan?: TripPlan; locations: TravelLocation[]; initialLocationId?: string; onLocationCreated?: (location: TravelLocation) => void; saved: (plan: TripPlan) => void | Promise<void> }) {
  const [draft, setDraft] = useState({ name: plan?.name || "", locationIds: plan?.locationIds || (initialLocationId ? [initialLocationId] : []), startDate: plan?.startDate || "", endDate: plan?.endDate || "", timeZone: plan?.timeZone || "Asia/Shanghai", status: plan?.status || "INCOMPLETE", notes: plan?.notes || "" });
  const { busy, error, setError, submit } = useSubmission();
  function change(key: keyof typeof draft, value: string) { setDraft(current => ({ ...current, [key]: value })); }
  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.locationIds.length) { setError("至少选择一个旅行地点。"); return; }
    if (Boolean(draft.startDate) !== Boolean(draft.endDate) || (draft.startDate && draft.startDate > draft.endDate)) { setError("日期必须全部留空，或填写起始日不晚于结束日的完整区间。"); return; }
    void submit(async () => {
      const body = { ...draft, startDate: draft.startDate || null, endDate: draft.endDate || null, ...(plan ? { expectedVersion: plan.version } : {}) };
      await saved(await api<TripPlan>(plan ? `/plans/${plan.id}` : "/plans", plan ? "PATCH" : "POST", body));
    });
  }
  return <form className="form-stack" onSubmit={save}>
    <Field label="计划名称（可选）" hint="留空时按所选地点顺序显示名称。"><input value={draft.name} onChange={e => change("name", e.target.value)} placeholder="给这趟旅程起个名字" /></Field>
    <fieldset><legend>旅行地点 · 可选多个（支持勾选已有地点或自行输入确认新地点）</legend><div className="location-options">{locations.map(l => <label className="check" key={l.id}><input type="checkbox" checked={draft.locationIds.includes(l.id)} onChange={e => setDraft(current => ({ ...current, locationIds: e.target.checked ? [...current.locationIds, l.id] : current.locationIds.filter(id => id !== l.id) }))} />{locationName(l)}</label>)}</div></fieldset>
    <CustomLocationCreator
      onCreated={newLoc => {
        onLocationCreated?.(newLoc);
        setDraft(current => ({
          ...current,
          locationIds: current.locationIds.includes(newLoc.id) ? current.locationIds : [...current.locationIds, newLoc.id],
          timeZone: current.locationIds.length === 0 ? newLoc.timeZone : current.timeZone,
        }));
      }}
    />
    <div className="form-grid"><Field label="开始日期"><input type="date" value={draft.startDate} onChange={e => change("startDate", e.target.value)} /></Field><Field label="结束日期"><input type="date" value={draft.endDate} onChange={e => change("endDate", e.target.value)} /></Field></div>
    <Field label="计划时区"><input required value={draft.timeZone} onChange={e => change("timeZone", e.target.value)} placeholder="Asia/Shanghai" /></Field>
    <Field label="状态"><select value={draft.status} onChange={e => change("status", e.target.value)}><option value="INCOMPLETE">未完成</option><option value="COMPLETED">已完成</option></select></Field>
    <Field label="旅程备注"><textarea rows={4} value={draft.notes} onChange={e => change("notes", e.target.value)} /></Field>
    <FormFeedback busy={busy} error={error} />
  </form>;
}
export function ItemForm({ item, plan, saved }: { item: PlanItem; plan: TripPlan; saved: (plan: TripPlan) => void }) {
  const [draft, setDraft] = useState({ scheduledDate: item.scheduledDate || "", startTime: item.startTime || "", endTime: item.endTime || "", endDate: item.endDate || "", timeZone: item.timeZone, stayMinutes: item.stayMinutes === null ? "" : String(item.stayMinutes) });
  const { busy, error, submit } = useSubmission();
  function change(key: keyof typeof draft, value: string) { setDraft(current => ({ ...current, [key]: value })); }
  const outside = plan.startDate && plan.endDate && [draft.scheduledDate, draft.endDate].some(date => date && (date < plan.startDate! || date > plan.endDate!));
  function save(event: FormEvent) { event.preventDefault(); void submit(async () => {
    saved(await api<TripPlan>(`/plans/${plan.id}/items/${item.id}`, "PATCH", { ...draft, scheduledDate: draft.scheduledDate || null, startTime: draft.startTime || null, endTime: draft.endTime || null, endDate: draft.endDate || null, stayMinutes: draft.stayMinutes === "" ? null : Number(draft.stayMinutes), expectedVersion: plan.version }));
  }); }
  return <form className="form-stack" onSubmit={save}>
    <p className="muted">日期与时间分开维护，按条目时区解释。停留耗时独立保存，不自动调整时间段。</p>
    <div className="form-grid"><Field label="计划日期"><input type="date" value={draft.scheduledDate} onChange={e => change("scheduledDate", e.target.value)} /></Field><Field label="结束日期（跨午夜时填写）"><input type="date" value={draft.endDate} onChange={e => change("endDate", e.target.value)} /></Field><Field label="开始时间"><input type="time" value={draft.startTime} onChange={e => change("startTime", e.target.value)} /></Field><Field label="结束时间"><input type="time" value={draft.endTime} onChange={e => change("endTime", e.target.value)} /></Field></div>
    <Field label="条目时区"><input required value={draft.timeZone} onChange={e => change("timeZone", e.target.value)} /></Field>
    <Field label="预计停留（分钟，可选）"><input type="number" min={0} step={1} value={draft.stayMinutes} onChange={e => change("stayMinutes", e.target.value)} /></Field>
    {outside && <p className="notice">条目日期超出计划日期区间。请核对，仍可保存。</p>}<FormFeedback busy={busy} error={error} />
  </form>;
}
export function LegForm({ plan, fromItemId, toItemId, leg, saved }: { plan: TripPlan; fromItemId: string; toItemId: string; leg?: TransitLeg; saved: (plan: TripPlan) => void }) {
  const [draft, setDraft] = useState({ durationMinutes: String(leg?.durationMinutes ?? ""), transportMode: leg?.transportMode || "", costAmount: leg?.costAmount || "", costCurrency: leg?.costCurrency || "" });
  const { busy, error, setError, submit } = useSubmission();
  function change(key: keyof typeof draft, value: string) { setDraft(current => ({ ...current, [key]: value })); }
  function save(event: FormEvent) {
    event.preventDefault();
    if (Boolean(draft.costAmount) !== Boolean(draft.costCurrency)) { setError("费用金额和币种需同时填写，或同时留空。"); return; }
    void submit(async () => saved(await api<TripPlan>(`/plans/${plan.id}/legs/${fromItemId}/${toItemId}`, "PUT", { expectedVersion: plan.version, durationMinutes: Number(draft.durationMinutes), transportMode: draft.transportMode, costAmount: draft.costAmount || null, costCurrency: draft.costCurrency || null })));
  }
  return <form className="form-stack" onSubmit={save}>
    <p className="muted">仅维护这两个相邻条目之间的单向交通，不自动估算路线。</p>
    <Field label="交通耗时（分钟）"><input type="number" required min={0} step={1} value={draft.durationMinutes} onChange={e => change("durationMinutes", e.target.value)} /></Field>
    <Field label="交通方式（可选）"><input value={draft.transportMode} onChange={e => change("transportMode", e.target.value)} placeholder="步行 / 电车 / 出租车…" /></Field>
    <div className="form-grid"><Field label="费用金额（可选）"><input inputMode="decimal" pattern={amountPattern} value={draft.costAmount} onChange={e => change("costAmount", e.target.value)} /></Field><Field label="费用币种（可选）"><CurrencyInput required={false} value={draft.costCurrency} onChange={value => change("costCurrency", value)} /></Field></div>
    <FormFeedback busy={busy} error={error} />
  </form>;
}
