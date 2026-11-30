"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { getCollectionState, mergeSocialPage, socialPostStatusSummary, socialProductLinkWarning, socialUpdatedAtLabel, updateSocialProductLink } from "../lib/social-ui-state.mjs";

type Platform = "FACEBOOK_PAGE" | "INSTAGRAM" | "THREADS";
type Account = { id: string; platform: Platform; remoteAccountId: string; displayName: string; username?: string | null; selected: boolean; connectionId: string; connectionName: string; connectionStatus: string; scopes?: string[]; missingScopes?: string[]; canManageComments?: boolean };
type Product = { id: string; sku: string; name: string; slug: string; productUrl: string; price: number; currentSalePrice: number; hasVariants: boolean; variants: Array<{ id: string; sku: string | null; label: string; price: number; currentSalePrice: number; stock: number }>; category: string | null; gemstone: string | null; material: string | null; images: Array<{ id: string; filename: string; alt?: string | null; mimeType: string; size: number; url: string }> };
type DraftTarget = { accountId: string; platform: Platform; caption: string; linkUrl: string; linkSource: "NONE" | "PRODUCT" | "MANUAL"; mediaAssetId: string };
type PostTarget = DraftTarget & { id?: string; status?: string; scheduledAt?: string | null; publishedAt?: string | null; previewUrl?: string | null; importedMediaAssets?: Array<{ id: string; instagramMediaId?: string | null; sortOrder: number; previewUrl?: string | null }>; permalink?: string | null; remoteContainerId?: string | null; remoteMediaId?: string | null; lastErrorCode?: string | null; account?: { displayName?: string; active?: boolean } | null; attempts?: Array<{ id?: string; status: string; errorCode?: string | null; startedAt: string; finishedAt?: string | null; remoteContainerId?: string | null; remoteMediaId?: string | null }>; reconciliations?: Array<{ decision: string; source: string; resultCode?: string | null; notes?: string | null; evidenceReference?: string | null; publishedAtReported?: string | null; createdAt: string; admin?: { displayName: string; email: string } }> };
type SocialPost = { id: string; title: string; status: string; revision: number; approvedRevision?: number | null; approvedAt?: string | null; updatedAt: string; lastErrorCode?: string | null; createdAt: string; sourceProductId?: string | null; sourceProductVariantId?: string | null; sourceProduct?: { id: string; sku: string; name: string; slug: string } | null; approvedCommerceSnapshot?: { productSku: string; variantSku: string | null; currency: string; listedUnitPrice: number; saleUnitPrice: number; promotionValue: number } | null; commerceCurrent?: { productSku: string; variantSku: string | null; currency: string; listedUnitPrice: number; saleUnitPrice: number; promotionValue: number } | null; commerceChanged?: boolean; targets: PostTarget[] };
type PostPage = { items: SocialPost[]; nextCursor: string | null; hasMore: boolean };
type InstagramMedia = { id: string; caption?: string; media_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; is_comment_enabled?: boolean; children?: { data?: Array<{ id: string; media_type?: string; media_url?: string; thumbnail_url?: string }> } };
type InstagramMediaPage = { account: string; items: InstagramMedia[]; nextCursor: string | null; hasMore: boolean; canManageComments: boolean };
type InstagramComment = { id: string; text?: string; timestamp?: string; username?: string; hidden?: boolean; like_count?: number; replies?: { data?: Array<{ id: string; text?: string; timestamp?: string; username?: string }> } };
type InstagramCommentPage = { mediaId: string; items: InstagramComment[]; nextCursor: string | null; hasMore: boolean };
type InstagramConversation = { id: string; updated_time?: string | null };
type InstagramConversationPage = { account: string; items: InstagramConversation[]; nextCursor: string | null; hasMore: boolean };
type InstagramDirectMessage = { id: string; created_time?: string; message?: string; from?: { id?: string; username?: string }; to?: { data?: Array<{ id?: string; username?: string }> } };
type InstagramConversationDetail = { id: string; updated_time?: string | null; messages: { data: InstagramDirectMessage[] }; customer: string | null; replyAllowed: boolean; replyWindowExpiresAt: string | null };
type InstagramInsights = { account: string; days: number; insightsAvailable: boolean; requiredScope?: string; metrics: Record<string, number | null>; posts: Array<{ id: string; caption: string; mediaType: string; mediaProductType: string; mediaUrl: string | null; permalink: string | null; timestamp: string | null; metrics: Record<string, number | null>; insightsError: string | null }>; postsError: string | null };
type ThreadsMedia = { id: string; text?: string; media_type?: string; media_url?: string; permalink?: string; timestamp?: string; username?: string; has_replies?: boolean; is_reply?: boolean; is_reply_owned_by_me?: boolean; root_post?: { id?: string }; replied_to?: { id?: string } };
type ThreadsPage = { account?: string; items: ThreadsMedia[]; nextCursor: string | null; hasMore: boolean; canDelete?: boolean; canReadReplies?: boolean; canManageReplies?: boolean; canReply?: boolean };
type ThreadsReplyPage = { items: ThreadsMedia[]; nextCursor: string | null; hasMore: boolean; canManageReplies: boolean; canReply: boolean; loading?: boolean };
type ThreadsInsights = { account: string; days: number; insightsAvailable: boolean; requiredScope?: string; metrics: Record<string, number | null>; posts: Array<{ id: string; text: string; mediaType: string; mediaUrl: string | null; permalink: string | null; timestamp: string | null; metrics: Record<string, number | null>; insightsError: string | null }>; postsError: string | null };
type Status = { configured: boolean; metaConfigured: boolean; instagramConfigured: boolean; facebookConfigured: boolean; threadsConfigured: boolean; threadsMissingConfig?: string[]; encryptionConfigured: boolean; permissionsRequired: string[]; accounts: Account[]; metrics: Partial<Record<"drafts" | "scheduled" | "published" | "partial" | "failed" | "unknown", number>> };
type Composer = { id?: string; title: string; sourceProductId: string; sourceProductVariantId: string; targets: DraftTarget[]; scheduleLocal: string; commerceReviewed: boolean };
type ResourceState = "loading" | "ready" | "error";

const API = "/api/admin/social";
const platformName = (platform: Platform) => platform === "INSTAGRAM" ? "Instagram Professional" : platform === "THREADS" ? "Threads" : "Facebook Page";
const platformMark = (platform: Platform) => platform === "INSTAGRAM" ? "IG" : platform === "THREADS" ? "@" : "f";
const platformClass = (platform: Platform) => platform === "INSTAGRAM" ? "instagram" : platform === "THREADS" ? "threads" : "facebook";
const threadsPermissionDetails = [
  ["threads_basic", "Hồ sơ và bài viết", "Đọc hồ sơ Threads và nội dung của tài khoản."],
  ["threads_content_publish", "Đăng nội dung", "Đăng bài và gửi phản hồi theo API Threads."],
  ["threads_delete", "Xóa bài", "Xóa bài Threads do tài khoản kết nối tạo."],
  ["threads_keyword_search", "Tìm kiếm từ khóa", "Tìm bài viết công khai theo từ khóa."],
  ["threads_manage_insights", "Insights", "Đọc chỉ số hiệu quả tài khoản và bài viết."],
  ["threads_manage_mentions", "Lượt nhắc đến", "Đọc bài viết nhắc đến tài khoản Threads."],
  ["threads_manage_replies", "Quản lý phản hồi", "Ẩn hoặc xử lý phản hồi theo quyền Meta cấp."],
  ["threads_profile_discovery", "Khám phá hồ sơ", "Tra cứu hồ sơ và bài viết công khai."],
  ["threads_read_replies", "Đọc phản hồi", "Đọc chuỗi phản hồi trên bài viết."],
] as const;
const statusName: Record<string, string> = { DRAFT: "Bản nháp", APPROVED: "Đã duyệt", SCHEDULED: "Đã lên lịch", PUBLISHING: "Đang đăng", PUBLISHED: "Đã đăng", PARTIAL: "Đăng một phần", FAILED: "Thất bại", UNKNOWN: "Cần đối soát", CANCELLED: "Đã hủy" };
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }) : "—";
const formatInstagramDate = (value?: string | null) => {
  if (!value) return "—";
  const numeric = /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : null;
  const date = numeric == null ? new Date(value) : new Date(numeric < 1_000_000_000_000 ? numeric * 1000 : numeric);
  return Number.isFinite(date.getTime()) ? formatDate(date.toISOString()) : "—";
};
const imageAllowed = (platform: Platform, image: Product["images"][number]) => platform === "INSTAGRAM" ? image.mimeType === "image/jpeg" && image.size <= 8 * 1024 * 1024 : ["image/jpeg", "image/png"].includes(image.mimeType);

class SocialApiError extends Error {
  constructor(message: string, readonly detail: string) { super(message); }
}

async function request<T>(path: string, method = "GET", body?: unknown, base = API): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, { method, credentials: "include", cache: "no-store", headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  } catch {
    throw new SocialApiError("Không kết nối được API Cherylish. Kiểm tra dịch vụ rồi thử lại.", `${method} ${path}: không kết nối được proxy.`);
  }
  const raw = await response.text().catch(() => "");
  let data: { message?: unknown } = {};
  try { data = raw ? JSON.parse(raw) as typeof data : {}; } catch { /* Keep raw server text out of the main UI. */ }
  if (!response.ok) {
    const message = typeof data.message === "string" && !/Cannot (GET|POST|PATCH|PUT|DELETE)|Internal Server Error/i.test(data.message) ? data.message : null;
    const friendly = response.status === 401 ? "Phiên đăng nhập quản trị đã hết hạn. Đăng nhập lại rồi thử lại."
      : response.status === 403 ? "Yêu cầu bị từ chối. Tải lại trang và kiểm tra quyền quản trị."
        : response.status === 404 ? "API Mạng xã hội chưa sẵn sàng. Hãy khởi động lại API Cherylish sau khi cập nhật."
          : response.status >= 500 ? "Máy chủ Cherylish đang gặp lỗi. Vui lòng thử lại sau."
            : message || "Yêu cầu chưa hoàn tất. Kiểm tra thông tin rồi thử lại.";
    throw new SocialApiError(friendly, `${method} ${path} · HTTP ${response.status}`);
  }
  if (!raw) return {} as T;
  try { return JSON.parse(raw) as T; }
  catch { throw new SocialApiError("API trả về dữ liệu không hợp lệ. Thử làm mới trang.", `${method} ${path} · phản hồi không phải JSON`); }
}

function blankComposer(accounts: Account[], fallbackPlatform: Platform = "INSTAGRAM"): Composer {
  const selected = accounts.filter((account) => account.selected);
  const targets = selected.filter((account, index, rows) => rows.findIndex((item) => item.platform === account.platform) === index).slice(0, 3).map((account) => ({ accountId: account.id, platform: account.platform, caption: "", linkUrl: "", linkSource: "NONE" as const, mediaAssetId: "" }));
  if (!targets.length) targets.push({ accountId: "", platform: fallbackPlatform, caption: "", linkUrl: "", linkSource: "NONE", mediaAssetId: "" });
  return { title: "", sourceProductId: "", sourceProductVariantId: "", targets, scheduleLocal: "", commerceReviewed: false };
}

export default function SocialWorkspace({ instagramOnly = false, threadsOnly = false }: { instagramOnly?: boolean; threadsOnly?: boolean } = {}) {
  const [tab, setTab] = useState<"overview" | "content" | "instagram" | "threads" | "calendar" | "accounts">(threadsOnly ? "threads" : instagramOnly ? "instagram" : "overview");
  const [status, setStatus] = useState<Status | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [recentPosts, setRecentPosts] = useState<SocialPost[]>([]);
  const [calendarPosts, setCalendarPosts] = useState<SocialPost[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [composer, setComposer] = useState<Composer | null>(null);
  const [search, setSearch] = useState("");
  const [postFilter, setPostFilter] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 7));
  const [calendarFilter, setCalendarFilter] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState("");
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState("");
  const [detailPost, setDetailPost] = useState<SocialPost | null>(null);
  const [manualDecision, setManualDecision] = useState("UNRESOLVED");
  const [manualNotes, setManualNotes] = useState("");
  const [manualEvidence, setManualEvidence] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [loadState, setLoadState] = useState<{ status: ResourceState; posts: ResourceState }>({ status: "loading", posts: "loading" });
  const [loadErrors, setLoadErrors] = useState<{ status: string; posts: string }>({ status: "", posts: "" });
  const [refreshing, setRefreshing] = useState(false);
  const refreshSequence = useRef(0);
  const contentSequence = useRef(0);
  const cursorRef = useRef<string | null>(null);
  const calendarSequence = useRef(0);
  const productSequence = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selecting, setSelecting] = useState<string[]>([]);
  const [syncingInstagram, setSyncingInstagram] = useState(false);
  const [instagramMedia, setInstagramMedia] = useState<InstagramMedia[]>([]);
  const [instagramMediaError, setInstagramMediaError] = useState("");
  const [instagramSyncCursor, setInstagramSyncCursor] = useState<string | null>(null);
  const [instagramSyncHasMore, setInstagramSyncHasMore] = useState(false);
  const instagramSyncRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (threadsOnly) setTab("threads");
    else if (instagramOnly) setTab("instagram");
  }, [threadsOnly, instagramOnly]);

  const loadContent = useCallback(async (append = false) => {
    const sequence = append ? contentSequence.current : ++contentSequence.current;
    if (!append) { cursorRef.current = null; setPosts([]); setHasMore(false); setContentLoading(true); setContentError(""); }
    else setContentLoading(true);
    const params = new URLSearchParams({ limit: "25" });
    if (postFilter) params.set("status", postFilter);
    if (search.trim()) params.set("q", search.trim());
    if (append && cursorRef.current) params.set("cursor", cursorRef.current);
    try {
      const page = await request<PostPage>(`/posts?${params.toString()}`);
      if (sequence !== contentSequence.current) return;
      setPosts((current) => mergeSocialPage(current, page.items, append));
      cursorRef.current = page.nextCursor;
      setHasMore(page.hasMore);
      setContentError("");
    } catch (caught) {
      if (sequence === contentSequence.current) setContentError(caught instanceof Error ? caught.message : "Không tải được danh sách nội dung.");
    } finally { if (sequence === contentSequence.current) setContentLoading(false); }
  }, [postFilter, search]);

  const syncInstagram = useCallback(async (cursor: string | null = null, silent = false) => {
    if (!status?.accounts.some((account) => account.platform === "INSTAGRAM" && account.selected)) {
      if (!silent) setError("Chọn một tài khoản Instagram trong mục Tài khoản trước khi đồng bộ.");
      return;
    }
    setSyncingInstagram(true);
    setError("");
    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const result = await request<InstagramMediaPage>(`/instagram/media${query}`);
      setInstagramMedia((current) => cursor ? [...current.filter((item) => !result.items.some((next) => next.id === item.id)), ...result.items] : result.items);
      setInstagramSyncCursor(result.nextCursor);
      setInstagramSyncHasMore(result.hasMore);
      setInstagramMediaError("");
      if (!silent) setNotice(`Đã tải ${result.items.length} bài từ ${result.account} trực tiếp qua Instagram; không sao chép bài hoặc ảnh vào DB.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Không tải được bài đăng Instagram.";
      setInstagramMediaError(message);
      if (!silent) setError(message);
    } finally { setSyncingInstagram(false); }
  }, [status]);
  instagramSyncRef.current = () => syncInstagram(null, true);

  async function updateInstagramComments(mediaId: string, enabled: boolean) {
    if (!enabled && !window.confirm("Tắt bình luận trên bài này ở Instagram? Người xem sẽ không thể tiếp tục bình luận.")) return;
    setBusy(true); setError("");
    try {
      await request(`/instagram/media/${encodeURIComponent(mediaId)}/comments`, "PATCH", { enabled });
      setInstagramMedia((current) => current.map((media) => media.id === mediaId ? { ...media, is_comment_enabled: enabled } : media));
      toast(enabled ? "Đã bật bình luận trên Instagram." : "Đã tắt bình luận trên Instagram.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không cập nhật được bình luận Instagram."); }
    finally { setBusy(false); }
  }

  const loadCalendar = useCallback(async () => {
    const sequence = ++calendarSequence.current;
    setCalendarLoading(true); setCalendarError("");
    const [year, month] = calendarMonth.split("-").map(Number);
    if (!year || !month || month > 12) { setCalendarError("Chọn tháng hợp lệ để tải lịch."); setCalendarLoading(false); return; }
    const from = new Date(Date.UTC(year, month - 1, 1, -7)).toISOString();
    const to = new Date(Date.UTC(year, month, 1, -7)).toISOString();
    try {
      const params = new URLSearchParams({ from, to });
      if (calendarFilter) params.set("status", calendarFilter);
      const rows = await request<SocialPost[]>(`/posts/calendar?${params.toString()}`);
      if (sequence === calendarSequence.current) setCalendarPosts(rows);
    } catch (caught) {
      if (sequence === calendarSequence.current) setCalendarError(caught instanceof Error ? caught.message : "Không tải được lịch đăng.");
    } finally { if (sequence === calendarSequence.current) setCalendarLoading(false); }
  }, [calendarMonth, calendarFilter]);

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    setRefreshing(true);
    const [statusResult, postsResult] = await Promise.allSettled([
      request<Status>("/status"),
      request<PostPage>("/posts?limit=5"),
    ]);
    if (sequence !== refreshSequence.current) return;
    const messageOf = (result: PromiseRejectedResult) => result.reason instanceof Error ? result.reason.message : "Không tải được dữ liệu. Vui lòng thử lại.";
    if (statusResult.status === "fulfilled") {
      setStatus(statusResult.value);
      setSelecting(statusResult.value.accounts.filter((account) => account.selected).map((account) => account.id));
      setLoadState((current) => ({ ...current, status: "ready" }));
      setLoadErrors((current) => ({ ...current, status: "" }));
    } else {
      setLoadState((current) => ({ ...current, status: "error" }));
      setLoadErrors((current) => ({ ...current, status: messageOf(statusResult) }));
    }
    if (postsResult.status === "fulfilled") {
      setRecentPosts(postsResult.value.items);
      setLoadState((current) => ({ ...current, posts: "ready" }));
      setLoadErrors((current) => ({ ...current, posts: "" }));
    } else {
      setLoadState((current) => ({ ...current, posts: "error" }));
      setLoadErrors((current) => ({ ...current, posts: messageOf(postsResult) }));
    }
    setRefreshing(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const metaOutcome = params.get("socialMeta");
    const instagramOutcome = params.get("socialInstagram");
    const instagramError = params.get("socialInstagramError");
    const facebookOutcome = params.get("socialFacebook");
    const threadsOutcome = params.get("socialThreads");
    const threadsError = params.get("socialThreadsError");
    const outcome = instagramOutcome || facebookOutcome || metaOutcome || threadsOutcome;
    if (outcome !== "success" && outcome !== "error") return;
    const provider = instagramOutcome ? "Instagram" : facebookOutcome || metaOutcome ? "Facebook" : "Threads";
    const safeThreadsError = threadsError && /^[A-Z0-9_:-]{1,80}$/.test(threadsError) ? threadsError : "";
    const threadsErrorText = safeThreadsError === "THREADS_OAUTH_DENIED" ? "Bạn đã hủy hoặc từ chối quyền Threads."
      : safeThreadsError === "THREADS_OAUTH_STATE_ALREADY_USED" ? "Phiên Threads này đã được xử lý hoặc dùng trước đó. Bấm Kết nối Threads để bắt đầu phiên mới."
        : safeThreadsError === "THREADS_OAUTH_STATE_EXPIRED" ? "Phiên kết nối Threads đã hết hạn. Bấm Kết nối Threads để bắt đầu lại."
          : safeThreadsError === "THREADS_OAUTH_STATE_NOT_FOUND" ? "Callback Threads không khớp phiên do Cherylish khởi tạo. Kiểm tra chính xác callback URL trong Meta rồi kết nối lại."
            : safeThreadsError === "THREADS_OAUTH_STATE_PROVIDER_MISMATCH" ? "Phiên xác thực không thuộc luồng Threads. Bắt đầu lại từ nút Kết nối Threads trong Admin."
              : safeThreadsError === "THREADS_PROFILE_MISMATCH" ? "Meta trả mã hồ sơ Threads không khớp token. Hãy thử lại sau khi cập nhật ứng dụng Cherylish."
                : safeThreadsError === "THREADS_BASIC_PERMISSION_MISSING" ? "Meta chưa cấp threads_basic cho token này. Bật quyền và kết nối lại Threads."
                  : safeThreadsError ? `Threads chưa kết nối được · mã lỗi ${safeThreadsError}. Kiểm tra cấu hình ứng dụng, quyền và tester role.`
        : "Threads chưa kết nối được. Kiểm tra cấu hình ứng dụng, quyền và tester role.";
    setNotice(outcome === "success" ? `Đã kết nối ${provider}. Mở mục Tài khoản để kiểm tra và chọn kênh đăng.` : provider === "Threads" ? threadsErrorText : `${provider} chưa kết nối được${instagramOutcome && instagramError ? ` · mã lỗi ${instagramError}` : ". Kiểm tra quyền ứng dụng và tester role"}.`);
    const url = new URL(window.location.href);
    url.searchParams.delete("socialMeta");
    url.searchParams.delete("socialInstagram");
    url.searchParams.delete("socialInstagramError");
    url.searchParams.delete("socialFacebook");
    url.searchParams.delete("socialThreads");
    url.searchParams.delete("socialThreadsError");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);
  useEffect(() => {
    if (tab !== "content" && tab !== "calendar") return;
    const timer = window.setInterval(() => { void refresh(); if (tab === "content" && !composer) void loadContent(false); else if (tab === "calendar") void loadCalendar(); }, 15_000);
    return () => window.clearInterval(timer);
  }, [tab, composer, loadContent, loadCalendar, refresh]);
  const socialStatusReady = Boolean(status);
  useEffect(() => {
    if (tab !== "content" || composer || !socialStatusReady) return;
    void instagramSyncRef.current();
    const timer = window.setInterval(() => void instagramSyncRef.current(), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [tab, composer, socialStatusReady]);
  useEffect(() => {
    if (tab !== "instagram" || composer) return;
    const timer = window.setTimeout(() => void loadContent(false), search ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [tab, composer, search, postFilter, loadContent]);
  useEffect(() => { if (tab === "calendar") void loadCalendar(); }, [tab, calendarMonth, loadCalendar]);
  const loadProducts = useCallback(async (query = "") => {
    const sequence = ++productSequence.current;
    try {
      const rows = await request<Product[]>(`/products${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ""}`);
      if (sequence === productSequence.current) setProducts(rows);
    } catch (caught) {
      if (sequence === productSequence.current) setError(caught instanceof Error ? caught.message : "Không tải được sản phẩm.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadProducts(productSearch), 250);
    return () => window.clearTimeout(timer);
  }, [productSearch, loadProducts]);

  const managedAccounts = useMemo(() => status?.accounts || [], [status]);
  const accountRows = useMemo(() => instagramOnly ? managedAccounts.filter((account) => account.platform === "INSTAGRAM") : threadsOnly ? managedAccounts.filter((account) => account.platform === "THREADS") : managedAccounts, [instagramOnly, threadsOnly, managedAccounts]);
  const selectedAccounts = useMemo(() => managedAccounts.filter((account) => account.selected), [managedAccounts]);
  const visiblePosts = posts;

  function toast(message: string) { setNotice(message); window.setTimeout(() => setNotice(""), 4200); }
  async function startConnect() {
    setBusy(true); setError("");
    try { const result = await request<{ authorizationUrl: string }>("/instagram/authorize", "POST", {}); window.location.assign(result.authorizationUrl); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không bắt đầu được Instagram OAuth."); setBusy(false); }
  }

  async function startFacebookConnect() {
    setBusy(true); setError("");
    try { const result = await request<{ authorizationUrl: string }>("/meta/authorize", "POST", {}); window.location.assign(result.authorizationUrl); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không bắt đầu được Facebook OAuth."); setBusy(false); }
  }

  async function startThreadsConnect() {
    setBusy(true); setError("");
    try { const result = await request<{ authorizationUrl: string }>("/threads/authorize", "POST", {}); window.location.assign(result.authorizationUrl); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không bắt đầu được Threads OAuth."); setBusy(false); }
  }

  function openNew() {
    const availableAccounts = instagramOnly ? managedAccounts.filter((account) => account.platform === "INSTAGRAM") : threadsOnly ? managedAccounts.filter((account) => account.platform === "THREADS") : managedAccounts;
    setComposer(blankComposer(availableAccounts, threadsOnly ? "THREADS" : "INSTAGRAM"));
    setProductSearch("");
    void loadProducts("");
    setTab(threadsOnly ? "content" : instagramOnly ? "instagram" : "content");
  }

  function editPost(post: SocialPost) {
    if (!["DRAFT", "FAILED"].includes(post.status)) return;
    setComposer({ id: post.id, title: post.title, sourceProductId: post.sourceProductId || "", sourceProductVariantId: post.sourceProductVariantId || "", scheduleLocal: "", commerceReviewed: false, targets: post.targets.map((target) => ({ accountId: target.accountId || "", platform: target.platform, caption: target.caption, linkUrl: target.linkUrl || "", linkSource: target.linkSource || (target.linkUrl ? "MANUAL" : "NONE"), mediaAssetId: target.mediaAssetId || "" })) });
    setProductSearch(post.sourceProduct?.sku || "");
    void loadProducts(post.sourceProduct?.sku || "");
    setTab(threadsOnly ? "content" : instagramOnly ? "instagram" : "content");
  }

  function patchTarget(index: number, patch: Partial<DraftTarget>) {
    setComposer((current) => current ? { ...current, targets: current.targets.map((target, targetIndex) => targetIndex === index ? { ...target, ...patch } : target) } : current);
  }

  function addChannel(platform: Platform) {
    setComposer((current) => current && current.targets.length < 3 ? { ...current, targets: [...current.targets, { accountId: "", platform, caption: "", linkUrl: "", linkSource: "NONE", mediaAssetId: "" }] } : current);
  }

  function chooseProduct(productId: string) {
    const product = products.find((row) => row.id === productId);
    setComposer((current) => current ? { ...current, sourceProductId: productId, sourceProductVariantId: "", commerceReviewed: false, targets: current.targets.map((target) => { const compatible = product?.images.filter((image) => imageAllowed(target.platform, image)) || []; const currentImage = compatible.find((image) => image.id === target.mediaAssetId); return { ...updateSocialProductLink(target, productId, product?.productUrl), mediaAssetId: currentImage?.id || compatible[0]?.id || "" }; }) } : current);
  }

  async function saveDraft(): Promise<SocialPost | null> {
    if (!composer) return null;
    if (!composer.targets.length) { setError("Thêm ít nhất một kênh nội dung."); return null; }
    setBusy(true); setError("");
    try {
      const payload = { title: composer.title, sourceProductId: composer.sourceProductId || null, sourceProductVariantId: composer.sourceProductVariantId || null, targets: composer.targets.map((target) => ({ ...target, accountId: target.accountId || null, linkUrl: target.linkUrl || null, mediaAssetId: target.mediaAssetId || null })) };
      const post = await request<SocialPost>(composer.id ? `/posts/${composer.id}` : "/posts", composer.id ? "PATCH" : "POST", payload);
      setComposer((current) => current ? { ...current, id: post.id } : current);
      await refresh();
      if (tab === "content") void loadContent(false);
      toast("Đã lưu bản nháp mạng xã hội.");
      return post;
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không lưu được bản nháp."); return null; }
    finally { setBusy(false); }
  }

  async function approve(schedule = false) {
    if (!composer) return;
    let post = composer.id ? null : await saveDraft();
    if (composer.id) post = await saveDraft();
    if (!post) return;
    let scheduledAt: string | null = null;
    if (schedule) {
      if (!composer.scheduleLocal) { setError("Chọn thời gian lên lịch theo giờ Việt Nam."); return; }
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(composer.scheduleLocal)) { setError("Thời gian lên lịch không hợp lệ."); return; }
      const localDate = new Date(`${composer.scheduleLocal}:00+07:00`);
      if (!Number.isFinite(localDate.getTime())) { setError("Thời gian lên lịch không hợp lệ."); return; }
      scheduledAt = localDate.toISOString();
    }
    setBusy(true); setError("");
    try {
      await request(`/posts/${post.id}/approve`, "POST", { scheduledAt, commerceReviewed: composer.commerceReviewed });
      setComposer(null);
      await refresh();
      void loadContent(false);
      setTab(threadsOnly ? "threads" : instagramOnly ? "instagram" : "content");
      toast(schedule ? "Đã duyệt và lên lịch đăng." : "Đã duyệt nội dung. Bấm Đăng ngay khi sẵn sàng.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không duyệt được nội dung."); }
    finally { setBusy(false); }
  }

  async function action(path: string, message: string) {
    setBusy(true); setError("");
    try { await request(path, "POST", {}); await refresh(); if (tab === "content") void loadContent(false); if (tab === "calendar") void loadCalendar(); toast(message); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Thao tác chưa hoàn tất."); }
    finally { setBusy(false); }
  }

  async function saveSelection() {
    setBusy(true); setError("");
    try { const isolatedPlatform = instagramOnly ? "INSTAGRAM" : threadsOnly ? "THREADS" : null; const accountIds = isolatedPlatform ? [...managedAccounts.filter((account) => account.platform !== isolatedPlatform && account.selected).map((account) => account.id), ...selecting.filter((id) => managedAccounts.some((account) => account.id === id && account.platform === isolatedPlatform))] : selecting; await request("/accounts/selection", "PATCH", { accountIds }); await refresh(); toast("Đã lưu các tài khoản đích được chọn."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không lưu được tài khoản."); }
    finally { setBusy(false); }
  }

  async function disconnect(connectionId: string) {
    if (!window.confirm("Ngắt kết nối Meta này? Bản nháp và lịch sử sẽ được giữ lại.")) return;
    setBusy(true); setError("");
    try { await request(`/connections/${connectionId}/disconnect`, "POST", {}); await refresh(); toast("Đã ngắt kết nối Meta."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không ngắt được Meta."); }
    finally { setBusy(false); }
  }

  function productForComposer() { return products.find((product) => product.id === composer?.sourceProductId); }
  function productSalePrice() { const product = productForComposer(); return product?.hasVariants ? product.variants.find((variant) => variant.id === composer?.sourceProductVariantId)?.currentSalePrice : product?.currentSalePrice; }
  function linkWarning(target: DraftTarget) { const product = productForComposer(); return socialProductLinkWarning(target, product?.productUrl || ""); }
  async function openDetails(post: SocialPost) {
    setDetailPost(post);
    setBusy(true); setError("");
    try { setDetailPost(await request<SocialPost>(`/posts/${post.id}`)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không tải được chi tiết bài đăng."); }
    finally { setBusy(false); }
  }
  async function verifyUnknown(target: PostTarget) {
    if (!detailPost || !target.id) return;
    setBusy(true); setError("");
    try { const updated = await request<SocialPost>(`/posts/${detailPost.id}/targets/${target.id}/verify`, "POST", {}); setDetailPost(updated); await refresh(); if (tab === "content") void loadContent(false); toast("Đã ghi nhận kết quả truy vấn Meta và lưu lịch sử đối soát."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không đối soát được kênh."); }
    finally { setBusy(false); }
  }
  async function saveManualReconciliation(target: PostTarget) {
    if (!detailPost || !target.id) return;
    setBusy(true); setError("");
    try { const updated = await request<SocialPost>(`/posts/${detailPost.id}/targets/${target.id}/reconcile`, "POST", { decision: manualDecision, notes: manualNotes, evidenceReference: manualEvidence }); setDetailPost(updated); setManualNotes(""); setManualEvidence(""); await refresh(); if (tab === "content") void loadContent(false); toast("Đã lưu đối soát thủ công cùng người thực hiện và dấu vết kiểm tra."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không lưu được đối soát thủ công."); }
    finally { setBusy(false); }
  }
  async function retryUnknown(target: PostTarget) {
    if (!detailPost || !target.id || !window.confirm("Meta vẫn có thể đã nhận bài. Tạo lần gửi mới có nguy cơ đăng trùng. Bạn xác nhận nguy cơ này và muốn tiếp tục?")) return;
    setBusy(true); setError("");
    try { const updated = await request<SocialPost>(`/posts/${detailPost.id}/targets/${target.id}/retry-after-reconciliation`, "POST", { acknowledgeDuplicateRisk: true }); setDetailPost(updated); await refresh(); if (tab === "content") void loadContent(false); toast("Đã lưu quyết định cho phép thử lại sau đối soát."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không cho phép thử lại kênh."); }
    finally { setBusy(false); }
  }
  const loadErrorMessages = [loadErrors.status, loadErrors.posts].filter(Boolean);
  const hasStaleData = Boolean((status && loadErrors.status) || (posts.length && loadErrors.posts));
  const instagramStatusText = !status?.instagramConfigured ? (!status?.encryptionConfigured ? "Thiếu khóa mã hóa token trên máy chủ" : "Instagram App chưa được cấu hình") : "Sẵn sàng kết nối trực tiếp bằng tài khoản Instagram";
  const facebookStatusText = !status?.facebookConfigured ? (!status?.encryptionConfigured ? "Thiếu khóa mã hóa token trên máy chủ" : "Facebook App chưa được cấu hình") : "Sẵn sàng kết nối Facebook Page";
  const reviewCount = status && status.metrics.failed !== undefined && status.metrics.unknown !== undefined && status.metrics.partial !== undefined ? status.metrics.failed + status.metrics.unknown + status.metrics.partial : undefined;
  const metricValue = (value?: number) => value === undefined ? "—" : value.toLocaleString("vi-VN");

  return <section className="social-workspace" aria-label={threadsOnly ? "Quản lý Threads Cherylish" : instagramOnly ? "Quản lý Instagram Cherylish" : "Mạng xã hội Cherylish"}>
    <div className="social-heading">
      <div><span className="social-eyebrow">Cherylish · {threadsOnly ? "THREADS" : instagramOnly ? "INSTAGRAM BUSINESS" : "CONTENT & PUBLISHING"}</span><h1>{threadsOnly ? "Quản lý Threads" : instagramOnly ? "Quản lý Instagram" : "Mạng xã hội"}</h1><p>{threadsOnly ? "Bài viết, phản hồi, Insights và quyền truy cập của tài khoản Threads." : instagramOnly ? "Bài đăng, bình luận, tin nhắn và thống kê từ tài khoản Instagram đã kết nối." : "Chuẩn bị, duyệt và theo dõi nội dung Facebook và Threads độc lập."}</p></div>
      <div className="social-heading-actions"><button type="button" className="social-button social-button-light" onClick={() => void refresh()} disabled={refreshing || busy} aria-label={threadsOnly ? "Làm mới dữ liệu Threads" : instagramOnly ? "Làm mới dữ liệu Instagram" : "Làm mới dữ liệu mạng xã hội"}>{refreshing ? "Đang làm mới…" : "Làm mới"}</button></div>
    </div>

    <nav className="social-tabs" aria-label="Khu vực mạng xã hội" role="tablist">
      {(threadsOnly ? composer ? [["threads", "Threads"], ["content", "Soạn bài"], ["accounts", "Tài khoản"]] as const : [["threads", "Threads"], ["accounts", "Tài khoản"]] as const : instagramOnly ? [["instagram", "Instagram"], ["accounts", "Tài khoản"]] as const : [["overview", "Tổng quan"], ["content", "Nội dung"], ["threads", "Threads"], ["calendar", "Lịch đăng"], ["accounts", "Tài khoản"]] as const).map(([key, label]) => <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? "active" : ""} onClick={() => { if (key !== "content") setComposer(null); setTab(key); }}>{label}</button>)}
    </nav>
    {error && <div className="social-alert" role="alert"><span>!</span><p>{error}</p><button onClick={() => setError("")}>Đóng</button></div>}
    {notice && <div className="social-success" role="status">{notice}<button onClick={() => setNotice("")}>Đóng</button></div>}
    {loadErrorMessages.length > 0 && <div className="social-load-alert" role="alert"><span aria-hidden="true">!</span><div><strong>{hasStaleData ? "Một phần dữ liệu chưa được cập nhật" : "Không tải được một phần dữ liệu"}</strong><p>{loadErrorMessages.join(" ")}{hasStaleData ? " Dữ liệu đã tải trước đó vẫn được giữ lại." : ""}</p></div><button type="button" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? "Đang thử…" : "Thử lại"}</button></div>}
    {refreshing && <div className="social-refresh-status" role="status" aria-live="polite">Đang cập nhật dữ liệu…</div>}

    {tab === "overview" && (status ? <>
      <div className="social-kpis">
        <MetricCard label="Bản nháp" value={metricValue(status.metrics.drafts)} kind="draft"/>
        <MetricCard label="Lịch đăng" value={metricValue(status.metrics.scheduled)} kind="schedule"/>
        <MetricCard label="Đã đăng" value={metricValue(status.metrics.published)} kind="published"/>
        <MetricCard label="Cần kiểm tra" value={metricValue(reviewCount)} kind="review"/>
      </div>
      <div className="social-overview-grid">
        <article className="social-panel social-connect-card">
          <span className="social-eyebrow">INSTAGRAM</span>
          <h2>{status.instagramConfigured ? "Kết nối Instagram" : "Hoàn tất cấu hình Instagram"}</h2>
          <p>Kết nối tài khoản Instagram chuyên nghiệp để soạn, duyệt và lên lịch bài đăng từ Cherylish.</p>
          <div className={`social-meta-readiness ${status.instagramConfigured ? "ready" : "needs-setup"}`}><span aria-hidden="true">{status.instagramConfigured ? "●" : "!"}</span>{instagramStatusText}</div>
          <button type="button" className="social-button social-button-primary" onClick={() => void startConnect()} disabled={!status.instagramConfigured || busy}>{status.instagramConfigured ? "Kết nối Instagram" : "Instagram Unified Login chưa sẵn sàng"}</button>
          <p className="social-connect-note">Đăng nhập Meta và chọn tài khoản Instagram chuyên nghiệp trong Business Portfolio; không cần Facebook Page.</p>
        </article>
        <article className="social-panel social-connect-card">
          <span className="social-eyebrow">FACEBOOK</span>
          <h2>{status.facebookConfigured ? "Kết nối Facebook Page" : "Hoàn tất cấu hình Facebook"}</h2>
          <p>Kết nối Facebook Page riêng. Việc này không bắt buộc để kết nối Instagram hoặc Threads.</p>
          <div className={`social-meta-readiness ${status.facebookConfigured ? "ready" : "needs-setup"}`}><span aria-hidden="true">{status.facebookConfigured ? "●" : "!"}</span>{facebookStatusText}</div>
          <button type="button" className="social-button social-button-primary" onClick={() => void startFacebookConnect()} disabled={!status.facebookConfigured || busy}>{status.facebookConfigured ? "Kết nối Facebook" : "Facebook OAuth chưa sẵn sàng"}</button>
          <p className="social-connect-note">Cần cấp quyền Page bạn quản lý để đăng bài lên Facebook Page.</p>
        </article>
        <article className="social-panel social-connect-card">
          <span className="social-eyebrow">THREADS</span>
          <h2>{status.threadsConfigured ? "Kết nối Threads" : "Hoàn tất cấu hình Threads"}</h2>
          <p>Kết nối Threads riêng qua Threads API; không dùng chung đăng nhập Instagram hoặc Facebook.</p>
          <div className={`social-meta-readiness ${status.threadsConfigured ? "ready" : "needs-setup"}`}><span aria-hidden="true">{status.threadsConfigured ? "●" : "!"}</span>{status.threadsConfigured ? "Sẵn sàng kết nối" : `Thiếu cấu hình: ${(status.threadsMissingConfig || []).join(", ") || "kiểm tra URL OAuth"}`}</div>
          <button type="button" className="social-button social-button-primary" onClick={() => void startThreadsConnect()} disabled={!status.threadsConfigured || busy}>{status.threadsConfigured ? "Kết nối Threads" : "Threads OAuth chưa sẵn sàng"}</button>
          <p className="social-connect-note">OAuth yêu cầu các quyền Threads đã bật trên Meta: đọc bài, đăng/xóa, Insights, mentions, replies, tìm kiếm và khám phá. Nếu đã kết nối trước đó, hãy kết nối lại để cấp quyền mới vào token.</p>
        </article>
        <article className="social-panel">
          <div className="social-panel-title"><div><span className="social-eyebrow">PUBLISHING STATUS</span><h2>Kênh đã chọn</h2></div><button type="button" className="social-text-button" onClick={() => setTab("accounts")}>Quản lý tài khoản →</button></div>
          {selectedAccounts.length ? <div className="social-account-list">{selectedAccounts.map((account) => <div key={account.id}><span className={`social-platform-mark ${platformClass(account.platform)}`}>{platformMark(account.platform)}</span><span><strong>{account.displayName}</strong><small>{platformName(account.platform)} · {account.connectionName}</small></span><span className={`social-account-state ${account.connectionStatus === "ACTIVE" && !account.missingScopes?.length ? "connected" : "needs-attention"}`}>{account.connectionStatus !== "ACTIVE" ? "Cần kết nối lại" : account.missingScopes?.length ? `Thiếu quyền (${account.missingScopes.length})` : "Đã chọn · đã kết nối"}</span></div>)}</div> : <div className="social-empty compact">Chưa chọn tài khoản đích. Bản nháp vẫn có thể được soạn và lưu.</div>}
        </article>
      </div>
      <article className="social-panel social-recent"><div className="social-panel-title"><div><span className="social-eyebrow">LATEST ACTIVITY</span><h2>Nội dung gần đây</h2></div><button type="button" className="social-text-button" onClick={() => setTab("content")}>Xem tất cả →</button></div><PostList posts={recentPosts.slice(0, 5)} loading={loadState.posts === "loading"} error={loadErrors.posts} onRetry={refresh} onEdit={editPost} onAction={action} onDetails={openDetails} busy={busy} emptyText="Chưa có hoạt động mạng xã hội. Soạn bản nháp đầu tiên để bắt đầu."/></article>
    </> : <ResourcePanel state={loadState.status} error={loadErrors.status} onRetry={refresh} title="Trạng thái kết nối"/>)}

    {tab === "instagram" && !composer && <InstagramWorkspace account={status?.accounts.find((account) => account.platform === "INSTAGRAM" && account.selected) || null} configured={Boolean(status?.instagramConfigured)} onConnect={() => void startConnect()} onCompose={openNew} onManageAccounts={() => setTab("accounts")} media={instagramMedia} mediaLoading={syncingInstagram} mediaError={instagramMediaError} hasMore={instagramSyncHasMore} onRefresh={() => syncInstagram(null)} onLoadMore={() => syncInstagram(instagramSyncCursor)} onUpdateComments={updateInstagramComments} busy={busy}/>}
    {tab === "threads" && <ThreadsWorkspace account={status?.accounts.find((account) => account.platform === "THREADS" && account.selected) || null} configured={Boolean(status?.threadsConfigured)} missingConfig={status?.threadsMissingConfig || []} onConnect={() => void startThreadsConnect()} onCompose={openNew} onNotify={toast} onManageAccounts={() => setTab("accounts")} busy={busy}/>}

    {tab === "accounts" && (status ? <div className="social-panel social-accounts-panel">
      <div className="social-panel-title"><div><span className="social-eyebrow">CONNECTED DESTINATIONS</span><h2>{threadsOnly ? "Tài khoản Threads" : instagramOnly ? "Tài khoản Instagram" : "Tài khoản mạng xã hội"}</h2><p>{threadsOnly ? "Chọn tài khoản Threads dùng để xem, đăng bài và quản lý phản hồi." : instagramOnly ? "Chọn tài khoản Instagram dùng cho nội dung và thống kê." : "Instagram, Facebook Page và Threads được kết nối, chọn và đăng độc lập."}</p></div><div className="social-heading-actions">{(instagramOnly || threadsOnly) && <button type="button" className="social-button social-button-light" onClick={() => setTab(threadsOnly ? "threads" : "instagram")}>Quay lại {threadsOnly ? "Threads" : "Instagram"}</button>}{!threadsOnly && <button type="button" className="social-button social-button-light" onClick={() => void startConnect()} disabled={!status.instagramConfigured || busy}>+ Instagram</button>}{!instagramOnly && !threadsOnly && <button type="button" className="social-button social-button-light" onClick={() => void startFacebookConnect()} disabled={!status.facebookConfigured || busy}>+ Facebook</button>}{!instagramOnly && <button type="button" className="social-button social-button-primary" onClick={() => void startThreadsConnect()} disabled={!status.threadsConfigured || busy}>+ Threads</button>}</div></div>
      {!accountRows.length ? <div className="social-empty">{threadsOnly ? (status.threadsConfigured ? "Chưa có tài khoản Threads kết nối." : `Threads chưa sẵn sàng: ${status.threadsMissingConfig?.join(", ") || "kiểm tra cấu hình máy chủ"}.`) : instagramOnly ? (status.instagramConfigured ? "Chưa có tài khoản Instagram kết nối." : "Chưa cấu hình Instagram.") : status.instagramConfigured || status.facebookConfigured || status.threadsConfigured ? "Chưa có tài khoản mạng xã hội kết nối." : `Chưa có tài khoản kết nối. ${instagramStatusText}.`}</div> : <div className="social-account-grid">{accountRows.map((account) => <article className="social-account-card" key={account.id}>
        <label className="social-account-label" htmlFor={`social-account-${account.id}`}><input id={`social-account-${account.id}`} type="checkbox" checked={selecting.includes(account.id)} onChange={(event) => setSelecting((current) => event.target.checked ? [...current, account.id] : current.filter((id) => id !== account.id))}/><span className={`social-platform-mark ${platformClass(account.platform)}`}>{platformMark(account.platform)}</span><span className="social-account-copy"><strong>{account.displayName}</strong><small>{platformName(account.platform)}{account.username ? ` · @${account.username}` : ""}</small><small>{account.connectionName}</small></span></label>
        <div className="social-account-card-status"><span className={`social-account-state ${account.connectionStatus === "ACTIVE" && !account.missingScopes?.length ? "connected" : "needs-attention"}`}>{account.connectionStatus !== "ACTIVE" ? "Cần kết nối lại" : account.missingScopes?.length ? `Thiếu quyền · ${account.missingScopes.join(", ")}` : "Đã kết nối"}</span><span className="social-account-check">{selecting.includes(account.id) ? "Đã chọn" : "Chưa chọn"}</span><button type="button" className="social-text-button danger" onClick={() => void disconnect(account.connectionId)} disabled={busy}>Ngắt kết nối</button></div>
      </article>)}</div>}
      {accountRows.length > 0 && <div className="social-footer-actions"><small>{accountRows.filter((account) => selecting.includes(account.id)).length} tài khoản sẽ xuất hiện ở composer.</small><button type="button" className="social-button social-button-primary" onClick={() => void saveSelection()} disabled={busy}>Lưu lựa chọn</button></div>}
      {!threadsOnly && <div className="social-permission-note"><strong>Quyền theo nguồn</strong><span>Instagram: {status.permissionsRequired.filter((scope) => scope.startsWith("instagram_")).join(" · ")}{!instagramOnly && <><br/>Facebook: {status.permissionsRequired.filter((scope) => scope.startsWith("pages_")).join(" · ")}<br/>Threads: {status.permissionsRequired.filter((scope) => scope.startsWith("threads_")).join(" · ")}</>}</span><small>{instagramOnly ? "Instagram kết nối bằng Unified Login của Meta; cấu hình quyết định tài khoản và quyền được cấp." : "Instagram dùng Unified Login theo config ID riêng. Facebook Page và Threads vẫn dùng OAuth/token riêng."}</small></div>}
    </div> : <ResourcePanel state={loadState.status} error={loadErrors.status} onRetry={refresh} title="Tài khoản Meta"/>)}

    {tab === "content" && !composer && <section className="social-panel social-content-panel"><div className="social-toolbar"><div><span className="social-eyebrow">CONTENT LIBRARY</span><h2>Quản lý nội dung</h2></div><div className="social-toolbar-controls"><label className="social-search-field"><span className="sr-only">Tìm nội dung</span><input type="search" aria-label="Tìm nội dung" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tiêu đề hoặc nội dung…"/></label><label className="social-filter-field"><span className="sr-only">Lọc trạng thái</span><select aria-label="Lọc trạng thái" value={postFilter} onChange={(event) => setPostFilter(event.target.value)}><option value="">Tất cả trạng thái</option>{Object.entries(statusName).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div></div><h3 className="social-local-library-heading">Bản nháp và nội dung đã đăng từ Admin</h3><PostList posts={visiblePosts} loading={contentLoading} error={contentError} onRetry={() => loadContent(false)} onEdit={editPost} onAction={action} onDetails={openDetails} busy={busy} emptyText={search || postFilter ? "Không có nội dung khớp điều kiện lọc." : "Chưa có bản nháp hoặc nội dung do Admin tạo."}/>{hasMore && <div className="social-load-more"><button type="button" className="social-button social-button-light" onClick={() => void loadContent(true)} disabled={contentLoading}>{contentLoading ? "Đang tải…" : "Tải thêm nội dung"}</button></div>}</section>}

    {tab === "calendar" && <section className="social-panel social-calendar"><div className="social-toolbar"><div><span className="social-eyebrow">SCHEDULE · ASIA/HO_CHI_MINH</span><h2>Lịch đăng và kết quả</h2><p>Thời gian hiển thị theo giờ Việt Nam (GMT+7). Bài lên lịch dùng giờ đích; bài đã đăng dùng thời điểm Meta xác nhận.</p></div><div className="social-calendar-controls"><label className="social-filter-field"><span>Tháng</span><input type="month" value={calendarMonth} onChange={(event) => setCalendarMonth(event.target.value)}/></label><label className="social-filter-field"><span>Trạng thái</span><select value={calendarFilter} onChange={(event) => setCalendarFilter(event.target.value)}><option value="">Tất cả</option>{Object.entries(statusName).filter(([value]) => ["SCHEDULED", "PUBLISHING", "PUBLISHED", "PARTIAL", "FAILED", "UNKNOWN"].includes(value)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button type="button" className="social-button social-button-light" onClick={() => setTab("content")}>Mở thư viện nội dung</button></div></div><PostList posts={calendarPosts} loading={calendarLoading} error={calendarError} onRetry={loadCalendar} onEdit={editPost} onAction={action} onDetails={openDetails} busy={busy} emptyText="Không có lịch đăng hoặc kết quả trong tháng này."/></section>}
    {(tab === "content" || (instagramOnly && tab === "instagram")) && composer && <section className="social-composer-layout">
      <div className="social-panel social-composer"><div className="social-panel-title"><div><span className="social-eyebrow">CONTENT BRIEF</span><h2>{composer.id ? "Chỉnh sửa bản nháp" : "Soạn nội dung"}</h2><p>Chọn sản phẩm, ảnh đã duyệt và viết nội dung riêng cho từng kênh.</p></div><button className="social-text-button" onClick={() => { setComposer(null); if (threadsOnly) setTab("threads"); else if (instagramOnly) setTab("instagram"); }}>← Quay lại</button></div>
        <div className="social-form-grid">
          <label className="social-field social-wide"><span>Tiêu đề nội bộ</span><input value={composer.title} onChange={(event) => setComposer({ ...composer, title: event.target.value })} placeholder="Ví dụ: Bộ sưu tập sắc xanh" maxLength={180}/></label>
          <label className="social-field"><span>Sản phẩm Cherylish</span><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Tìm theo tên hoặc SKU"/><select value={composer.sourceProductId} onChange={(event) => chooseProduct(event.target.value)}><option value="">Không gắn sản phẩm</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select></label>
          {productForComposer()?.hasVariants && <label className="social-field"><span>Biến thể được quảng bá</span><select value={composer.sourceProductVariantId} onChange={(event) => setComposer({ ...composer, sourceProductVariantId: event.target.value, commerceReviewed: false })}><option value="">Chọn biến thể cụ thể</option>{productForComposer()?.variants.map((variant) => <option key={variant.id} value={variant.id} disabled={variant.stock <= 0}>{variant.label || variant.sku || variant.id} · {variant.currentSalePrice.toLocaleString("vi-VN")} ₫ · tồn {variant.stock}</option>)}</select><small>Không tự lấy biến thể đầu tiên hoặc giá thấp nhất. Chỉ biến thể còn hàng mới có thể duyệt.</small></label>}
          {productForComposer() && <div className="social-commerce-review social-wide"><strong>Giá hiện tại để đối chiếu nội dung</strong><span>{productSalePrice() == null ? "Chọn biến thể trước khi duyệt" : `${productSalePrice()!.toLocaleString("vi-VN")} ₫ · VND`}</span><small>Giá được lưu cùng revision khi duyệt. Nếu giá hoặc khuyến mãi đổi trước lúc đăng, hệ thống sẽ chặn target và yêu cầu duyệt lại. Hãy kiểm tra caption có nêu giá hay không.</small><label><input type="checkbox" checked={composer.commerceReviewed} onChange={(event) => setComposer({ ...composer, commerceReviewed: event.target.checked })}/> Tôi đã rà soát giá bán/khuyến mãi và caption với đúng sản phẩm, biến thể.</label></div>}
          <div className="social-wide social-channel-heading"><span>Nội dung theo kênh</span><div>{!instagramOnly && !threadsOnly && <><button type="button" onClick={() => addChannel("INSTAGRAM")} disabled={busy || composer.targets.length >= 3 || composer.targets.some((target) => target.platform === "INSTAGRAM")}>+ Instagram</button><button type="button" onClick={() => addChannel("FACEBOOK_PAGE")} disabled={busy || composer.targets.length >= 3 || composer.targets.some((target) => target.platform === "FACEBOOK_PAGE")}>+ Facebook</button><button type="button" onClick={() => addChannel("THREADS")} disabled={busy || composer.targets.length >= 3 || composer.targets.some((target) => target.platform === "THREADS")}>+ Threads</button></>}</div></div>
          {composer.targets.map((target, index) => <article className="social-channel-editor social-wide" key={`${target.platform}-${index}`}>
            <div className="social-channel-editor-heading"><span className={`social-platform-mark ${platformClass(target.platform)}`}>{platformMark(target.platform)}</span><strong>{platformName(target.platform)}</strong>{composer.targets.length > 1 && <button type="button" className="social-text-button" onClick={() => setComposer({ ...composer, targets: composer.targets.filter((_, itemIndex) => itemIndex !== index) })}>Gỡ kênh</button>}</div>
            <label className="social-field"><span>Tài khoản đích</span><select value={target.accountId} onChange={(event) => patchTarget(index, { accountId: event.target.value })}><option value="">Lưu bản nháp, chọn tài khoản sau</option>{managedAccounts.filter((account) => account.platform === target.platform).map((account) => <option key={account.id} value={account.id}>{account.displayName}{account.selected ? " · đã chọn" : " · chưa chọn trong quản lý tài khoản"}</option>)}</select></label>
            <label className="social-field"><span>Nội dung</span><textarea value={target.caption} onChange={(event) => patchTarget(index, { caption: event.target.value })} rows={5} maxLength={target.platform === "THREADS" ? 500 : 2200} placeholder={target.platform === "INSTAGRAM" ? "Viết caption cho Instagram…" : target.platform === "THREADS" ? "Viết nội dung cho Threads…" : "Viết nội dung cho Facebook…"}/><small>{target.caption.length}/{target.platform === "THREADS" ? "500 ký tự (500 byte UTF-8 tối đa)" : "2200"} · Không tự động bổ sung thông tin chưa được Cherylish xác nhận.</small></label>
            {target.platform !== "INSTAGRAM" && <label className="social-field"><span>Liên kết (không bắt buộc)</span><input value={target.linkUrl} onChange={(event) => patchTarget(index, { linkUrl: event.target.value, linkSource: event.target.value ? "MANUAL" : "NONE" })} placeholder={productForComposer()?.productUrl || "Liên kết HTTPS công khai"}/>{linkWarning(target) && <small className="social-inline-warning">Liên kết nhập tay hiện khác sản phẩm đang chọn. Hệ thống giữ nguyên; hãy xác nhận đúng liên kết trước khi duyệt.</small>}</label>}
            <label className="social-field"><span>Ảnh sản phẩm đã duyệt {target.platform === "INSTAGRAM" ? "· bắt buộc" : "· không bắt buộc"}</span><select value={target.mediaAssetId} onChange={(event) => patchTarget(index, { mediaAssetId: event.target.value })}><option value="">Không đính kèm ảnh</option>{productForComposer()?.images.filter((image) => imageAllowed(target.platform, image)).map((image) => <option key={image.id} value={image.id}>{image.alt || image.filename}</option>)}</select><small>{target.platform === "INSTAGRAM" ? "Instagram cần JPEG công khai, tối đa 8 MB; chỉ ảnh đã duyệt/QC đạt." : "Ảnh đã duyệt/QC đạt, lưu trên CDN công khai để kênh đích tải."}</small></label>
            {target.mediaAssetId && productForComposer()?.images.find((image) => image.id === target.mediaAssetId)?.url && <img className="social-image-preview" src={productForComposer()?.images.find((image) => image.id === target.mediaAssetId)?.url} alt="Ảnh sản phẩm đã chọn"/>}
          </article>)}
        </div>
        <div className="social-composer-actions"><button type="button" className="social-button social-button-light" onClick={() => void saveDraft()} disabled={busy}>{busy ? "Đang lưu…" : "Lưu bản nháp"}</button><button type="button" className="social-button social-button-light" onClick={() => void approve(false)} disabled={busy || !composer.targets.some((target) => target.accountId) || Boolean(composer.sourceProductId && !composer.commerceReviewed) || Boolean(productForComposer()?.hasVariants && !composer.sourceProductVariantId)}>Duyệt nội dung</button><label className="social-schedule-field"><span>Lên lịch giờ Việt Nam</span><input type="datetime-local" value={composer.scheduleLocal} onChange={(event) => setComposer({ ...composer, scheduleLocal: event.target.value })}/></label><button type="button" className="social-button social-button-primary" onClick={() => void approve(true)} disabled={busy || !composer.targets.some((target) => target.accountId) || Boolean(composer.sourceProductId && !composer.commerceReviewed) || Boolean(productForComposer()?.hasVariants && !composer.sourceProductVariantId)}>Duyệt & lên lịch</button></div>
        <p className="social-footnote">Đăng ngay chỉ bật sau khi nội dung đã được duyệt. Mọi chỉnh sửa sau duyệt sẽ tạo revision mới và cần duyệt lại.</p>
      </div>
      <aside className="social-panel social-preview"><span className="social-eyebrow">BẢN XEM TRƯỚC · CHƯA ĐĂNG</span><h2>Xem trước bài đăng</h2>{composer.targets.map((target, index) => <article className="social-preview-card" key={`${target.platform}-${index}`}><header><span className={`social-platform-mark ${platformClass(target.platform)}`}>{platformMark(target.platform)}</span><span><strong>{target.accountId ? status?.accounts.find((account) => account.id === target.accountId)?.displayName || platformName(target.platform) : platformName(target.platform)}</strong><small>Bản xem trước · Chưa đăng</small></span></header>{target.mediaAssetId && productForComposer()?.images.find((image) => image.id === target.mediaAssetId)?.url && <img src={productForComposer()?.images.find((image) => image.id === target.mediaAssetId)?.url} alt="Ảnh xem trước"/>}<p>{target.caption || "Nội dung của bạn sẽ hiển thị ở đây."}</p>{target.linkUrl && <small>{target.linkUrl}</small>}</article>)}{!composer.targets.length && <p>Thêm một kênh để xem trước.</p>}</aside>
    </section>}

    {tab === "content" && !composer && <div className="social-after-list"><button type="button" className="social-button social-button-primary" onClick={openNew}>+ Soạn nội dung mới</button></div>}
    {detailPost && <div className="social-detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailPost(null); }}><aside className="social-detail-panel" role="dialog" aria-modal="true" aria-labelledby="social-detail-title"><header><div><span className="social-eyebrow">POST & TARGET AUDIT</span><h2 id="social-detail-title">{detailPost.title}</h2><p>Revision {detailPost.revision} · {statusName[detailPost.status] || detailPost.status}</p></div><button type="button" className="social-text-button" onClick={() => setDetailPost(null)}>Đóng</button></header>
      {detailPost.sourceProductId && <section className="social-detail-commerce"><strong>Đối chiếu giá lúc duyệt và hiện tại</strong>{detailPost.approvedCommerceSnapshot ? <p>Lúc duyệt: {detailPost.approvedCommerceSnapshot.saleUnitPrice.toLocaleString("vi-VN")} ₫ · {detailPost.approvedCommerceSnapshot.variantSku || detailPost.approvedCommerceSnapshot.productSku}{detailPost.approvedCommerceSnapshot.promotionValue ? ` · giảm ${detailPost.approvedCommerceSnapshot.promotionValue}%` : ""}</p> : <p>Chưa có snapshot giá ở lần duyệt này. Cần kiểm tra thủ công.</p>}{detailPost.commerceCurrent && <p>Hiện tại: {detailPost.commerceCurrent.saleUnitPrice.toLocaleString("vi-VN")} ₫ · {detailPost.commerceCurrent.variantSku || detailPost.commerceCurrent.productSku}{detailPost.commerceCurrent.promotionValue ? ` · giảm ${detailPost.commerceCurrent.promotionValue}%` : ""}</p>}{detailPost.commerceChanged && <div className="social-inline-warning">Giá/khuyến mãi đã đổi sau khi duyệt. Worker sẽ không gửi các target chưa đăng; sửa và duyệt lại bản nội dung.</div>}</section>}
      {detailPost.targets.map((target, index) => <article className="social-detail-target" key={target.id || `${target.platform}-${index}`}><div className="social-detail-target-title"><span className={`social-platform-mark small ${platformClass(target.platform)}`}>{platformMark(target.platform)}</span><div><strong>{target.account?.displayName || platformName(target.platform)}</strong><small>{statusName[target.status || detailPost.status] || target.status} · {formatDate(target.scheduledAt || target.publishedAt)}</small></div></div>
        <dl><dt>Mã lỗi an toàn</dt><dd>{target.lastErrorCode || "—"}</dd><dt>Container ID</dt><dd>{target.remoteContainerId || "Chưa có"}</dd><dt>Remote media/post ID</dt><dd>{target.remoteMediaId || "Chưa có"}</dd><dt>Liên kết</dt><dd>{target.permalink ? <a href={target.permalink} target="_blank" rel="noreferrer">Mở bài Meta ↗</a> : "Chưa có permalink đã xác minh"}</dd></dl>
        <h3>Lịch sử gửi</h3>{target.attempts?.length ? target.attempts.map((attempt) => <div className="social-detail-history" key={attempt.id || attempt.startedAt}><span>{formatDate(attempt.startedAt)} → {attempt.finishedAt ? formatDate(attempt.finishedAt) : "đang xử lý"}</span><span>{attempt.status} · {attempt.errorCode || "không lỗi"}</span><small>{attempt.remoteContainerId ? `Container ${attempt.remoteContainerId}` : ""} {attempt.remoteMediaId ? `· Media ${attempt.remoteMediaId}` : ""}</small></div>) : <p>Chưa có lần gửi.</p>}
        <h3>Lịch sử đối soát</h3>{target.reconciliations?.length ? target.reconciliations.map((entry, entryIndex) => <div className="social-detail-history" key={`${entry.createdAt}-${entryIndex}`}><span>{formatDate(entry.createdAt)} · {entry.decision} ({entry.source}) · {entry.admin?.displayName || entry.admin?.email || "Admin"}</span><span>{entry.resultCode || ""} {entry.notes || ""}</span>{entry.evidenceReference && <small>Tham chiếu: {entry.evidenceReference}</small>}</div>) : <p>Chưa có đối soát.</p>}
        {target.status === "UNKNOWN" && <div className="social-reconcile-actions"><p>Không gửi lại tự động. Đối soát theo đúng tài khoản đích hoặc ghi nhận kiểm tra thủ công; permalink nhập tay chỉ là tham chiếu.</p><button type="button" className="social-button social-button-light" disabled={busy} onClick={() => void verifyUnknown(target)}>Kiểm tra bằng Meta API</button><label className="social-field"><span>Kết quả kiểm tra thủ công</span><select value={manualDecision} onChange={(event) => setManualDecision(event.target.value)}><option value="UNRESOLVED">Chưa xác định</option><option value="CONFIRMED_NOT_PUBLISHED">Đã xác nhận chưa đăng</option><option value="CONFIRMED_PUBLISHED">Đã xác nhận đã đăng</option></select></label><label className="social-field"><span>Ghi chú (5–1.200 ký tự)</span><textarea value={manualNotes} onChange={(event) => setManualNotes(event.target.value)} maxLength={1200} rows={3}/></label><label className="social-field"><span>Tham chiếu bằng chứng (không tự truy cập URL)</span><input value={manualEvidence} onChange={(event) => setManualEvidence(event.target.value)} maxLength={2000} placeholder="Ví dụ: kiểm tra trực tiếp trong Meta Business Suite"/></label><button type="button" className="social-button social-button-primary" disabled={busy || manualNotes.trim().length < 5 || (manualDecision === "CONFIRMED_PUBLISHED" && !manualEvidence.trim())} onClick={() => void saveManualReconciliation(target)}>Lưu kết quả thủ công</button>{["CONFIRMED_NOT_PUBLISHED", "UNRESOLVED"].includes(target.reconciliations?.[0]?.decision || "") && <button type="button" className="social-button social-button-danger" disabled={busy} onClick={() => void retryUnknown(target)}>Cho phép thử lại sau khi xác nhận rủi ro đăng trùng</button>}</div>}
      </article>)}
    </aside></div>}
    {busy && <div className="social-busy" role="status">Đang lưu thay đổi…</div>}
  </section>;
}

function MetricCard({ label, value, kind }: { label: string; value: string; kind: "draft" | "schedule" | "published" | "review" }) {
  return <article className={`social-kpi social-kpi-${kind}`}><span className="social-kpi-icon" aria-hidden="true"><MetricIcon kind={kind}/></span><div className="social-kpi-copy"><span>{label}</span><strong>{value}</strong><small>Trạng thái từ hệ thống đăng bài</small></div></article>;
}

function MetricIcon({ kind }: { kind: "draft" | "schedule" | "published" | "review" }) {
  if (kind === "schedule") return <svg viewBox="0 0 24 24" fill="none"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>;
  if (kind === "published") return <svg viewBox="0 0 24 24" fill="none"><path d="m5 12 4.5 4.5L19 7"/></svg>;
  if (kind === "review") return <svg viewBox="0 0 24 24" fill="none"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>;
  return <svg viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v6h5"/></svg>;
}

function InstagramWorkspace({ account, configured, onConnect, onCompose, onManageAccounts, media, mediaLoading, mediaError, hasMore, onRefresh, onLoadMore, onUpdateComments, busy }: { account: Account | null; configured: boolean; onConnect: () => void; onCompose: () => void; onManageAccounts: () => void; media: InstagramMedia[]; mediaLoading: boolean; mediaError: string; hasMore: boolean; onRefresh: () => Promise<void>; onLoadMore: () => Promise<void>; onUpdateComments: (id: string, enabled: boolean) => Promise<void>; busy: boolean }) {
  const [section, setSection] = useState<"posts" | "comments" | "messages" | "insights" | "permissions">("posts");
  const [days, setDays] = useState(30);
  const [insights, setInsights] = useState<InstagramInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState("");
  const [insightsRefreshKey, setInsightsRefreshKey] = useState(0);
  const connected = Boolean(account);
  const scopes = account?.scopes || [];
  const canManageComments = Boolean(account?.canManageComments || scopes.includes("instagram_manage_comments"));
  const canReadInsights = scopes.includes("instagram_manage_insights");

  useEffect(() => {
    if (section !== "insights" || !account || !canReadInsights) return;
    let cancelled = false;
    setInsightsLoading(true); setInsightsError("");
    void request<InstagramInsights>(`/insights?days=${days}`, "GET", undefined, "/api/admin/admin/marketing/instagram")
      .then((result) => { if (!cancelled) setInsights(result); })
      .catch((error) => { if (!cancelled) setInsightsError(error instanceof Error ? error.message : "Không tải được Insights Instagram."); })
      .finally(() => { if (!cancelled) setInsightsLoading(false); });
    return () => { cancelled = true; };
  }, [section, account?.id, days, canReadInsights, insightsRefreshKey]);

  const count = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("vi-VN");
  const metricRows = [
    ["views", "Lượt xem nội dung", "Tổng lượt xem hoặc phát nội dung."],
    ["reach", "Tài khoản tiếp cận", "Tài khoản duy nhất được tiếp cận."],
    ["accounts_engaged", "Tài khoản tương tác", "Tài khoản đã tương tác với nội dung."],
    ["total_interactions", "Tổng tương tác", "Lượt thích, bình luận, lưu và chia sẻ mà Meta cung cấp."],
    ["profile_views", "Lượt xem hồ sơ", "Meta có thể không trả chỉ số này cho một số tài khoản/API."],
    ["profile_links_taps", "Lượt chạm nút liên hệ", "Chạm nút liên hệ trên hồ sơ, không phải click liên kết bio."],
    ["follows", "Lượt theo dõi từ bài", "Chỉ có ở một số định dạng và bài viết."],
    ["likes", "Lượt thích", "Tổng lượt thích được Meta trả về."],
    ["comments", "Lượt bình luận", "Tổng lượt bình luận được Meta trả về."],
    ["saved", "Lượt lưu", "Số lần nội dung được lưu."],
    ["shares", "Lượt chia sẻ", "Số lần nội dung được chia sẻ."],
    ["reposts", "Lượt đăng lại", "Chỉ hiển thị nếu Meta hỗ trợ với tài khoản/khoảng thời gian."],
  ] as const;
  const permissionRows = [
    ["instagram_basic", "Đọc hồ sơ và bài đăng"],
    ["instagram_content_publish", "Đăng nội dung từ Admin"],
    ["instagram_manage_comments", "Đọc, trả lời, ẩn/hiện và xóa bình luận"],
    ["instagram_manage_insights", "Insights tài khoản và từng bài"],
    ["instagram_manage_messages", "Instagram Direct API"],
    ["pages_show_list", "Liệt kê Page được cấp trong cấu hình"],
    ["pages_read_engagement", "Đọc tương tác Page liên kết"],
    ["pages_manage_metadata", "Quản lý đăng ký webhook Page"],
  ] as const;

  return <section className="social-instagram-page" aria-label="Quản lý Instagram">
    <header className="social-panel social-instagram-header"><div><span className="social-eyebrow">INSTAGRAM PROFESSIONAL</span><h2>Instagram</h2><p>Quản lý bài đăng, bình luận, tin nhắn và Insights trực tiếp qua Meta.</p>{account && <div className="social-instagram-account"><span className="social-platform-mark instagram">IG</span><span><strong>{account.displayName}</strong><small>{account.username ? `@${account.username} · ` : ""}{account.connectionName}</small></span><span className="social-account-state connected">Đã kết nối</span></div>}</div><div className="social-heading-actions">{account ? <><button type="button" className="social-button social-button-light" onClick={onManageAccounts}>Tài khoản</button><button type="button" className="social-button social-button-light" onClick={onCompose} disabled={busy}>+ Soạn bài</button></> : <button type="button" className="social-button social-button-primary" onClick={configured ? onConnect : onManageAccounts}>{configured ? "Kết nối Instagram" : "Cấu hình tài khoản"}</button>}</div></header>
    {!account && <div className="social-panel social-instagram-setup"><strong>Chưa chọn tài khoản Instagram</strong><p>{configured ? "Kết nối hoặc chọn tài khoản Instagram Professional để đọc nội dung và Insights." : "Thiếu cấu hình OAuth Instagram trên máy chủ."}</p><button type="button" className="social-button social-button-light" onClick={onManageAccounts}>Mở tài khoản mạng xã hội</button></div>}
    {account && <>
      <nav className="social-instagram-tabs" role="tablist" aria-label="Khu vực Instagram">
        {([["posts", "Bài viết"], ["comments", "Bình luận"], ["messages", "Tin nhắn"], ["insights", "Thống kê"], ["permissions", "Quyền đã cấp"]] as const).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={section === key} className={section === key ? "active" : ""} onClick={() => setSection(key)}>{label}</button>)}
      </nav>
      {section === "posts" && <InstagramMediaLibrary items={media} loading={mediaLoading} error={mediaError} hasMore={hasMore} canManageComments={canManageComments} connected={connected} onRefresh={onRefresh} onLoadMore={onLoadMore} onUpdateComments={onUpdateComments} busy={busy}/>}
      {section === "comments" && <InstagramCommentsWorkspace media={media} loadingMedia={mediaLoading} canManageComments={canManageComments} onConnect={onConnect} busy={busy}/>}
      {section === "messages" && <InstagramMessagesWorkspace account={account} onConnect={onConnect}/>}
      {section === "insights" && <div className="social-instagram-insights">
        <div className="social-instagram-tools"><div><strong>Thống kê Instagram</strong><small>{insights?.account || account.displayName} · dữ liệu trực tiếp từ Meta</small></div><div><label>Khoảng thời gian<select value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>7 ngày</option><option value={30}>30 ngày</option><option value={90}>90 ngày</option></select></label><button type="button" className="social-button social-button-light" onClick={() => setInsightsRefreshKey((value) => value + 1)} disabled={insightsLoading}>{insightsLoading ? "Đang tải…" : "Làm mới"}</button></div></div>
        {!canReadInsights ? <div className="social-permission-notice"><strong>Tài khoản chưa cấp quyền Insights trong token hiện tại.</strong><span>Cần <code>instagram_manage_insights</code>. Sau khi bật quyền trong Meta, kết nối lại Instagram để cập nhật quyền vào token.</span><button type="button" className="social-button social-button-light" onClick={onConnect}>Kết nối lại Instagram</button></div> : insightsError ? <div className="social-resource-panel state-error" role="alert"><strong>Không tải được Insights Instagram</strong><p>{insightsError}</p><button type="button" className="social-button social-button-light" onClick={() => setInsightsRefreshKey((value) => value + 1)}>Thử lại</button></div> : insightsLoading && !insights ? <div className="social-empty">Đang tải Insights Instagram…</div> : insights && !insights.insightsAvailable ? <div className="social-permission-notice"><strong>Meta chưa cấp quyền đọc Insights cho kết nối này.</strong><span>Cần <code>{insights.requiredScope || "instagram_manage_insights"}</code>. Kết nối lại sau khi bật quyền trong Meta.</span><button type="button" className="social-button social-button-light" onClick={onConnect}>Kết nối lại Instagram</button></div> : insights && <>
          <div className="social-instagram-metrics">{metricRows.map(([key, label, description]) => <article key={key}><span>{label}</span><strong>{count(insights.metrics[key])}</strong><small>{description}</small></article>)}</div>
          {insights.postsError && <div className="social-inline-warning">Tải được thống kê tài khoản nhưng chưa tải được thống kê từng bài ({insights.postsError}).</div>}
          <section className="social-panel social-instagram-post-insights"><div><strong>Hiệu quả từng bài gần đây</strong><small>Tối đa 8 bài gần nhất có chỉ số Meta trả về.</small></div>{insights.posts.map((post) => <article key={post.id}><div className="social-instagram-post-title">{post.mediaUrl && <img src={post.mediaUrl} alt="" loading="lazy"/>}<span><strong>{post.caption || (post.mediaProductType === "REELS" ? "Reel" : "Bài viết")}</strong><small>{post.mediaProductType} · {formatDate(post.timestamp)}</small></span>{post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer">Mở bài ↗</a>}</div><div className="social-instagram-post-metrics">{[["views", "Lượt xem"], ["reach", "Tiếp cận"], ["total_interactions", "Tương tác"], ["profile_visits", "Ghé hồ sơ"], ["follows", "Theo dõi"], ["saved", "Lượt lưu"]].map(([key, label]) => <span key={key}><small>{label}</small><strong>{count(post.metrics[key])}</strong></span>)}</div>{post.insightsError && <small className="social-instagram-insight-warning">Một số chỉ số của bài này không được Meta cung cấp ({post.insightsError}).</small>}</article>)}{!insights.posts.length && <p className="social-empty compact">Chưa có bài hoặc Reel có Insights trong khoảng thời gian này.</p>}</section>
          <p className="social-instagram-note">Chỉ số là số Meta trả về. Dấu gạch nghĩa là API không cung cấp chỉ số đó; nó không được xem là 0.</p>
        </>}
      </div>}
      {section === "permissions" && <section className="social-panel social-instagram-permissions"><div><span className="social-eyebrow">INSTAGRAM UNIFIED LOGIN</span><h3>Quyền đang có trong token</h3><p>Danh sách này đọc từ token Meta hiện tại. Sau khi đổi quyền trong cấu hình Unified Login, hãy kết nối lại để cập nhật token.</p><p>Luồng đăng nhập sử dụng Configuration ID của app Meta; đây là luồng phù hợp với app mới hiện tại.</p></div><div className="social-instagram-permission-list">{permissionRows.map(([scope, label]) => { const granted = scopes.includes(scope); return <article key={scope} className={granted ? "granted" : "missing"}><span aria-hidden="true">{granted ? "✓" : "—"}</span><div><strong>{label}</strong><code>{scope}</code></div><b>{granted ? "Đã cấp" : "Chưa có trong token"}</b></article>; })}</div><div className="social-instagram-permission-actions"><p>{scopes.length ? `Meta trả về ${scopes.length} quyền cho kết nối này.` : "Chưa đọc được quyền của kết nối."} Inbox đọc hội thoại trực tiếp qua Conversations API, không lưu bản sao trong Cherylish. Webhook chỉ cần nếu muốn nhận cập nhật gần như tức thời; nút Làm mới vẫn đọc dữ liệu hiện tại từ Instagram.</p><button type="button" className="social-button social-button-light" onClick={onConnect}>Cấp lại quyền Instagram</button></div></section>}
    </>}
  </section>;
}

function InstagramCommentsWorkspace({ media, loadingMedia, canManageComments, onConnect, busy }: { media: InstagramMedia[]; loadingMedia: boolean; canManageComments: boolean; onConnect: () => void; busy: boolean }) {
  const [mediaId, setMediaId] = useState("");
  const [comments, setComments] = useState<InstagramComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const currentMedia = media.find((item) => item.id === mediaId) || null;

  useEffect(() => { if (!mediaId && media[0]?.id) setMediaId(media[0].id); }, [mediaId, media]);
  const load = async (append = false) => {
    if (!mediaId || !canManageComments) return;
    setLoading(true); setError("");
    try {
      const query = append && cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const page = await request<InstagramCommentPage>(`/instagram/media/${encodeURIComponent(mediaId)}/comments${query}`);
      setComments((old) => append ? [...old, ...page.items.filter((item) => !old.some((existing) => existing.id === item.id))] : page.items);
      setCursor(page.nextCursor); setHasMore(page.hasMore);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không tải được bình luận Instagram."); }
    finally { setLoading(false); }
  };
  useEffect(() => { setComments([]); setCursor(null); setHasMore(false); if (mediaId && canManageComments) void load(false); }, [mediaId, canManageComments]);

  async function reply(commentId: string) {
    const message = (replies[commentId] || "").trim();
    if (!message || actionBusy) return;
    setActionBusy(true); setError("");
    try { await request(`/instagram/comments/${encodeURIComponent(commentId)}/replies`, "POST", { message }); setReplies((old) => ({ ...old, [commentId]: "" })); await load(false); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không gửi được phản hồi."); }
    finally { setActionBusy(false); }
  }
  async function setHidden(comment: InstagramComment) {
    setActionBusy(true); setError("");
    try { await request(`/instagram/comments/${encodeURIComponent(comment.id)}/visibility`, "PATCH", { hidden: !comment.hidden }); await load(false); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không đổi được trạng thái bình luận."); }
    finally { setActionBusy(false); }
  }
  async function remove(comment: InstagramComment) {
    if (!window.confirm("Xóa bình luận này khỏi Instagram? Thao tác này không thể hoàn tác.")) return;
    setActionBusy(true); setError("");
    try { await request(`/instagram/comments/${encodeURIComponent(comment.id)}`, "DELETE"); setComments((old) => old.filter((item) => item.id !== comment.id)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Không xóa được bình luận."); }
    finally { setActionBusy(false); }
  }

  return <section className="social-panel social-instagram-comments"><div className="social-instagram-tools"><div><strong>Quản lý bình luận</strong><small>Đọc, trả lời công khai, ẩn/hiện hoặc xóa bình luận trên bài của tài khoản.</small></div><div><label>Bài viết<select value={mediaId} onChange={(event) => setMediaId(event.target.value)} disabled={!media.length}><option value="">Chọn bài viết</option>{media.map((item) => <option key={item.id} value={item.id}>{item.caption?.trim().slice(0, 65) || (item.media_type === "VIDEO" ? "Reel/Video" : "Bài viết")} · {formatDate(item.timestamp)}</option>)}</select></label><button type="button" className="social-button social-button-light" onClick={() => void load(false)} disabled={!mediaId || loading || !canManageComments}>{loading ? "Đang tải…" : "Làm mới"}</button></div></div>
    {!canManageComments ? <div className="social-permission-notice"><strong>Chưa có quyền quản lý bình luận trong token này.</strong><span>Cần <code>instagram_manage_comments</code>. Bật quyền trong Meta, sau đó cấp lại quyền ở đây.</span><button type="button" className="social-button social-button-light" onClick={onConnect}>Kết nối lại Instagram</button></div> : !media.length && !loadingMedia ? <div className="social-empty compact">Chưa có bài đăng để xem bình luận. Làm mới thư viện Instagram trước.</div> : error ? <div className="social-resource-panel state-error" role="alert"><p>{error}</p><button type="button" className="social-button social-button-light" onClick={() => void load(false)}>Thử lại</button></div> : !mediaId || loadingMedia ? <div className="social-empty">Đang tải danh sách bài đăng…</div> : <>
      {currentMedia && <div className="social-instagram-selected-post"><span>{currentMedia.media_type === "CAROUSEL_ALBUM" ? "Album" : currentMedia.media_type === "VIDEO" ? "Video/Reel" : "Ảnh"}</span><strong>{currentMedia.caption || "Không có caption"}</strong>{currentMedia.permalink && <a href={currentMedia.permalink} target="_blank" rel="noreferrer">Mở bài trên Instagram ↗</a>}</div>}
      {loading && !comments.length ? <div className="social-empty">Đang tải bình luận từ Instagram…</div> : !comments.length ? <div className="social-empty compact">Không có bình luận trong kết quả API cho bài này.</div> : <div className="social-instagram-comment-list">{comments.map((comment) => <article key={comment.id} className={comment.hidden ? "hidden" : ""}><header><strong>{comment.username ? `@${comment.username}` : "Tài khoản Instagram"}</strong><time>{formatDate(comment.timestamp)}</time>{comment.hidden && <span className="social-instagram-hidden-badge">Đang ẩn</span>}</header><p>{comment.text || "(Bình luận không có nội dung văn bản)"}</p>{Boolean(comment.replies?.data?.length) && <div className="social-instagram-replies">{comment.replies?.data?.map((item) => <p key={item.id}><strong>{item.username ? `@${item.username}` : "Trả lời"}</strong> {item.text}</p>)}</div>}<form onSubmit={(event) => { event.preventDefault(); void reply(comment.id); }}><label><span className="sr-only">Trả lời bình luận của {comment.username || "khách"}</span><input value={replies[comment.id] || ""} onChange={(event) => setReplies((old) => ({ ...old, [comment.id]: event.target.value }))} maxLength={2200} placeholder="Trả lời công khai…"/></label><button type="submit" className="social-button social-button-light" disabled={actionBusy || busy || !(replies[comment.id] || "").trim()}>Trả lời</button></form><footer><span>{comment.like_count == null ? "" : `${comment.like_count.toLocaleString("vi-VN")} lượt thích`}</span><button type="button" className="social-text-button" onClick={() => void setHidden(comment)} disabled={actionBusy || busy}>{comment.hidden ? "Hiện lại" : "Ẩn"}</button><button type="button" className="social-text-button danger" onClick={() => void remove(comment)} disabled={actionBusy || busy}>Xóa</button></footer></article>)}</div>}
      {hasMore && <div className="social-load-more"><button type="button" className="social-button social-button-light" onClick={() => void load(true)} disabled={loading}>{loading ? "Đang tải…" : "Tải bình luận cũ hơn"}</button></div>}
    </>}
  </section>;
}

function InstagramMessagesWorkspace({ account, onConnect }: { account: Account; onConnect: () => void }) {
  const canManageMessages = account.scopes?.includes("instagram_manage_messages") === true;
  const [items, setItems] = useState<InstagramConversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<InstagramConversationDetail | null>(null);
  const [replyText, setReplyText] = useState("");
  const [listLoading, setListLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [listError, setListError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);

  useEffect(() => {
    if (!canManageMessages) return;
    let cancelled = false;
    setListLoading(true); setListError("");
    void request<InstagramConversationPage>("/instagram/conversations")
      .then((page) => {
        if (cancelled) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setSelectedId((current) => current && page.items.some((item) => item.id === current) ? current : page.items[0]?.id || "");
      })
      .catch((error) => { if (!cancelled) setListError(error instanceof Error ? error.message : "Không tải được hội thoại Instagram."); })
      .finally(() => { if (!cancelled) setListLoading(false); });
    return () => { cancelled = true; };
  }, [account.id, canManageMessages, refreshKey]);

  useEffect(() => {
    if (!selectedId || !canManageMessages) { setDetail(null); return; }
    let cancelled = false;
    setDetail(null); setReplyText(""); setDetailLoading(true); setDetailError("");
    void request<InstagramConversationDetail>(`/instagram/conversations/${encodeURIComponent(selectedId)}`)
      .then((result) => { if (!cancelled) setDetail(result); })
      .catch((error) => { if (!cancelled) setDetailError(error instanceof Error ? error.message : "Không tải được tin nhắn Instagram."); })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [account.id, canManageMessages, selectedId, detailRefreshKey]);

  async function loadOlder() {
    if (!nextCursor || listLoading) return;
    setListLoading(true); setListError("");
    try {
      const page = await request<InstagramConversationPage>(`/instagram/conversations?cursor=${encodeURIComponent(nextCursor)}`);
      setItems((current) => [...current, ...page.items.filter((item) => !current.some((old) => old.id === item.id))]);
      setNextCursor(page.nextCursor); setHasMore(page.hasMore);
    } catch (error) { setListError(error instanceof Error ? error.message : "Không tải thêm được hội thoại."); }
    finally { setListLoading(false); }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = replyText.trim();
    if (!selectedId || !message || !detail?.replyAllowed || sending) return;
    setSending(true); setDetailError("");
    try {
      await request(`/instagram/conversations/${encodeURIComponent(selectedId)}/replies`, "POST", { message });
      setReplyText(""); setDetailRefreshKey((value) => value + 1); setRefreshKey((value) => value + 1);
    } catch (error) { setDetailError(error instanceof Error ? error.message : "Không gửi được tin nhắn Instagram."); }
    finally { setSending(false); }
  }

  return <section className="social-panel social-instagram-messages">
    <div className="social-instagram-tools"><div><strong>Tin nhắn Instagram</strong><small>Đang tải trực tiếp từ Meta; hội thoại và tin nhắn không được lưu vào DB Cherylish.</small></div><button type="button" className="social-button social-button-light" onClick={() => { setRefreshKey((value) => value + 1); setDetailRefreshKey((value) => value + 1); }} disabled={listLoading || detailLoading}>{listLoading || detailLoading ? "Đang tải…" : "Làm mới"}</button></div>
    {!canManageMessages ? <div className="social-permission-notice"><strong>Chưa có quyền đọc tin nhắn trong token Instagram.</strong><span>Cần <code>instagram_manage_messages</code>. Bật quyền trong cấu hình Unified Login, rồi kết nối lại Instagram.</span><button type="button" className="social-button social-button-light" onClick={onConnect}>Kết nối lại Instagram</button></div> : <>
      <div className="social-instagram-inbox">
        <aside className="social-instagram-conversation-list" aria-label="Danh sách hội thoại Instagram">
          {listError && <div className="social-resource-panel state-error" role="alert"><p>{listError}</p><button type="button" className="social-button social-button-light" onClick={() => setRefreshKey((value) => value + 1)}>Thử lại</button></div>}
          {!listError && listLoading && !items.length && <div className="social-empty compact">Đang tải hội thoại từ Instagram…</div>}
          {!listError && !listLoading && !items.length && <div className="social-empty compact">Chưa có hội thoại hoạt động được Meta trả về.</div>}
          {items.map((item) => <button type="button" key={item.id} className={`social-instagram-conversation${selectedId === item.id ? " active" : ""}`} aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)}><strong>{detail?.id === item.id && detail.customer ? `@${detail.customer}` : `Hội thoại · ${item.id.slice(-8)}`}</strong><small>{formatInstagramDate(item.updated_time)}</small></button>)}
          {hasMore && <button type="button" className="social-button social-button-light social-instagram-more" onClick={() => void loadOlder()} disabled={listLoading}>{listLoading ? "Đang tải…" : "Tải hội thoại cũ hơn"}</button>}
        </aside>
        <div className="social-instagram-conversation-detail" aria-live="polite">
          {!selectedId ? <div className="social-empty">Chọn hội thoại để xem tin nhắn.</div> : detailLoading && !detail ? <div className="social-empty">Đang tải tin nhắn…</div> : detailError && !detail ? <div className="social-resource-panel state-error" role="alert"><p>{detailError}</p><button type="button" className="social-button social-button-light" onClick={() => setDetailRefreshKey((value) => value + 1)}>Thử lại</button></div> : detail ? <>
            <header><div><strong>{detail.customer ? `@${detail.customer}` : "Hội thoại Instagram"}</strong><small>Cập nhật {formatInstagramDate(detail.updated_time)}</small></div><span className={detail.replyAllowed ? "social-instagram-window open" : "social-instagram-window closed"}>{detail.replyAllowed ? "Có thể trả lời" : "Ngoài cửa sổ trả lời"}</span></header>
            <div className="social-instagram-message-list">{detail.messages.data.map((message) => { const ownMessage = message.from?.id === account.remoteAccountId; return <article key={message.id} className={ownMessage ? "outgoing" : "incoming"}><span>{ownMessage ? "Cherylish" : message.from?.username ? `@${message.from.username}` : "Khách"}</span><p>{message.message || "(Tin nhắn đính kèm không có nội dung văn bản)"}</p><time>{formatInstagramDate(message.created_time)}</time></article>; })}{!detail.messages.data.length && <div className="social-empty compact">Meta chưa trả tin nhắn trong hội thoại này.</div>}</div>
            {detailError && <div className="social-inline-error" role="alert">{detailError}</div>}
            {detail.replyAllowed ? <form className="social-instagram-reply" onSubmit={(event) => void sendReply(event)}><label><span className="sr-only">Trả lời tin nhắn Instagram</span><textarea value={replyText} onChange={(event) => setReplyText(event.target.value)} maxLength={1000} placeholder="Trả lời khách…"/></label><div><small>Chỉ trả lời hội thoại khách đã bắt đầu, trong vòng 24 giờ từ tin nhắn gần nhất của khách. {detail.replyWindowExpiresAt ? `Hạn hiện tại: ${formatDate(detail.replyWindowExpiresAt)}.` : ""}</small><button type="submit" className="social-button social-button-primary" disabled={sending || !replyText.trim()}>{sending ? "Đang gửi…" : "Gửi trả lời"}</button></div></form> : <p className="social-instagram-reply-note">Meta không cho phép gửi tin mới ra ngoài cửa sổ phản hồi. Khách cần nhắn lại để mở cửa sổ trả lời mới.</p>}
          </> : null}
        </div>
      </div>
    </>}
  </section>;
}

function ThreadsWorkspace({ account, configured, missingConfig, onConnect, onCompose, onNotify, onManageAccounts, busy }: { account: Account | null; configured: boolean; missingConfig: string[]; onConnect: () => void; onCompose: () => void; onNotify: (message: string) => void; onManageAccounts: () => void; busy: boolean }) {
  const [section, setSection] = useState<"posts" | "mentions" | "insights" | "discover" | "permissions">("posts");
  const [items, setItems] = useState<ThreadsMedia[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [mentions, setMentions] = useState<ThreadsMedia[]>([]);
  const [mentionCursor, setMentionCursor] = useState<string | null>(null);
  const [mentionHasMore, setMentionHasMore] = useState(false);
  const [insights, setInsights] = useState<ThreadsInsights | null>(null);
  const [days, setDays] = useState(30);
  const [searchMode, setSearchMode] = useState<"posts" | "profile">("posts");
  const [searchText, setSearchText] = useState("");
  const [searchItems, setSearchItems] = useState<ThreadsMedia[]>([]);
  const [searchProfile, setSearchProfile] = useState<{ username: string; name: string | null; biography: string | null; pictureUrl: string | null } | null>(null);
  const [replyPages, setReplyPages] = useState<Record<string, ThreadsReplyPage>>({});
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [openReplies, setOpenReplies] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");

  const hasScope = (scope: string) => Boolean(account?.scopes?.includes(scope));
  const hasMissingScopes = Boolean(account?.missingScopes?.length);

  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    setError("");
    setLoading(true);
    const load = async () => {
      try {
        if (section === "posts") {
          const page = await request<ThreadsPage>("/threads/media");
          if (!cancelled) { setItems(page.items); setNextCursor(page.nextCursor); setHasMore(page.hasMore); }
        } else if (section === "mentions") {
          const page = await request<ThreadsPage>("/threads/mentions");
          if (!cancelled) { setMentions(page.items); setMentionCursor(page.nextCursor); setMentionHasMore(page.hasMore); }
        } else if (section === "insights") {
          const report = await request<ThreadsInsights>(`/threads/insights?days=${days}`);
          if (!cancelled) setInsights(report);
        }
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Không tải được dữ liệu Threads.");
      } finally { if (!cancelled) setLoading(false); }
    };
    void load();
    return () => { cancelled = true; };
  }, [account?.id, section, days]);

  async function loadMore(kind: "posts" | "mentions") {
    const cursor = kind === "posts" ? nextCursor : mentionCursor;
    if (!cursor) return;
    setLoadingMore(true); setError("");
    try {
      const page = await request<ThreadsPage>(`/threads/${kind === "posts" ? "media" : "mentions"}?cursor=${encodeURIComponent(cursor)}`);
      if (kind === "posts") { setItems((current) => [...current, ...page.items.filter((item) => !current.some((old) => old.id === item.id))]); setNextCursor(page.nextCursor); setHasMore(page.hasMore); }
      else { setMentions((current) => [...current, ...page.items.filter((item) => !current.some((old) => old.id === item.id))]); setMentionCursor(page.nextCursor); setMentionHasMore(page.hasMore); }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không tải thêm được dữ liệu Threads."); }
    finally { setLoadingMore(false); }
  }

  async function refresh() {
    if (!account) return;
    setLoading(true); setError("");
    try {
      if (section === "posts") { const page = await request<ThreadsPage>("/threads/media"); setItems(page.items); setNextCursor(page.nextCursor); setHasMore(page.hasMore); }
      else if (section === "mentions") { const page = await request<ThreadsPage>("/threads/mentions"); setMentions(page.items); setMentionCursor(page.nextCursor); setMentionHasMore(page.hasMore); }
      else if (section === "insights") setInsights(await request<ThreadsInsights>(`/threads/insights?days=${days}`));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không làm mới được dữ liệu Threads."); }
    finally { setLoading(false); }
  }

  async function reloadReplies(mediaId: string) {
    setReplyPages((current) => ({ ...current, [mediaId]: { items: [], nextCursor: null, hasMore: false, canManageReplies: false, canReply: false, loading: true } }));
    try {
      const page = await request<ThreadsReplyPage>(`/threads/media/${encodeURIComponent(mediaId)}/replies`);
      setReplyPages((current) => ({ ...current, [mediaId]: page }));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không đọc được phản hồi Threads."); setReplyPages((current) => { const next = { ...current }; delete next[mediaId]; return next; }); }
  }

  async function loadReplies(mediaId: string) {
    setOpenReplies((current) => current === mediaId ? null : mediaId);
    if (!replyPages[mediaId]) await reloadReplies(mediaId);
  }

  async function replyTo(mediaId: string) {
    const text = replyTexts[mediaId]?.trim() || "";
    if (!text || actionBusy) return;
    setActionBusy(true); setError("");
    try {
      await request(`/threads/media/${encodeURIComponent(mediaId)}/replies`, "POST", { text });
      setReplyTexts((current) => ({ ...current, [mediaId]: "" }));
      await reloadReplies(mediaId);
      onNotify("Đã gửi phản hồi lên Threads.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không gửi được phản hồi Threads."); }
    finally { setActionBusy(false); }
  }

  async function hideReply(replyId: string, hidden: boolean) {
    if (hidden && !window.confirm("Ẩn phản hồi này trên Threads?")) return;
    setActionBusy(true); setError("");
    try {
      await request(`/threads/replies/${encodeURIComponent(replyId)}/visibility`, "PATCH", { hidden });
      if (openReplies) await reloadReplies(openReplies);
      onNotify(hidden ? "Đã ẩn phản hồi trên Threads." : "Đã hiện lại phản hồi trên Threads.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không cập nhật được phản hồi Threads."); }
    finally { setActionBusy(false); }
  }

  async function deletePost(mediaId: string) {
    if (!window.confirm("Xóa bài này khỏi Threads? Thao tác này xóa bài trực tiếp trên Threads và không thể hoàn tác.")) return;
    setActionBusy(true); setError("");
    try {
      await request(`/threads/media/${encodeURIComponent(mediaId)}`, "DELETE");
      setItems((current) => current.filter((item) => item.id !== mediaId));
      onNotify("Đã xóa bài trên Threads.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không xóa được bài Threads."); }
    finally { setActionBusy(false); }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = searchText.trim();
    if (!value) return;
    setLoading(true); setError(""); setSearchItems([]); setSearchProfile(null);
    try {
      if (searchMode === "posts") {
        const page = await request<ThreadsPage>(`/threads/search?q=${encodeURIComponent(value)}`);
        setSearchItems(page.items);
      } else {
        const result = await request<{ profile: { username: string; name: string | null; biography: string | null; pictureUrl: string | null }; items: ThreadsMedia[] }>(`/threads/profile?username=${encodeURIComponent(value)}`);
        setSearchProfile(result.profile); setSearchItems(result.items);
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không tìm được nội dung Threads."); }
    finally { setLoading(false); }
  }

  const count = (value?: number | null) => value == null ? "—" : value.toLocaleString("vi-VN");
  const grantedScopes = new Set(account?.scopes || []);
  const canReadReplies = hasScope("threads_read_replies") || hasScope("threads_manage_replies");
  const canManageReplies = hasScope("threads_manage_replies");
  const canReply = canManageReplies && hasScope("threads_content_publish");

  function threadCard(item: ThreadsMedia, kind: "owned" | "mention" | "discovery" = "owned") {
    const isOwned = kind === "owned";
    const replies = replyPages[item.id];
    const title = item.username ? `@${item.username}` : "Threads";
    return <article className="social-thread-card" key={`${kind}-${item.id}`}>
      <div className="social-thread-card-heading"><span className="social-platform-mark threads">@</span><div><strong>{title}</strong><small>{item.is_reply ? "Phản hồi" : item.media_type || "Bài viết"} · {formatDate(item.timestamp)}</small></div>{item.permalink && <a href={item.permalink} target="_blank" rel="noreferrer">Mở trên Threads ↗</a>}</div>
      <p className="social-thread-copy">{item.text || "Bài viết không có nội dung văn bản."}</p>
      {item.media_url && <div className="social-thread-media">{item.media_type?.toUpperCase().includes("VIDEO") ? <video src={item.media_url} controls preload="metadata" aria-label="Video trong bài Threads"/> : <a href={item.permalink || item.media_url} target="_blank" rel="noreferrer"><img src={item.media_url} alt="Ảnh trong bài Threads" loading="lazy"/></a>}</div>}
      <div className="social-thread-actions">
        {isOwned && canReadReplies && <button type="button" className="social-text-button" onClick={() => void loadReplies(item.id)} aria-expanded={openReplies === item.id}>{openReplies === item.id ? "Đóng phản hồi" : "Xem phản hồi"}</button>}
        {!isOwned && canReply && <button type="button" className="social-text-button" onClick={() => { setSection("mentions"); setReplyTexts((current) => ({ ...current, [item.id]: current[item.id] || "" })); setOpenReplies(item.id); }}>Trả lời</button>}
        {isOwned && account?.scopes?.includes("threads_delete") && <button type="button" className="social-text-button danger" onClick={() => void deletePost(item.id)} disabled={actionBusy}>Xóa bài</button>}
      </div>
      {openReplies === item.id && isOwned && <div className="social-thread-replies">
        {!replies && <p>Đang tải phản hồi…</p>}
        {replies?.loading && <p>Đang tải phản hồi…</p>}
        {replies && !replies.loading && !replies.items.length && <p>Chưa có phản hồi trong kết quả Meta.</p>}
        {replies?.items.map((reply) => <div className="social-thread-reply" key={reply.id}><div><strong>{reply.username ? `@${reply.username}` : "Tài khoản Threads"}</strong><time>{formatDate(reply.timestamp)}</time><p>{reply.text || "Phản hồi không có nội dung văn bản."}</p></div>{replies.canManageReplies && <button type="button" className="social-text-button danger" onClick={() => void hideReply(reply.id, true)} disabled={actionBusy}>Ẩn</button>}</div>)}
        {replies?.canReply && <form className="social-thread-reply-form" onSubmit={(event) => { event.preventDefault(); void replyTo(item.id); }}><label><span className="sr-only">Phản hồi bài viết Threads</span><textarea value={replyTexts[item.id] || ""} onChange={(event) => setReplyTexts((current) => ({ ...current, [item.id]: event.target.value }))} maxLength={500} placeholder="Viết phản hồi…"/></label><button type="submit" className="social-button social-button-primary" disabled={actionBusy || !replyTexts[item.id]?.trim()}>{actionBusy ? "Đang gửi…" : "Gửi phản hồi"}</button></form>}
      </div>}
      {openReplies === item.id && kind === "mention" && canReply && <form className="social-thread-reply-form" onSubmit={(event) => { event.preventDefault(); void replyTo(item.id); }}><label><span className="sr-only">Trả lời bài viết nhắc đến Threads</span><textarea value={replyTexts[item.id] || ""} onChange={(event) => setReplyTexts((current) => ({ ...current, [item.id]: event.target.value }))} maxLength={500} placeholder="Viết phản hồi…"/></label><button type="submit" className="social-button social-button-primary" disabled={actionBusy || !replyTexts[item.id]?.trim()}>{actionBusy ? "Đang gửi…" : "Gửi phản hồi"}</button></form>}
    </article>;
  }

  return <section className="social-threads-page">
    <div className="social-panel social-threads-header"><div><span className="social-eyebrow">LIVE FROM THREADS</span><h2>Quản lý Threads</h2><p>Bài đăng, lượt nhắc, phản hồi và Insights được đọc trực tiếp qua API Threads; Cherylish không sao chép bài viết vào DB.</p>{account && <small>Đang dùng {account.displayName}{account.username ? ` · @${account.username}` : ""}</small>}</div><div className="social-heading-actions"><button type="button" className="social-button social-button-light" onClick={() => void refresh()} disabled={!account || loading || actionBusy}>{loading ? "Đang tải…" : "Làm mới"}</button><button type="button" className="social-button social-button-primary" onClick={onCompose} disabled={!account || busy}>+ Soạn bài</button></div></div>
    {!account && <div className="social-panel social-threads-setup"><strong>{configured ? "Kết nối hoặc chọn tài khoản Threads" : "Threads chưa sẵn sàng"}</strong><p>{configured ? "Cherylish chưa có tài khoản Threads đang chọn. Kết nối tài khoản hoặc chọn tài khoản hiện có. Khi có token, tab Quyền sẽ hiển thị chính xác các quyền Meta đã cấp." : `Thiếu cấu hình máy chủ: ${missingConfig.join(", ") || "Threads OAuth"}.`}</p><div><button type="button" className="social-button social-button-light" onClick={onManageAccounts}>Quản lý tài khoản</button><button type="button" className="social-button social-button-primary" onClick={onConnect} disabled={!configured || busy}>{configured ? "Kết nối Threads" : "Chưa thể kết nối"}</button></div></div>}
    {account && hasMissingScopes && <div className="social-permission-notice" role="status"><strong>Cần cấp quyền Threads mới</strong><span>Token hiện tại còn thiếu: {account.missingScopes?.join(", ")}. Bấm cấp lại quyền để bật đầy đủ tính năng; bài viết không bị xóa khi kết nối lại.</span><button type="button" className="social-button social-button-light" onClick={onConnect} disabled={!configured || busy}>Cấp quyền / kết nối lại</button></div>}
    {account && <>
      <nav className="social-threads-tabs" role="tablist" aria-label="Chức năng Threads">{([["posts", "Bài viết"], ["mentions", "Được nhắc đến"], ["insights", "Insights"], ["discover", "Khám phá"], ["permissions", "Quyền"]] as const).map(([key, label]) => <button type="button" key={key} role="tab" aria-selected={section === key} className={section === key ? "active" : ""} onClick={() => { setError(""); setSection(key); }}>{label}</button>)}</nav>
      {error && <div className="social-alert" role="alert"><span>!</span><p>{error}</p><button type="button" onClick={() => setError("")}>Đóng</button></div>}
      {section === "posts" && <section className="social-threads-library"><div className="social-threads-section-heading"><div><h3>Bài viết của tài khoản</h3><p>Thư viện đọc trực tiếp từ Threads, không lưu bản sao.</p></div>{canManageReplies && <small>Đọc và quản lý replies</small>}</div>
        {!hasScope("threads_basic") ? <PermissionMissing scope="threads_basic" onConnect={onConnect}/> : loading && !items.length ? <div className="social-empty">Đang tải bài viết Threads…</div> : !items.length ? <div className="social-empty">Không có bài viết Threads trong kết quả API.</div> : <div className="social-threads-grid">{items.map((item) => threadCard(item))}</div>}
        {hasMore && <button type="button" className="social-button social-button-light" onClick={() => void loadMore("posts")} disabled={loadingMore}>{loadingMore ? "Đang tải…" : "Tải bài cũ hơn"}</button>}
      </section>}
      {section === "mentions" && <section className="social-threads-library"><div className="social-threads-section-heading"><div><h3>Bài viết nhắc đến tài khoản</h3><p>Mentions được Meta cung cấp qua quyền threads_manage_mentions.</p></div><button type="button" className="social-button social-button-light" onClick={() => void refresh()} disabled={loading}>{loading ? "Đang tải…" : "Làm mới"}</button></div>
        {!hasScope("threads_manage_mentions") ? <PermissionMissing scope="threads_manage_mentions" onConnect={onConnect}/> : loading && !mentions.length ? <div className="social-empty">Đang tải mentions…</div> : !mentions.length ? <div className="social-empty">Không có bài viết nhắc đến tài khoản trong kết quả API.</div> : <div className="social-threads-grid">{mentions.map((item) => threadCard(item, "mention"))}</div>}
        {mentionHasMore && <button type="button" className="social-button social-button-light" onClick={() => void loadMore("mentions")} disabled={loadingMore}>{loadingMore ? "Đang tải…" : "Tải thêm mentions"}</button>}
      </section>}
      {section === "insights" && <section className="social-threads-library"><div className="social-threads-section-heading"><div><h3>Hiệu quả Threads</h3><p>Chỉ số cấp tài khoản theo khoảng ngày; từng bài hiển thị tổng vòng đời do Meta trả về.</p></div><label className="social-filter-field"><span>Khoảng thời gian</span><select value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>7 ngày</option><option value={30}>30 ngày</option><option value={90}>90 ngày</option></select></label></div>
        {!hasScope("threads_manage_insights") ? <PermissionMissing scope="threads_manage_insights" onConnect={onConnect}/> : loading && !insights ? <div className="social-empty">Đang tải Insights Threads…</div> : insights && !insights.insightsAvailable ? <PermissionMissing scope={insights.requiredScope || "threads_manage_insights"} onConnect={onConnect}/> : insights && <>
          <div className="social-threads-metrics"><Metric label="Lượt xem hồ sơ" value={count(insights.metrics.views)} help="Số lần hồ sơ Threads được xem trong kỳ; không phải số lần bài xuất hiện trên feed."/><Metric label="Lượt nhấp liên kết" value={count(insights.metrics.clicks)} help="Lượt nhấp vào liên kết được chia sẻ trong bài Threads; không phải click link bio."/><Metric label="Người theo dõi" value={count(insights.metrics.followers_count)} help="Tổng số người theo dõi hiện tại, không phải số tăng trong kỳ."/><Metric label="Lượt thích" value={count(insights.metrics.likes)} help="Số lượt thích trong khoảng thời gian đã chọn."/><Metric label="Phản hồi" value={count(insights.metrics.replies)} help="Tổng phản hồi cấp tài khoản mà Meta trả trong kỳ."/><Metric label="Repost / trích dẫn" value={`${count(insights.metrics.reposts)} / ${count(insights.metrics.quotes)}`} help="Repost và bài trích dẫn được Meta trả riêng."/></div>
          <div className="social-threads-section-heading"><div><h3>Bài gần đây và thống kê</h3><p>Lượt xem, thích, phản hồi, repost, trích dẫn và chia sẻ là tổng vòng đời theo bài.</p></div></div>
          {insights.postsError && <div className="social-inline-warning">Không tải được danh sách bài Threads ({insights.postsError}); số liệu cấp tài khoản vẫn được hiển thị.</div>}
          <div className="social-threads-grid">{insights.posts.map((post) => <article className="social-thread-card" key={post.id}><div className="social-thread-card-heading"><span className="social-platform-mark threads">@</span><div><strong>{post.mediaType || "Bài Threads"}</strong><small>{formatDate(post.timestamp)}</small></div>{post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer">Mở bài ↗</a>}</div><p className="social-thread-copy">{post.text || "Bài viết không có nội dung văn bản."}</p><div className="social-thread-post-metrics">{[["Lượt xem", post.metrics.views], ["Thích", post.metrics.likes], ["Phản hồi", post.metrics.replies], ["Repost", post.metrics.reposts], ["Trích dẫn", post.metrics.quotes], ["Chia sẻ", post.metrics.shares]].map(([label, value]) => <span key={String(label)}><small>{label}</small><strong>{count(value as number | null)}</strong></span>)}</div>{post.insightsError && <small className="social-thread-insight-error">Meta chưa trả Insights bài này ({post.insightsError}); ô trống không được xem là 0.</small>}</article>)}</div>
          <p className="social-thread-footnote">Dữ liệu được lấy trực tiếp từ Meta và không lưu vào DB Cherylish. Views cấp tài khoản là lượt xem hồ sơ; Views của bài là lượt xem riêng từng nội dung. Một số metric có thể trống nếu Meta không hỗ trợ cho bài hoặc thời điểm đó.</p>
        </>}
      </section>}
      {section === "discover" && <section className="social-threads-library"><div className="social-threads-section-heading"><div><h3>Tìm nội dung công khai</h3><p>Tìm bài theo từ khóa hoặc xem bài công khai của một hồ sơ Threads.</p></div></div><form className="social-threads-search" onSubmit={(event) => void search(event)}><label><span>Tìm theo</span><select value={searchMode} onChange={(event) => setSearchMode(event.target.value as "posts" | "profile")}><option value="posts">Từ khóa bài viết</option><option value="profile">Tên người dùng</option></select></label><label className="social-wide"><span>{searchMode === "posts" ? "Từ khóa" : "Tên người dùng Threads"}</span><input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder={searchMode === "posts" ? "Ví dụ: trang sức bạc" : "@threads"}/></label><button type="submit" className="social-button social-button-primary" disabled={loading || !searchText.trim()}>Tìm kiếm</button></form>
        {searchMode === "posts" && !hasScope("threads_keyword_search") && <PermissionMissing scope="threads_keyword_search" onConnect={onConnect}/>}
        {searchMode === "profile" && !hasScope("threads_profile_discovery") && <PermissionMissing scope="threads_profile_discovery" onConnect={onConnect}/>}
        {searchProfile && <div className="social-thread-profile"><span className="social-platform-mark threads">@</span><div><strong>{searchProfile.name || `@${searchProfile.username}`}</strong><small>@{searchProfile.username}</small>{searchProfile.biography && <p>{searchProfile.biography}</p>}</div>{searchProfile.pictureUrl && <img src={searchProfile.pictureUrl} alt="Ảnh hồ sơ Threads"/>}</div>}
        {searchItems.length > 0 ? <div className="social-threads-grid">{searchItems.map((item) => threadCard(item, "discovery"))}</div> : searchText.trim() && !loading && !error ? <div className="social-empty">Chưa có kết quả tìm kiếm để hiển thị.</div> : null}
      </section>}
      {section === "permissions" && <section className="social-threads-library social-threads-permissions"><div className="social-threads-section-heading"><div><h3>Quyền đang có trong token Threads</h3><p>Đây là quyền Meta trả về cho token của {account.username ? `@${account.username}` : account.displayName}; trạng thái không suy ra từ danh sách quyền trong App Dashboard.</p></div><button type="button" className="social-button social-button-light" onClick={onConnect} disabled={!configured || busy}>Cấp quyền lại</button></div>
        <div className="social-thread-permission-list">{threadsPermissionDetails.map(([scope, label, description]) => { const granted = grantedScopes.has(scope); return <article className={`social-thread-permission ${granted ? "granted" : "missing"}`} key={scope}><div><strong>{label}</strong><code>{scope}</code><small>{description}</small></div><span className={`social-account-state ${granted ? "connected" : "needs-attention"}`}>{granted ? "Đã cấp trong token" : "Chưa có trong token"}</span></article>; })}</div>
        <p className="social-thread-permissions-note">Quyền trong App Dashboard chỉ cho phép ứng dụng yêu cầu quyền. Token chỉ chứa các quyền mà tài khoản Threads đã chấp thuận và Meta cấp; sau khi đổi quyền phải kết nối lại để lấy token mới.</p>
      </section>}
    </>}
  </section>;
}

function Metric({ label, value, help }: { label: string; value: string; help: string }) {
  return <article className="social-threads-metric"><span>{label}</span><strong>{value}</strong><small>{help}</small></article>;
}

function PermissionMissing({ scope, onConnect }: { scope: string; onConnect: () => void }) {
  return <div className="social-permission-notice" role="status"><strong>Chưa cấp quyền này cho token Threads</strong><span><code>{scope}</code> cần được chọn trong Meta. Sau đó kết nối lại Threads để token nhận quyền.</span><button type="button" className="social-button social-button-light" onClick={onConnect}>Cấp quyền / kết nối lại</button></div>;
}

function ResourcePanel({ state, error, onRetry, title }: { state: ResourceState; error: string; onRetry: () => Promise<void>; title: string }) {
  const view = getCollectionState({ loading: state === "loading", error: state === "error", itemCount: 0 });
  return <div className={`social-resource-panel state-${view}`} role={view === "error" ? "alert" : "status"}>
    <span className="social-resource-symbol" aria-hidden="true">{view === "loading" ? "…" : view === "error" ? "!" : "✓"}</span>
    <div><strong>{view === "loading" ? `Đang tải ${title.toLocaleLowerCase("vi")}…` : view === "error" ? `Không tải được ${title.toLocaleLowerCase("vi")}` : title}</strong><p>{view === "loading" ? "Dữ liệu đang được lấy từ hệ thống Cherylish." : error || "Chưa có dữ liệu cho mục này."}</p></div>
    {view === "error" && <button type="button" className="social-button social-button-light" onClick={() => void onRetry()}>Thử lại</button>}
  </div>;
}

function InstagramMediaLibrary({ items, loading, error, hasMore, canManageComments, connected, onRefresh, onLoadMore, onUpdateComments, busy }: { items: InstagramMedia[]; loading: boolean; error: string; hasMore: boolean; canManageComments: boolean; connected: boolean; onRefresh: () => Promise<void>; onLoadMore: () => Promise<void>; onUpdateComments: (mediaId: string, enabled: boolean) => Promise<void>; busy: boolean }) {
  const [activeSlides, setActiveSlides] = useState<Record<string, number>>({});
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(null);
      if (event.key === "ArrowLeft") setLightbox((current) => current ? { ...current, index: (current.index - 1 + current.images.length) % current.images.length } : current);
      if (event.key === "ArrowRight") setLightbox((current) => current ? { ...current, index: (current.index + 1) % current.images.length } : current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightbox]);

  if (!connected) return <div className="social-ig-library-empty">Chọn tài khoản Instagram đã kết nối trong mục Tài khoản để đọc bài đăng trực tiếp.</div>;
  return <section className="social-instagram-library" aria-labelledby="instagram-live-heading">
    <div className="social-instagram-library-heading"><div><span className="social-eyebrow">LIVE FROM INSTAGRAM</span><h3 id="instagram-live-heading">Bài đăng trên Instagram</h3><p>Ảnh được tải từ liên kết Meta và không được lưu thành bản sao trong Cherylish.</p></div><button type="button" className="social-button social-button-light" onClick={() => void onRefresh()} disabled={loading}>{loading ? "Đang tải…" : "Làm mới"}</button></div>
    {error && <div className="social-resource-panel state-error" role="alert"><span className="social-resource-symbol" aria-hidden="true">!</span><div><strong>Không tải được nội dung Instagram</strong><p>{error}</p></div><button type="button" className="social-button social-button-light" onClick={() => void onRefresh()}>Thử lại</button></div>}
    {!error && loading && !items.length && <div className="social-resource-panel state-loading" role="status"><span className="social-resource-symbol" aria-hidden="true">…</span><div><strong>Đang đọc bài đăng từ Instagram…</strong><p>Ảnh và caption đang được lấy qua kết nối hiện tại.</p></div></div>}
    {!error && !loading && !items.length && <div className="social-ig-library-empty">Tài khoản Instagram chưa có bài đăng nào trong kết quả API.</div>}
    {items.length > 0 && <div className="social-ig-grid">{items.map((media) => {
      const children = media.media_type === "CAROUSEL_ALBUM" ? media.children?.data || [] : [media];
      const images = children.map((child) => child.media_type === "VIDEO" ? child.thumbnail_url : child.media_url || child.thumbnail_url).filter((url): url is string => Boolean(url));
      const activeIndex = Math.min(activeSlides[media.id] || 0, Math.max(0, images.length - 1));
      const changeSlide = (delta: number) => setActiveSlides((current) => ({ ...current, [media.id]: (activeIndex + delta + images.length) % images.length }));
      return <article className="social-ig-card" key={media.id}>
        {images.length > 0 && <div className="social-ig-images">
          <button type="button" className="social-ig-image-open" onClick={() => setLightbox({ images, index: activeIndex })} aria-label={`Phóng to ảnh ${activeIndex + 1} trong bài Instagram`}>
            <img src={images[activeIndex]} alt={`Ảnh ${activeIndex + 1} trong bài Instagram`} loading="lazy"/>
          </button>
          {images.length > 1 && <>
            <button type="button" className="social-ig-slide-arrow previous" onClick={() => changeSlide(-1)} aria-label="Xem ảnh trước">‹</button>
            <button type="button" className="social-ig-slide-arrow next" onClick={() => changeSlide(1)} aria-label="Xem ảnh tiếp theo">›</button>
            <span className="social-ig-slide-count">{activeIndex + 1} / {images.length}</span>
          </>}
        </div>}
        <div className="social-ig-card-body"><div className="social-ig-card-meta"><span>{media.media_type === "CAROUSEL_ALBUM" ? `Album · ${children.length} mục` : media.media_type === "VIDEO" ? "Video/Reel" : "Ảnh"}</span><time>{formatDate(media.timestamp)}</time></div><p>{media.caption || "Không có caption"}</p><div className="social-ig-card-actions">{media.permalink && <a href={media.permalink} target="_blank" rel="noreferrer">Mở trên Instagram ↗</a>}{canManageComments && typeof media.is_comment_enabled === "boolean" ? <button type="button" className="social-text-button" disabled={busy} onClick={() => void onUpdateComments(media.id, !media.is_comment_enabled)}>{media.is_comment_enabled ? "Tắt bình luận" : "Bật bình luận"}</button> : !canManageComments ? <small>Đổi bình luận cần quyền instagram_manage_comments.</small> : <small>Meta chưa trả trạng thái bình luận cho bài này.</small>}</div></div>
      </article>;
    })}</div>}
    {hasMore && <div className="social-load-more"><button type="button" className="social-button social-button-light" onClick={() => void onLoadMore()} disabled={loading}>{loading ? "Đang tải…" : "Tải bài cũ hơn"}</button></div>}
    {lightbox && <div className="social-ig-lightbox" role="dialog" aria-modal="true" aria-label="Xem ảnh Instagram phóng to" onClick={(event) => { if (event.target === event.currentTarget) setLightbox(null); }}>
      <button type="button" className="social-ig-lightbox-close" autoFocus onClick={() => setLightbox(null)} aria-label="Đóng ảnh phóng to">×</button>
      {lightbox.images.length > 1 && <button type="button" className="social-ig-lightbox-arrow previous" onClick={() => setLightbox((current) => current ? { ...current, index: (current.index - 1 + current.images.length) % current.images.length } : current)} aria-label="Xem ảnh trước">‹</button>}
      <img src={lightbox.images[lightbox.index]} alt={`Ảnh Instagram ${lightbox.index + 1} trên ${lightbox.images.length}`}/>
      {lightbox.images.length > 1 && <>
        <button type="button" className="social-ig-lightbox-arrow next" onClick={() => setLightbox((current) => current ? { ...current, index: (current.index + 1) % current.images.length } : current)} aria-label="Xem ảnh tiếp theo">›</button>
        <span className="social-ig-lightbox-count">{lightbox.index + 1} / {lightbox.images.length}</span>
      </>}
    </div>}
  </section>;
}

function PostList({ posts, loading, error, onRetry, onEdit, onAction, onDetails, busy, emptyText = "Chưa có nội dung trong mục này." }: { posts: SocialPost[]; loading: boolean; error: string; onRetry: () => Promise<void>; onEdit: (post: SocialPost) => void; onAction: (path: string, message: string) => void; onDetails: (post: SocialPost) => void; busy: boolean; emptyText?: string }) {
  const view = getCollectionState({ loading, error: Boolean(error), itemCount: posts.length });
  if (view === "loading") return <div className="social-resource-panel state-loading" role="status"><span className="social-resource-symbol" aria-hidden="true">…</span><div><strong>Đang tải bài viết…</strong><p>Đang lấy trạng thái từng kênh từ API Cherylish.</p></div></div>;
  if (view === "error") return <div className="social-resource-panel state-error" role="alert"><span className="social-resource-symbol" aria-hidden="true">!</span><div><strong>Không tải được bài viết</strong><p>{error}</p></div><button type="button" className="social-button social-button-light" onClick={() => void onRetry()}>Thử lại</button></div>;
  if (view === "empty") return <div className="social-empty">{emptyText}</div>;

  return <div className="social-post-list">
    {error && <div className="social-stale-note" role="status"><span>Dữ liệu đã tải trước đó</span><span>Lần làm mới này thất bại.</span><button type="button" onClick={() => void onRetry()} disabled={busy}>Thử lại</button></div>}
    {posts.map((post) => {
      const summary = socialPostStatusSummary(post);
      const hasUnknownTarget = summary.needsReconciliation;
      return <article className="social-post-row" key={post.id}>
        <div className="social-post-main">
          <div className="social-post-title"><h3>{post.title}</h3><span className={`social-status status-${post.status.toLowerCase()}`}>{summary.overall}</span></div>
          <div className="social-post-meta"><span>Revision {post.revision}</span><span>{post.targets.map((target) => platformName(target.platform)).join(" + ")}</span><span>Cập nhật {formatDate(socialUpdatedAtLabel(post))}</span><span>Ngày tạo {formatDate(post.createdAt)}</span>{post.approvedAt && <span>Duyệt {formatDate(post.approvedAt)}</span>}</div>
          {post.targets.map((target, index) => { const time = ["SCHEDULED", "PUBLISHING"].includes(target.status || post.status) ? target.scheduledAt : target.status === "PUBLISHED" ? target.publishedAt : target.attempts?.[0]?.startedAt; return <div className="social-result-row" key={target.id || target.accountId + target.platform}>
            <span className={`social-platform-mark small ${platformClass(target.platform)}`} aria-hidden="true">{platformMark(target.platform)}</span>
            <span className="social-result-channel">{target.account?.displayName || platformName(target.platform)}</span>
            <span className="social-result-caption" title={target.caption}>{target.caption || "Chưa có nội dung"}</span>
            <span className={`social-status status-${(target.status || post.status).toLowerCase()}`}>{summary.targetStatuses[index]}</span>
            {time && <time className="social-scheduled-time">{target.status === "PUBLISHED" ? "Meta xác nhận" : ["SCHEDULED", "PUBLISHING"].includes(target.status || post.status) ? "Giờ đích" : "Lần gửi gần nhất"}: {formatDate(time)}</time>}
            {target.permalink && <a href={target.permalink} target="_blank" rel="noreferrer">Mở bài ↗</a>}
            {target.lastErrorCode && <details className="social-error-code"><summary>{target.lastErrorCode === "SOCIAL_PRICE_CHANGED_AFTER_APPROVAL" ? "Giá/khuyến mãi đổi sau khi duyệt" : target.lastErrorCode === "SOCIAL_PRICE_REVIEW_REQUIRED" ? "Cần rà soát giá trước khi đăng" : target.lastErrorCode === "META_CONNECTION_INACTIVE" ? "Tài khoản Meta cần kết nối lại" : target.lastErrorCode === "WORKER_INTERRUPTED_UNKNOWN_OUTCOME" ? "Kết quả gửi chưa xác định" : "Cần kiểm tra trạng thái kênh"}</summary><code>{target.lastErrorCode}</code></details>}
          </div>; })}
          {post.targets.flatMap((target) => target.importedMediaAssets || []).filter((asset) => asset.previewUrl).length > 0 && <div className="social-imported-media-gallery" aria-label="Ảnh đã đồng bộ từ Instagram">{post.targets.flatMap((target) => target.importedMediaAssets || []).filter((asset) => asset.previewUrl).map((asset) => <img key={asset.id} src={asset.previewUrl!} alt="Ảnh đã đồng bộ từ Instagram" loading="lazy"/>)}</div>}
          {hasUnknownTarget && <div className="social-reconcile-note">Meta chưa xác nhận kết quả của ít nhất một kênh. Hãy đối soát trong Meta trước khi thao tác lại để tránh đăng trùng.</div>}
        </div>
        <div className="social-post-actions">
          <button type="button" className="social-text-button" disabled={busy} onClick={() => onDetails(post)}>Chi tiết</button>
          {["DRAFT", "FAILED"].includes(post.status) && <button type="button" className="social-text-button" disabled={busy} onClick={() => onEdit(post)}>Chỉnh sửa</button>}
          {post.status === "APPROVED" && <button type="button" className="social-button social-button-primary" disabled={busy} onClick={() => onAction(`/posts/${post.id}/publish-now`, "Đã đưa vào hàng đợi đăng bài.")}>Đăng ngay</button>}
          {post.status === "PARTIAL" && !hasUnknownTarget && <button type="button" className="social-text-button" disabled={busy} onClick={() => onAction(`/posts/${post.id}/retry-failed`, "Đang thử lại những kênh chưa đăng được.")}>Thử lại kênh lỗi</button>}
          {post.status === "SCHEDULED" && <button type="button" className="social-text-button" disabled={busy} onClick={() => onAction(`/posts/${post.id}/reschedule`, "Đã hủy duyệt cũ. Sửa bản nháp và duyệt lại lịch mới.")}>Đổi lịch</button>}
          {["SCHEDULED", "APPROVED"].includes(post.status) && <button type="button" className="social-text-button danger" disabled={busy} onClick={() => onAction(`/posts/${post.id}/cancel`, "Đã hủy lịch/nội dung chưa đăng.")}>Hủy</button>}
        </div>
      </article>;
    })}
  </div>;
}
