"use client";

import type { ReactNode } from "react";
import styles from "./marketing-workspace.module.css";

export type MarketingSocialTab = "overview" | "instagram" | "threads";
export type MarketingSocialPost = {
  id: string;
  caption?: string;
  text?: string;
  mediaType?: string;
  mediaProductType?: string;
  mediaUrl?: string | null;
  permalink?: string | null;
  timestamp?: string | null;
  metrics: Record<string, number | null>;
  insightsError?: string | null;
};
export type MarketingSocialReport = {
  account: string;
  days: number;
  insightsAvailable: boolean;
  requiredScope?: string;
  metrics: Record<string, number | null>;
  posts: MarketingSocialPost[];
  postsError: string | null;
};

type Props = {
  tab: MarketingSocialTab;
  days: number;
  website: { visitors: number; sessions: number; pageViews: number; paidOrders: number; paidRevenue: number };
  websiteLoading: boolean;
  websiteError: string;
  websiteDataAvailable: boolean;
  instagram: MarketingSocialReport | null;
  instagramLoading: boolean;
  instagramError: string;
  canReadInstagram: boolean;
  threads: MarketingSocialReport | null;
  threadsLoading: boolean;
  threadsError: string;
  onOpenInstagram: () => void;
  onOpenThreads: () => void;
  onShowWebsite: () => void;
};

const count = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("vi-VN");
const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("vi-VN").format(value) + " ₫";
const formatDate = (value?: string | null) => {
  if (!value) return "Chưa rõ thời gian";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Chưa rõ thời gian" : new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(parsed);
};
const threadInteractions = (report: MarketingSocialReport | null) => {
  if (!report?.insightsAvailable) return null;
  const keys = ["likes", "replies", "reposts", "quotes"];
  const values = keys.map((key) => report.metrics[key]);
  if (!values.some((value) => typeof value === "number" && Number.isFinite(value))) return null;
  return values.reduce<number>((sum, value) => sum + (typeof value === "number" && Number.isFinite(value) ? value : 0), 0);
};
const metricValue = (report: MarketingSocialReport | null, key: string, loading: boolean) => loading ? "…" : report?.insightsAvailable ? count(report.metrics[key]) : "—";

function StatePill({ loading, error, available, missingPermission }: { loading: boolean; error: string; available: boolean; missingPermission?: boolean }) {
  const label = loading ? "Đang tải" : error ? "Cần kiểm tra" : missingPermission ? "Thiếu quyền" : available ? "Đã kết nối" : "Chưa sẵn sàng";
  const stateClass = loading ? styles.stateLoading : error || missingPermission ? styles.stateWarning : available ? styles.stateReady : styles.stateMuted;
  return <span className={styles.statePill + " " + stateClass}><i aria-hidden="true" />{label}</span>;
}
function ChannelMetric({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return <div className={styles.channelMetric}><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>;
}

function ChannelCard({ platform, className, title, account, status, metrics, action }: {
  platform: string;
  className: string;
  title: string;
  account: string;
  status: ReactNode;
  metrics: ReactNode;
  action: ReactNode;
}) {
  return <article className={styles.channelCard + " " + className}>
    <header className={styles.channelCardHeader}>
      <span className={styles.channelMark}>{platform}</span>
      <div><h3>{title}</h3><p>{account}</p></div>
      {status}
    </header>
    <div className={styles.channelMetricGrid}>{metrics}</div>
    {action}
  </article>;
}

function ReportState({ report, loading, error, requiredPermission, onConnect, platform }: {
  report: MarketingSocialReport | null;
  loading: boolean;
  error: string;
  requiredPermission?: string;
  onConnect: () => void;
  platform: "Instagram" | "Threads";
}) {
  if (loading && !report) return <div className={styles.reportState} role="status"><span className={styles.spinner} />Đang lấy Insights {platform} từ Meta…</div>;
  if (error) return <div className={styles.reportState + " " + styles.reportError} role="alert"><strong>Không tải được Insights {platform}</strong><span>{error}</span><button type="button" onClick={onConnect}>Mở quản lý {platform}</button></div>;
  if (report && !report.insightsAvailable) return <div className={styles.reportState + " " + styles.reportWarning} role="status"><strong>Chưa có quyền Insights {platform} trong token</strong><span>Cần quyền <code>{report.requiredScope || requiredPermission}</code>. Hãy cấp quyền Meta rồi kết nối lại tài khoản.</span><button type="button" onClick={onConnect}>Mở quản lý {platform}</button></div>;
  if (!report) return <div className={styles.reportState} role="status"><strong>Chưa có dữ liệu {platform}</strong><span>Kiểm tra tài khoản đã kết nối và được chọn trong phần quản lý nền tảng.</span><button type="button" onClick={onConnect}>Mở quản lý {platform}</button></div>;
  return null;
}

function PostCards({ report, platform }: { report: MarketingSocialReport; platform: "Instagram" | "Threads" }) {
  if (report.postsError) return <div className={styles.inlineWarning + " " + styles.postWarning}>Không tải được bài gần đây: {report.postsError}</div>;
  if (!report.posts.length) return <div className={styles.socialEmpty}>Không có bài viết có Insights trong khoảng thời gian này.</div>;
  return <div className={styles.socialPostGrid}>{report.posts.map((post) => {
    const title = platform === "Instagram"
      ? post.caption || (post.mediaProductType === "REELS" ? "Reel" : "Bài viết")
      : post.text || "Bài viết không có nội dung văn bản.";
    const metrics = platform === "Instagram"
      ? [["Lượt xem", "views"], ["Tiếp cận", "reach"], ["Tương tác", "total_interactions"], ["Lượt lưu", "saved"]]
      : [["Lượt xem", "views"], ["Thích", "likes"], ["Phản hồi", "replies"], ["Repost", "reposts"], ["Trích dẫn", "quotes"], ["Chia sẻ", "shares"]];
    return <article className={styles.socialPostCard} key={post.id}>
      <div className={styles.socialPostMedia}>
        {post.mediaUrl ? <img src={post.mediaUrl} alt="" loading="lazy" /> : <span>{platform === "Instagram" ? "IG" : "@"}</span>}
      </div>
      <div className={styles.socialPostBody}>
        <div className={styles.socialPostHeading}><span>{platform === "Instagram" ? (post.mediaProductType || post.mediaType || "Bài viết") : (post.mediaType || "Bài Threads")}</span><time>{formatDate(post.timestamp)}</time></div>
        <p>{title}</p>
        <div className={styles.postMetricGrid}>{metrics.map(([label, key]) => <div key={key}><span>{label}</span><strong>{count(post.metrics[key])}</strong></div>)}</div>
        {post.insightsError && <small className={styles.postMetricNote}>Meta chưa trả một số chỉ số cho bài này ({post.insightsError}); dữ liệu thiếu được để trống, không tính là 0.</small>}
        {post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer">Mở bài viết <span aria-hidden="true">↗</span></a>}
      </div>
    </article>;
  })}</div>;
}

export default function MarketingSocialReport(props: Props) {
  const { tab, days, website, websiteLoading, websiteError, websiteDataAvailable, instagram, instagramLoading, instagramError, canReadInstagram, threads, threadsLoading, threadsError, onOpenInstagram, onOpenThreads, onShowWebsite } = props;
  const instagramAvailable = Boolean(instagram?.insightsAvailable);
  const threadsAvailable = Boolean(threads?.insightsAvailable);
  const interactions = threadInteractions(threads);
  const websiteValue = (value: number, format: (number: number) => string) => websiteLoading ? "…" : websiteDataAvailable ? format(value) : "—";

  if (tab === "overview") return <section className={styles.marketingOverview} aria-labelledby="marketing-overview-title">
    <div className={styles.overviewHeading}>
      <div><span className={styles.sectionEyebrow}>BÁO CÁO ĐA KÊNH</span><h3 id="marketing-overview-title">Tổng quan hiệu quả</h3><p>Website đo chuyển đổi; Instagram và Threads đo hoạt động trên từng nền tảng.</p></div>
      <span className={styles.periodBadge}>{days} ngày gần nhất</span>
    </div>
    <div className={styles.channelGrid}>
      <ChannelCard
        platform="WEB"
        className={styles.webCard}
        title="Website Cherylish"
        account="Tracking website · chuyển đổi và doanh thu"
        status={<StatePill loading={websiteLoading} error={websiteError} available={websiteDataAvailable && !websiteLoading && !websiteError} />}
        metrics={<>
          <ChannelMetric label="Khách truy cập" value={websiteValue(website.visitors, count)} note="Trình duyệt ẩn danh" />
          <ChannelMetric label="Phiên truy cập" value={websiteValue(website.sessions, count)} />
          <ChannelMetric label="Đơn đã trả tiền" value={websiteValue(website.paidOrders, count)} />
          <ChannelMetric label="Doanh thu đã đối soát" value={websiteValue(website.paidRevenue, money)} />
        </>}
        action={<button type="button" className={styles.channelAction} onClick={onShowWebsite}>Xem phễu, UTM và chi phí <span aria-hidden="true">→</span></button>}
      />
      <ChannelCard
        platform="IG"
        className={styles.instagramCard}
        title="Instagram"
        account={instagram?.account || "Tài khoản Instagram kết nối"}
        status={<StatePill loading={instagramLoading} error={instagramError} available={instagramAvailable} missingPermission={!canReadInstagram} />}
        metrics={<>
          <ChannelMetric label="Lượt xem nội dung" value={metricValue(instagram, "views", instagramLoading)} note="Không phải số người duy nhất" />
          <ChannelMetric label="Tài khoản tiếp cận" value={metricValue(instagram, "reach", instagramLoading)} note="Meta trả riêng cho Instagram" />
          <ChannelMetric label="Tổng tương tác" value={metricValue(instagram, "total_interactions", instagramLoading)} note="Theo định nghĩa Meta" />
        </>}
        action={<button type="button" className={styles.channelAction} onClick={onOpenInstagram}>Xem Insights Instagram <span aria-hidden="true">→</span></button>}
      />
      <ChannelCard
        platform="@"
        className={styles.threadsCard}
        title="Threads"
        account={threads?.account || "Tài khoản Threads kết nối"}
        status={<StatePill loading={threadsLoading} error={threadsError} available={threadsAvailable} />}
        metrics={<>
          <ChannelMetric label="Lượt xem hồ sơ" value={metricValue(threads, "views", threadsLoading)} note="Không phải lượt xem bài" />
          <ChannelMetric label="Hành động tương tác" value={threadsLoading ? "…" : count(interactions)} note="Thích + phản hồi + repost + trích dẫn" />
          <ChannelMetric label="Nhấp liên kết trong bài" value={metricValue(threads, "clicks", threadsLoading)} note="Meta trả riêng theo liên kết" />
        </>}
        action={<button type="button" className={styles.channelAction} onClick={onOpenThreads}>Xem Insights Threads <span aria-hidden="true">→</span></button>}
      />
    </div>
    {websiteError && <div className={styles.inlineWarning} role="alert">Không tải được báo cáo website: {websiteError}</div>}
    {instagramError && <div className={styles.inlineWarning} role="alert">Không tải được Insights Instagram: {instagramError}</div>}
    {threadsError && <div className={styles.inlineWarning} role="alert">Không tải được Insights Threads: {threadsError}</div>}
    {(!canReadInstagram || instagram && !instagram.insightsAvailable || threads && !threads.insightsAvailable) && <div className={styles.socialOverviewNotice}><strong>Một phần dữ liệu mạng xã hội chưa sẵn sàng.</strong><span>Website vẫn được báo cáo độc lập. Kiểm tra token và quyền từng nền tảng; dữ liệu bị Meta ẩn hoặc chưa cấp quyền hiển thị là “—”, không bị đổi thành số 0.</span></div>}
    <div className={styles.reportingRules}>
      <span className={styles.rulesIcon} aria-hidden="true">i</span>
      <p><strong>Cách đọc số liệu:</strong> Views, reach và người theo dõi không được cộng thành một lượng người duy nhất giữa các nền tảng. Tương tác là lượt hành động của từng kênh. Đơn hàng/doanh thu được quy nguồn bằng UTM khi khách truy cập website.</p>
    </div>
    <section className={styles.attributionPanel}>
      <div><span className={styles.sectionEyebrow}>ĐO ĐƯỢC CHUYỂN ĐỔI</span><h4>Nối bài đăng với đơn hàng bằng UTM</h4><p>Gắn liên kết về website theo từng kênh để Marketing ghi nhận phiên, campaign và đơn đã thanh toán.</p></div>
      <code>?utm_source=instagram&amp;utm_medium=social&amp;utm_campaign=ten-chien-dich</code>
      <code>?utm_source=threads&amp;utm_medium=social&amp;utm_campaign=ten-chien-dich</code>
    </section>
  </section>;

  if (tab === "instagram") return <section className={styles.socialDetail} aria-labelledby="instagram-report-title">
    <div className={styles.socialDetailHeading}>
      <div><span className={styles.sectionEyebrow}>META INSIGHTS · INSTAGRAM</span><h3 id="instagram-report-title">Hiệu quả Instagram</h3><p>{days} ngày gần nhất · Dữ liệu lấy trực tiếp từ Meta, không sao chép bài viết vào Cherylish.</p></div>
      <button type="button" className={styles.managementButton} onClick={onOpenInstagram}>Quản lý Instagram <span aria-hidden="true">↗</span></button>
    </div>
    {!canReadInstagram
      ? <div className={styles.reportState + " " + styles.reportWarning} role="status"><strong>Tài khoản quản trị chưa có quyền xem Insights Instagram.</strong><span>Cần quyền <code>social.read</code> trong Cherylish Admin.</span><button type="button" onClick={onOpenInstagram}>Mở quản lý Instagram</button></div>
      : <ReportState report={instagram} loading={instagramLoading} error={instagramError} requiredPermission="instagram_manage_insights" onConnect={onOpenInstagram} platform="Instagram" />}
    {instagramAvailable && instagram && <>
      <div className={styles.socialDetailMetrics}>
        <ChannelMetric label="Lượt xem nội dung" value={count(instagram.metrics.views)} note="Views theo nội dung Meta trả" />
        <ChannelMetric label="Tài khoản tiếp cận" value={count(instagram.metrics.reach)} note="Reach của Instagram" />
        <ChannelMetric label="Tài khoản tương tác" value={count(instagram.metrics.accounts_engaged)} />
        <ChannelMetric label="Tổng tương tác" value={count(instagram.metrics.total_interactions)} note="Không cộng thêm likes/comments để tránh đếm trùng" />
        <ChannelMetric label="Lượt xem hồ sơ" value={count(instagram.metrics.profile_views)} />
        <ChannelMetric label="Lượt chạm liên kết hồ sơ" value={count(instagram.metrics.profile_links_taps)} />
        <ChannelMetric label="Lượt theo dõi từ bài" value={count(instagram.metrics.follows)} />
      </div>
      <section className={styles.socialPostsSection}><header><div><h4>Bài viết và Reel gần đây</h4><p>Tối đa 8 bài gần nhất có Insights mà Meta trả về.</p></div></header><PostCards report={instagram} platform="Instagram" /></section>
      <p className={styles.socialDetailNote}>“Tài khoản tiếp cận” là chỉ số riêng của Instagram; không đại diện cho tổng người tiếp cận Instagram và Threads cộng lại. Số liệu có thể chưa được Meta cung cấp cho mọi định dạng.</p>
    </>}
  </section>;

  return <section className={styles.socialDetail} aria-labelledby="threads-report-title">
    <div className={styles.socialDetailHeading}>
      <div><span className={styles.sectionEyebrow}>META INSIGHTS · THREADS</span><h3 id="threads-report-title">Hiệu quả Threads</h3><p>{days} ngày gần nhất · Dữ liệu lấy trực tiếp từ Meta; bài viết được mở theo yêu cầu.</p></div>
      <button type="button" className={styles.managementButton} onClick={onOpenThreads}>Quản lý Threads <span aria-hidden="true">↗</span></button>
    </div>
    <ReportState report={threads} loading={threadsLoading} error={threadsError} requiredPermission="threads_manage_insights" onConnect={onOpenThreads} platform="Threads" />
    {threadsAvailable && threads && <>
      <div className={styles.socialDetailMetrics}>
        <ChannelMetric label="Lượt xem hồ sơ" value={count(threads.metrics.views)} note="Không phải lượt xem bài" />
        <ChannelMetric label="Lượt nhấp liên kết trong bài" value={count(threads.metrics.clicks)} note="Không phải lượt nhấp link bio" />
        <ChannelMetric label="Người theo dõi hiện tại" value={count(threads.metrics.followers_count)} note="Số tại thời điểm lấy dữ liệu, không phải tăng trưởng kỳ" />
        <ChannelMetric label="Lượt thích" value={count(threads.metrics.likes)} />
        <ChannelMetric label="Phản hồi" value={count(threads.metrics.replies)} note="Chỉ phản hồi cấp tài khoản Meta trả" />
        <ChannelMetric label="Repost" value={count(threads.metrics.reposts)} />
        <ChannelMetric label="Trích dẫn" value={count(threads.metrics.quotes)} />
        <ChannelMetric label="Tổng hành động tương tác" value={count(interactions)} note="Likes + replies + reposts + quotes" />
      </div>
      <section className={styles.socialPostsSection}><header><div><h4>Bài viết Threads gần đây</h4><p>Tối đa 8 bài gần nhất có Insights mà Meta trả về.</p></div></header><PostCards report={threads} platform="Threads" /></section>
      <p className={styles.socialDetailNote}>Followers là tổng hiện tại, không phải tăng trưởng trong kỳ. Lượt xem bài Threads và lượt xem hồ sơ là hai chỉ số khác nhau; một số chỉ số bài có thể chưa được API cung cấp.</p>
    </>}
  </section>;
}
