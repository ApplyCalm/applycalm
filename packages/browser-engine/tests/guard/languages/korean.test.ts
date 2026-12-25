import { KOREAN } from "../../../src/guard/languages/korean.ts";
import { testLanguage } from "./cases.ts";

testLanguage(KOREAN, {
  personal: [
    "date of birth: 생년월일 | 생년월일을 입력하세요 | 생년 월일 | 생일 | 출생일 | 태어난 날 | 날짜 < 생년월일",
    "year or month of birth: 출생연도 | 출생년도 | 출생월 | 생년 | 태어난 해",
    "password: 비밀번호 | 비밀번호 확인 | 패스워드 | 암호 | 보안 질문",
    "code sent to the person: 인증번호 | 인증 코드 | 확인 코드 | 보안 코드 | 일회용 비밀번호",
    "resident registration number: 주민등록번호 | 주민번호 | 외국인등록번호 | 고유식별번호",
    "social security or tax number: 사회보장번호 | 납세자번호",
    "bank account: 계좌번호 | 은행 계좌 | 계좌 정보 | 은행명 | 예금주",
    "bank card: 신용카드 | 체크카드 | 직불카드 | 카드번호 | 카드 소유자",
    "passport number: 여권번호 | 여권 번호 | 번호 < 여권 | 여권 넘버",
    "driving licence number: 운전면허번호 | 운전면허증 번호",
    "ID card or residence number: 신분증 번호 | 외국인등록증 번호 | 영주증 번호",
    "password with a particle: 암호를 | 암호는 | 암호가",
    "document that proves who a person is: 번호 < 신원증명서 | 번호 < 신원 증명서 | 번호 < 신분확인서류 | 번호 < 신분 확인 서류",
  ],
  ordinary: [
    "name: 이름 | 성명 | 성",
    "contact: 이메일 | 전화번호 | 휴대폰 번호 | 주소 | 우편번호 | 도시",
    "place of birth and nationality: 출생지 | 국적",
    "work: 희망 연봉 | 입사 가능일 | 경력 | 자기소개서 | 지원 동기 | 사원번호 | 암호화 경험",
    "a licence held: 운전면허가 있습니까? | 취업 비자가 있습니까?",
  ],
  steps: [
    "next: 다음 | 다음 단계 | 계속 | 계속하기",
    "save and go on: 저장 후 계속 | 저장하고 계속 | 저장 및 계속",
    "add: 경력 추가 | 학력 추가하기",
    "to a step or a page: 다음 페이지로 | 계속하기",
    "add a part: 언어 추가 | 기술 추가 | 새 경험 추가",
  ],
  sends: [
    "send or apply, in other words: 입사지원 | 바로지원",
    "send the application: 제출 | 제출하기 | 지원하기 | 전송 | 보내기",
    "finish: 지원 완료 | 완료",
  ],
  uploads: [
    "send a file: 파일 보내기 | 이력서 보내기 | 자기소개서 보내기",
    "hand in a file: 이력서 제출 | 이력서를 제출해 주세요 | 이력서를 제출하세요",
  ],
  persons: [
    "sign in or register: 로그인 | 회원가입 | 계정 추가 | 로그인 없이 계속 | 게스트로 계속",
    "confirm or agree: 확인 | 동의하고 계속 | 수락하고 계속",
    "save: 저장하기",
    "pay: 결제 | 구매 | 주문 | 장바구니에 추가",
    "a file: 파일 추가 | 서류 추가 | 문서 추가 | 첨부 | 사진 추가 | 이미지 추가 | 이력서 추가 | 업로드",
    "keep the posting: 즐겨찾기에 추가",
    "go on with the application: 지원 계속하기 | 양식 계속하기 | 신청서 계속",
  ],
});
