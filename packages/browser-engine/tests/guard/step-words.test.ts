// The buttons that go a step on or send, in every language that has a table (ARCHITECTURE §4.4).
// Each language's own words are tested in languages/.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoSends } from "../../src/guard/files.ts";
import { namesSending } from "../../src/guard/sends.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";
import { isRefused, sendsAsWell, sendsOrMoves, stepsOn } from "../../src/guard/step-words.ts";
import { namesStep } from "../../src/guard/steps.ts";

void test("a name that goes on and also sends, agrees or pays is the person's", () => {
  for (const name of [
    "Weiter und absenden",
    "Continuer et envoyer",
    "同意して次へ",
    "Continuar y pagar",
  ]) {
    assert.equal(isRefused(name), true, name);
    assert.equal(namesStep(name), false, name);
  }
});

void test("a button in no language the guard reads goes to the person", () => {
  for (const name of ["Endelea", "Inayofuata", "Հաջորդը", "შემდეგი", "Susunod"]) {
    assert.equal(stepsOn(name), false, name);
    assert.equal(namesStep(name), false, name);
  }
});

void test("a step's word with another of the letters the guard reads as one is another word", () => {
  // The Russian for "gave" or Dalí, and the Ukrainian for "next".
  for (const name of ["Дали", "ДАЛИ", "Зберегти і дали"])
    assert.equal(namesStep(name), false, name);
  for (const name of ["Далі", "ДАЛІ", "Зберегти і продовжити", "Продолжить"])
    assert.equal(namesStep(name), true, name);
});

void test("a button that sends, moves on or saves is no answer", () => {
  for (const name of ["Absenden", "Weiter", "Speichern", "Enviar candidatura", "提出する"])
    assert.equal(namesSending(name, "button"), true, name);
});

const YES_AND_NO =
  "Ja Nein Oui Non Sí Si No Sim Não Nee Nej Nei Kyllä Ei Tak Nie Ano Ne Áno Igen Nem Da Nu Да Не Ναι Όχι Evet Hayır Нет Так Ні כן לא بله خیر ہاں نہیں हाँ नहीं হ্যাঁ না Ya Tidak Tak Có Không ใช่ ไม่ใช่ はい いいえ 예 아니요 네 是 否 有 没有 無";

void test("yes and no in every language are answers, no step and no private field", () => {
  for (const name of YES_AND_NO.split(" ")) {
    assert.equal(namesSending(name, "button"), false, name);
    assert.equal(namesStep(name), false, name);
    assert.equal(isSensitive({ name, role: "radio" }), false, name);
    assert.equal(isSensitive({ name, role: "button" }), false, name);
  }
});

void test("a box or a choice counts by its short names only, as a sentence may agree to a sending", () => {
  assert.equal(sendsOrMoves("Absenden", "radio"), true);
  assert.equal(sendsOrMoves("Bewerbung absenden", "checkbox"), true);
  assert.equal(sendsOrMoves("提出する", "radio"), true);
  assert.equal(
    sendsOrMoves("Ich bin damit einverstanden, dass Sie mir Neuigkeiten senden", "checkbox"),
    false,
  );
});

void test("a control that takes a file and also sends is told from one that only takes it", () => {
  for (const words of [
    "Hochladen und absenden",
    "Joindre et envoyer",
    "Absenden",
    "履歴書を選択して送信",
  ]) {
    assert.equal(sendsAsWell(words), true, words);
    assert.equal(alsoSends(words), true, words);
  }
  for (const words of ["Lebenslauf hochladen", "Joindre un CV", "履歴書を選択"])
    assert.equal(alsoSends(words), false, words);
});

void test("a box or a choice that names a sending counts in every script", () => {
  const names =
    "Υποβολή αίτησης | Αποστολή | הגש מועמדות | שליחת טופס המועמדות | आवेदन जमा करें | आवेदन भेजें | আবেদন জমা দিন | ارسال درخواست | ارسال فرم درخواست | درخواست جمع کروائیں | ส่งใบสมัคร | 応募する | 応募書類を送信する | 提交申请 | 지원서 제출 | Отправить заявку";
  for (const name of names.split(" | "))
    for (const role of ["checkbox", "radio", "switch"])
      assert.equal(namesSending(name, role), true, `${role} ${name}`);
});

void test("a sentence that agrees to a sending is still an answer in every script", () => {
  const names =
    "Συμφωνώ να μου στείλετε νέα για άλλες θέσεις | אני מסכים לקבל עדכונים על משרות נוספות | मैं अन्य नौकरियों की जानकारी पाने के लिए सहमत हूँ | با دریافت ایمیل درباره شغل های دیگر موافقم | 応募資格を満たしていることを確認しました | 我同意接收其他职位的信息 | 다른 채용 정보를 받는 데 동의합니다 | ฉันยินยอมรับข่าวสารเกี่ยวกับตำแหน่งงานอื่น";
  for (const name of names.split(" | ")) assert.equal(namesSending(name, "checkbox"), false, name);
});
