import LegalPage from "../legal-page";

export const metadata = {
  title: "Yêu cầu xóa dữ liệu — Cherylish Admin",
  description: "Hướng dẫn thu hồi kết nối Meta và yêu cầu Cherylish xóa dữ liệu liên quan.",
};

export default function DataDeletionPage() {
  return <LegalPage
    eyebrow="Cherylish Admin · Quyền dữ liệu"
    title="Yêu cầu xóa dữ liệu"
    intro="Cherylish Admin chỉ kết nối tài khoản mạng xã hội theo yêu cầu của quản trị viên Cherylish. Chủ tài khoản hoặc quản trị viên được ủy quyền có thể thu hồi quyền và yêu cầu xóa dữ liệu Meta mà Cherylish đang giữ."
    sections={[
      { title: "1. Thu hồi quyền tại Meta", paragraphs: [
        "Mở cài đặt tài khoản Instagram hoặc Threads, tìm mục ứng dụng/website được phép truy cập, chọn Cherylish và thu hồi quyền. Việc thu hồi ngăn các lần gọi API tiếp theo; sau đó hãy báo cho quản trị viên Cherylish để ngắt kết nối trong Admin."
      ]},
      { title: "2. Gửi yêu cầu xóa", paragraphs: [
        "Gửi email tới cherylishjewelry@gmail.com với tiêu đề “Yêu cầu xóa dữ liệu Meta”. Nêu tên tài khoản Instagram/Threads đã kết nối, tên người yêu cầu và địa chỉ email để chúng tôi xác minh bạn có quyền yêu cầu. Không gửi mật khẩu hoặc access token.",
        "Sau khi xác minh, Cherylish sẽ ngắt kết nối tài khoản, xóa token và xóa các thông tin tài khoản, thông báo Threads và dữ liệu Meta liên quan khỏi cơ sở dữ liệu đang hoạt động. Chúng tôi sẽ phản hồi trong vòng 30 ngày. Dữ liệu có trong bản sao lưu hoặc nhật ký bảo mật có thể còn đến khi chu kỳ lưu giữ của nhà cung cấp hạ tầng kết thúc, trừ khi pháp luật yêu cầu giữ lâu hơn."
      ]},
      { title: "Dữ liệu không thuộc yêu cầu này", paragraphs: [
        "Yêu cầu này áp dụng cho dữ liệu Meta do Cherylish Admin xử lý. Dữ liệu đơn hàng hoặc hồ sơ khách hàng của cửa hàng có thể phải được lưu theo nghĩa vụ kế toán, giao dịch hoặc pháp luật; hãy nêu rõ phạm vi cần xóa để Cherylish xem xét riêng."
      ]},
    ]}
  />;
}
