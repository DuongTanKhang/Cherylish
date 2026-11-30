import LegalPage from "../legal-page";

export const metadata = {
  title: "Chính sách quyền riêng tư — Cherylish Admin",
  description: "Cách Cherylish Admin xử lý dữ liệu khi kết nối tài khoản Meta, Instagram và Threads.",
};

export default function PrivacyPage() {
  return <LegalPage
    eyebrow="Cherylish Admin · Dữ liệu Meta"
    title="Chính sách quyền riêng tư"
    intro="Cập nhật lần cuối: 30 tháng 11, 2026. Chính sách này giải thích cách Cherylish Jewelry xử lý dữ liệu khi nhân viên được ủy quyền kết nối tài khoản Instagram hoặc Threads với công cụ quản trị nội bộ Cherylish Admin."
    sections={[
      { title: "Dữ liệu chúng tôi xử lý", paragraphs: [
        "Khi quản trị viên kết nối Meta, chúng tôi nhận thông tin hồ sơ và mã định danh tài khoản, tên người dùng, quyền đã cấp, thời hạn token và token truy cập. Token được mã hóa khi lưu trong cơ sở dữ liệu.",
        "Khi dùng chức năng mạng xã hội, Cherylish Admin gọi API của Meta để đọc nội dung, phản hồi và số liệu mà tài khoản đã cho phép. Một số bản ghi vận hành như bài đã tạo trong Admin được lưu để quản lý trạng thái đăng. Webhook Replies và Mentions được lưu thành thông báo nội bộ, gồm mã sự kiện, tên người dùng, một đoạn nội dung giới hạn và thời điểm sự kiện; chúng tôi không lưu bản sao toàn bộ feed Threads qua webhook.",
        "Cherylish Admin cũng xử lý thông tin tài khoản nhân viên được cấp quyền để xác thực, phân quyền, bảo vệ hệ thống và ghi nhận nhật ký thao tác quản trị."
      ]},
      { title: "Mục đích và căn cứ sử dụng", paragraphs: [
        "Dữ liệu được dùng để kết nối tài khoản do Cherylish sở hữu hoặc quản lý, hiển thị nội dung và insights, gửi bài hoặc phản hồi theo thao tác của quản trị viên, nhận thông báo Threads, duy trì bảo mật và khắc phục sự cố. Cherylish không bán dữ liệu Meta và không dùng dữ liệu này để lập hồ sơ quảng cáo cá nhân."
      ]},
      { title: "Chia sẻ và nơi lưu trữ", paragraphs: [
        "Dữ liệu chỉ được cung cấp cho Meta khi cần gọi API theo quyền đã cấp, cho nhân viên Cherylish được phân quyền, và cho nhà cung cấp hạ tầng cần thiết để vận hành dịch vụ (Render để chạy ứng dụng và Neon để lưu cơ sở dữ liệu). Các nhà cung cấp có thể xử lý nhật ký và bản sao lưu theo cấu hình dịch vụ của họ. Chúng tôi không bán dữ liệu hoặc chia sẻ dữ liệu Meta cho mục đích quảng cáo của bên thứ ba."
      ]},
      { title: "Lưu giữ và bảo mật", paragraphs: [
        "Thông tin kết nối được giữ khi tài khoản còn liên kết. Khi ngắt kết nối, token bị vô hiệu hóa và xóa khỏi bản ghi hoạt động; một số mã định danh và nhật ký tối thiểu có thể được giữ để bảo đảm tính toàn vẹn vận hành. Thông báo Threads được lưu trong cơ sở dữ liệu quản trị cho đến khi được xử lý theo yêu cầu xóa hoặc chính sách lưu giữ nội bộ.",
        "Chúng tôi giới hạn quyền truy cập cho nhân viên được ủy quyền, mã hóa token Meta ở tầng ứng dụng và dùng kết nối HTTPS. Không có biện pháp truyền hoặc lưu trữ điện tử nào bảo đảm an toàn tuyệt đối."
      ]},
      { title: "Quyền và liên hệ", paragraphs: [
        "Bạn có thể thu hồi quyền của Cherylish trong cài đặt ứng dụng/website đã kết nối của Meta, hoặc yêu cầu Cherylish ngắt kết nối và xóa dữ liệu liên quan. Xem hướng dẫn tại trang Xóa dữ liệu người dùng hoặc gửi yêu cầu tới cherylishjewelry@gmail.com.",
        "Chính sách có thể được cập nhật khi cách xử lý dữ liệu thay đổi. Phiên bản mới sẽ được đăng tại URL này."
      ]},
    ]}
  />;
}
