"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCollectionState, mergeSocialPage, socialPostStatusSummary, socialProductLinkWarning, socialUpdatedAtLabel, updateSocialProductLink } from "../lib/social-ui-state.mjs";

type Platform = "FACEBOOK_PAGE" | "INSTAGRAM" | "THREADS";
type Account = { id: string; platform: Platform; remoteAccountId: string; displayName: string; username?: string | null; selected: boolean; connectionId: string; connectionName: string; connectionStatus: string; scopes?: string[]; missingScopes?: string[]; canDeleteMedia?: boolean; canManageComments?: boolean };
type Product = { id: string; sku: string; name: string; slug: string; productUrl: string; price: number; currentSalePrice: number; hasVariants: boolean; variants: Array<{ id: string; sku: string | null; label: string; price: number; currentSalePrice: number; stock: number }>; category: string | null; gemstone: string | null; material: string | null; images: Array<{ id: string; filename: string; alt?: string | null; mimeType: string; size: number; url: string }> };
type DraftTarget = { accountId: string; platform: Platform; caption: string; linkUrl: string; linkSource: "NONE" | "PRODUCT" | "MANUAL"; mediaAssetId: string };
type PostTarget = DraftTarget & { id?: string; status?: string; scheduledAt?: string | null; publishedAt?: string | null; previewUrl?: string | null; importedMediaAssets?: Array<{ id: string; instagramMediaId?: string | null; sortOrder: number; previewUrl?: string | null }>; permalink?: string | null; remoteContainerId?: string | null; remoteMediaId?: string | null; lastErrorCode?: string | null; account?: { displayName?: string; active?: boolean } | null; attempts?: Array<{ id?: string; status: string; errorCode?: string | null; startedAt: string; finishedAt?: string | null; remoteContainerId?: string | null; remoteMediaId?: string | null }>; reconciliations?: Array<{ decision: string; source: string; resultCode?: string | null; notes?: string | null; evidenceReference?: string | null; publishedAtReported?: string | null; createdAt: string; admin?: { displayName: string; email: string } }> };
type SocialPost = { id: string; title: string; status: string; revision: number; approvedRevision?: number | null; approvedAt?: string | null; updatedAt: string; lastErrorCode?: string | null; createdAt: string; sourceProductId?: string | null; sourceProductVariantId?: string | null; sourceProduct?: { id: string; sku: string; name: string; slug: string } | null; approvedCommerceSnapshot?: { productSku: string; variantSku: string | null; currency: string; listedUnitPrice: number; saleUnitPrice: number; promotionValue: number } | null; commerceCurrent?: { productSku: string; variantSku: string | null; currency: string; listedUnitPrice: number; saleUnitPrice: number; promotionValue: number } | null; commerceChanged?: boolean; targets: PostTarget[] };
type PostPage = { items: SocialPost[]; nextCursor: string | null; hasMore: boolean };
type InstagramMedia = { id: string; caption?: string; media_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; is_comment_enabled?: boolean; children?: { data?: Array<{ id: string; media_type?: string; media_url?: string; thumbnail_url?: string }> } };
type InstagramMediaPage = { account: string; items: InstagramMedia[]; nextCursor: string | null; hasMore: boolean; canDelete: boolean; canManageComments: boolean };
type Status = { configured: boolean; metaConfigured: boolean; instagramConfigured: boolean; facebookConfigured: boolean; threadsConfigured: boolean; threadsMissingConfig?: string[]; encryptionConfigured: boolean; permissionsRequired: string[]; accounts: Account[]; metrics: Partial<Record<"drafts" | "scheduled" | "published" | "partial" | "failed" | "unknown", number>> };
type Composer = { id?: string; title: string; sourceProductId: string; sourceProductVariantId: string; targets: DraftTarget[]; scheduleLocal: string; commerceReviewed: boolean };
type ResourceState = "loading" | "ready" | "error";

const API = "/api/admin/social";
const platformName = (platform: Platform) => platform === "INSTAGRAM" ? "Instagram Professional" : platform === "THREADS" ? "Threads" : "Facebook Page";
const platformMark = (platform: Platform) => platform === "INSTAGRAM" ? "IG" : platform === "THREADS" ? "@" : "f";
const platformClass = (platform: Platform) => platform === "INSTAGRAM" ? "instagram" : platform === "THREADS" ? "threads" : "facebook";
const statusName: Record<string, string> = { DRAFT: "Bản nháp", APPROVED: "Đã duyệt", SCHEDULED: "Đã lên lịch", PUBLISHING: "Đang đăng", PUBLISHED: "Đã đăng", PARTIAL: "Đăng một phần", FAILED: "Thất bại", UNKNOWN: "Cần đối soát", CANCELLED: "Đã hủy" };
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }) : "—";
const imageAllowed = (platform: Platform, image: Product["images"][number]) => platform === "INSTAGRAM" ? image.mimeType === "image/jpeg" && image.size <= 8 * 1024 * 1024 : ["image/jpeg", "image/png"].includes(image.mimeType);

class SocialApiError extends Error {
  constructor(message: string, readonly detail: string) { super(message); }
}

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, { method, credentials: "include", cache: "no-store", headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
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

function blankComposer(accounts: Account[]): Composer {
  const selected = accounts.filter((account) => account.selected);
  const targets = selected.filter((account, index, rows) => rows.findIndex((item) => item.platform === account.platform) === index).slice(0, 3).map((account) => ({ accountId: account.id, platform: account.platform, caption: "", linkUrl: "", linkSource: "NONE" as const, mediaAssetId: "" }));
  if (!targets.length) targets.push({ accountId: "", platform: "INSTAGRAM", caption: "", linkUrl: "", linkSource: "NONE", mediaAssetId: "" });
  return { title: "", sourceProductId: "", sourceProductVariantId: "", targets, scheduleLocal: "", commerceReviewed: false };
}

export default function SocialWorkspace() {
  const [tab, setTab] = useState<"overview" | "content" | "calendar" | "accounts">("overview");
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

  async function deleteInstagramMedia(mediaId: string) {
    if (!window.confirm("Xóa bài này khỏi Instagram? Thao tác này sẽ xóa bài trên Instagram và không thể hoàn tác.")) return;
    setBusy(true); setError("");
    try {
      await request(`/instagram/media/${encodeURIComponent(mediaId)}`, "DELETE");
      setInstagramMedia((current) => current.filter((media) => media.id !== mediaId));
      toast("Đã xóa bài đăng trên Instagram.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không xóa được bài Instagram."); }
    finally { setBusy(false); }
  }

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
    if (tab !== "content" || composer) return;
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
    setComposer(blankComposer(status?.accounts || []));
    setProductSearch("");
    void loadProducts("");
    setTab("content");
  }

  function editPost(post: SocialPost) {
    if (!["DRAFT", "FAILED"].includes(post.status)) return;
    setComposer({ id: post.id, title: post.title, sourceProductId: post.sourceProductId || "", sourceProductVariantId: post.sourceProductVariantId || "", scheduleLocal: "", commerceReviewed: false, targets: post.targets.map((target) => ({ accountId: target.accountId || "", platform: target.platform, caption: target.caption, linkUrl: target.linkUrl || "", linkSource: target.linkSource || (target.linkUrl ? "MANUAL" : "NONE"), mediaAssetId: target.mediaAssetId || "" })) });
    setProductSearch(post.sourceProduct?.sku || "");
    void loadProducts(post.sourceProduct?.sku || "");
    setTab("content");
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
      setTab("content");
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
    try { await request("/accounts/selection", "PATCH", { accountIds: selecting }); await refresh(); toast("Đã lưu các tài khoản đích được chọn."); }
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
  const instagramStatusText = !status?.instagramConfigured ? (!status?.encryptionConfigured ? "Thiếu khóa mã hóa token trên máy chủ" : "Instagram App chưa được cấu hình") : "Sẵn sàng kết nối qua Instagram Unified Login của Meta";
  const facebookStatusText = !status?.facebookConfigured ? (!status?.encryptionConfigured ? "Thiếu khóa mã hóa token trên máy chủ" : "Facebook App chưa được cấu hình") : "Sẵn sàng kết nối Facebook Page";
  const reviewCount = status && status.metrics.failed !== undefined && status.metrics.unknown !== undefined && status.metrics.partial !== undefined ? status.metrics.failed + status.metrics.unknown + status.metrics.partial : undefined;
  const metricValue = (value?: number) => value === undefined ? "—" : value.toLocaleString("vi-VN");

  return <section className="social-workspace" aria-label="Mạng xã hội Cherylish">
    <div className="social-heading">
      <div><span className="social-eyebrow">Cherylish · CONTENT & PUBLISHING</span><h1>Mạng xã hội</h1><p>Chuẩn bị, duyệt và theo dõi nội dung Instagram, Facebook và Threads độc lập.</p></div>
      <div className="social-heading-actions"><button type="button" className="social-button social-button-light" onClick={() => void refresh()} disabled={refreshing || busy} aria-label="Làm mới dữ liệu mạng xã hội">{refreshing ? "Đang làm mới…" : "Làm mới"}</button><button type="button" className="social-button social-button-primary" onClick={openNew} disabled={busy}>+ Soạn nội dung</button></div>
    </div>

    <nav className="social-tabs" aria-label="Khu vực mạng xã hội" role="tablist">
      {([["overview", "Tổng quan"], ["content", "Nội dung"], ["calendar", "Lịch đăng"], ["accounts", "Tài khoản"]] as const).map(([key, label]) => <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? "active" : ""} onClick={() => { setComposer(null); setTab(key); }}>{label}</button>)}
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
          <p className="social-connect-note">Dùng Threads App ID/secret riêng trong Meta App Dashboard (không dùng cặp Facebook/Instagram); bật Threads API và quyền threads_basic, threads_content_publish. Nếu app ở Development, thêm tài khoản của bạn làm tester và chấp nhận lời mời trong Threads.</p>
        </article>
        <article className="social-panel">
          <div className="social-panel-title"><div><span className="social-eyebrow">PUBLISHING STATUS</span><h2>Kênh đã chọn</h2></div><button type="button" className="social-text-button" onClick={() => setTab("accounts")}>Quản lý tài khoản →</button></div>
          {selectedAccounts.length ? <div className="social-account-list">{selectedAccounts.map((account) => <div key={account.id}><span className={`social-platform-mark ${platformClass(account.platform)}`}>{platformMark(account.platform)}</span><span><strong>{account.displayName}</strong><small>{platformName(account.platform)} · {account.connectionName}</small></span><span className={`social-account-state ${account.connectionStatus === "ACTIVE" && !account.missingScopes?.length ? "connected" : "needs-attention"}`}>{account.connectionStatus !== "ACTIVE" ? "Cần kết nối lại" : account.missingScopes?.length ? `Thiếu quyền (${account.missingScopes.length})` : "Đã chọn · đã kết nối"}</span></div>)}</div> : <div className="social-empty compact">Chưa chọn tài khoản đích. Bản nháp vẫn có thể được soạn và lưu.</div>}
        </article>
      </div>
      <article className="social-panel social-recent"><div className="social-panel-title"><div><span className="social-eyebrow">LATEST ACTIVITY</span><h2>Nội dung gần đây</h2></div><button type="button" className="social-text-button" onClick={() => setTab("content")}>Xem tất cả →</button></div><PostList posts={recentPosts.slice(0, 5)} loading={loadState.posts === "loading"} error={loadErrors.posts} onRetry={refresh} onEdit={editPost} onAction={action} onDetails={openDetails} busy={busy} emptyText="Chưa có hoạt động mạng xã hội. Soạn bản nháp đầu tiên để bắt đầu."/></article>
    </> : <ResourcePanel state={loadState.status} error={loadErrors.status} onRetry={refresh} title="Trạng thái kết nối"/>)}

    {tab === "accounts" && (status ? <div className="social-panel social-accounts-panel">
      <div className="social-panel-title"><div><span className="social-eyebrow">CONNECTED DESTINATIONS</span><h2>Tài khoản mạng xã hội</h2><p>Instagram, Facebook Page và Threads được kết nối, chọn và đăng độc lập.</p></div><div className="social-heading-actions"><button type="button" className="social-button social-button-light" onClick={() => void startConnect()} disabled={!status.instagramConfigured || busy}>+ Instagram</button><button type="button" className="social-button social-button-light" onClick={() => void startFacebookConnect()} disabled={!status.facebookConfigured || busy}>+ Facebook</button><button type="button" className="social-button social-button-primary" onClick={() => void startThreadsConnect()} disabled={!status.threadsConfigured || busy}>+ Threads</button></div></div>
      {!managedAccounts.length ? <div className="social-empty">{status.instagramConfigured || status.facebookConfigured || status.threadsConfigured ? "Chưa có tài khoản mạng xã hội kết nối." : `Chưa có tài khoản kết nối. ${instagramStatusText}.`}</div> : <div className="social-account-grid">{managedAccounts.map((account) => <article className="social-account-card" key={account.id}>
        <label className="social-account-label" htmlFor={`social-account-${account.id}`}><input id={`social-account-${account.id}`} type="checkbox" checked={selecting.includes(account.id)} onChange={(event) => setSelecting((current) => event.target.checked ? [...current, account.id] : current.filter((id) => id !== account.id))}/><span className={`social-platform-mark ${platformClass(account.platform)}`}>{platformMark(account.platform)}</span><span className="social-account-copy"><strong>{account.displayName}</strong><small>{platformName(account.platform)}{account.username ? ` · @${account.username}` : ""}</small><small>{account.connectionName}</small></span></label>
        <div className="social-account-card-status"><span className={`social-account-state ${account.connectionStatus === "ACTIVE" && !account.missingScopes?.length ? "connected" : "needs-attention"}`}>{account.connectionStatus !== "ACTIVE" ? "Cần kết nối lại" : account.missingScopes?.length ? `Thiếu quyền · ${account.missingScopes.join(", ")}` : "Đã kết nối"}</span><span className="social-account-check">{selecting.includes(account.id) ? "Đã chọn" : "Chưa chọn"}</span><button type="button" className="social-text-button danger" onClick={() => void disconnect(account.connectionId)} disabled={busy}>Ngắt kết nối</button></div>
      </article>)}</div>}
      {managedAccounts.length > 0 && <div className="social-footer-actions"><small>{selecting.length} tài khoản sẽ xuất hiện ở composer.</small><button type="button" className="social-button social-button-primary" onClick={() => void saveSelection()} disabled={busy}>Lưu lựa chọn</button></div>}
      <div className="social-permission-note"><strong>Quyền theo nguồn</strong><span>Instagram: {status.permissionsRequired.filter((scope) => scope.startsWith("instagram_")).join(" · ")}<br/>Facebook: {status.permissionsRequired.filter((scope) => scope.startsWith("pages_")).join(" · ")}<br/>Threads: {status.permissionsRequired.filter((scope) => scope.startsWith("threads_")).join(" · ")}</span><small>Instagram Unified Login không cần Facebook Page, nhưng tài khoản cần được thêm vào Business Portfolio đã cấu hình quyền. Facebook Page và Threads dùng OAuth/token riêng.</small></div>
    </div> : <ResourcePanel state={loadState.status} error={loadErrors.status} onRetry={refresh} title="Tài khoản Meta"/>)}

    {tab === "content" && !composer && <section className="social-panel social-content-panel"><div className="social-toolbar"><div><span className="social-eyebrow">CONTENT LIBRARY</span><h2>Quản lý nội dung</h2></div><div className="social-toolbar-controls"><button type="button" className="social-button social-button-light" onClick={() => void syncInstagram(null)} disabled={syncingInstagram || !status?.accounts.some((account) => account.platform === "INSTAGRAM" && account.selected)}>{syncingInstagram ? "Đang tải…" : "Làm mới Instagram"}</button>{instagramSyncHasMore && <button type="button" className="social-button social-button-light" onClick={() => void syncInstagram(instagramSyncCursor)} disabled={syncingInstagram}>{syncingInstagram ? "Đang tải…" : "Tải bài cũ hơn"}</button>}<label className="social-search-field"><span className="sr-only">Tìm nội dung</span><input type="search" aria-label="Tìm nội dung" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tiêu đề hoặc nội dung…"/></label><label className="social-filter-field"><span className="sr-only">Lọc trạng thái</span><select aria-label="Lọc trạng thái" value={postFilter} onChange={(event) => setPostFilter(event.target.value)}><option value="">Tất cả trạng thái</option>{Object.entries(statusName).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div></div><p className="social-sync-hint">Bài và ảnh Instagram được đọc trực tiếp qua kết nối, không sao chép vào DB. Có thể đăng bài mới từ Admin; Meta không hỗ trợ sửa caption/ảnh của bài đã đăng. Có thể đổi trạng thái bình luận và xóa bài nếu kết nối được cấp quyền tương ứng.</p><InstagramMediaLibrary items={instagramMedia} loading={syncingInstagram} error={instagramMediaError} hasMore={instagramSyncHasMore} canDelete={Boolean(status?.accounts.some((account) => account.platform === "INSTAGRAM" && account.selected && account.canDeleteMedia))} canManageComments={Boolean(status?.accounts.some((account) => account.platform === "INSTAGRAM" && account.selected && account.canManageComments))} connected={Boolean(status?.accounts.some((account) => account.platform === "INSTAGRAM" && account.selected))} onRefresh={() => syncInstagram(null)} onLoadMore={() => syncInstagram(instagramSyncCursor)} onDelete={deleteInstagramMedia} onUpdateComments={updateInstagramComments} busy={busy}/><h3 className="social-local-library-heading">Bản nháp và nội dung đã đăng từ Admin</h3><PostList posts={visiblePosts} loading={contentLoading} error={contentError} onRetry={() => loadContent(false)} onEdit={editPost} onAction={action} onDetails={openDetails} busy={busy} emptyText={search || postFilter ? "Không có nội dung khớp điều kiện lọc." : "Chưa có bản nháp hoặc nội dung do Admin tạo."}/>{hasMore && <div className="social-load-more"><button type="button" className="social-button social-button-light" onClick={() => void loadContent(true)} disabled={contentLoading}>{contentLoading ? "Đang tải…" : "Tải thêm nội dung"}</button></div>}</section>}

    {tab === "calendar" && <section className="social-panel social-calendar"><div className="social-toolbar"><div><span className="social-eyebrow">SCHEDULE · ASIA/HO_CHI_MINH</span><h2>Lịch đăng và kết quả</h2><p>Thời gian hiển thị theo giờ Việt Nam (GMT+7). Bài lên lịch dùng giờ đích; bài đã đăng dùng thời điểm Meta xác nhận.</p></div><div className="social-calendar-controls"><label className="social-filter-field"><span>Tháng</span><input type="month" value={calendarMonth} onChange={(event) => setCalendarMonth(event.target.value)}/></label><label className="social-filter-field"><span>Trạng thái</span><select value={calendarFilter} onChange={(event) => setCalendarFilter(event.target.value)}><option value="">Tất cả</option>{Object.entries(statusName).filter(([value]) => ["SCHEDULED", "PUBLISHING", "PUBLISHED", "PARTIAL", "FAILED", "UNKNOWN"].includes(value)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button type="button" className="social-button social-button-light" onClick={() => setTab("content")}>Mở thư viện nội dung</button></div></div><PostList posts={calendarPosts} loading={calendarLoading} error={calendarError} onRetry={loadCalendar} onEdit={editPost} onAction={action} onDetails={openDetails} busy={busy} emptyText="Không có lịch đăng hoặc kết quả trong tháng này."/></section>}
    {tab === "content" && composer && <section className="social-composer-layout">
      <div className="social-panel social-composer"><div className="social-panel-title"><div><span className="social-eyebrow">CONTENT BRIEF</span><h2>{composer.id ? "Chỉnh sửa bản nháp" : "Soạn nội dung"}</h2><p>Chọn sản phẩm, ảnh đã duyệt và viết nội dung riêng cho từng kênh.</p></div><button className="social-text-button" onClick={() => setComposer(null)}>← Quay lại</button></div>
        <div className="social-form-grid">
          <label className="social-field social-wide"><span>Tiêu đề nội bộ</span><input value={composer.title} onChange={(event) => setComposer({ ...composer, title: event.target.value })} placeholder="Ví dụ: Bộ sưu tập sắc xanh" maxLength={180}/></label>
          <label className="social-field"><span>Sản phẩm Cherylish</span><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Tìm theo tên hoặc SKU"/><select value={composer.sourceProductId} onChange={(event) => chooseProduct(event.target.value)}><option value="">Không gắn sản phẩm</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select></label>
          {productForComposer()?.hasVariants && <label className="social-field"><span>Biến thể được quảng bá</span><select value={composer.sourceProductVariantId} onChange={(event) => setComposer({ ...composer, sourceProductVariantId: event.target.value, commerceReviewed: false })}><option value="">Chọn biến thể cụ thể</option>{productForComposer()?.variants.map((variant) => <option key={variant.id} value={variant.id} disabled={variant.stock <= 0}>{variant.label || variant.sku || variant.id} · {variant.currentSalePrice.toLocaleString("vi-VN")} ₫ · tồn {variant.stock}</option>)}</select><small>Không tự lấy biến thể đầu tiên hoặc giá thấp nhất. Chỉ biến thể còn hàng mới có thể duyệt.</small></label>}
          {productForComposer() && <div className="social-commerce-review social-wide"><strong>Giá hiện tại để đối chiếu nội dung</strong><span>{productSalePrice() == null ? "Chọn biến thể trước khi duyệt" : `${productSalePrice()!.toLocaleString("vi-VN")} ₫ · VND`}</span><small>Giá được lưu cùng revision khi duyệt. Nếu giá hoặc khuyến mãi đổi trước lúc đăng, hệ thống sẽ chặn target và yêu cầu duyệt lại. Hãy kiểm tra caption có nêu giá hay không.</small><label><input type="checkbox" checked={composer.commerceReviewed} onChange={(event) => setComposer({ ...composer, commerceReviewed: event.target.checked })}/> Tôi đã rà soát giá bán/khuyến mãi và caption với đúng sản phẩm, biến thể.</label></div>}
          <div className="social-wide social-channel-heading"><span>Nội dung theo kênh</span><div><button type="button" onClick={() => addChannel("INSTAGRAM")} disabled={busy || composer.targets.length >= 3 || composer.targets.some((target) => target.platform === "INSTAGRAM")}>+ Instagram</button><button type="button" onClick={() => addChannel("FACEBOOK_PAGE")} disabled={busy || composer.targets.length >= 3 || composer.targets.some((target) => target.platform === "FACEBOOK_PAGE")}>+ Facebook</button><button type="button" onClick={() => addChannel("THREADS")} disabled={busy || composer.targets.length >= 3 || composer.targets.some((target) => target.platform === "THREADS")}>+ Threads</button></div></div>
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

function ResourcePanel({ state, error, onRetry, title }: { state: ResourceState; error: string; onRetry: () => Promise<void>; title: string }) {
  const view = getCollectionState({ loading: state === "loading", error: state === "error", itemCount: 0 });
  return <div className={`social-resource-panel state-${view}`} role={view === "error" ? "alert" : "status"}>
    <span className="social-resource-symbol" aria-hidden="true">{view === "loading" ? "…" : view === "error" ? "!" : "✓"}</span>
    <div><strong>{view === "loading" ? `Đang tải ${title.toLocaleLowerCase("vi")}…` : view === "error" ? `Không tải được ${title.toLocaleLowerCase("vi")}` : title}</strong><p>{view === "loading" ? "Dữ liệu đang được lấy từ hệ thống Cherylish." : error || "Chưa có dữ liệu cho mục này."}</p></div>
    {view === "error" && <button type="button" className="social-button social-button-light" onClick={() => void onRetry()}>Thử lại</button>}
  </div>;
}

function InstagramMediaLibrary({ items, loading, error, hasMore, canDelete, canManageComments, connected, onRefresh, onLoadMore, onDelete, onUpdateComments, busy }: { items: InstagramMedia[]; loading: boolean; error: string; hasMore: boolean; canDelete: boolean; canManageComments: boolean; connected: boolean; onRefresh: () => Promise<void>; onLoadMore: () => Promise<void>; onDelete: (mediaId: string) => Promise<void>; onUpdateComments: (mediaId: string, enabled: boolean) => Promise<void>; busy: boolean }) {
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
        <div className="social-ig-card-body"><div className="social-ig-card-meta"><span>{media.media_type === "CAROUSEL_ALBUM" ? `Album · ${children.length} mục` : media.media_type === "VIDEO" ? "Video/Reel" : "Ảnh"}</span><time>{formatDate(media.timestamp)}</time></div><p>{media.caption || "Không có caption"}</p><div className="social-ig-card-actions">{media.permalink && <a href={media.permalink} target="_blank" rel="noreferrer">Mở trên Instagram ↗</a>}{canManageComments && typeof media.is_comment_enabled === "boolean" ? <button type="button" className="social-text-button" disabled={busy} onClick={() => void onUpdateComments(media.id, !media.is_comment_enabled)}>{media.is_comment_enabled ? "Tắt bình luận" : "Bật bình luận"}</button> : !canManageComments ? <small>Đổi bình luận cần quyền instagram_manage_comments.</small> : <small>Meta chưa trả trạng thái bình luận cho bài này.</small>}{canDelete ? <button type="button" className="social-text-button danger" disabled={busy} onClick={() => void onDelete(media.id)}>Xóa bài</button> : <small>Xóa cần quyền instagram_manage_contents.</small>}</div></div>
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
