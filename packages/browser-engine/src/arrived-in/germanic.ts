// German, Dutch, Swedish, Norwegian, Danish and Finnish.
import type { ArrivedWords } from "./words.ts";

export const GERMANIC: Readonly<Record<"de" | "nl" | "sv" | "no" | "da" | "fi", ArrivedWords>> = {
  de: {
    says: "(?:ihre|deine|die) (?:online ?)?bewerbung (?:ist|wurde) (?:soeben )?(?:erfolgreich )?(?:bei uns )?(?:eingegangen|übermittelt|gesendet|versendet|abgesendet|abgeschickt|verschickt|eingereicht|empfangen)(?: worden)?|wir haben (?:ihre|deine) (?:online ?)?bewerbung (?:erfolgreich )?erhalten|bewerbung erfolgreich (?:übermittelt|gesendet|versendet|abgesendet|abgeschickt|verschickt|eingereicht)|(?:sie haben sich|du hast dich) erfolgreich beworben",
    leads:
      "vielen dank|herzlichen dank|danke|geschafft|super|prima|erfolg|herzlichen glückwunsch|glückwunsch",
    greets: "hallo|guten tag|liebe|lieber|liebe r|sehr geehrte|sehr geehrter",
    at: "bei|bei der|beim",
    sends:
      "(?:jetzt |online |verbindlich )?(?:bewerbung|unterlagen|formular|bewerbungsunterlagen) (?:jetzt |verbindlich )?(?:absenden|abschicken|senden|versenden|einreichen|übermitteln)|absenden|abschicken|senden|einreichen|jetzt absenden",
    applies: "jetzt bewerben|bewerben|online bewerben",
    moves:
      "weiter|nächster schritt|zum nächsten schritt|nächste seite|(?:speichern und|sichern und) (?:weiter|fortfahren)|fortfahren|zur übersicht|überprüfen",
    goes: "(?:(?:speichern|sichern) und )?weiter|zu[rm]?",
    goesLast: "fortsetzen|fortfahren",
    to: "zu|zur|zum|mit|auf|in|an|der|den|dem|die|das|ihren|ihrem|ihre|deinen|deinem|deine|meinen|meinem|meine|unseren|unserer|allen|alle|weiteren|weitere|anderen|offenen|offene|aktuellen",
    ends: "start ?seite|home ?page|haupt ?seite|web ?site|web ?seite|karriere ?(?:seite|portal)|stellen|stelle|(?:stellen|job) ?(?:angebote|angeboten|anzeige|anzeigen|börse|liste|übersicht|suche|markt|portal)|jobs|suche|suchen|stöbern|(?:kunden|benutzer|bewerber)? ?konto|seitenanfang|inhalt|account|bewerbungen|(?:übersicht|liste) (?:der |ihrer |deiner |meiner )?(?:bewerbungen|stellen|jobs)",
    not: "nicht|kein\\p{L}*|nie|niemand|ohne|noch nicht|nichts",
    got: "eingegangen|erhalten|übermittelt|gesendet|versendet|abgesendet|abgeschickt|verschickt|eingereicht|empfangen|angekommen|senden|absenden|versenden|abschicken|verschicken|übermitteln|einreichen|empfangen|abgeschlossen|fertig|vollständig|beendet|fertiggestellt",
    denies:
      "fehler|fehlgeschlagen|gescheitert|ungültig\\p{L}*|versuchen sie es|versuche es|erneut versuchen|noch einmal|nochmal|unvollständig\\p{L}*|abschließen|abzuschließen|vervollständigen|entwurf|abgelaufen|geschlossen|nicht mehr (?:verfügbar|online|aktiv)|bestätigen sie|bestätige|bestätigungscode|code eingeben|bereits beworben|schon beworben|fast geschafft|fast fertig|schritt \\p{N}+ (?:von )?\\p{N}+|pflichtfeld\\p{L}*|verifizier\\p{L}*|(?:bitte|müssen|musst|zu) (?:\\p{L}+ ){0,6}bestätigen|zu bestätigen|überprüfen sie|prüfen sie|überprüfe|prüfe|fertigstellen|fertigzustellen|fertig zu stellen|stellen sie (?:\\p{L}+ ){1,6}fertig|beenden|fortzusetzen|leider",
    trouble:
      "problem\\p{L}* (?:(?:ist|sind) )?(?:\\p{L}+ ){0,3}aufgetreten|zeitüberschreitung\\p{L}*|es (?:gab|gibt) (?:\\p{L}+ ){0,2}problem\\p{L}*|trat(?:en)? (?:\\p{L}+ )?problem\\p{L}* auf|technische (?:probleme|schwierigkeiten)",
    stillSends:
      "(?:bewerbung|unterlagen|formular|anfrage) (?:wird|werden) (?:noch |gerade |derzeit |jetzt )?(?:gesendet|übermittelt|übertragen|hochgeladen|eingereicht|abgeschickt|versendet)|^wird (?:gerade )?(?:gesendet|übermittelt)$",
    mayCome: "wenn|falls|sollten?|kein\\p{L}*|ohne|ob",
    alone:
      "(?:vorstellungsgespräch|bewerbungsgespräch|interview|erstgespräch|kennenlernen|angebot|vertragsangebot|einstellung)|(?:meine|ihre|deine|alle|frühere|aktive|gesendete) bewerbungen(?: \\p{N}+)?|bewerbungen|(?:bewerbung )?zurückziehen",
  },
  nl: {
    says: "(?:je|jouw|uw|de) sollicitatie (?:is|werd) (?:succesvol |goed )?(?:door ons |bij ons )?(?:ontvangen|verzonden|verstuurd|ingediend|binnengekomen)|(?:we|wij) hebben (?:je|jouw|uw) sollicitatie (?:goed |in goede orde |succesvol )?ontvangen|sollicitatie succesvol (?:verzonden|verstuurd|ingediend)|(?:je|u) (?:hebt|heeft) succesvol gesolliciteerd",
    leads: "bedankt|hartelijk dank|dank je wel|dank u wel|gelukt|gefeliciteerd|succes",
    greets: "hallo|hoi|beste|geachte|dag",
    at: "bij",
    sends:
      "(?:mijn |je )?sollicitatie (?:nu )?(?:versturen|verzenden|indienen|verstuur|insturen)|(?:verstuur|verzend) (?:mijn |je )?sollicitatie|versturen|verstuur|verzenden|verzend|indienen",
    applies: "solliciteer|solliciteer nu|solliciteren|direct solliciteren",
    moves:
      "volgende|volgende stap|naar (?:de )?volgende stap|verder|ga verder|doorgaan|opslaan en (?:verder|doorgaan)",
    goes: "(?:opslaan en )?(?:verder|ga verder|doorgaan|ga door)|(?:ga )?naar",
    goesLast: "voortzetten",
    to: "naar|met|de|het|een|je|jouw|uw|mijn|onze|alle|meer|andere|overige|open|op|bij|van",
    ends: "(?:start|hoofd) ?pagina|home ?page|home|web ?site|site|(?:vacature|carrière) ?(?:site|pagina|overzicht|bank|lijst)|vacatures?|banen|zoeken|(?:banen|vacatures) zoeken|account|sollicitaties|overzicht van (?:je |uw |mijn |alle )?(?:sollicitaties|vacatures)",
    not: "niet|geen|nooit|niemand|zonder|niets",
    got: "ontvangen|verzonden|verstuurd|ingediend|binnengekomen|versturen|verzenden|indienen|ontvangen|voltooid|afgerond|compleet|volledig|klaar",
    denies:
      "fout|fouten|foutmelding|mislukt|misgegaan|ging iets mis|ongeldig\\p{L}*|probeer het opnieuw|opnieuw proberen|onvolledig\\p{L}*|voltooien|af te ronden|(?:als|een|in|is|je|jouw|nog|uw) concept|verlopen|gesloten|niet meer beschikbaar|bevestig (?:je|uw)|voer de code in|al gesolliciteerd|bijna klaar|stap \\p{N}+ (?:van )?\\p{N}+|verplicht veld|voltooi|voltooit|afronden|afmaken|af te maken|rond (?:je|uw)|maak (?:\\p{L}+ ){1,6}af|verifieer|verifiëren|bevestig|te bevestigen|controleer (?:je|uw)|helaas",
    trouble:
      "(?:probleem|problemen) (?:(?:is|zijn) )?opgetreden|er (?:was|is) een (?:\\p{L}+ )?probleem|er (?:waren|zijn) (?:\\p{L}+ )?problemen|er ging iets fout|technische problemen",
    stillSends:
      "(?:sollicitatie|formulier|gegevens) (?:wordt|worden) (?:nog |momenteel |nu )?(?:verzonden|verstuurd)|^wordt (?:nog )?(?:verzonden|verstuurd)$",
    mayCome: "als|indien|mocht|mochten|geen|zonder|bij",
    alone:
      "(?:sollicitatiegesprek|gesprek|eerste gesprek|interview|aanbod|arbeidsvoorwaardengesprek|contract)|(?:mijn|je|jouw|uw|alle|eerdere|actieve) sollicitaties(?: \\p{N}+)?|sollicitaties|(?:sollicitatie )?intrekken",
  },
  sv: {
    says: "(?:din|er) ansökan (?:är|har|har blivit) (?:nu )?(?:mottagen|skickad|inskickad|skickats|skickats in|tagits emot|registrerats|registrerad)|vi har (?:nu )?(?:tagit emot|mottagit|fått) (?:din|er) ansökan|ansökan (?:är |har )?(?:skickad|inskickad|skickats)|du har (?:nu )?(?:sökt|ansökt till) (?:jobbet|tjänsten)",
    leads: "tack|stort tack|grattis|klart|toppen",
    greets: "hej|hejsan",
    at: "till|hos",
    sends: "skicka (?:in )?(?:min |din )?ansökan|skicka|skicka in|sänd ansökan",
    applies: "sök jobbet|sök tjänsten|ansök|ansök nu",
    moves: "nästa|nästa steg|fortsätt|gå vidare|vidare|spara och (?:fortsätt|gå vidare)",
    goes: "(?:spara och )?(?:fortsätt|gå vidare|vidare)|gå till",
    to: "till|med|på|i|din|ditt|dina|min|mitt|mina|våra|vår|alla|andra|fler|lediga|att|söka|leta|efter",
    ends: "start ?sidan?|hem ?sidan?|hem|webb ?platsen?|karriär ?sidan?|jobb|jobben|jobbet|jobb ?(?:lista|listan|sökning|sökningen)|tjänster|tjänsterna|annonser|annonserna|söka|konto|kontot|ansökningar|ansökningarna|översikten? över (?:dina |mina )?(?:ansökningar|jobb)",
    not: "inte|ej|ingen|inget|inga|aldrig|utan",
    got: "mottagen|mottagit|skickad|inskickad|skickats|tagit emot|tagits emot|fått|registrerats|registrerad|skicka|skickas|ta emot|klar|klart|färdig|slutförd|slutfört|komplett|registrera",
    denies:
      "fel|felaktig\\p{L}*|misslyckades|misslyckats|gick fel|ogiltig\\p{L}*|försök igen|ofullständig\\p{L}*|slutföra|slutför|utkast|gått ut|stängd|avslutad|bekräfta din|ange koden|redan (?:sökt|ansökt)|nästan klar\\p{L}*|steg \\p{N}+ (?:av )?\\p{N}+|obligatoriskt fält|gick inte|går inte|kunde inte|fullborda|fullfölj\\p{L}*|avsluta|göra klart|gör klart|verifiera|bekräfta|kontrollera din|tyvärr",
    trouble:
      "problem (?:har )?uppst(?:od|ått)|uppstod (?:ett )?(?:\\p{L}+ )?problem|det (?:finns|var) (?:ett )?(?:\\p{L}+ )?problem|tekniska problem",
    stillSends: "ansökan (?:håller på att skickas|skickas nu)|^skickar(?: (?:din )?ansökan)?$",
    mayCome: "(?<!ansökan )om|ifall|skulle|inga|inget|utan|vid",
    alone:
      "(?:intervju|första intervjun|erbjudande|anställning)|(?:mina|dina|alla|tidigare) ansökningar(?: \\p{N}+)?|ansökningar|(?:återkalla|dra tillbaka)(?: ansökan)?",
  },
  no: {
    says: "(?:søknaden(?: din)?|din søknad) (?:er|ble|har blitt) (?:nå )?(?:mottatt|sendt|sendt inn|levert|registrert)|vi har (?:nå )?mottatt (?:søknaden(?: din)?|din søknad)|søknad (?:er )?(?:sendt|levert)|du har (?:nå )?søkt på (?:jobben|stillingen)",
    leads: "takk|tusen takk|gratulerer|flott|ferdig",
    greets: "hei|kjære",
    at: "hos|til",
    sends: "send (?:inn )?(?:søknad|søknaden|min søknad)|send|send inn|lever søknad",
    applies: "søk på (?:jobben|stillingen)|søk nå",
    moves: "neste|neste steg|neste side|fortsett|gå videre|videre|lagre og (?:fortsett|gå videre)",
    goes: "(?:lagre og )?(?:fortsett|gå videre|videre)|gå til",
    to: "til|med|på|i|din|ditt|dine|min|mitt|mine|våre|vår|alle|andre|flere|ledige|å|lete|søke|etter",
    ends: "start ?siden?|hjemme ?siden?|hjem|forsiden?|nettstedet?|nettsiden?|karriere ?siden?|jobb|jobber|jobbene|jobben|jobb ?(?:søk|søket|liste|listen)|stilling|stillinger|stillingene|stillingen|konto|kontoen|søknader|søknadene|oversikten? over (?:dine |mine )?(?:søknader|stillinger)",
    not: "ikke|ingen|aldri|uten|intet",
    got: "mottatt|sendt|levert|registrert|sende|sendes|levere|motta|ferdig|fullført|komplett|registrere",
    denies:
      "feil|feilet|mislyktes|gikk galt|ugyldig\\p{L}*|prøv igjen|prøv på nytt|ufullstendig\\p{L}*|fullføre|fullfør|utkast|kladd|utløpt|stengt|lukket|bekreft (?:din|e posten)|skriv inn koden|allerede søkt|nesten ferdig|steg \\p{N}+ (?:av )?\\p{N}+|obligatorisk felt|kunne ikke|gikk ikke|avslutte|avslutt|gjøre ferdig|gjør ferdig|bekreft|bekrefte|verifiser|verifisere|sjekk e posten|dessverre",
    trouble:
      "problem oppstod|oppst(?:od|ått) (?:et )?(?:\\p{L}+ )?problem|det (?:var|er) et (?:\\p{L}+ )?problem|tekniske problemer",
    stillSends:
      "søknaden(?: din)? (?:sendes|blir sendt|er under innsending)(?= nå|$)|^sender søknaden$",
    mayCome: "hvis|dersom|skulle|(?<!søknad )(?<!søknaden )(?<!søknaden din )om|ingen|uten|ved",
    alone:
      "(?:intervju|førstegangsintervju|tilbud|ansettelse)|(?:mine|dine|alle|tidligere) søknader(?: \\p{N}+)?|søknader|trekk (?:søknad|søknaden)",
  },
  da: {
    says: "(?:din|jeres) ansøgning (?:er|blev|er blevet) (?:nu )?(?:modtaget|sendt|indsendt|afsendt|registreret)|vi har (?:nu )?modtaget (?:din|jeres) ansøgning|ansøgning(?:en)? (?:er )?(?:sendt|indsendt|afsendt)|du har (?:nu )?søgt (?:jobbet|stillingen)",
    leads: "tak|mange tak|tusind tak|tillykke|færdig",
    greets: "hej|kære",
    at: "hos|til",
    sends:
      "(?:send|indsend) (?:min |din )?(?:ansøgning|ansøgningen)|send|indsend|send ansøgning nu",
    applies: "søg jobbet|søg stillingen|søg nu|ansøg|ansøg nu",
    moves: "næste|næste trin|næste side|fortsæt|gå videre|videre|gem og (?:fortsæt|gå videre)",
    goes: "(?:gem og )?(?:fortsæt|gå videre|videre)|gå til",
    to: "til|med|på|i|din|dit|dine|min|mit|mine|vores|alle|andre|flere|ledige|at|søge|lede|efter",
    ends: "start ?siden?|hjemme ?siden?|hjem|forsiden?|karriere ?siden?|job|jobs|jobbet|jobbene|job ?(?:liste|listen|søgning|søgningen|opslag|opslaget|opslagene)|stilling|stillinger|stillingerne|stillingen|konto|kontoen|ansøgninger|ansøgningerne|oversigten? over (?:dine |mine )?(?:ansøgninger|stillinger)",
    not: "ikke|ingen|intet|aldrig|uden",
    got: "modtaget|sendt|indsendt|afsendt|registreret|sende|sendes|indsende|modtage|færdig|fuldført|gennemført|afsluttet|komplet",
    denies:
      "fejl|fejlede|mislykkedes|gik galt|ugyldig\\p{L}*|prøv igen|ufuldstændig\\p{L}*|færdiggøre|færdiggør|fuldføre|kladde|udkast|udløbet|lukket|bekræft din|indtast koden|allerede (?:søgt|ansøgt)|næsten færdig|trin \\p{N}+ (?:af )?\\p{N}+|obligatorisk felt|kunne ikke|lykkedes ikke|gennemfør|gennemføre|afslut|afslutte|fuldfør|gør færdig|gøre færdig|bekræft|bekræfte|verificer|verificere|tjek din|desværre",
    trouble:
      "problem opstod|opst(?:od|ået) (?:et )?(?:\\p{L}+ )?problem|der (?:var|er) et (?:\\p{L}+ )?problem|tekniske problemer",
    stillSends:
      "ansøgning(?:en)? (?:sendes|bliver sendt|er ved at blive sendt)(?= nu|$)|^sender ansøgningen$",
    mayCome: "hvis|dersom|såfremt|skulle|(?<!ansøgning )(?<!ansøgningen )om|ingen|uden|ved",
    alone:
      "(?:samtale|jobsamtale|første samtale|tilbud|ansættelse)|(?:mine|dine|alle|tidligere) ansøgninger(?: \\p{N}+)?|ansøgninger|træk (?:ansøgning|ansøgningen) tilbage",
  },
  fi: {
    says: "(?:hakemuksesi|hakemuksenne|työhakemuksesi) on (?:nyt )?(?:vastaanotettu|lähetetty|toimitettu)(?: onnistuneesti)?|olemme (?:vastaanottaneet|saaneet) (?:hakemuksesi|hakemuksenne|työhakemuksesi)|hakemus (?:on )?(?:lähetetty|vastaanotettu)(?: onnistuneesti)?",
    leads: "kiitos|paljon kiitoksia|onnittelut|hienoa|valmis",
    greets: "hei|moi|hyvä",
    sends: "lähetä (?:hakemus|hakemuksesi|työhakemus)|lähetä|jätä hakemus",
    applies: "hae (?:työpaikkaa|paikkaa|nyt)",
    moves: "seuraava|seuraava vaihe|seuraava sivu|jatka|eteenpäin|tallenna ja jatka",
    goes: "(?:tallenna ja )?jatka|siirry|etene",
    to: "omaan|omiin|omalle|takaisin|kaikkiin|muihin|avoimiin|uusiin|sivuston|yrityksen",
    ends: "(?:etu|koti|aloitus|pää|verkko|ura) ?sivu\\p{L}*|sivusto\\p{L}*|työpaik(?:at|koihin|kojen|kailmoituksiin|kahakuun)|työnhakuun|(?:työpaikkojen )?(?:selaamista|etsimistä|selailuun|hakuun)|tili|tilille|tiliin|tilillesi|hakemukset|hakemuksiin|hakemuksiisi",
    not: "ei|eivät|emme|en|et|ette|älä|ilman|\\p{L}+(?:matta|mättä)",
    got: "vastaanot\\p{L}*|lähete\\p{L}*|saan\\p{L}*|saat\\p{L}*|toimit\\p{L}*|lähettää|lähetty\\p{L}*|valmis|valmiina|täydellinen|loppuun",
    denies:
      "virhe\\p{L}*|epäonnistui|epäonnistunut|pieleen|virheellinen|yritä uudelleen|kesken|keskeneräi\\p{L}*|viimeistele|täydennä|luonno\\p{L}*|vanhentunut|sulkeutunut|päättynyt|vahvista|syötä koodi|olet jo hakenut|melkein valmis|vaihe \\p{N}+ \\p{N}+|pakollinen kenttä|viimeistel\\p{L}*|täydentä\\p{L}*|loppuun|valmiiksi|vahvistaa|vahvistaaksesi|vahvistakaa|vahvistathan|varmenna|varmentaa|varmista|todenna|tarkista|valitettavasti",
    trouble: "ongelma ilmeni|ilmeni (?:\\p{L}+ )?ongelma|tapahtui ongelma|teknisiä ongelmia",
    stillSends: "hakemusta\\p{L}* lähetetään|lähetetään hakemusta\\p{L}*|^lähetetään$",
    mayCome: "jos|mikäli|ei|ilman",
    mayEnd: " ei(?= |$)",
    alone:
      "(?:haastattelu|ensimmäinen haastattelu|tarjous|työtarjous|valinta)|(?:omat|kaikki|aiemmat) (?:hakemukset|hakemukseni)(?: \\p{N}+)?|hakemukset|hakemukseni|peru hakemus",
  },
};
