// What a list with no name may ask after a birth date by its first option, as "Select country of
// birth" does (first-option.ts; ARCHITECTURE §4.4): a country, a nationality, a gender, a marital
// status, a city or a region. A line for each language, each phrase whole and in the forms that
// stand after its words for "select". A list that asks for anything else keeps the birth date as its
// question, so a word left out here only leaves its list to the person. A word that is a part of a
// date in another language is left out, as the Turkish "il" is, a year in Azerbaijani. A change here
// is the owner's to read line by line (AGENTS.md, rule 28).
export const TOPICS = [
  "country, country of birth, birth country, country of residence, country of citizenship, nationality, nationality at birth, citizenship, gender, sex, marital status, civil status, city, city of birth, place of birth, birthplace, town, region, state, province",
  "الدوله, دوله, البلد, بلد, بلد الميلاد, دوله الميلاد, بلد الاقامه, دوله الاقامه, الجنسيه, جنسيه, الجنس, النوع, الحاله الاجتماعيه, المدينه, مدينه, مدينه الميلاد, مكان الميلاد, المنطقه, المحافظه, بلدك, دولتك, بلد ميلادك, دوله ميلادك, بلد اقامتك, دوله اقامتك, جنسيتك, جنسك, نوعك, حالتك الاجتماعيه, مدينتك, مدينه ميلادك, مكان ميلادك, منطقتك, محافظتك, بلدكم, دولتكم, جنسيتكم, جنسكم, مدينتكم, منطقتكم, محافظتكم",
  "cins, cinsi, region, cinsiniz, cinsinizi, regionunuz, regionunuzu, ölkə, ölkəni, ölkəniz, ölkənizi, doğulduğunuz ölkə, doğulduğunuz ölkəni, vətəndaşlıq, vətəndaşlığı, vətəndaşlığınız, vətəndaşlığınızı, ailə vəziyyəti, ailə vəziyyətini, ailə vəziyyətiniz, ailə vəziyyətinizi, şəhər, şəhəri, şəhəriniz, şəhərinizi, doğulduğunuz şəhər, doğulduğunuz şəhəri, doğulduğunuz yer, doğulduğunuz yeri",
  "দেশ, জন্মের দেশ, জন্মস্থান, জাতীয়তা, নাগরিকত্ব, লিঙ্গ, বৈবাহিক অবস্থা, শহর, জেলা, বিভাগ",
  "държава, държава на раждане, страна, националност, гражданство, пол, семейно положение, град, място на раждане, област, регион",
  "država, državu, država rođenja, državu rođenja, zemlja, zemlju, zemlja rođenja, zemlju rođenja, državljanstvo, nacionalnost, spol, pol, bračni status, bračno stanje, grad, mjesto rođenja, mesto rođenja, županija, županiju, regija, regiju",
  "země, zemi, zemi narození, stát, stát narození, státní příslušnost, občanství, národnost, pohlaví, rodinný stav, město, místo narození, kraj, region",
  "land, fødeland, nationalitet, statsborgerskab, køn, civilstand, ægteskabelig status, by, fødested, region",
  "land, geboorteland, nationaliteit, geslacht, burgerlijke staat, stad, woonplaats, geboorteplaats, provincie, regio",
  "riik, sünniriik, kodakondsus, rahvus, sugu, perekonnaseis, linn, sünnikoht, maakond, piirkond",
  "maa, syntymämaa, kansalaisuus, kansallisuus, sukupuoli, siviilisääty, kaupunki, syntymäpaikka, maakunta, alue, maasi, syntymämaasi, kansalaisuutesi, kansallisuutesi, sukupuolesi, siviilisäätysi, kaupunkisi, syntymäpaikkasi, maakuntasi, alueesi, maanne, syntymämaanne, kansalaisuutenne, kansallisuutenne, sukupuolenne, siviilisäätynne, kaupunkinne, syntymäpaikkanne, maakuntanne, alueenne",
  "pays, pays de naissance, pays de résidence, nationalité, citoyenneté, sexe, genre, civilité, situation familiale, état civil, ville, ville de naissance, lieu de naissance, région, province, département",
  "land, geburtsland, herkunftsland, wohnsitzland, nationalität, staatsangehörigkeit, staatsbürgerschaft, geschlecht, familienstand, stadt, ort, geburtsort, bundesland, region, kanton",
  "χώρα, χώρα γέννησης, χώρα διαμονής, εθνικότητα, ιθαγένεια, υπηκοότητα, φύλο, οικογενειακή κατάσταση, πόλη, τόπο γέννησης, τόπος γέννησης, νομό, νομός, περιφέρεια, περιοχή",
  "מדינה, ארץ, ארץ לידה, מדינת לידה, לאום, אזרחות, מין, מגדר, מצב משפחתי, עיר, מקום לידה, אזור, ארצך, ארץ לידתך, מדינתך, מדינת לידתך, לאומך, אזרחותך, מינך, מגדרך, מצבך המשפחתי, עירך, מקום לידתך, אזורך, ארצכם, מדינתכם, אזרחותכם, מינכם, עירכם",
  "देश, जन्म का देश, जन्म स्थान, राष्ट्रीयता, नागरिकता, लिंग, वैवाहिक स्थिति, शहर, राज्य, जिला, क्षेत्र",
  "ország, országot, születési ország, születési országot, állampolgárság, állampolgárságot, nemzetiség, nemzetiséget, nem, nemet, családi állapot, családi állapotot, város, várost, születési hely, születési helyet, megye, megyét, régió, régiót, országa, országát, országodat, születési országa, születési országát, születési országodat, állampolgársága, állampolgárságát, állampolgárságodat, nemzetisége, nemzetiségét, nemzetiségedet, neme, nemét, nemedet, családi állapota, családi állapotát, családi állapotodat, városa, városát, városodat, születési helye, születési helyét, születési helyedet, megyéje, megyéjét, megyédet, régiója, régióját, régiódat",
  "negara, negara kelahiran, kewarganegaraan, kebangsaan, jenis kelamin, status perkawinan, status pernikahan, kota, tempat lahir, provinsi, kabupaten, negaramu, negara kelahiranmu, kewarganegaraanmu, kebangsaanmu, jenis kelaminmu, status perkawinanmu, status pernikahanmu, kotamu, tempat lahirmu, provinsimu, kabupatenmu",
  "paese, paese di nascita, paese di residenza, stato di nascita, nazione, nazione di nascita, nazionalità, cittadinanza, sesso, genere, stato civile, città, città di nascita, luogo di nascita, comune, comune di nascita, regione, provincia, provincia di nascita",
  "valsts, valsti, dzimšanas valsts, dzimšanas valsti, tautība, tautību, pilsonība, pilsonību, dzimums, dzimumu, ģimenes stāvoklis, ģimenes stāvokli, pilsēta, pilsētu, dzimšanas vieta, dzimšanas vietu, reģions, reģionu, novads, novadu",
  "šalis, šalį, gimimo šalis, gimimo šalį, tautybė, tautybę, pilietybė, pilietybę, lytis, lytį, šeiminė padėtis, šeiminę padėtį, miestas, miestą, gimimo vieta, gimimo vietą, regionas, regioną",
  "negara, negara kelahiran, kewarganegaraan, warganegara, jantina, taraf perkahwinan, status perkahwinan, bandar, tempat lahir, negeri, jantinamu, bandarmu, negerimu",
  "land, fødeland, nasjonalitet, statsborgerskap, kjønn, sivilstand, sivilstatus, by, fødested, fylke, region",
  "کشور, کشور محل تولد, کشور تولد, ملیت, تابعیت, جنسیت, وضعیت تاهل, شهر محل تولد, محل تولد, استان, کشورتان, کشورت, کشور محل تولدتان, کشور تولدتان, ملیتتان, ملیتت, تابعیتتان, تابعیتت, جنسیتتان, جنسیتت, وضعیت تاهلتان, محل تولدتان, محل تولدت, استانتان, استانت",
  "kraj, kraj urodzenia, kraj zamieszkania, narodowość, obywatelstwo, płeć, stan cywilny, miasto, miejsce urodzenia, województwo, region",
  "país, país de nascimento, país de residência, nacionalidade, cidadania, sexo, gênero, género, estado civil, cidade, cidade de nascimento, local de nascimento, naturalidade, estado, província, distrito, região",
  "țara, țară, țara nașterii, țara de naștere, naționalitatea, naționalitate, cetățenia, cetățenie, sexul, sex, genul, starea civilă, stare civilă, orașul, oraș, locul nașterii, județul, județ, regiunea, regiune",
  "страна, страну, страна рождения, страну рождения, национальность, гражданство, пол, семейное положение, город, город рождения, место рождения, регион, область",
  "држава, државу, држава рођења, државу рођења, земља, земљу, држављанство, националност, пол, брачни статус, брачно стање, град, место рођења, регион",
  "krajina, krajinu, krajina narodenia, krajinu narodenia, štát, štát narodenia, štátna príslušnosť, štátnu príslušnosť, štátne občianstvo, občianstvo, národnosť, pohlavie, rodinný stav, mesto, miesto narodenia, kraj, región",
  "país, país de nacimiento, país de residencia, nacionalidad, ciudadanía, sexo, género, estado civil, ciudad, ciudad de nacimiento, lugar de nacimiento, provincia, región, departamento, municipio",
  "land, födelseland, nationalitet, medborgarskap, kön, civilstånd, stad, ort, födelseort, län, region",
  "ülke, ülkeyi, ülkenizi, doğum yeri, doğum yerinizi, uyruk, uyruğu, uyruğunuzu, vatandaşlık, cinsiyet, cinsiyetinizi, medeni durum, medeni durumunuzu, medeni hal, şehir, şehri, ilçe, bölge, ülkeniz, ülkeni, doğum yeriniz, doğum yerini, uyruğunuz, uyruğunu, vatandaşlığınız, vatandaşlığınızı, vatandaşlığını, cinsiyetiniz, cinsiyetini, medeni durumunuz, medeni durumunu, medeni haliniz, medeni halinizi, şehriniz, şehrinizi, şehrini, ilçeniz, ilçenizi, bölgeniz, bölgenizi",
  "країна, країну, країна народження, країну народження, національність, громадянство, стать, сімейний стан, місто, місце народження, область, регіон",
  "ملک, پیدائش کا ملک, قومیت, شہریت, جنس, ازدواجی حیثیت, جائے پیدائش, صوبہ, ضلع",
  "quốc gia, nước, quốc gia sinh, quốc tịch, giới tính, tình trạng hôn nhân, thành phố, nơi sinh, tỉnh, tỉnh thành",
];
// The same in the languages that put no spaces between words.
export const RUN_TOPICS = [
  "国家, 國家, 出生国家, 出生國家, 出生国, 国籍, 國籍, 性别, 性別, 婚姻状况, 婚姻狀況, 城市, 出生地, 省份, 地区, 地區",
  "国, 出生国, 国籍, 性別, 婚姻状況, 配偶者の有無, 市区町村, 出生地, 出身地, 都道府県, 地域",
  "국가, 출생국가, 출생 국가, 국적, 성별, 결혼여부, 결혼 여부, 혼인상태, 도시, 출생지, 지역, 시도",
  "ประเทศ, ประเทศที่เกิด, สัญชาติ, เพศ, สถานภาพ, สถานภาพสมรส, เมือง, จังหวัด, สถานที่เกิด",
];
// What a language without spaces puts after such a word to ask for it, or before it for "your".
export const RUN_AROUND = ["您的, 你的", "を, ご, お, あなたの", "을, 를, 의", "ของคุณ"];
