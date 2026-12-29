// Polish, Czech, Slovak, Bulgarian, Russian, Ukrainian, Croatian and Serbian in both scripts.
import type { ArrivedWords } from "./words.ts";

type Slavic = "pl" | "cs" | "sk" | "bg" | "ru" | "uk" | "hr" | "sr";

export const SLAVIC: Readonly<Record<Slavic, ArrivedWords>> = {
  pl: {
    says: "(?:twoja |pani |pana )?aplikacja została (?:pomyślnie )?(?:wysłana|przesłana|przyjęta|złożona|otrzymana)(?: pomyślnie)?|(?:twoje )?zgłoszenie zostało (?:pomyślnie )?(?:wysłane|przesłane|przyjęte)|otrzymaliśmy (?:twoją aplikację|twoje zgłoszenie|pani aplikację|pana aplikację)|aplikacja (?:pomyślnie )?wysłana",
    leads: "dziękujemy|dziękuję|gratulacje|gotowe|sukces|udało się",
    greets: "cześć|dzień dobry|witaj",
    at: "do|w",
    sends:
      "(?:wyślij|prześlij|złóż) (?:moją |swoją )?(?:aplikację|zgłoszenie|cv|formularz)|wyślij|prześlij",
    applies: "aplikuj|aplikuj teraz|aplikuję",
    moves:
      "dalej|następny|następna|następny krok|następna strona|kontynuuj|przejdź dalej|zapisz i kontynuuj",
    goes: "(?:zapisz i )?(?:kontynuuj|przejdź|dalej)",
    to: "dalej|do|z|na|swojego|swoich|mojego|moich|twojego|twoich|naszej|innych|wszystkich",
    ends: "stron(?:y|ę) (?:głównej|główną|startowej|kariery|firmy)|serwisu|witryny|ofert(?: pracy)?|pracy|ogłoszeń|stanowisk|(?:wyszukiwania|wyszukiwanie|wyszukiwarki|przeglądania|przeglądanie)(?: (?:ofert|ogłoszeń))?(?: pracy)?|listy (?:ofert|ogłoszeń|stanowisk|aplikacji|zgłoszeń)(?: pracy)?|konta|(?:moich|swoich|twoich|wszystkich) (?:aplikacji|zgłoszeń)",
    not: "nie|nigdy|bez|nikt|nic|żad\\p{L}*",
    got: "wysłan\\p{L}*|przesłan\\p{L}*|przyjęt\\p{L}*|złożon\\p{L}*|otrzyma\\p{L}*|dotarł\\p{L}*|wysłać|przesłać|złożyć|odebrać|przyjąć|ukończon\\p{L}*|dokończon\\p{L}*|kompletn\\p{L}*|gotow\\p{L}*",
    denies:
      "błąd|błęd\\p{L}*|nie powiodł\\p{L}*|niepowodzenie|nieprawidłow\\p{L}*|spróbuj ponownie|ponownie|niekompletn\\p{L}*|dokończ|uzupełnij|wersja robocza|szkic|wygasł\\p{L}*|zamknięt\\p{L}*|zakończon\\p{L}*|nieaktualn\\p{L}*|potwierdź|zweryfikuj|wpisz kod|już (?:aplikowałeś|aplikowałaś|zaaplikowano)|prawie gotowe|krok \\p{N}+ (?:z )?\\p{N}+|pol\\p{L}* wymagan\\p{L}*|nie udało się|nie można|nie mogliśmy|dokończy\\p{L}*|ukończ|ukończy\\p{L}*|uzupełni\\p{L}*|zakończ|zakończy\\p{L}*|potwierdzić|zweryfikować|sprawdź|niestety",
    trouble:
      "(?:wystąpił|pojawił się|napotkaliśmy|mamy|jest) (?:\\p{L}+ )?problem|problemy techniczne",
    stillSends:
      "^(?:trwa wysyłanie|w trakcie wysyłania|wysyłanie)$|(?:aplikacja|zgłoszenie) jest (?:właśnie )?wysyłan[ae]|trwa wysyłanie (?:twojej |twojego )?(?:aplikacji|zgłoszenia)",
    mayCome: "jeśli|jeżeli|gdyby|w razie|w przypadku|żaden|żadn\\p{L}*|bez",
    alone:
      "(?:rozmowa kwalifikacyjna|rozmowa|pierwsza rozmowa|oferta|zatrudnienie)|(?:moje|twoje|wszystkie) (?:aplikacje|zgłoszenia)(?: \\p{N}+)?|aplikacje|(?:wycofaj)(?: aplikację)?",
  },
  cs: {
    says: "(?:vaše |tvoje )?(?:přihláška|žádost|odpověď) byla (?:úspěšně )?(?:odeslána|přijata|doručena|zaregistrována)|(?:vaši |tvoji )(?:přihlášku|žádost|odpověď) jsme (?:v pořádku |úspěšně )?(?:přijali|obdrželi)|(?:přijali|obdrželi) jsme (?:vaši|tvoji) (?:přihlášku|žádost|odpověď)|přihláška (?:úspěšně )?odeslána",
    leads: "děkujeme|děkuji|gratulujeme|hotovo|výborně",
    greets: "dobrý den|ahoj",
    sends:
      "odeslat (?:přihlášku|žádost|životopis|odpověď|formulář)|odeslat|poslat (?:přihlášku|životopis)",
    applies: "odpovědět na inzerát|odpovědět|mám zájem|přihlásit se na pozici",
    moves: "další|další krok|další strana|pokračovat|dále|uložit a pokračovat",
    goes: "(?:uložit a )?(?:pokračovat|pokračujte|přejít|přejděte)|dále",
    to: "na|do|k|ke|v|ve|s|se|zpět|všechny|všem|další|dalším|můj|mého|mým|moje|svůj|svého|svým|vaše|vašim",
    ends: "(?:hlavní|domovsk\\p{L}*|úvodní|kariérní) strán\\p{L}*|web|webu|nabíd(?:ky|kám|ce)(?: práce)?|pozic(?:e|ím|ích)|pracovní(?:m|ch)? (?:nabídk\\p{L}*|míst\\p{L}*|pozic\\p{L}*)|voln\\p{L}* míst\\p{L}*|(?:hledání|vyhledávání|procházení)(?: (?:práce|nabídek|pozic))?|seznam(?:u)? (?:nabídek|pozic|přihlášek|žádostí)(?: práce)?|účet|účtu|přihláškám|(?:mých|svých|vašich) přihlášek",
    not: "ne\\p{L}*|nikdy|bez|nikdo|nic|žádn\\p{L}*",
    got: "\\p{L}*(?:odeslán\\p{L}*|přijat\\p{L}*|přijali|doručen\\p{L}*|obdržel\\p{L}*|dorazil\\p{L}*)|odeslat|přijmout|doručit|dokončen\\p{L}*|hotov\\p{L}*|kompletní",
    denies:
      "chyb\\p{L}*|selhal\\p{L}*|nepodařilo|neúspěšn\\p{L}*|nepodařil\\p{L}*|neplatn\\p{L}*|zkuste to znovu|znovu|neúpln\\p{L}*|dokončit|dokončete|doplňte|koncept|rozpracovan\\p{L}*|vypršel\\p{L}*|uzavřen\\p{L}*|již není|potvrďte|ověřte|zadejte kód|již jste odpověděl\\p{L}*|téměř hotovo|krok \\p{N}+ (?:z(?:e)? )?\\p{N}+|povinn\\p{L}* (?:pole|údaj\\p{L}*)|dokončení|dokonči|dokončíte|dokončili|nedokončen\\p{L}*|nemohli jsme|doplnit|vyplňte|potvrdit|potvrď|ověřit|ověř|ověření|zkontrolujte|bohužel",
    trouble:
      "došlo k (?:\\p{L}+ )?problému|(?:vyskytl se|vyskytl|nastal|máme) (?:\\p{L}+ )?problém|technické problémy",
    stillSends:
      "^(?:probíhá odesílání|odesílání|odesílá se)$|(?:přihláška|žádost|odpověď) se (?:právě )?odesílá|probíhá odesílání (?:vaší |tvojí )?(?:přihlášky|žádosti|odpovědi)",
    mayCome: "pokud|pokiaľ|ak|jestliže|kdyby|v případě|v prípade|žádn\\p{L}*|žiadn\\p{L}*|bez",
    alone:
      "(?:pohovor|první pohovor|osobní pohovor|nabídka|nástup)|(?:moje|vaše|všechny) (?:přihlášky|žádosti|odpovědi)(?: \\p{N}+)?|přihlášky|stáhnout přihlášku",
  },
  sk: {
    says: "(?:vaša |tvoja )?(?:žiadosť|prihláška|odpoveď) bola (?:úspešne )?(?:odoslaná|prijatá|doručená|zaregistrovaná)|(?:vašu|tvoju) (?:žiadosť|prihlášku) sme (?:úspešne )?(?:prijali|dostali)|(?:prijali|dostali) sme (?:vašu|tvoju) (?:žiadosť|prihlášku)|žiadosť (?:úspešne )?odoslaná",
    leads: "ďakujeme|ďakujem|gratulujeme|hotovo|výborne",
    greets: "dobrý deň|ahoj",
    sends: "odoslať (?:žiadosť|prihlášku|životopis|formulár)|odoslať|poslať (?:žiadosť|životopis)",
    applies: "reagovať na ponuku|mám záujem|prihlásiť sa na pozíciu",
    moves: "ďalej|ďalší|ďalší krok|ďalšia strana|pokračovať|uložiť a pokračovať",
    goes: "(?:uložiť a )?(?:pokračovať|pokračujte|prejsť|prejdite)|ďalej",
    to: "na|do|k|ku|v|vo|s|so|späť|všetky|všetkým|ďalšie|ďalším|môj|môjho|môjmu|moje|mojim|svoj|svojho|svojim|vaše|vašim",
    ends: "(?:hlavn\\p{L}*|domovsk\\p{L}*|úvodn\\p{L}*|kariérn\\p{L}*) stránk\\p{L}*|web|webu|ponuk(?:y|ám)(?: práce)?|pozície|pozíciám|pracovn\\p{L}* (?:ponuk\\p{L}*|miest\\p{L}*|pozíci\\p{L}*)|voľn\\p{L}* miest\\p{L}*|(?:hľadan|vyhľadávan|prehliadan|prezeran)(?:ie|í|ia|iu)(?: (?:práce|ponúk|pozícií))?|zoznam(?:u)? (?:ponúk|pozícií|prihlášok|žiadostí)(?: práce)?|účet|účtu|prihláškam|(?:mojich|svojich|vašich) prihlášok",
    not: "ne\\p{L}*|nie|nikdy|bez|nikto|nič|žiadn\\p{L}*",
    got: "\\p{L}*(?:odoslan\\p{L}*|prijat\\p{L}*|prijali|doručen\\p{L}*|dostali|obdržali)|odoslať|prijať|doručiť|dokončen\\p{L}*|hotov\\p{L}*|kompletn\\p{L}*",
    denies:
      "chyb\\p{L}*|zlyhal\\p{L}*|nepodarilo|neúspešn\\p{L}*|neplatn\\p{L}*|skúste (?:to )?znova|znova|neúpln\\p{L}*|dokončiť|dokončite|doplňte|koncept|rozpracovan\\p{L}*|vypršal\\p{L}*|uzavret\\p{L}*|už nie je|potvrďte|overte|zadajte kód|už ste reagoval\\p{L}*|takmer hotovo|krok \\p{N}+ (?:z(?:o)? )?\\p{N}+|povinn\\p{L}* (?:pole|údaj\\p{L}*)|dokončenie|dokonči|dokončíte|dokončili|nedokončen\\p{L}*|nemohli|doplniť|vyplňte|potvrdiť|potvrď|overiť|overenie|skontrolujte|žiaľ|bohužiaľ",
    trouble:
      "došlo k (?:\\p{L}+ )?problému|(?:vyskytol sa|vyskytol|nastal|máme) (?:\\p{L}+ )?problém|technické problémy",
    stillSends:
      "^(?:prebieha odosielanie|odosielanie|odosiela sa)$|(?:žiadosť|prihláška) sa (?:práve )?odosiela|prebieha odosielanie (?:vašej |tvojej )?(?:žiadosti|prihlášky)",
    mayCome: "ak|pokud|pokiaľ|jestliže|keby|v prípade|v případě|žiadn\\p{L}*|žádn\\p{L}*|bez",
    alone:
      "(?:pohovor|prvý pohovor|osobný pohovor|ponuka|nástup)|(?:moje|vaše|všetky) (?:žiadosti|prihlášky)(?: \\p{N}+)?|žiadosti|prihlášky|stiahnuť žiadosť",
  },
  bg: {
    says: "(?:вашата |твоята )?кандидатура(?:та ви|та ти)? (?:е|беше) (?:успешно )?(?:изпратена|получена|приета)(?: успешно)?|получихме (?:вашата кандидатура|твоята кандидатура|кандидатурата ви|кандидатурата ти)|(?:вие )?кандидатствахте успешно",
    leads: "благодарим|благодарим ви|честито|поздравления|готово",
    greets: "здравейте|здравей|уважаеми|уважаема",
    at: "в|във",
    sends:
      "(?:изпрати|изпратете|изпращане на) (?:кандидатурата|кандидатура|cv|формуляра)|изпрати|изпратете|изпращане",
    applies: "кандидатствай|кандидатствайте|кандидатствам|кандидатстване",
    moves: "напред|следващ|следваща|следваща стъпка|продължи|продължете|запази и продължи",
    goes: "(?:запази и )?(?:продължи|продължете|преминете|премини|отиди|отидете)|напред|към",
    to: "към|с|до|в|на|моя|моите|вашия|вашите|всички|други|нашия|обратно|разглеждане|търсене",
    ends: "начална(?:та)? страница|начало|началото|сайт|сайта|уебсайт|уебсайта|обяви(?:те)?(?: за работа)?|свободни(?:те)? (?:позиции|места)|работни(?:те)? места|позиции(?:те)?|търсене(?:то)?(?: на (?:работа|обяви))?|списък(?:а)? (?:с|на|със) (?:обяви(?:те)?|позиции(?:те)?|кандидатури(?:те)?)|разглеждане(?:то)?|акаунт|акаунта|профила си|кандидатури(?:те)?",
    not: "не|никога|без|никой|нищо|никак\\p{L}*",
    got: "изпратен\\p{L}*|получен\\p{L}*|получихме|приет\\p{L}*|пристигна\\p{L}*|изпратим|изпрати|изпратите|изпращане\\p{L}*|получим|завършен\\p{L}*|готов\\p{L}*|пълна",
    denies:
      "греш\\p{L}*|неуспеш\\p{L}*|невалид\\p{L}*|опитайте отново|опитай отново|отново|непълн\\p{L}*|довърш\\p{L}*|завършете|попълнете|чернова|изтек\\p{L}*|затворен\\p{L}*|вече (?:сте кандидатствали|не е)|потвърдете|потвърди|въведете кода|почти готово|стъпка \\p{N}+ (?:от )?\\p{N}+|задължител\\p{L}* пол\\p{L}*|завършите|завърши|завършиш|завършване\\p{L}*|незавършен\\p{L}*|не успяхме|не можахме|не беше възможно|попълните|потвърдите|потвърдиш|потвърждаване|проверете|провери|за съжаление",
    trouble: "(?:възникна|появи се|има|имаме) (?:\\p{L}+ )?проблем|технически проблеми",
    stillSends:
      "^(?:в процес на изпращане|изпращане|изпраща се)$|кандидатурата(?: ви| ти)? (?:се изпраща|е в процес на изпращане)",
    mayCome: "ако|в случай|няма технически|без",
    alone:
      "(?:интервю|първо интервю|оферта|предложение|назначаване)|(?:моите|вашите|всички) кандидатури(?: \\p{N}+)?|кандидатури|оттегли(?: кандидатурата)?",
  },
  ru: {
    says: "(?:ваш |твой )отклик (?:успешно )?(?:отправлен|получен|принят|доставлен)|(?:ваша |твоя )заявка (?:успешно )?(?:отправлена|получена|принята)|(?:мы )?(?:получили|приняли) (?:ваш отклик|вашу заявку)|(?:отклик|заявка) успешно (?:отправлен|отправлена)|(?:отклик|заявка) (?:отправлен|отправлена)|вы успешно откликнулись(?: на вакансию)?",
    leads: "спасибо|большое спасибо|благодарим вас|поздравляем|готово|отлично|успешно",
    greets: "здравствуйте|добрый день|привет|уважаемый|уважаемая",
    at: "в",
    sends:
      "отправить (?:отклик|заявку|резюме|анкету|форму)|отправить|подать заявку|подать|послать резюме",
    applies: "откликнуться|откликнуться на вакансию|откликнуться сейчас",
    moves:
      "далее|дальше|следующий|следующий шаг|следующая страница|продолжить|вперед|сохранить и продолжить",
    goes: "(?:сохранить и )?(?:продолжить|продолжите|перейти|перейдите)|далее|дальше|вперед",
    to: "к|ко|на|в|с|со|мой|мои|моим|моему|свой|свои|своим|своему|вашим|нашему|всем|другим|просмотр|поиск",
    ends: "главн\\p{L}*(?: страниц\\p{L}*)?|сайт|сайту|карьерн\\p{L}* (?:сайт\\p{L}*|страниц\\p{L}*|портал\\p{L}*)|(?:список |списку )?ваканси(?:ям|и|й)|(?:поиск|поиску|просмотр|просмотру)(?: (?:ваканси\\p{L}*|работы))?|(?:личн\\p{L}* )?кабинет\\p{L}*|аккаунт|аккаунту|учетн\\p{L}* запис\\p{L}*|(?:список |списку )?(?:откликам|откликов|заявкам|заявок|отклики)",
    not: "не|ни|нет|никогда|без|никто|ничего",
    got: "отправлен\\p{L}*|получен\\p{L}*|получили|принят\\p{L}*|приняли|доставлен\\p{L}*|дош\\p{L}*|отправить|получить|принять|доставить|завершен\\p{L}*|закончен\\p{L}*|готов\\p{L}*|полн\\p{L}*",
    denies:
      "ошиб\\p{L}*|не удалось|неудач\\p{L}*|неверн\\p{L}*|недействител\\p{L}*|попробуйте|повторите|еще раз|незаверш\\p{L}*|незаполнен\\p{L}*|заверш(?:ите|ить)|заполните|чернов\\p{L}*|истек\\p{L}*|закрыт\\p{L}*|в архиве|больше не|подтвердите|введите код|уже откликались|вы уже|почти готово|шаг \\p{N}+ (?:из )?\\p{N}+|обязательн\\p{L}* пол\\p{L}*|не смогли|не получилось|невозможно|завершени\\p{L}*|заверши|завершить|закончить|закончите|закончи|заполнить|дополните|подтвердить|подтверди|проверьте|к сожалению",
    trouble:
      "(?:возникла|возникли|произошла|есть|обнаружена) (?:\\p{L}+ )?проблем[аы]|технические (?:проблемы|неполадки)",
    stillSends:
      "^(?:идет отправка|отправка|отправляется|отправка продолжается)$|(?:отклик|заявка|анкета|резюме) (?:еще |сейчас )?отправляется(?= сейчас|$)|идет отправка (?:вашей |вашего )?(?:заявки|отклика|анкеты|резюме)",
    mayCome: "если|в случае|любы\\p{L}*|без",
    alone:
      "(?:собеседование|первое собеседование|интервью|оффер|предложение о работе|прием на работу)|(?:мои|ваши|все) (?:отклики|заявки)(?: \\p{N}+)?|отклики|заявки|отозвать(?: (?:отклик|заявку))?",
  },
  uk: {
    says: "(?:ваш |твій )відгук (?:успішно )?(?:надіслано|відправлено|отримано|прийнято)|(?:вашу |ваша |твою )заявк[ау] (?:успішно )?(?:надіслано|відправлено|отримано|прийнято)|(?:ми )?отримали (?:ваш відгук|вашу заявку)|(?:відгук|заявку) (?:успішно )?(?:надіслано|відправлено)|ви успішно відгукнулися(?: на вакансію)?",
    leads: "дякуємо|щиро дякуємо|вітаємо|готово|чудово|успішно",
    greets: "вітаємо|добрий день|привіт|шановний|шановна",
    at: "в|у|до",
    sends:
      "(?:надіслати|відправити) (?:відгук|заявку|резюме|анкету|форму)|надіслати|відправити|подати заявку|подати",
    applies: "відгукнутися|відгукнутися на вакансію",
    moves:
      "далі|наступний|наступний крок|наступна сторінка|продовжити|вперед|зберегти і продовжити",
    goes: "(?:зберегти (?:і|й|та) )?(?:продовжити|продовжте|перейти|перейдіть)|далі|вперед",
    to: "до|на|в|у|з|із|мій|мої|моїх|мого|свій|свої|своїх|свого|ваших|нашого|всіх|інших|перегляд|пошук",
    ends: "головн\\p{L}*(?: сторін\\p{L}*)?|сайт|сайту|кар єрн\\p{L}* (?:сайт\\p{L}*|сторін\\p{L}*)|(?:список |списку )?вакансі(?:й|ям|ї)|(?:пошук|пошуку|перегляд|перегляду)(?: (?:вакансі\\p{L}*|роботи))?|(?:особист\\p{L}* )?кабінет\\p{L}*|акаунт|акаунту|облікового запису|(?:список |списку )?(?:відгуків|заявок)",
    not: "не|ні|ніколи|без|ніхто|нічого",
    got: "надіслан\\p{L}*|відправлен\\p{L}*|отриман\\p{L}*|отримали|прийнят\\p{L}*|надійш\\p{L}*|надіслати|відправити|отримати|прийняти|завершен\\p{L}*|закінчен\\p{L}*|готов\\p{L}*|повн\\p{L}*",
    denies:
      "помил\\p{L}*|не вдалося|невдал\\p{L}*|невірн\\p{L}*|недійсн\\p{L}*|спробуйте|повторіть|ще раз|незаверш\\p{L}*|незаповнен\\p{L}*|завершіть|завершити|заповніть|чернетк\\p{L}*|термін дії|закрит\\p{L}*|більше не|підтвердіть|введіть код|вже відгукнулися|ви вже|майже готово|крок \\p{N}+ (?:із |з )?\\p{N}+|обов язков\\p{L}* пол\\p{L}*|не змогли|неможливо|завершення|заверши|закінчити|закінчіть|заповнити|підтвердити|підтверди|підтвердьте|перевірте|на жаль",
    trouble:
      "(?:виникла|виникли|сталася|є) (?:\\p{L}+ )?проблем[аи]|технічні (?:проблеми|неполадки)",
    stillSends:
      "^(?:триває надсилання|надсилання|надсилається)$|(?:відгук|заявка) (?:ще |зараз )?надсилається(?= зараз|$)|триває надсилання (?:вашої |вашого )?(?:заявки|відгуку)",
    mayCome: "якщо|якби|у разі|в разі|без",
    alone:
      "(?:співбесіда|перша співбесіда|інтерв ю|офер|пропозиція роботи)|(?:мої|ваші|всі) (?:відгуки|заявки)(?: \\p{N}+)?|відгуки|заявки|відкликати(?: (?:відгук|заявку))?",
  },
  hr: {
    says: "(?:vaša |tvoja )prijava (?:je|bila je) (?:uspješno )?(?:poslana|zaprimljena|primljena|predana)(?: uspješno)?|prijava (?:je )?uspješno (?:poslana|predana)|(?:zaprimili|primili) smo (?:vašu|tvoju) prijavu|uspješno ste se prijavili na (?:posao|natječaj|oglas)",
    leads: "hvala|hvala vam|čestitamo|gotovo|uspješno",
    greets: "pozdrav|poštovani|poštovana|bok|dobar dan",
    sends: "(?:pošalji|pošaljite|predaj) (?:prijavu|životopis|molbu|obrazac)|pošalji|pošaljite",
    applies: "prijavi se|prijavi se na (?:posao|oglas)|prijavite se",
    moves: "dalje|sljedeće|sljedeći korak|sljedeća stranica|nastavi|nastavite|spremi i nastavi",
    goes: "(?:spremi i )?(?:nastavi|nastavite)|(?:idi|idite|prijeđi|prijeđite)(?= (?:na|u|do) )|dalje",
    to: "na|s|sa|u|do|prema|dalje|moj|mog|svoj|svim|sve|druge|naše|pregledavanje|traženje",
    ends: "(?:početn|naslovn)\\p{L}* stranic\\p{L}*|web ?stranic\\p{L}*|stranic\\p{L}* karijer\\p{L}*|karijere|oglas(?:e|ima|i)(?: za posao)?|poslov(?:e|ima|i)|radn\\p{L}* mjest\\p{L}*|pretragu|pregledavanje|traženje|(?:popis|pretragu|pregled|pregledavanje|traženje) (?:poslova|oglasa|posla|radnih mjesta|prijava)|(?:korisnički )?račun|(?:moje|svoje|vaše|sve) prijave|prijavama",
    not: "ne|nije|nisu|nismo|niste|nisi|nikad\\p{L}*|bez|nitko|ništa|nema",
    got: "poslan\\p{L}*|zaprimljen\\p{L}*|primljen\\p{L}*|predan\\p{L}*|zaprimili|primili|stigl\\p{L}*|poslati|primiti|zaprimiti|predati|dovršen\\p{L}*|završen\\p{L}*|gotova|potpun\\p{L}*",
    denies:
      "grešk\\p{L}*|pogrešk\\p{L}*|nije uspjel\\p{L}*|neuspješn\\p{L}*|nevažeć\\p{L}*|neispravn\\p{L}*|pokušajte ponovno|ponovno|nepotpun\\p{L}*|dovršite|dovrši|ispunite|skic[aeiu]|nacrt|istekl\\p{L}*|zatvoren\\p{L}*|više nije|potvrdite|unesite kod|već ste|gotovo završeno|korak \\p{N}+ (?:od )?\\p{N}+|obavezn\\p{L}* polj\\p{L}*|nismo uspjeli|nismo mogli|nije moguće|nije bilo moguće|završi|završite|završili|završiti|dovršiti|dovršili|nedovršen\\p{L}*|ispuniti|potvrditi|potvrdi|verificirajte|provjerite|provjeri|nažalost",
    trouble:
      "(?:došlo je|je došlo) do (?:\\p{L}+ )?problema|(?:pojavio se|nastao je|imamo|postoji) (?:\\p{L}+ )?problem|tehnički problemi",
    stillSends: "^(?:slanje je u tijeku|slanje u tijeku|slanje)$|prijava se (?:upravo )?šalje",
    mayCome: "ako|ukoliko|u slučaju|bez",
    alone:
      "(?:razgovor|razgovor za posao|intervju|ponuda|zapošljavanje)|(?:moje|vaše|sve) prijave(?: \\p{N}+)?|prijave|povuci(?: prijavu)?",
  },
  // Serbian is read in Latin letters: `folded` writes its Cyrillic ones so when a page has them.
  sr: {
    cyrillic: true,
    says: "(?:vaša |tvoja )prijava je (?:uspešno )?(?:poslata|primljena|zaprimljena|podneta)(?: uspešno)?|prijava (?:je )?uspešno (?:poslata|podneta)|(?:primili|dobili) smo (?:vašu|tvoju) prijavu|uspešno ste (?:se prijavili (?:na (?:posao|konkurs|oglas)|za posao)|konkurisali)",
    leads: "hvala|hvala vam|čestitamo|gotovo|uspešno",
    greets: "pozdrav|poštovani|poštovana|zdravo|dobar dan",
    sends: "(?:pošalji|pošaljite|podnesi) (?:prijavu|biografiju|cv|obrazac)|pošalji|pošaljite",
    applies: "prijavi se|prijavite se|konkuriši|konkurišite",
    moves: "dalje|sledeće|sledeći korak|sledeća strana|nastavi|nastavite|sačuvaj i nastavi",
    goes: "(?:sačuvaj i )?(?:nastavi|nastavite)|(?:idi|idite|pređi|pređite)(?= (?:na|u|do) )|dalje",
    to: "na|s|sa|u|do|prema|dalje|moj|mog|svoj|svim|sve|druge|naše|pregledanje|traženje",
    ends: "(?:početn|naslovn)\\p{L}* stran\\p{L}*|sajt|sajta|stran\\p{L}* (?:za )?karijer\\p{L}*|karijere|oglas(?:e|ima|i)(?: za posao)?|poslov(?:e|ima|i)|konkurs(?:e|ima|i)|radn\\p{L}* mest\\p{L}*|pretragu|pregledanje|traženje|(?:spisak|listu|pretragu|pregled|pregledanje|traženje) (?:poslova|oglasa|posla|radnih mesta|prijava)|(?:korisnički )?nalog|(?:moje|svoje|vaše|sve) prijave|prijavama",
    not: "ne|nije|nisu|nismo|niste|nisi|nikad\\p{L}*|bez|niko|ništa|nema",
    got: "poslat\\p{L}*|primljen\\p{L}*|zaprimljen\\p{L}*|podnet\\p{L}*|primili|dobili|stigl\\p{L}*|poslati|pošaljemo|primiti|primimo|podneti|dovršen\\p{L}*|završen\\p{L}*|gotova|potpun\\p{L}*",
    denies:
      "grešk\\p{L}*|nije uspel\\p{L}*|neuspešn\\p{L}*|nevažeć\\p{L}*|neispravn\\p{L}*|pokušajte ponovo|ponovo|nepotpun\\p{L}*|dovršite|završite|popunite|nacrt|istekl\\p{L}*|zatvoren\\p{L}*|više nije|potvrdite|unesite kod|već ste|skoro gotovo|korak \\p{N}+ (?:od )?\\p{N}+|obavezn\\p{L}* polj\\p{L}*|nismo uspeli|nismo mogli|nije moguće|nije bilo moguće|završi|završili|završiti|dovršiti|dovršili|nedovršen\\p{L}*|popuniti|potvrditi|potvrdi|verifikujte|proverite|proveri|nažalost",
    trouble:
      "(?:došlo je|je došlo) do (?:\\p{L}+ )?problema|(?:pojavio se|nastao je|imamo|postoji) (?:\\p{L}+ )?problem|tehnički problemi",
    stillSends: "^(?:slanje je u toku|slanje u toku|slanje)$|prijava se (?:upravo )?šalje",
    mayCome: "ako|ukoliko|u slučaju|bez",
    alone:
      "(?:razgovor|razgovor za posao|intervju|ponuda|zaposlenje)|(?:moje|vaše|sve) prijave(?: \\p{N}+)?|prijave|povuci(?: prijavu)?",
  },
};
