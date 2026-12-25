import { JAPANESE } from "../../../src/guard/languages/japanese.ts";
import { testLanguage } from "./cases.ts";

testLanguage(JAPANESE, {
  personal: [
    "date of birth: 生年月日 | 生年月日を入力してください | 生年 月日 | 誕生日 | いつお生まれですか | 生まれた日 | 日付 < 生年月日",
    "year or month of birth: 生年 | 誕生年 | 誕生月 | 生まれた年",
    "password: パスワード | ﾊﾟｽﾜｰﾄﾞ | パスワード（確認用） | 暗証番号 | PINコード | 秘密の質問 | 合言葉",
    "code sent to the person: 確認コード | 認証コード | 認証番号 | 確認番号 | ワンタイムパスコード | セキュリティコード",
    "My Number: マイナンバー | My Number番号 | My Numberカード | 個人番号",
    "pension, insurance or tax number: 基礎年金番号 | 被保険者番号 | 納税者番号",
    "bank account: 銀行口座 | 口座番号 | 口座名義 | 口座情報 | 銀行名 | 金融機関名 | 振込先",
    "bank card: クレジットカード | デビットカード | キャッシュカード | カード番号 | カード名義人",
    "passport number: パスポート番号 | パスポートの番号 | 旅券番号 | パスポートナンバー | 番号 < パスポート | パスポート№",
    "driving licence number: 運転免許証番号 | 免許証番号",
    "residence or identity card number: 在留カード番号 | 身分証番号 | 保険証番号",
    "name of the bank: 銀行の名前",
    "document that proves who a person is: 番号 < 本人確認書類",
  ],
  ordinary: [
    "confidentiality agreement: 機密保持契約",
    "name: 氏名 | お名前 | 姓 | 名 | フリガナ",
    "contact: メールアドレス | 電話番号 | 携帯電話番号 | 郵便番号 | 住所",
    "place of birth and nationality: 出生地 | 出身地 | 国籍",
    "work: 希望年収 | 入社可能日 | 職務経歴 | 志望動機 | 自己紹介 | 求人番号 | 社員番号",
    "a licence held: 運転免許をお持ちですか | 就労ビザをお持ちですか",
  ],
  steps: [
    "next: 次へ | 次へ進む | 次に進む | 次のステップ | 次のページ | 次の画面へ | 続ける | 続行 | 進む",
    "save and go on: 保存して次へ | 保存し次へ | 入力して次へ",
    "add: 職歴を追加 | 学歴を追加する",
    "to a step or a page: ステップ2へ進む | 2ページに進む | 次の画面へ",
    "add a part: 言語を追加 | スキルを追加 | 経験を追加 | 資格を追加",
  ],
  sends: [
    "send or apply, in other words: この内容で応募します | エントリーします | 応募を確定する | エントリーを確定する | 応募フォームへ進む | 応募画面へ | 応募へ進む | かんたん応募",
    "send the application: 送信 | 送信する | 提出する | 応募する | 応募 | 今すぐ応募 | 応募を完了する | 提出 | 申し込む | 申込 | エントリーする",
    "finish: 完了",
  ],
  uploads: [
    "send a file: ファイルを送信 | 履歴書を送信する | 職務経歴書を送信",
    "hand in a file: 履歴書を提出する | 履歴書の提出",
  ],
  persons: [
    "sign in or register: ログイン | サインイン | 会員登録 | アカウントを追加 | ログインなしで続ける | 次へ、ゲスト",
    "confirm or agree: 確認画面へ進む | 同意して次へ | 承諾して次へ",
    "save: 保存する",
    "pay: 支払いへ進む | 決済 | 購入 | 注文 | カートに追加",
    "a file: ファイルを追加 | 書類を追加 | 添付 | 写真を追加 | 画像を追加 | 履歴書を追加 | アップロード",
    "keep the posting: お気に入りに追加",
    "go on with the application: 次へ：エントリー | 応募を続ける | フォームへ進む | 申込へ進む | 申し込みへ進む",
  ],
});
