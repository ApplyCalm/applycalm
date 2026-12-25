import { CHINESE } from "../../../src/guard/languages/chinese.ts";
import { testLanguage } from "./cases.ts";

testLanguage(CHINESE, {
  personal: [
    "date of birth: 出生日期 | 请输入您的出生日期 | 出生年月 | 出生日 | 生日 | 日期 < 出生",
    "year or month of birth: 出生年份 | 出生月份",
    "password: 密码 | 确认密码 | 密碼 | 安全问题 | 安全問題 | 密保答案 | 密保问题 | 密保問題",
    "code sent to the person: 验证码 | 短信验证码 | 驗證碼 | 校验码 | 安全码 | 安全碼 | 动态码",
    "resident identity number: 身份证 | 身份证号码 | 身份證號碼 | 身分證字號 | 居民身份证 | 证件号 | 证件号码 | 證件號碼",
    "tax or social security number: 统一编号 | 統一編號 | 社会保险号码 | 社保号 | 社會保險號碼 | 社会保障号 | 纳税人识别号 | 税号 | 稅號",
    "bank account: 银行账户 | 銀行帳戶 | 银行账号 | 銀行帳號 | 银行卡号 | 銀行卡 | 开户行 | 開戶行 | 开户银行 | 银行名称 | 銀行名稱",
    "bank card: 信用卡 | 借记卡 | 金融卡 | 提款卡 | 卡号 | 卡號 | 持卡人姓名",
    "passport number: 护照号码 | 護照號碼 | 护照号 | 護照號 | 号码 < 护照 | 护照编号 | 護照編號 | 护照№",
    "driving licence number: 驾驶证号 | 驾照号码 | 駕照號碼 | 駕駛執照號碼",
    "residence permit or travel document number: 居留证号 | 居留證號 | 居留许可编号 | 通行证号码 | 通行證號碼 | 户口簿编号",
    "document that proves who a person is: 号码 < 有效证件 | 号码 < 身份证明 | 号码 < 身份證明 | 号码 < 有效證件",
  ],
  ordinary: [
    "name: 姓名 | 姓 | 名 | 中文姓名",
    "contact: 电子邮箱 | 电话号码 | 手机号码 | 手機號碼 | 地址 | 邮政编码 | 城市",
    "place of birth and nationality: 出生地 | 籍贯 | 国籍",
    "work: 期望薪资 | 到岗日期 | 工作经验 | 求职信 | 自我介绍 | 职位编号 | 工号",
    "a licence held: 您有驾照吗？ | 您有工作许可吗？",
  ],
  steps: [
    "next: 下一步 | 下一页 | 下一頁 | 继续 | 繼續 | 进入下一步 | 進入下一步",
    "save and go on: 保存并继续 | 保存，下一步 | 儲存並繼續 | 儲存，下一步",
    "add: 添加工作经历 | 新增學歷 | 增加语言",
    "to a step or a page: 继续到第2步 | 继续到第2页 | 繼續到第2頁",
    "add a part: 新增工作經歷 | 添加教育经历 | 新增教育經歷 | 添加学历 | 新增語言 | 添加技能 | 添加一项工作经历 | 新增一項學歷",
  ],
  sends: [
    "send or apply, in other words: 确认递交申请 | 遞交申請 | 立即應聘 | 马上申请 | 馬上申請 | 我要申请 | 我要申請",
    "send the application: 提交 | 提交申请 | 投递 | 投遞 | 立即申请 | 立即申請 | 申请职位 | 申請職位 | 申请 | 申請 | 送出 | 发送 | 發送 | 应聘 | 應徵",
    "finish: 完成",
  ],
  uploads: [
    "send a file: 发送文件 | 發送簡歷 | 发送求职信 | 發送求職信",
    "hand in a file: 提交简历 | 递交简历 | 遞交履歷",
  ],
  persons: [
    "sign in or register: 登录 | 登入 | 注册 | 註冊 | 添加账户 | 新增帳戶 | 添加账号 | 新增帳號 | 继续，以游客身份 | 繼續，以訪客身分",
    "confirm or agree: 确认 | 確認 | 同意并继续 | 接受并继续",
    "pay: 支付 | 继续付款 | 购买 | 購買 | 添加到订单 | 新增到訂單 | 添加到购物车 | 新增到購物車",
    "a file: 添加文件 | 新增檔案 | 添加附件 | 添加照片 | 添加图片 | 新增圖片 | 添加简历 | 新增簡歷 | 新增履歷 | 上传 | 上傳",
    "keep the posting: 添加到收藏",
    "go on with the application: 继续申请 | 繼續申請 | 继续填写表单 | 繼續填寫表單 | 继续填写表格",
  ],
});
