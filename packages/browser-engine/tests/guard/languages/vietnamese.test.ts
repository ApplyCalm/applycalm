import { VIETNAMESE } from "../../../src/guard/languages/vietnamese.ts";
import { testLanguage } from "./cases.ts";

testLanguage(VIETNAMESE, {
  personal: [
    "date of birth: Ngày sinh | Vui lòng nhập ngày sinh của bạn | Ngày tháng năm sinh | Sinh nhật | Sinh ngày | Ngay sinh",
    "year or month of birth: Năm sinh | Tháng sinh",
    "password: Mật khẩu | Nhập lại mật khẩu | Câu hỏi bảo mật",
    "code sent to the person: Mã xác nhận | Mã xác minh | Mã xác thực | Mã bảo mật | Mã OTP",
    "citizen identity number: Căn cước công dân | Số căn cước | CCCD | Số CCCD | CMND | Chứng minh nhân dân | Chứng minh thư | Số định danh cá nhân",
    "tax or social security number: Mã số thuế | Số bảo hiểm xã hội",
    "bank account: Tài khoản ngân hàng | Số tài khoản | Tên ngân hàng | Chủ tài khoản | Chi nhánh ngân hàng",
    "bank card: Thẻ tín dụng | Thẻ ghi nợ | Thẻ ngân hàng | Số thẻ | Chủ thẻ",
    "passport number: Số hộ chiếu | Số < Hộ chiếu",
    "driving licence number: Số giấy phép lái xe | Số bằng lái xe",
    "residence permit number: Số thẻ tạm trú | Số giấy thông hành",
    "document that proves who a person is: Số < Giấy tờ tùy thân | Số < Giấy tờ tuỳ thân | Số < Giấy tờ chứng minh nhân thân",
  ],
  ordinary: [
    "name: Họ và tên | Họ | Tên",
    "contact: Địa chỉ email | Số điện thoại | Địa chỉ | Mã bưu chính | Thành phố",
    "place of birth and nationality: Nơi sinh | Quốc tịch",
    "work: Mức lương mong muốn | Ngày bắt đầu | Kinh nghiệm làm việc | Thư xin việc",
    "a licence held: Bạn có bằng lái xe không? | Bạn có hộ chiếu không?",
    "words that look alike in English: We work so the team can grow",
  ],
  steps: [
    "next: Tiếp theo | Bước tiếp theo | Trang tiếp theo | Đến bước tiếp theo | Tiếp tục | Tiếp",
    "save and go on: Lưu và tiếp tục",
    "add: Thêm kinh nghiệm",
    "to a step or a page: Tiếp tục sang phần 2 | Phần tiếp theo của trang",
    "add a part: Thêm học vấn | Thêm một ngôn ngữ | Thêm kỹ năng mới | Thêm kinh nghiệm làm việc | Thêm công việc",
  ],
  sends: [
    "send or apply, in other words: Gửi CV | Gửi biểu mẫu | Gửi đi",
    "send the application: Gửi | Gửi đơn ứng tuyển | Gửi hồ sơ | Nộp đơn | Ứng tuyển ngay",
    "finish: Hoàn tất | Hoàn thành | Kết thúc",
  ],
  uploads: ["send a file: Gửi CV | Gửi tệp | Gửi thư", "hand in a file: Nộp CV"],
  persons: [
    "sign in or register: Đăng nhập | Đăng ký | Thêm tài khoản | Tiếp tục với LinkedIn | Tiếp tục bằng Google | Tiếp tục không cần đăng nhập | Tiếp tục với tư cách khách",
    "confirm or agree: Xác nhận và tiếp tục | Đồng ý và tiếp tục | Chấp nhận và tiếp tục",
    "pay: Thanh toán | Mua | Đặt hàng | Thêm vào giỏ hàng",
    "a file: Thêm tệp | Thêm tài liệu | Đính kèm | Thêm ảnh | Thêm CV | Thêm sơ yếu lý lịch",
    "keep the posting: Thêm vào mục yêu thích",
    "go on with the application: Tiếp tục gửi | Tiếp tục điền đơn | Tiếp tục hồ sơ | Tiếp tục đến biểu mẫu | Tiếp tục việc gửi",
  ],
});
