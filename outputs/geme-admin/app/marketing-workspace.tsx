"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import styles from "./marketing-workspace.module.css";

type Props = { request: (path: string, method?: string, body?: unknown) => Promise<any>; canManage: boolean };
type Row = { source: string; medium?: string; campaign?: string; sessions: number; signups: number; paidOrders: number; paidRevenue: number; spend: number; cpa: number | null; conversionRate: number; pageViews?: number };
type Overview = { from: string; to: string; totals: { sessions: number; visitors: number; pageViews: number; signups: number; paidOrders: number; paidVisitors: number; spend: number; cpa: number | null; visitorToPaid: number; paidRevenue: number }; funnel: Array<{ key: string; label: string; count: number }>; channels: Row[]; campaigns: Row[]; cohorts: Array<{ cohort: string; size: number; months: Array<number | null> }>; spends: Array<{ id: string; spentOn: string; source: string; campaign: string; amount: number; note?: string | null }> };
type InstagramPostInsight = { id: string; caption: string; mediaType: string; mediaProductType: string; mediaUrl: string | null; permalink: string | null; timestamp: string | null; metrics: Record<string, number | null>; insightsError: string | null };
type InstagramOverview = { account: string; days: number; from?: string; to?: string; insightsAvailable: boolean; requiredScope?: string; metrics: Record<string, number | null>; posts: InstagramPostInsight[]; postsError: string | null };

const money = (value: number | null | undefined) => value == null ? "—" : `${new Intl.NumberFormat("vi-VN").format(value)} ₫`;
const percent = (value: number | null | undefined) => value == null ? "—" : `${(value * 100).toFixed(1)}%`;
const localDateInput = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 10); };
const empty: Overview = { from: "", to: "", totals: { sessions: 0, visitors: 0, pageViews: 0, signups: 0, paidOrders: 0, paidVisitors: 0, spend: 0, cpa: null, visitorToPaid: 0, paidRevenue: 0 }, funnel: [], channels: [], campaigns: [], cohorts: [], spends: [] };

export default function MarketingWorkspace({ request, canManage }: Props) {
  const [tab, setTab] = useState<"website" | "instagram">("website");
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Overview>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [instagramData, setInstagramData] = useState<InstagramOverview | null>(null);
  const [instagramLoading, setInstagramLoading] = useState(false);
  const [instagramError, setInstagramError] = useState("");
  const [form, setForm] = useState({ spentOn: localDateInput(), source: "Facebook", campaign: "", amount: "", note: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const to = new Date();
      const from = new Date(to.getTime() - days * 86400000);
      const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
      setData(await request(`admin/marketing/overview?${query}`) as Overview);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không tải được báo cáo Marketing.");
    } finally { setLoading(false); }
  }, [days, request]);

  const loadInstagram = useCallback(async () => {
    setInstagramLoading(true);
    setInstagramError("");
    try {
      const query = new URLSearchParams({ days: String(days) });
      setInstagramData(await request(`admin/marketing/instagram/insights?${query}`) as InstagramOverview);
    } catch (caught) {
      setInstagramError(caught instanceof Error ? caught.message : "Không tải được Insights Instagram.");
    } finally { setInstagramLoading(false); }
  }, [days, request]);

  useEffect(() => { if (tab === "website") void load(); }, [load, tab]);
  useEffect(() => { if (tab === "instagram") void loadInstagram(); }, [loadInstagram, tab]);

  const maxFunnel = Math.max(1, ...data.funnel.map((item) => item.count));
  const maxSpend = Math.max(1, ...data.campaigns.map((item) => item.spend));
  const cohortMonths = useMemo(() => ["T0", "T1", "T2", "T3", "T4", "T5", "T6"], []);

  async function addSpend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await request("admin/marketing/spend", "POST", { ...form, amount: Number(form.amount) });
      setForm((current) => ({ ...current, campaign: "", amount: "", note: "" }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không lưu được chi phí chiến dịch.");
    } finally { setSaving(false); }
  }

  const instagramMetric = (name: string) => instagramData?.metrics[name] ?? null;
  const count = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("vi-VN");

  return <div className={styles.workspace}>
    <div className={styles.toolbar}>
      <div><span className={styles.eyebrow}>NỘI DUNG & TIẾP THỊ</span><h2>{tab === "website" ? "Hiệu quả thu hút và chuyển đổi" : "Hiệu quả Instagram"}</h2><p>{tab === "website" ? "Số liệu được ghi nhận từ khi bật tracking trên website Cherylish." : "Đọc trực tiếp Insights từ tài khoản Instagram Business đã chọn."}</p></div>
      <div className={styles.controls}><label htmlFor="marketing-period">Khoảng thời gian</label><select id="marketing-period" value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>7 ngày</option><option value={30}>30 ngày</option><option value={90}>90 ngày</option>{tab === "website" && <option value={365}>12 tháng</option>}</select><button type="button" onClick={() => void (tab === "website" ? load() : loadInstagram())} disabled={tab === "website" ? loading : instagramLoading}>{(tab === "website" ? loading : instagramLoading) ? "Đang tải…" : "Làm mới"}</button></div>
    </div>
    <div className={styles.tabs} role="tablist" aria-label="Nguồn báo cáo Marketing">
      <button type="button" role="tab" aria-selected={tab === "website"} className={tab === "website" ? styles.activeTab : ""} onClick={() => setTab("website")}>Website</button>
      <button type="button" role="tab" aria-selected={tab === "instagram"} className={tab === "instagram" ? styles.activeTab : ""} onClick={() => { if (days > 90) setDays(90); setTab("instagram"); }}>Instagram</button>
    </div>
    {tab === "website" && <>
    {error && <div className={styles.error} role="alert">{error}</div>}
    <div className={styles.metrics} aria-busy={loading}>
      <article className={styles.metric}>
        <span>Khách truy cập ước tính</span><strong>{data.totals.visitors.toLocaleString("vi-VN")}</strong><small>Trình duyệt khác nhau đã ghé</small>
        <details className={styles.metricHelp}><summary>Giải thích</summary><p>Cherylish đếm theo trình duyệt ẩn danh, không phải tài khoản khách hàng. Một người dùng nhiều thiết bị có thể được tính thành nhiều khách.</p></details>
      </article>
      <article className={styles.metric}>
        <span>Lượt ghé thăm</span><strong>{data.totals.sessions.toLocaleString("vi-VN")}</strong><small>Một khách có thể ghé nhiều lần</small>
        <details className={styles.metricHelp}><summary>Giải thích</summary><p>Lượt mới được tính khi khách quay lại sau hơn 30 phút không hoạt động.</p></details>
      </article>
      <article className={styles.metric}>
        <span>Trang đã xem</span><strong>{data.totals.pageViews.toLocaleString("vi-VN")}</strong><small>Tính cả khi mở lại cùng một trang</small>
        <details className={styles.metricHelp}><summary>Giải thích</summary><p>Đây là tổng số lần trang được mở trong các lượt ghé thăm ở khoảng thời gian đã chọn.</p></details>
      </article>
      <article className={styles.metric}><span>Đăng ký đã xác minh</span><strong>{data.totals.signups.toLocaleString("vi-VN")}</strong><small>Ghi nhận sau khi xác minh OTP</small></article>
      <article className={styles.metric}><span>Chi phí / đơn đã trả tiền</span><strong>{money(data.totals.cpa)}</strong><small>Chi phí chiến dịch ÷ đơn đã thanh toán</small></article>
      <article className={styles.metric}><span>Khách truy cập → mua hàng</span><strong>{percent(data.totals.visitorToPaid)}</strong><small>{data.totals.paidVisitors.toLocaleString("vi-VN")} khách có đơn thanh toán</small></article>
    </div>
    <div className={styles.topGrid}>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h3>Phễu chuyển đổi</h3><p>Phiên truy cập → đăng ký xác minh → đơn đã thanh toán</p></div></div>
        <div className={styles.funnel}>{data.funnel.map((item, index) => <div className={styles.funnelRow} key={item.key}><div className={styles.funnelLabel}><span>{item.label}</span><strong>{item.count.toLocaleString("vi-VN")}</strong></div><div className={styles.track}><i style={{ width: `${Math.max(item.count ? 2 : 0, (item.count / maxFunnel) * 100)}%`, opacity: 1 - index * 0.13 }} /></div>{index > 0 && <small>{percent(data.funnel[index - 1]?.count ? item.count / data.funnel[index - 1].count : 0)} so với bước trước</small>}</div>)}</div>
        <div className={styles.revenueNote}>Doanh thu đã đối soát theo payment: <strong>{money(data.totals.paidRevenue)}</strong></div>
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h3>Chiến dịch</h3><p>Chi phí và đơn hàng được quy về campaign UTM</p></div></div>
        {data.campaigns.length ? <div className={styles.campaignList}>{data.campaigns.map((row) => <div className={styles.campaignRow} key={`${row.source}-${row.campaign}-${row.medium}`}><div className={styles.campaignCopy}><strong>{row.campaign}</strong><small>{row.source}{row.medium && row.medium !== "—" ? ` · ${row.medium}` : ""}</small></div><div className={styles.campaignBar}><i style={{ width: `${Math.max(4, (row.spend / maxSpend) * 100)}%` }} /></div><div className={styles.campaignNumbers}><strong>{row.paidOrders} đơn</strong><small>{money(row.spend)} · CPA {money(row.cpa)}</small></div></div>)}</div> : <div className={styles.empty}>Chưa có campaign UTM trong khoảng thời gian này.</div>}
      </section>
    </div>
    <div className={styles.bottomGrid}>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h3>Kênh thu hút</h3><p>Phân nhóm theo utm_source; nguồn thiếu UTM được gom riêng</p></div></div>
        <div className={styles.tableWrap}><table><thead><tr><th>Kênh</th><th>Phiên</th><th>Đăng ký</th><th>Đơn trả tiền</th><th>Chi phí</th><th>CPA</th></tr></thead><tbody>{data.channels.map((row) => <tr key={row.source}><td><strong>{row.source}</strong><small>{row.medium || ""}</small></td><td>{row.sessions.toLocaleString("vi-VN")}</td><td>{row.signups.toLocaleString("vi-VN")}</td><td>{row.paidOrders.toLocaleString("vi-VN")}</td><td>{money(row.spend)}</td><td>{money(row.cpa)}</td></tr>)}{!data.channels.length && <tr><td colSpan={6} className={styles.emptyCell}>Chưa có nguồn truy cập được ghi nhận.</td></tr>}</tbody></table></div>
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h3>Duy trì sau đăng ký</h3><p>Tỷ lệ trình duyệt có đăng ký xác minh quay lại trong từng tháng</p></div></div>
        <div className={styles.tableWrap}><table className={styles.cohortTable}><thead><tr><th>Tháng đăng ký</th><th>Quy mô*</th>{cohortMonths.map((month) => <th key={month}>{month}</th>)}</tr></thead><tbody>{data.cohorts.map((row) => <tr key={row.cohort}><td>{new Date(`${row.cohort}-01T00:00:00`).toLocaleDateString("vi-VN", { month: "short", year: "numeric" })}</td><td>{row.size.toLocaleString("vi-VN")}</td>{row.months.map((rate, index) => <td key={index}>{rate == null ? "—" : <span style={{ background: `rgba(10, 114, 82, ${Math.max(.12, rate)})` }}>{percent(rate)}</span>}</td>)}</tr>)}{!data.cohorts.length && <tr><td colSpan={9} className={styles.emptyCell}>Chưa có đăng ký xác minh được tracking trong 7 tháng gần đây.</td></tr>}</tbody></table></div>
        <p className={styles.cohortNote}>* Quy mô là số mã trình duyệt ẩn danh có đăng ký xác minh, không phải số tài khoản duy nhất. Một lượt quay lại được tính khi có phiên truy cập được ghi nhận trong tháng; không nối người dùng giữa nhiều thiết bị. T0 là tháng đăng ký, tháng hiện tại còn tạm tính; “—” là tháng chưa diễn ra.</p>
      </section>
    </div>
    {canManage && <section className={`${styles.panel} ${styles.spendPanel}`}>
      <div className={styles.panelHeading}><div><h3>Ghi chi phí chiến dịch</h3><p>Nhập chi phí Meta, Google hoặc kênh khác để tính CPA. Hiện chưa đồng bộ spend tự động từ nền tảng quảng cáo.</p></div></div>
      <form className={styles.spendForm} onSubmit={addSpend}>
        <label>Ngày<input type="date" required value={form.spentOn} onChange={(event) => setForm({ ...form, spentOn: event.target.value })}/></label>
        <label>Kênh<input required maxLength={120} placeholder="Facebook, Google…" value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}/></label>
        <label>Tên chiến dịch<input required maxLength={160} placeholder="Tên campaign / utm_campaign" value={form.campaign} onChange={(event) => setForm({ ...form, campaign: event.target.value })}/></label>
        <label>Chi phí (₫)<input required type="number" min="1" step="1" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })}/></label>
        <label>Ghi chú<input maxLength={500} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })}/></label>
        <button type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu chi phí"}</button>
      </form>
      {data.spends.length > 0 && <div className={styles.spendList}><strong>Chi phí đã ghi trong kỳ</strong>{data.spends.slice(0, 8).map((row) => <div key={row.id}><span>{row.spentOn} · {row.source} / {row.campaign}</span><strong>{money(row.amount)}</strong></div>)}</div>}
    </section>}
    <p className={styles.footnote}>Dữ liệu truy cập bắt đầu từ khi tracking được bật, không hồi tố. Khách được tính duy nhất bằng mã ẩn danh của trình duyệt; không lưu email, số điện thoại, nội dung URL query hoặc địa chỉ IP trong bảng Marketing.</p>
    </>}
    {tab === "instagram" && <>
      {instagramError && <div className={styles.error} role="alert">{instagramError}</div>}
      {instagramData && !instagramData.insightsAvailable && <div className={styles.permissionNotice} role="status"><strong>Instagram đã kết nối nhưng chưa có quyền đọc thống kê.</strong><span>Thêm quyền <code>{instagramData.requiredScope || "instagram_manage_insights"}</code> vào Facebook Login for Business trong Meta, lưu cấu hình rồi kết nối lại Instagram để cấp quyền mới.</span></div>}
      {instagramData?.insightsAvailable && <>
        <div className={styles.instagramAccount}><span>Đang xem tài khoản</span><strong>{instagramData.account}</strong><small>Khoảng {instagramData.days} ngày · dữ liệu do Meta cung cấp</small></div>
        <div className={`${styles.metrics} ${styles.instagramMetrics}`} aria-busy={instagramLoading}>
          <article className={styles.metric}><span>Lượt xem nội dung</span><strong>{count(instagramMetric("views"))}</strong><small>Số lần nội dung được hiển thị hoặc phát</small></article>
          <article className={styles.metric}><span>Tài khoản tiếp cận</span><strong>{count(instagramMetric("reach"))}</strong><small>Tài khoản duy nhất ước tính trong kỳ</small></article>
          <article className={styles.metric}><span>Tài khoản tương tác</span><strong>{count(instagramMetric("accounts_engaged"))}</strong><small>Tài khoản đã tương tác với nội dung</small></article>
          <article className={styles.metric}><span>Tổng tương tác</span><strong>{count(instagramMetric("total_interactions"))}</strong><small>Lượt tương tác trên nội dung trong kỳ</small></article>
          <article className={styles.metric}><span>Lượt xem hồ sơ</span><strong>{count(instagramMetric("profile_views"))}</strong><small>{instagramMetric("profile_views") == null ? "Meta không trả chỉ số này cho quyền/API hiện tại" : "Tổng lượt xem hồ sơ Instagram trong kỳ"}</small></article>
          <article className={styles.metric}><span>Lượt chạm nút liên hệ</span><strong>{count(instagramMetric("profile_links_taps"))}</strong><small>Chạm nút địa chỉ, gọi, email hoặc nhắn tin; không phải click link bio</small></article>
          <article className={styles.metric}><span>Lượt thích</span><strong>{count(instagramMetric("likes"))}</strong><small>Tổng lượt thích nội dung trong kỳ</small></article>
          <article className={styles.metric}><span>Lượt bình luận</span><strong>{count(instagramMetric("comments"))}</strong><small>Tổng bình luận nội dung trong kỳ</small></article>
          <article className={styles.metric}><span>Lượt lưu</span><strong>{count(instagramMetric("saves"))}</strong><small>Số lần nội dung được lưu</small></article>
          <article className={styles.metric}><span>Lượt chia sẻ</span><strong>{count(instagramMetric("shares"))}</strong><small>Số lần nội dung được chia sẻ</small></article>
        </div>
        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h3>Bài viết và Reels gần đây</h3><p>Số liệu từng bài được Meta cung cấp theo vòng đời bài, không giới hạn theo khoảng ngày bên trên.</p></div></div>
          {instagramData.postsError && <div className={styles.inlineWarning}>Không tải được danh sách bài viết ({instagramData.postsError}). Các số liệu cấp tài khoản vẫn được hiển thị.</div>}
          <div className={`${styles.tableWrap} ${styles.instagramPostTable}`}><table><thead><tr><th>Nội dung</th><th>Ngày đăng</th><th>Lượt xem</th><th>Tiếp cận</th><th>Tương tác</th><th>Ghé thăm hồ sơ từ bài</th></tr></thead><tbody>
            {instagramData.posts.map((post) => <tr key={post.id}>
              <td><div className={styles.postCell}>{post.mediaUrl && <img src={post.mediaUrl} alt="" loading="lazy"/>}<div><strong>{post.mediaProductType === "REELS" ? "Reel" : post.mediaType === "CAROUSEL_ALBUM" ? "Album" : "Bài viết"}</strong><small>{post.caption || "Không có caption"}</small>{post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer">Mở trên Instagram ↗</a>}</div></div></td>
              <td>{post.timestamp ? new Date(post.timestamp).toLocaleDateString("vi-VN") : "—"}</td><td>{count(post.metrics.views)}</td><td>{count(post.metrics.reach)}</td><td>{count(post.metrics.total_interactions)}</td><td>{post.mediaProductType === "FEED" ? count(post.metrics.profile_visits) : "—"}</td>
            </tr>)}
            {!instagramData.posts.length && <tr><td colSpan={6} className={styles.emptyCell}>{instagramLoading ? "Đang tải số liệu Instagram…" : "Chưa có bài viết hoặc Reels có Insights để hiển thị."}</td></tr>}
          </tbody></table></div>
          {instagramData.posts.some((post) => post.insightsError) && <p className={styles.cohortNote}>Một số bài không có chỉ số phù hợp hoặc Meta chưa cung cấp dữ liệu; ô trống không được xem là 0.</p>}
        </section>
        <p className={styles.footnote}>Insights được lấy trực tiếp từ Meta, không lưu bài hoặc số liệu này vào DB Cherylish. Meta có thể trễ dữ liệu đến 48 giờ; một số chỉ số có thể trống nếu tài khoản chưa đủ ngưỡng dữ liệu. Lượt xem hồ sơ tổng là chỉ số tùy chọn theo Graph API; “ghé thăm hồ sơ từ bài” là số được quy cho từng bài Feed, không phải lượt ghé hồ sơ của toàn bộ tài khoản.</p>
      </>}
    </>}
  </div>;
}
