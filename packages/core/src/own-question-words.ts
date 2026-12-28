// Words that make a question of a form one about that job, or about who the person is, in each
// language ApplyCalm reads forms in (own-question.ts). Such a question is never joined with another
// form's, so a word too many costs the person one more answer, and one too few puts a wrong answer
// in a form. A word stands for all that begins with it, and one after "=" for itself alone.

interface OwnWords {
  /** The job, the employer and where it is, and how the person came to it. */
  readonly job: string;
  /** What the law protects: sex, origin, belief, health, family and age. */
  readonly person: string;
  /** What a form writes beside a field that has to be filled. */
  readonly needed: string;
}

export const OWN_WORDS: Readonly<Record<string, OwnWords>> = {
  en: {
    job: "=this, =these, =our, =ours, =us, =we, =here, the job, the role, the position, the company, the team, the office, the opening, the location, the site, the employer, the organi, the business, vacanc, office, =apply, =applying, =applied, applicat, relocat, commut, =join, =joining, interview, advertis, =refer, =referred, =referral, =hear, =heard, =hire, =hiring, employee, move to, moving to, live in, living in, based in, =uk, =usa, =eu, =uae",
    person:
      "gender, =sex, sexual, =race, racial, ethnic, disab, veteran, religio, belief, pronoun, marital, married, pregnan, your age, age group, age range, how old, transgender, health condition, criminal, convict",
    needed: "required, mandatory, required field, mandatory field, this field is required",
  },
  ar: {
    job: "هذه, هذا, لدينا, معنا, إلينا, عندنا, بنا, هنا, شركتنا, فريقنا, موظفينا, مكتبنا, مقرنا, الشركة, المؤسسة, المكتب, مكتب, انتقال, تنتقل, للانتقال, التقدم, تقدمت, تتقدم, انضمام, تنضم, مقابلة, سمعت, علمت, عرفت عن, شاغر, الوظيفة, العمل في, للعمل في, تعمل في, السفر إلى, تقيم في, تعيش في, تسكن, مقر, موقع العمل",
    person:
      "جنسك, الجنس, النوع الاجتماعي, عرق, أصل عرقي, إعاقة, ديانة, دينك, معتقد, الحالة الاجتماعية, متزوج, حامل, عمرك, سنك, محارب, حالة صحية, سوابق, إدانة",
    needed: "مطلوب, مطلوبة, إلزامي, إجباري, حقل مطلوب, هذا الحقل مطلوب",
  },
  az: {
    job: "=bu, =biz, bizim, bizə, bizi, bizdə, burada, şirkət, vakansiya, vəzifə, ofis, köçmə, müraciət, qoşul, müsahibə, eşitdi",
    person: "cins, irq, etnik, əlil, dini, dininiz, ailə vəziyyət, yaşınız, hamilə",
    needed: "tələb olunur, məcburi, mütləqdir",
  },
  bn: {
    job: "এই, আমাদের, আমরা, এখানে, কোম্পানি, প্রতিষ্ঠান, =পদ, =পদে, অফিস, স্থানান্তর, আবেদন, যোগ দি, সাক্ষাৎকার, শুনে, বসবাস",
    person: "লিঙ্গ, জাতি, প্রতিবন্ধ, ধর্ম, বৈবাহিক, বয়স, গর্ভবতী",
    needed: "আবশ্যক, বাধ্যতামূলক",
  },
  bg: {
    job: "=тази, =този, =това, =ние, =нас, =ни, наш, =тук, позиция, компания, фирма, длъжност, обява, офис, премест, кандидатств, присъедин, интервю, научихте, разбрахте, живеете в",
    person: "=пол, пола, раса, етнич, увреждан, религи, семейно, възраст, бременн",
    needed: "задължително, задължително поле",
  },
  zh: {
    job: "我们, 我們, 本公司, 贵公司, 貴公司, 敝司, 我司, 该职位, 該職位, 此职位, 此職位, 这个职位, 這個職位, 本职位, 本職位, 这份, 這份, 这里, 這裡, 岗位, 崗位, 职位, 職位, 公司, 应聘, 應聘, 应征, 應徵, 申请, 申請, 加入, 搬到, 搬迁, 搬遷, 通勤, 面试, 面試, 办公室, 辦公室, 得知, 居住, 住在",
    person:
      "性别, 性別, 种族, 種族, 民族, 残疾, 殘疾, 宗教, 婚姻, 年龄, 年齡, 怀孕, 懷孕, 退伍, 健康状况",
    needed: "必填, 必填项, 必填項, 必须填写",
  },
  hr: {
    job: "=ovaj, =ova, =ovo, =ovu, =ovom, =ovoj, =nas, =nam, =nama, =naš, =naša, =naše, =našoj, =našem, =našu, ovdje, pozicij, radno mjesto, tvrtk, kompanij, ured, presel, prijav, pridruži, razgovor, čuli, saznali",
    person: "=spol, spola, rasa, etnič, invalid, vjer, bračn, =dob, trudn",
    needed: "obavezno, obvezno, obavezno polje, obvezno polje",
  },
  cs: {
    job: "=tato, =tuto, =této, =tento, =tomto, =toto, =nás, =nám, =námi, =náš, naše, našem, =zde, =tady, pozic, firm, společnost, kancelář, přestěhov, dojížd, ucház, připoj, pohovor, dozvěděl",
    person: "pohlav, =rasa, etnic, postižen, nábožen, rodinný stav, =věk, těhot",
    needed: "povinné, povinné pole, vyžadováno",
  },
  da: {
    job: "=denne, =dette, =disse, =vi, hos os, for os, til os, med os, ved os, om os, af os, =vores, her hos, stilling, virksomhed, firma, kontor, flytte, pendle, ansøg, søge, samtale, hørte om, hørt om",
    person: "=køn, =race, etnisk, handicap, religi, civilstand, =alder, gravid",
    needed: "påkrævet, obligatorisk, skal udfyldes",
  },
  nl: {
    job: "=deze, dit werk, =wij, =we, =ons, =onze, =hier, functie, vacature, bedrijf, organisatie, kantoor, verhui, woon-werk, sollicit, gesprek, gehoord",
    person:
      "geslacht, =gender, =ras, etnisch, beperking, handicap, godsdienst, religi, burgerlijke, leeftijd, zwanger",
    needed: "verplicht, vereist, verplicht veld",
  },
  et: {
    job: "=selle, =sellele, =meie, =meil, =meiega, =meid, =siin, ametikoh, töökoh, ettevõt, firma, kontor, kolima, kandideeri, liitu, vestlus, kuulsi",
    person:
      "=sugu, =soost, sooline, rass, etnili, puue, puude, religioon, usutunnis, perekonnaseis, vanus, =rase",
    needed: "kohustuslik, nõutud",
  },
  fi: {
    job: "=tämä, =tämän, =tähän, =tässä, =meille, =meillä, =meidän, =meitä, =täällä, =tänne, tehtävä, työpaikk, yritykse, yritys, toimisto, muutta, muuttam, hakea, haet, hait, hakemu, liitty, haastattelu, kuulit",
    person: "sukupuol, rotu, etni, vamma, uskon, siviilisää, =ikä, ikäsi, raskaa",
    needed: "pakollinen, pakollinen kenttä, vaaditaan",
  },
  fr: {
    job: "=cet, =cette, =ces, =nous, =notre, nos valeurs, =ici, poste, entreprise, société, bureau, votre équipe, l équipe, offre, déménag, relocalis, trajet, postul, candidat, rejoindre, entretien, entendu parler, connu, recommand, =embauche, =chez, habitez, vivez",
    person:
      "=sexe, =genre, =race, ethni, handicap, religi, convict, situation familiale, état civil, matrimonial, =âge, enceinte, condamn",
    needed: "obligatoire, requis, requise, champ obligatoire, champ requis",
  },
  de: {
    job: "=diese, =dieser, =diesem, =diesen, =dieses, =wir, =uns, =unser, =unsere, =unserer, =unserem, =unseren, =unseres, =hier, =stelle, firma, unternehmen, büro, standort, umzieh, umzug, umzuziehen, pendel, bewerb, bewirb, bewarb, beworben, vorstellungsgespräch, gehört, aufmerksam, mitarbeiter, empfohlen, wohnen, leben sie",
    person:
      "geschlecht, =rasse, ethni, behinder, schwerbehinder, religi, konfession, weltanschau, familienstand, =alter, wie alt, schwanger, vorstraf",
    needed: "pflichtfeld, erforderlich, pflichtangabe, benötigt",
  },
  el: {
    job: "=αυτή, =αυτό, =αυτόν, =αυτήν, =αυτής, =εμείς, =εμάς, =μας, =εδώ, θέση, θέσης, εταιρ, γραφεί, μετακομ, μετεγκ, αίτηση, υποψηφι, συνέντευξ, ακούσατε, μάθατε",
    person: "φύλο, φυλή, εθνοτ, εθνικ, αναπηρ, θρησκ, οικογενειακ, ηλικ, έγκυ",
    needed: "υποχρεωτικό, υποχρεωτικό πεδίο, απαιτείται",
  },
  he: {
    job: "הזה, הזאת, הזו, זה, זו, אנחנו, שלנו, אצלנו, איתנו, אלינו, לנו, כאן, פה, התפקיד, המשרה, משרה, החברה, חברתנו, המשרד, משרד, לעבור, מעבר, להצטרף, מועמדות, ריאיון, ראיון, שמעת, מתגורר, גר ב",
    person: "מגדר, מין, גזע, אתני, מוגבלות, נכות, דת, מצב משפחתי, גיל, הריון, בהיריון",
    needed: "חובה, שדה חובה, נדרש",
  },
  hi: {
    job: "इस, यह, ये, हम, हमें, हमारे, हमारी, हमारा, यहाँ, यहां, =पद, कंपनी, कम्पनी, कार्यालय, स्थानांतर, आवेदन, जुड़, साक्षात्कार, सुना, पता चला, रहते",
    person: "लिंग, जाति, नस्ल, विकलांग, दिव्यांग, धर्म, वैवाहिक, उम्र, आयु, गर्भवती",
    needed: "आवश्यक, अनिवार्य, ज़रूरी",
  },
  hu: {
    job: "=ez, =ezt, =ezen, =erre, =ebben, =ennek, =nálunk, =hozzánk, =velünk, =minket, =nekünk, =itt, pozíció, munkakör, állás, cég, vállalat, iroda, költöz, ingáz, jelentkez, csatlakoz, interjú, hallott, értesült",
    person:
      "nemi, =nemét, =neme, =faj, etnik, fogyaték, vallás, családi állapot, életkor, =kora, várandós, terhes",
    needed: "kötelező, kötelező mező",
  },
  id: {
    job: "=ini, =kami, =kita, di sini, posisi, lowongan, perusahaan, kantor, pindah, relokasi, melamar, lamaran, bergabung, wawancara, mendengar, mengetahui, tinggal di",
    person:
      "kelamin, gender, =ras, etnis, suku, disabilitas, cacat, agama, pernikahan, perkawinan, usia, umur, hamil",
    needed: "wajib, wajib diisi, diperlukan",
  },
  it: {
    job: "=questo, =questa, =questi, =queste, =noi, =nostro, =nostra, =nostri, =nostre, lavorare qui, posizione, ruolo, azienda, società, ufficio, sede, trasferi, pendol, candid, unirti, unirsi, colloquio, sentito parlare, conosciut, =vive, =abita",
    person:
      "=sesso, =genere, =razza, etni, disabil, invalid, religi, stato civile, =età, incinta, gravidanza, condann",
    needed: "obbligatorio, obbligatoria, richiesto, campo obbligatorio",
  },
  ja: {
    job: "当社, 弊社, 御社, 貴社, 私たち, この, 本職, 本求人, 求人, 応募, 志望, 入社, 勤務地, に勤務, で勤務, 転居, 転勤, 引っ越, 通勤, 面接, オフィス, 会社, 職場, 知りました, 知った, 住んで, お住まい",
    person: "性別, 人種, 民族, 障害, 障がい, 宗教, 信仰, 婚姻, 配偶者, 年齢, 妊娠, 健康状態",
    needed: "必須, 必須項目, 入力必須",
  },
  ko: {
    job: "당사, 저희, 우리, 귀사, 이 직무, 해당 직무, 본 직무, 포지션, 회사, 지원, 입사, 합류, 이주, 이사, 통근, 출퇴근, 면접, 사무실, 근무지, 근무할, 알게, 거주",
    person: "성별, 인종, 민족, 장애, 종교, 결혼, 혼인, 나이, 연령, 임신, 보훈, 병역",
    needed: "필수, 필수 항목, 필수 입력",
  },
  lv: {
    job: "=šis, =šī, =šo, =šajā, =šim, =šai, =mēs, =mūsu, =mums, =pie mums, =šeit, amat, vakanc, uzņēmum, biroj, pārcel, pieteik, pievieno, intervij, uzzināj",
    person: "dzimum, =rase, etnisk, invalid, reliģi, ģimenes stāvokl, vecum, grūtniec",
    needed: "obligāts, obligāti, obligāts lauks",
  },
  lt: {
    job: "=šis, =ši, =šį, =šią, =šioje, =šios, =mes, =mūsų, =mums, =pas mus, =čia, pozicij, pareig, darbo viet, įmon, bendrov, biur, persikel, kandidat, prisijung, pokalb, sužinoj",
    person: "lytis, lyties, =rasė, etnin, negali, neįgal, religi, šeimin, amži, nėšči",
    needed: "privaloma, privalomas laukas, būtina",
  },
  ms: {
    job: "=ini, =kami, =kita, di sini, jawatan, syarikat, pejabat, berpindah, memohon, permohonan, menyertai, temu duga, mendengar, mengetahui, tinggal di",
    person: "jantina, =kaum, bangsa, etnik, kurang upaya, agama, perkahwinan, umur, hamil",
    needed: "wajib, wajib diisi, diperlukan",
  },
  no: {
    job: "=denne, =dette, =disse, =vi, =oss, =vår, =vårt, =våre, her hos, stilling, selskap, bedrift, firma, kontor, flytte, pendle, søke, søkt, søknad, intervju, hørte om, hørt om",
    person: "kjønn, =rase, etnisk, funksjons, handikap, religi, sivilstand, =alder, gravid",
    needed: "påkrevd, obligatorisk, må fylles ut",
  },
  fa: {
    job: "این, با ما, به ما, برای ما, از ما, اینجا, شرکت, سازمان, موقعیت, سمت, دفتر, نقل مکان, مهاجرت, درخواست, پیوستن, بپیوند, مصاحبه, شنید, آشنا شد, زندگی, ساکن",
    person: "جنسیت, نژاد, قومیت, معلول, مذهب, دین, تأهل, وضعیت تاهل, سن, سن شما, باردار",
    needed: "الزامی, اجباری, ضروری",
  },
  pl: {
    job: "=ta, =tę, =tym, =tej, =nas, =nam, =nami, =nasz, nasza, nasze, naszej, naszym, naszą, =tutaj, stanowisk, firm, biur, przeprowadz, relokac, dojazd, dojeżdż, aplik, kandyd, dołącz, rozmow, usłysza, dowiedz, mieszka",
    person:
      "płeć, płci, rasa, rasy, etnicz, niepełnospr, religi, wyzna, stan cywilny, wiek, ciąż, karan",
    needed: "wymagane, obowiązkowe, pole wymagane, pole obowiązkowe",
  },
  pt: {
    job: "este trabalho, este emprego, =esta, =estes, =estas, =neste, =nesta, =deste, =desta, =essa, =esse, =nessa, =nesse, =nós, para nós, conosco, connosco, =nosso, =nossa, =nossos, =nossas, =aqui, vaga, cargo, empresa, escritório, mudar, mudança, candidat, juntar, entrevista, soube, conheceu, ouviu, =mora, =vive, reside",
    person:
      "=sexo, gênero, género, =raça, =cor, etni, deficiên, religi, estado civil, idade, grávida, gestante, condenad",
    needed: "obrigatório, obrigatória, campo obrigatório, requerido",
  },
  ro: {
    job: "=acest, =această, =acestui, =acestei, =noi, =nostru, =noastră, =noștri, =aici, =post, =postul, =postului, poziți, compani, firm, birou, reloc, muta, navet, =aplici, =aplicat, aplicați, candidat, alătur, interviu, aflat, auzit, locui",
    person:
      "=sex, sexul, =gen, genul, =rasa, =rasă, etni, dizabil, handicap, religi, stare civil, starea civil, vârst, însărcinat",
    needed: "obligatoriu, câmp obligatoriu, necesar",
  },
  ru: {
    job: "=эта, =этой, =эту, =этот, =этом, =это, =мы, =нас, =нам, =нами, =наш, наша, наше, наши, нашей, нашем, нашу, =здесь, должност, вакансия, вакансии, вакансию, компани, фирм, офис, переех, переезд, релокац, отклик, присоедин, собеседован, узнали, живете, живёте, прожива",
    person:
      "=пол, =пола, =раса, =расы, этническ, национальност, инвалид, религи, вероиспов, семейное, возраст, беремен, судим",
    needed: "обязательно, обязательное поле, обязательный, требуется",
  },
  sr: {
    job: "=ова, =ову, =овај, =овом, =ово, =ми, =нас, =нама, наш, =овде, позициј, радно место, компаниј, фирм, канцелариј, пресел, пријав, придруж, разговор, чули, сазнали, =ova, =ovu, =ovaj, =ovom, =ovo, =nas, =nama, =naš, =naša, =naše, =našoj, =našem, =našu, =ovde, pozicij, radno mesto, kompanij, firm, kancelarij, presel, prijav, pridruž, razgovor, čuli, saznali",
    person:
      "=пол, =пола, раса, етнич, инвалид, вероисп, =вера, =вере, брачн, старост, трудн, =pol, =pola, rasa, etnič, invalid, veroisp, bračn, starost, trudn",
    needed: "обавезно, обавезно поље, obavezno, obavezno polje",
  },
  sk: {
    job: "=táto, =túto, =tejto, =tento, =tomto, =toto, =nás, =nám, =nami, =náš, naša, naše, našej, našom, pozíci, firm, spoločnos, kancelári, presťahov, dochádz, uchádz, pripoj, pohovor, dozvedel",
    person: "pohlav, =rasa, etnic, postihnut, nábožen, rodinný stav, =vek, tehot",
    needed: "povinné, povinné pole, vyžaduje sa",
  },
  es: {
    job: "este trabajo, este empleo, este rol, =esta, =estos, =estas, =nosotros, =nosotras, para nosotros, =nuestro, =nuestra, =nuestros, =nuestras, =aquí, puesto, vacante, empresa, compañía, oficina, nuestro equipo, mudar, trasladar, reubic, postul, solicitud, candidat, unirse, unirte, entrevista, enteró, enteraste, conoció, oído hablar, =vive, =vives, reside",
    person:
      "=sexo, género, =raza, etni, étnic, discapaci, religi, estado civil, =edad, embaraz, condenad, antecedentes penales",
    needed: "obligatorio, obligatoria, requerido, requerida, campo obligatorio, campo requerido",
  },
  sv: {
    job: "=denna, =detta, =dessa, =den här, =det här, =vi, =oss, =vår, =vårt, =våra, =här, tjänst, rollen, företag, kontor, flytta, pendla, ansök, söka, sökt, intervju, hörde talas, hört talas, =bor",
    person: "=kön, =ras, etnisk, funktions, handikapp, religi, civilstånd, =ålder, gravid",
    needed: "obligatorisk, obligatoriskt, krävs, måste fyllas i",
  },
  th: {
    job: "นี้, เรา, ที่นี่, บริษัท, ตำแหน่ง, สำนักงาน, ออฟฟิศ, ย้าย, สมัคร, ร่วมงาน, สัมภาษณ์, ทราบข่าว, รู้จัก, ทำงานที่, ทำงานใน, อาศัย",
    person: "เพศ, เชื้อชาติ, พิการ, ศาสนา, สถานภาพ, อายุ, ตั้งครรภ์",
    needed: "จำเป็น, จำเป็นต้องกรอก, ต้องระบุ",
  },
  tr: {
    job: "=bu, =biz, =bize, =bizi, =bizde, bizim, =burada, şirket, pozisyon, kadro, ofis, taşın, başvur, katıl, mülakat, görüşme, duydu, yaşıyor, oturuyor, ikamet",
    person:
      "cinsiyet, =ırk, etnik, engelli, engeliniz, dininiz, dini, medeni, yaşınız, yaşın, hamile, sabıka, askerlik",
    needed: "zorunlu, gerekli, zorunlu alan",
  },
  uk: {
    job: "=ця, =цій, =цю, =цей, =цьому, =це, =ми, =нас, =нам, =нами, =наш, наша, наше, наші, нашій, нашу, =тут, посад, ваканс, компані, фірм, офіс, переїзд, переїха, релокац, відгук, приєдн, співбесід, дізнали, прожива, мешка",
    person:
      "=стать, =статі, =раса, етнічн, національніст, інвалід, реліг, сімейн, =вік, =віку, вагітн, судим",
    needed: "обов'язково, обовʼязково, обов’язкове поле, потрібно",
  },
  ur: {
    job: "اس, یہ, ہم, ہمیں, ہمارے, ہماری, ہمارا, یہاں, عہدے, عہدہ, کمپنی, ادارے, دفتر, منتقل, درخواست, شامل, انٹرویو, سنا, معلوم, رہتے",
    person: "جنس, نسل, معذور, مذہب, ازدواجی, عمر, حاملہ",
    needed: "لازمی, ضروری, درکار",
  },
  vi: {
    job: "=này, chúng tôi, công ty, vị trí, văn phòng, chuyển đến, chuyển tới, ứng tuyển, gia nhập, phỏng vấn, biết đến, nghe về, ở đây, sống ở, sống tại",
    person: "giới tính, chủng tộc, dân tộc, khuyết tật, tôn giáo, hôn nhân, tuổi, mang thai",
    needed: "bắt buộc, trường bắt buộc",
  },
};
