"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import type { Destination, PlanItem, TravelLocation, TripPlan } from "../lib/types";
import { CATEGORIES } from "../lib/types";
import { DestinationForm, locationName } from "../components/destination-form";
import { MapOverview, locationSourceBadge, type MapInitialDraft } from "../components/map-view";
import { affectedLegIds, ItemForm, LegForm, planGroup, planName, PlanForm } from "../components/plan-forms";
import { ImageUpload } from "../components/image-upload";
import { api, ApiError, currencies, Dialog, Empty, Field, useSubmission } from "../components/ui";

type Tab = "destinations" | "plans" | "map";
type Editor = { kind: "destination"; destination?: Destination; initialCoordinates?: MapInitialDraft } | { kind: "plan"; plan?: TripPlan; destination?: Destination } | { kind: "item"; plan: TripPlan; item: PlanItem } | { kind: "leg"; plan: TripPlan; fromItemId: string; toItemId: string } | { kind: "add"; destination?: Destination; plan?: TripPlan };
const groupNames = ["即将出发 · 进行中", "尚未定下日期", "过去的未完成旅程", "已完成的旅程"];
const categoryIcons: Record<string, string> = { 美食: "🍜", 景点: "🌿", 活动: "🎟", 购物: "🛍", 其他: "✦" };

function BrandLogo() {
  const uid = useId();
  const paperId = `${uid}-paper`;
  const goldId = `${uid}-gold`;
  const engineId = `${uid}-engine`;
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="20 20 216 216" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={paperId} x1="36" y1="48" x2="220" y2="208" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fffdf9" />
            <stop offset="100%" stopColor="#f6e7d2" />
          </linearGradient>
          <linearGradient id={goldId} x1="36" y1="48" x2="220" y2="208" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f2cf88" />
            <stop offset="50%" stopColor="#dfb05c" />
            <stop offset="100%" stopColor="#ad782c" />
          </linearGradient>
          <linearGradient id={engineId} x1="62" y1="104" x2="156" y2="156" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#554171" />
            <stop offset="60%" stopColor="#3b2854" />
            <stop offset="100%" stopColor="#2a1b3d" />
          </linearGradient>
        </defs>
        <g transform="rotate(-7 128 128)">
          <path d="M32 64C32 57.3726 37.3726 52 44 52H212C218.627 52 224 57.3726 224 64V108C213 108 204 117 204 128C204 139 213 148 224 148V192C224 198.627 218.627 204 212 204H44C37.3726 204 32 198.627 32 192V148C43 148 52 139 52 128C52 117 43 108 32 108V64Z" fill={`url(#${paperId})`} stroke={`url(#${goldId})`} strokeWidth="4" />
          <rect x="44" y="62" width="168" height="132" rx="6" stroke="#c85679" strokeOpacity="0.5" strokeWidth="1.6" strokeDasharray="4 3" />
          <line x1="178" y1="62" x2="178" y2="194" stroke="#c85679" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="5 4" />
          <circle cx="110" cy="128" r="46" fill="#faedf3" stroke="#c85679" strokeWidth="2" />
          <ellipse cx="110" cy="128" rx="24" ry="46" stroke="#c85679" strokeOpacity="0.3" strokeWidth="1.3" />
          <path d="M66 112Q110 124 154 112M66 144Q110 132 154 144" stroke="#c85679" strokeOpacity="0.3" strokeWidth="1.3" />
          <path d="M128 100C118 88 96 86 76 94C92 94 108 96 122 103Z" fill="#c85679" opacity="0.85" />
          <path d="M116 94C102 82 82 82 66 90" stroke={`url(#${goldId})`} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M80 77L82.5 84.5L90 87L82.5 89.5L80 97L77.5 89.5L70 87L77.5 84.5L80 77Z" fill="#c85679" />
          <circle cx="98" cy="84" r="2.4" fill="#dfb05c" />
          <path d="M62 112H94V119H104C105 113 113 113 114 119H124L122 101H134L131 119H138C141 119 143 121 143 125V138H148L157 150H138V142H66V115H62V112Z" fill={`url(#${engineId})`} />
          <rect x="72" y="118" width="15" height="11" rx="2" fill="#fffdf9" stroke={`url(#${goldId})`} strokeWidth="1.5" />
          <line x1="66" y1="134" x2="142" y2="134" stroke="#ed90ba" strokeWidth="2.4" />
          <line x1="101" y1="119" x2="101" y2="141" stroke={`url(#${goldId})`} strokeWidth="1.7" />
          <line x1="118" y1="119" x2="118" y2="141" stroke={`url(#${goldId})`} strokeWidth="1.7" />
          <line x1="134" y1="119" x2="134" y2="141" stroke={`url(#${goldId})`} strokeWidth="1.7" />
          <line x1="121" y1="101" x2="135" y2="101" stroke={`url(#${goldId})`} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="144" cy="125" r="3.2" fill="#dfb05c" />
          <path d="M142 140L147 149M146 140L152 149" stroke={`url(#${goldId})`} strokeWidth="1.5" />
          <circle cx="78" cy="147" r="8.5" fill="#3b2854" stroke={`url(#${goldId})`} strokeWidth="2.4" />
          <circle cx="78" cy="147" r="3" fill="#c85679" />
          <circle cx="98" cy="147" r="8.5" fill="#3b2854" stroke={`url(#${goldId})`} strokeWidth="2.4" />
          <circle cx="98" cy="147" r="3" fill="#c85679" />
          <circle cx="117" cy="148.5" r="6.5" fill="#3b2854" stroke={`url(#${goldId})`} strokeWidth="2.2" />
          <circle cx="132" cy="148.5" r="6.5" fill="#3b2854" stroke={`url(#${goldId})`} strokeWidth="2.2" />
          <line x1="74" y1="147" x2="120" y2="148" stroke="#fffdf9" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M56 156Q110 150 162 156" stroke={`url(#${goldId})`} strokeWidth="3.8" strokeLinecap="round" />
          <circle cx="195" cy="94" r="11" stroke="#c85679" strokeWidth="2.2" />
          <path d="M195 86L197.2 91.8L203 94L197.2 96.2L195 102L192.8 96.2L187 94L192.8 91.8L195 86Z" fill="#c85679" />
          <line x1="187" y1="122" x2="203" y2="122" stroke="#554171" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="187" y1="132" x2="203" y2="132" stroke="#c85679" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="187" y1="142" x2="199" y2="142" stroke="#554171" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      </svg>
    </span>
  );
}

export default function Home() {
  const [username, setUsername] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [locations, setLocations] = useState<TravelLocation[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [plans, setPlans] = useState<TripPlan[]>([]);
  const [tab, setTab] = useState<Tab>("destinations");
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [locationFilter, setLocationFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [visitedFilter, setVisitedFilter] = useState("");
  const [archived, setArchived] = useState(false);
  const [notice, setNotice] = useState("");
  const { busy, error, submit } = useSubmission();
  const load = useCallback(async () => {
    const [nextLocations, nextDestinations, nextPlans] = await Promise.all([api<TravelLocation[]>("/locations"), api<Destination[]>("/destinations"), api<TripPlan[]>("/plans")]);
    setLocations(nextLocations); setDestinations(nextDestinations); setPlans(nextPlans);
  }, []);
  useEffect(() => {
    let active = true;
    void (async () => {
      try { const me = await api<{ username: string }>("/me"); if (active) { setUsername(me.username); await submit(load); } }
      catch (e) { if (active && (!(e instanceof ApiError) || e.status !== 401)) await submit(async () => { throw e; }); }
      finally { if (active) setInitializing(false); }
    })();
    return () => { active = false; };
    // Initial session is checked once; subsequent refreshes are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  function updateDestination(destination: Destination) {
    setDestinations(current => current.some(d => d.id === destination.id) ? current.map(d => d.id === destination.id ? destination : d) : [...current, destination]);
  }
  function updatePlan(plan: TripPlan) {
    setPlans(current => current.some(p => p.id === plan.id) ? current.map(p => p.id === plan.id ? plan : p) : [...current, plan]);
  }
  function updateLocation(loc: TravelLocation) {
    setLocations(current => current.some(l => l.id === loc.id) ? current.map(l => l.id === loc.id ? loc : l) : [...current, loc]);
  }
  function showDestination(id: string) { setTab("destinations"); setDestinationId(id); setPlanId(null); }
  function showPlan(id: string) { setTab("plans"); setPlanId(id); setDestinationId(null); }
  function navigate(next: Tab) { setTab(next); setDestinationId(null); setPlanId(null); }
  function logout() {
    void submit(async () => {
      await api("/auth/logout", "POST", {});
      setUsername(null); setDestinations([]); setPlans([]); setLocations([]); setEditor(null);
      setDestinationId(null); setPlanId(null); setNotice("");
    });
  }
  async function addDestination(plan: TripPlan, destination: Destination) {
    if (destination.isArchived) throw new Error("归档目的地不能新加入计划，请先取消归档。");
    let current = plan;
    if (!current.locationIds.includes(destination.locationId)) {
      if (!window.confirm(`「${destination.name}」不在此计划的旅行地点范围内。是否明确扩展计划，加入「${locationName(locations.find(l => l.id === destination.locationId))}」后添加目的地？`)) return false;
      current = await api<TripPlan>(`/plans/${current.id}`, "PATCH", { locationIds: [...current.locationIds, destination.locationId], expectedVersion: current.version });
      updatePlan(current);
      setNotice("计划地点范围已扩展。如果添加失败，可保留输入并重试。");
    }
    const result = await api<TripPlan>(`/plans/${current.id}/items`, "POST", { destinationId: destination.id, expectedVersion: current.version });
    updatePlan(result); setNotice("目的地已加入计划，重复条目按独立行程维护。");
    return true;
  }
  function toggleDestination(destination: Destination, field: "isArchived" | "isVisited") {
    void submit(async () => { updateDestination(await api<Destination>(`/destinations/${destination.id}`, "PATCH", { [field]: !destination[field], expectedVersion: destination.version })); setNotice("目的地状态已保存。"); });
  }
  function reorder(plan: TripPlan, index: number, offset: number) {
    const ids = plan.items.map(item => item.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    const affected = affectedLegIds(plan, ids);
    if (affected.length && !window.confirm(`调整顺序将清除 ${affected.length} 段不再保持相同方向相邻的交通信息。确定继续？`)) return;
    void submit(async () => { updatePlan(await api<TripPlan>(`/plans/${plan.id}/item-order`, "PUT", { itemIds: ids, expectedVersion: plan.version, confirmedAffectedLegIds: affected })); setNotice("条目顺序已保存。"); });
  }
  function removeItem(plan: TripPlan, item: PlanItem) {
    const ids = plan.items.filter(i => i.id !== item.id).map(i => i.id);
    const affected = affectedLegIds(plan, ids);
    if (!window.confirm(affected.length ? `移除此条目将清除 ${affected.length} 段受影响交通信息。确定继续？` : "确定从计划移除此条目？目的地本身不会删除。")) return;
    void submit(async () => { updatePlan(await api<TripPlan>(`/plans/${plan.id}/items/${item.id}`, "DELETE", { expectedVersion: plan.version, confirmedAffectedLegIds: affected })); setNotice("已移除计划条目，目的地仍保留。"); });
  }
  const destination = destinations.find(d => d.id === destinationId);
  const plan = plans.find(p => p.id === planId);
  function inLocationScope(id: string, selected: string): boolean {
    if (!selected || id === selected) return true;
    const seen = new Set<string>(); let current = locations.find(l => l.id === id);
    while (current?.parentId && !seen.has(current.id)) { seen.add(current.id); if (current.parentId === selected) return true; current = locations.find(l => l.id === current?.parentId); }
    return false;
  }
  const filtered = destinations.filter(d => d.isArchived === archived && inLocationScope(d.locationId, locationFilter) && (!categoryFilter || d.category === categoryFilter) && (!visitedFilter || d.isVisited === (visitedFilter === "visited")));
  const mapDestinations = destinations.filter(d => !d.isArchived && inLocationScope(d.locationId, locationFilter) && (!categoryFilter || d.category === categoryFilter) && (!visitedFilter || d.isVisited === (visitedFilter === "visited")));

  if (initializing) return <main className="loading-screen"><BrandLogo /><p>正在检票登车，翻开你的梦色列车手帐…</p></main>;
  if (!username) return <><Login onLogin={async name => { setUsername(name); await submit(load); }} />{error && <div className="login-error error" role="alert">{error}<button onClick={() => window.location.reload()}>重试</button></div>}</>;

  return <div className="app-shell">
    <aside className="sidebar"><a className="brand" href="/" aria-label="梦色列车首页"><BrandLogo /><span>梦色列车<small>Little trip around the world</small></span></a>
      <nav aria-label="主导航">{([['destinations', '◈', '目的地'], ['plans', '▤', '旅行计划'], ['map', '⌖', '地图']] as const).map(([key, icon, label]) => <button key={key} className={tab === key ? "nav-button active" : "nav-button"} onClick={() => navigate(key)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav>
      <div className="sidebar-note"><span>✦</span><p>汽笛轻响，星光漫过车窗，<br />下一站去往心动的远方。</p></div>
      <div className="account"><span className="avatar">{username.slice(0, 1)}</span><span>{username}<small>梦色列车乘车证</small></span><button className="icon-button" aria-label="退出登录" disabled={busy} onClick={logout}>退出</button></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><span className="topbar-brand"><strong>梦色列车</strong> <span className="topbar-sub">Little trip around the world</span> <span className="muted">/ {tab === "destinations" ? "目的地" : tab === "plans" ? "旅行计划" : "地图"}</span></span><div className="topbar-actions"><button className="secondary" disabled={busy} onClick={() => void submit(async () => { await load(); setNotice("已从服务端刷新。打开的表单输入保留；冲突时请关闭表单后重新编辑。"); })}>{busy ? "同步中…" : "↻ 刷新数据"}</button><button className="mobile-logout icon-button" disabled={busy} onClick={logout} aria-label={`退出账号 ${username}`}>退出</button></div></header>
      {error && <div className="error" role="alert">{error}</div>}{notice && <div className="success" role="status">{notice}<button className="icon-button" onClick={() => setNotice("")} aria-label="关闭提示">×</button></div>}
      {tab === "map" ? (
        <MapOverview
          destinations={mapDestinations}
          locations={locations}
          selectedLocationId={locationFilter}
          categoryFilter={categoryFilter}
          visitedFilter={visitedFilter}
          onLocationFilterChange={setLocationFilter}
          onCategoryFilterChange={setCategoryFilter}
          onVisitedFilterChange={setVisitedFilter}
          onOpenNewDestination={() => setEditor({ kind: "destination", initialCoordinates: undefined })}
          busy={busy}
          onSelectDestination={showDestination}
          onAddToPlan={d => setEditor({ kind: "add", destination: d })}
          onToggleDestination={toggleDestination}
          onCreateAtPoint={coords => setEditor({ kind: "destination", initialCoordinates: coords })}
        />
      )
      : tab === "destinations" && destination ? <>
        <button className="back-link" onClick={() => setDestinationId(null)}>← 返回目的地列表</button>
        <section className="panel detail"><div className="section-heading"><div><span className="eyebrow">{destination.category} · {locationName(locations.find(l => l.id === destination.locationId))}</span><h1>{destination.name}</h1><div className="badges">{destination.isVisited && <span className="badge">✓ 已打卡</span>}{destination.isArchived && <span className="badge archive">已归档</span>}{(() => { const meta = locationSourceBadge(destination.locationSource, destination.locationPrecision, destination.coordinateSystem); return <span className={`badge ${meta.isExact ? "neutral" : "archive"}`}>{meta.label}</span>; })()}</div></div><button className="secondary" onClick={() => setEditor({ kind: "destination", destination })}>编辑资料</button></div>
          <p className="address">⌖ {destination.address || "未填写文字地址"}</p><p className="notice">{locationSourceBadge(destination.locationSource, destination.locationPrecision, destination.coordinateSystem).detail}。</p>
          <dl className="detail-grid"><div><dt>坐标</dt><dd>{destination.latitude ?? "未填"}, {destination.longitude ?? "未填"} {destination.coordinateSystem ? `(${destination.coordinateSystem})` : ""}</dd></div><div><dt>时区</dt><dd>{destination.timeZone}</dd></div><div><dt>营业时间</dt><dd className="pre-wrap">{destination.openingHours || "尚未记录"}</dd></div><div><dt>目标商品 / 详情</dt><dd className="pre-wrap">{destination.productDetails || "尚未记录"}</dd></div></dl>
          <h3>预计费用</h3>{destination.costs.length ? <ul className="cost-list">{destination.costs.map((cost, index) => <li key={index}><span>{cost.label}</span><strong>{cost.amount} <small>{cost.currency}</small></strong></li>)}</ul> : <p className="muted">尚未记录费用</p>}<p className="muted">按原币种展示，不自动换汇或跨币种加总。</p>
          <div className="actions"><button className="primary" disabled={destination.isArchived} onClick={() => setEditor({ kind: "add", destination })}>＋ 加入计划</button><button className="secondary" disabled={busy} onClick={() => toggleDestination(destination, "isVisited")}>{destination.isVisited ? "撤销打卡" : "✓ 标记已打卡"}</button><button className="secondary" disabled={busy} onClick={() => toggleDestination(destination, "isArchived")}>{destination.isArchived ? "取消归档" : "归档"}</button>{!destination.isArchived && <button className="secondary" onClick={() => { setLocationFilter(destination.locationId); navigate("map"); }}>⌖ 在地图中查看</button>}</div>{destination.isArchived && <p className="muted">已有计划条目保留；新加入计划前请先取消归档。</p>}
        </section>
        <section className="panel"><h2>旅途影像</h2>{destination.images.length ? <div className="image-gallery">{destination.images.map(image => <figure key={image.id}><img src={`/api/v1/destinations/${destination.id}/images/${image.id}`} alt={image.caption || destination.name} loading="lazy" /><figcaption>{image.caption || "目的地图片"}</figcaption></figure>)}</div> : <p className="muted">还没有图片，存下一点出发的灵感吧。</p>}<ImageUpload destination={destination} saved={setDestinations} /></section>
      </> : tab === "plans" && plan ? <>
        <button className="back-link" onClick={() => setPlanId(null)}>← 返回旅行计划</button>
        <section className="panel detail"><div className="section-heading"><div><span className="eyebrow">{plan.status === "COMPLETED" ? "已完成的旅程" : "下一段旅程"}</span><h1>{planName(plan, locations)}</h1></div><button className="secondary" onClick={() => setEditor({ kind: "plan", plan })}>编辑计划</button></div>
          <p>{plan.locationIds.map(id => locationName(locations.find(l => l.id === id))).join(" / ")}</p><div className="badges"><span className="badge">{plan.startDate ? `${plan.startDate} — ${plan.endDate}` : "日期未定"}</span><span className="badge neutral">{plan.timeZone}</span><span className="badge neutral">{plan.status === "COMPLETED" ? "已完成" : "未完成"}</span></div>{plan.notes && <p className="pre-wrap plan-notes">{plan.notes}</p>}
          <div className="actions"><button className="primary" onClick={() => setEditor({ kind: "add", plan })}>＋ 添加目的地</button><button className="secondary" disabled={busy} onClick={() => void submit(async () => updatePlan(await api<TripPlan>(`/plans/${plan.id}`, "PATCH", { expectedVersion: plan.version, status: plan.status === "COMPLETED" ? "INCOMPLETE" : "COMPLETED" })))}>{plan.status === "COMPLETED" ? "恢复为未完成" : "✓ 标记计划完成"}</button></div>
        </section>
        <section className="itinerary"><div className="section-heading"><h2>行程安排 <span className="muted">{plan.items.length} 个条目</span></h2><span className="muted">允许重复目的地</span></div>
          {!plan.items.length && <Empty title="旅程从一个目的地开始"><p>可先保存空计划，再添加喜欢的地方。</p><button className="primary" onClick={() => setEditor({ kind: "add", plan })}>添加目的地</button></Empty>}
          {plan.items.map((item, index) => {
            const target = destinations.find(d => d.id === item.destinationId);
            const next = plan.items[index + 1];
            const leg = next ? plan.legs.find(l => l.fromItemId === item.id && l.toItemId === next.id) : undefined;
            const outside = plan.startDate && plan.endDate && [item.scheduledDate, item.endDate].some(date => date && (date < plan.startDate! || date > plan.endDate!));
            return <div key={item.id}><article className="itinerary-item panel"><span className="step-number">{String(index + 1).padStart(2, "0")}</span><div className="item-content"><button className="text-button item-title" onClick={() => showDestination(item.destinationId)}>{target?.name || "目的地暂不可用"}</button>{target?.isArchived && <span className="badge archive">已归档 · 引用保留</span>}<p className="muted">{locationName(locations.find(l => l.id === target?.locationId))}</p><p>{item.scheduledDate || "日期未定"} {item.startTime || ""}{item.endTime ? ` → ${item.endDate || item.scheduledDate || ""} ${item.endTime}` : ""}</p><p className="muted">{item.timeZone}{item.stayMinutes !== null ? ` · 预计停留 ${item.stayMinutes} 分钟` : " · 停留时间未填"}</p>{outside && <p className="warning">日期超出计划范围（允许保存）</p>}<div className="actions"><button className="secondary" onClick={() => setEditor({ kind: "item", plan, item })}>编辑时间 / 停留</button><button className="text-button danger" disabled={busy} onClick={() => removeItem(plan, item)}>移除条目</button></div></div><div className="order-buttons"><button className="icon-button" aria-label={`上移第${index + 1}项`} disabled={busy || index === 0} onClick={() => reorder(plan, index, -1)}>↑</button><button className="icon-button" aria-label={`下移第${index + 1}项`} disabled={busy || index === plan.items.length - 1} onClick={() => reorder(plan, index, 1)}>↓</button></div></article>{next && <button className="transit" onClick={() => setEditor({ kind: "leg", plan, fromItemId: item.id, toItemId: next.id })}><span aria-hidden="true">↳</span>{leg ? <span>{leg.transportMode || "交通"} · {leg.durationMinutes} 分钟{leg.costAmount !== null ? ` · ${leg.costAmount} ${leg.costCurrency}` : ""}<small>编辑相邻交通 →</small></span> : <span>＋ 记录下一站交通<small>耗时、方式与原币种费用</small></span>}</button>}</div>;
          })}
        </section>
      </> : tab === "destinations" ? <>
        <section className="page-heading"><div><span className="eyebrow">LITTLE TRIP AROUND THE WORLD</span><h1>想去的地方<span className="title-dot">。</span></h1><p>把车窗外掠过的每一份心动装进行囊，留给未来的自己。</p></div><button className="primary" onClick={() => setEditor({ kind: "destination" })}>＋ 新建目的地</button></section>
        <section className="stats"><div><strong>{destinations.filter(d => !d.isArchived).length}</strong><span>心愿目的地</span></div><div><strong>{destinations.filter(d => d.isVisited).length}</strong><span>已留下足迹</span></div><div><strong>{plans.filter(p => p.status === "INCOMPLETE").length}</strong><span>待出发旅程</span></div></section>
        <section className="filter-panel panel"><div className="segmented"><button className={!archived ? "selected" : ""} onClick={() => setArchived(false)}>我的收藏</button><button className={archived ? "selected" : ""} onClick={() => setArchived(true)}>归档箱</button></div><div className="filters"><Field label="旅行地点"><select value={locationFilter} onChange={e => setLocationFilter(e.target.value)}><option value="">全部地点</option>{locations.map(l => <option key={l.id} value={l.id}>{locationName(l)}</option>)}</select></Field><Field label="类型"><select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="">全部类型</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field><Field label="打卡状态"><select value={visitedFilter} onChange={e => setVisitedFilter(e.target.value)}><option value="">全部状态</option><option value="unvisited">未打卡</option><option value="visited">已打卡</option></select></Field></div></section>
        <div className="section-heading list-heading"><h2>{archived ? "归档的目的地" : "我的目的地"}</h2><span className="muted">{filtered.length} 个地方</span></div>
        {!filtered.length ? <Empty title={archived ? "归档箱还是空的" : "还没有符合筛选的目的地"}><p>调整筛选条件，或收藏你的第一个目的地。</p><button className="primary" onClick={() => setEditor({ kind: "destination" })}>新建目的地</button></Empty> : <div className="destination-grid">{filtered.map(d => <button className="destination-card" key={d.id} onClick={() => showDestination(d.id)}><div className={`card-cover cover-${CATEGORIES.indexOf(d.category)}`}>{d.images[0] ? <img src={`/api/v1/destinations/${d.id}/images/${d.images[0].id}`} alt={d.images[0].caption || d.name} loading="lazy" /> : <span aria-hidden="true">{categoryIcons[d.category] || "✦"}</span>}<span className="cover-category">{d.category}</span>{d.isVisited && <span className="cover-visited">✓ 已打卡</span>}</div><div className="card-body"><p className="card-location">{locationName(locations.find(l => l.id === d.locationId))}</p><h3>{d.name}<span>↗</span></h3><p className="card-address">{d.address || (d.locationPrecision === "EXACT" ? `${d.latitude}, ${d.longitude}` : "近似坐标 · 地点代表位置")}</p>{d.costs[0] && <p className="card-cost">{d.costs[0].label} · {d.costs[0].amount} {d.costs[0].currency}{d.costs.length > 1 ? " 等" : ""}</p>}</div></button>)}</div>}
      </> : <>
        <section className="page-heading"><div><span className="eyebrow">YUMEIRO TRAIN · TICKET & ITINERARY</span><h1>下一段旅程<span className="title-dot">。</span></h1><p>剪下一张梦色车票，按自己的节奏把喜欢的地方连成环球小旅行。</p></div><button className="primary" onClick={() => setEditor({ kind: "plan" })}>＋ 新建计划</button></section>
        {!plans.length ? <Empty title="下一趟旅行，还在等你"><p>地点可以选多个，日期与名称也可以晚点决定。</p><button className="primary" onClick={() => setEditor({ kind: "plan" })}>创建旅行计划</button></Empty> : groupNames.map((name, group) => {
          const grouped = plans.filter(p => planGroup(p) === group).sort((a, b) => {
            const order = group === 0 ? (a.startDate || "").localeCompare(b.startDate || "") : group === 2 ? (b.startDate || "").localeCompare(a.startDate || "") : b.updatedAt.localeCompare(a.updatedAt);
            return order || a.id.localeCompare(b.id);
          });
          return <section className="plan-group" key={name}><div className="section-heading"><h2>{name}</h2><span className="muted">{grouped.length} 个计划</span></div>{grouped.length ? grouped.map(p => <button className="plan-card panel" key={p.id} onClick={() => showPlan(p.id)}><span className="plan-symbol" aria-hidden="true">{group === 3 ? "✓" : "▤"}</span><div><h3>{planName(p, locations)}</h3><p>{p.locationIds.map(id => locationName(locations.find(l => l.id === id))).join(" / ")}</p><small>{p.startDate ? `${p.startDate} — ${p.endDate}` : "日期未定"} · {p.timeZone} · {p.items.length} 个条目</small></div><span className="card-arrow">→</span></button>) : <p className="group-empty">此分组暂无计划</p>}</section>;
        })}
      </>}
      {tab !== "map" && <footer className="page-footer">梦色列车 · Little trip around the world <span>Yumeiro Train · 同源 API 同步 · MapLibre 地图总览 · 局域网访问</span></footer>}
    </main>
    <datalist id="currency-codes">{currencies.map(currency => <option key={currency} value={currency} />)}</datalist>
    {editor && <Dialog wide={editor.kind === "destination"} title={editor.kind === "destination" ? editor.destination ? "编辑目的地" : "收藏新目的地" : editor.kind === "plan" ? editor.plan ? "编辑旅行计划" : "创建旅行计划" : editor.kind === "item" ? "条目时间与停留" : editor.kind === "leg" ? "相邻交通" : "加入旅行计划"} close={() => setEditor(null)}>
      {editor.kind === "destination" && <DestinationForm destination={editor.destination} initialCoordinates={editor.initialCoordinates} locations={locations} onLocationCreated={updateLocation} saved={d => { updateDestination(d); setEditor(null); showDestination(d.id); setNotice("目的地已保存。"); }} />}
      {editor.kind === "plan" && <PlanForm plan={editor.plan} initialLocationId={editor.destination?.locationId} locations={locations} onLocationCreated={updateLocation} saved={async p => { updatePlan(p); setEditor(null); showPlan(p.id); setNotice("计划已保存。"); if (editor.destination) { try { await addDestination(p, editor.destination); } catch (e) { setEditor({ kind: "add", destination: editor.destination, plan: p }); setNotice(`计划已创建，但目的地未添加：${e instanceof Error ? e.message : "请求失败"}。可重试添加。`); } } }} />}
      {editor.kind === "item" && <ItemForm item={editor.item} plan={editor.plan} saved={p => { updatePlan(p); setEditor(null); setNotice("条目时间已保存。"); }} />}
      {editor.kind === "leg" && <LegForm plan={editor.plan} fromItemId={editor.fromItemId} toItemId={editor.toItemId} leg={editor.plan.legs.find(l => l.fromItemId === editor.fromItemId && l.toItemId === editor.toItemId)} saved={p => { updatePlan(p); setEditor(null); setNotice("相邻交通已保存。"); }} />}
      {editor.kind === "add" && <AddToPlan destination={editor.destination} plan={editor.plan} destinations={destinations} plans={plans} locations={locations} add={async (p, d) => { const latest = plans.find(current => current.id === p.id) || p; if (await addDestination(latest, d)) { setEditor(null); showPlan(p.id); } }} create={d => setEditor({ kind: "plan", destination: d })} />}
    </Dialog>}
  </div>;
}

function Login({ onLogin }: { onLogin: (username: string) => Promise<void> }) {
  const [username, setUsername] = useState(""); const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmission();
  function login(event: FormEvent) { event.preventDefault(); void submit(async () => { await api("/auth/login", "POST", { username, password }); const me = await api<{ username: string }>("/me"); setPassword(""); await onLogin(me.username); }); }
  return <main className="login-screen"><section className="login-intro"><div className="brand"><BrandLogo /><span>梦色列车<small>Little trip around the world</small></span></div><span className="eyebrow">YUMEIRO TRAIN · LITTLE TRIP AROUND THE WORLD</span><h1>搭上梦色列车，<br />向世界的小小角落出发。</h1><p>一张车票，一扇车窗，一段心动的小旅行。<br />伴着星光与汽笛，在这里写下属于你的环球出发手帐。</p><div className="login-decoration" aria-hidden="true">✦</div></section><section className="login-card"><span className="eyebrow">WELCOME ABOARD · 欢迎登车</span><h2>检票登上梦色列车</h2><p className="muted">使用已配置的个人通行账号登录，无公开注册入口。</p><form className="form-stack" onSubmit={login}><Field label="账号"><input required autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} /></Field><Field label="密码"><input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>{error && <p className="error" role="alert">{error}</p>}<button className="primary" type="submit" disabled={busy}>{busy ? "正在登录…" : "登录 →"}</button></form><p className="login-footnote">个人数据通过同源服务端保存。<br />首版局域网访问，支持地图选点与总览，公网入口延期。</p></section></main>;
}
function AddToPlan({ destination, plan, destinations, plans, locations, add, create }: { destination?: Destination; plan?: TripPlan; destinations: Destination[]; plans: TripPlan[]; locations: TravelLocation[]; add: (plan: TripPlan, destination: Destination) => Promise<void>; create: (destination: Destination) => void }) {
  const [selectedDestinationId, setSelectedDestinationId] = useState(destination?.id || "");
  const [selectedPlanId, setSelectedPlanId] = useState(plan?.id || "");
  const { busy, error, setError, submit } = useSubmission();
  function save(event: FormEvent) { event.preventDefault(); const chosenDestination = destinations.find(d => d.id === selectedDestinationId); const chosenPlan = plans.find(p => p.id === selectedPlanId); if (!chosenDestination || !chosenPlan) { setError("请选择目的地与计划。"); return; } void submit(() => add(chosenPlan, chosenDestination)); }
  return <form onSubmit={save} className="form-stack"><p className="muted">允许重复加入，每次创建独立条目。归档目的地不能新添加；超出地点范围时需明确确认扩展。</p><Field label="目的地"><select required value={selectedDestinationId} onChange={e => setSelectedDestinationId(e.target.value)} disabled={Boolean(destination)}><option value="">请选择目的地</option>{destinations.filter(d => !d.isArchived).map(d => <option key={d.id} value={d.id}>{d.name} · {locationName(locations.find(l => l.id === d.locationId))}</option>)}</select></Field><Field label="旅行计划"><select required value={selectedPlanId} onChange={e => setSelectedPlanId(e.target.value)} disabled={Boolean(plan)}><option value="">请选择计划</option>{plans.map(p => <option key={p.id} value={p.id}>{planName(p, locations)}</option>)}</select></Field>{error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy} type="submit">{busy ? "正在添加…" : "确认加入计划"}</button>{destination && <button className="secondary" type="button" disabled={busy} onClick={() => create(destination)}>＋ 为此目的地新建计划</button>}</form>;
}
