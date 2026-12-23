// German, Dutch, Swedish, Norwegian, Danish and Finnish.
import type { ArrivedWords } from "./words.ts";

export const GERMANIC: Readonly<Record<"de" | "nl" | "sv" | "no" | "da" | "fi", ArrivedWords>> = {
  de: {
    says: "(?:vielen |herzlichen |besten )?dank für (?:ihre|deine|die|eure) (?:online ?)?bewerbung|(?:wir danken ihnen|danke) für (?:ihre|deine) (?:online ?)?bewerbung|(?:ihre|deine|die) (?:online ?)?bewerbung (?:ist|wurde) (?:soeben )?(?:erfolgreich )?(?:bei uns )?(?:eingegangen|übermittelt|gesendet|versendet|abgesendet|abgeschickt|verschickt|eingereicht|empfangen)(?: worden)?|wir haben (?:ihre|deine) (?:online ?)?bewerbung (?:erfolgreich )?erhalten|bewerbung erfolgreich (?:übermittelt|gesendet|versendet|abgesendet|abgeschickt|verschickt|eingereicht)|(?:sie haben sich|du hast dich) erfolgreich beworben",
    leads:
      "vielen dank|herzlichen dank|danke|geschafft|super|prima|erfolg|herzlichen glückwunsch|glückwunsch",
    greets: "hallo|guten tag|liebe|lieber|liebe r|sehr geehrte|sehr geehrter",
    at: "bei|bei der|beim",
    sends:
      "(?:jetzt |online |verbindlich )?(?:bewerbung|unterlagen|formular|bewerbungsunterlagen) (?:jetzt |verbindlich )?(?:absenden|abschicken|senden|versenden|einreichen|übermitteln)|absenden|abschicken|senden|einreichen|jetzt absenden",
    applies: "jetzt bewerben|bewerben|online bewerben",
    moves:
      "weiter|weiter zu[rm]? .+|nächster schritt|zum nächsten schritt|nächste seite|(?:speichern und|sichern und) (?:weiter|fortfahren)|fortfahren|zur übersicht|überprüfen",
    not: "nicht|kein\\p{L}*|nie|niemand|ohne|noch nicht|nichts",
    got: "eingegangen|erhalten|übermittelt|gesendet|versendet|abgesendet|abgeschickt|verschickt|eingereicht|empfangen|angekommen",
    denies:
      "fehler|fehlgeschlagen|gescheitert|ungültig\\p{L}*|versuchen sie es|versuche es|erneut versuchen|noch einmal|nochmal|unvollständig\\p{L}*|abschließen|abzuschließen|vervollständigen|entwurf|abgelaufen|geschlossen|nicht mehr (?:verfügbar|online|aktiv)|bestätigen sie|bestätige|bestätigungscode|code eingeben|bereits beworben|schon beworben|fast geschafft|fast fertig|schritt \\p{N}+ (?:von )?\\p{N}+|pflichtfeld\\p{L}*",
    alone:
      "(?:vorstellungsgespräch|bewerbungsgespräch|interview|erstgespräch|kennenlernen|angebot|vertragsangebot|einstellung)|(?:meine|ihre|deine|alle|frühere|aktive|gesendete) bewerbungen(?: \\p{N}+)?|bewerbungen|(?:bewerbung )?zurückziehen",
  },
  nl: {
    says: "(?:hartelijk |heel erg |heel )?(?:bedankt|dank|dank je wel|dank u wel) voor (?:je|jouw|uw|de) sollicitatie|(?:je|jouw|uw|de) sollicitatie (?:is|werd) (?:succesvol |goed )?(?:door ons |bij ons )?(?:ontvangen|verzonden|verstuurd|ingediend|binnengekomen)|(?:we|wij) hebben (?:je|jouw|uw) sollicitatie (?:goed |in goede orde |succesvol )?ontvangen|sollicitatie succesvol (?:verzonden|verstuurd|ingediend)|(?:je|u) (?:hebt|heeft) succesvol gesolliciteerd",
    leads: "bedankt|hartelijk dank|dank je wel|dank u wel|gelukt|gefeliciteerd|succes",
    greets: "hallo|hoi|beste|geachte|dag",
    at: "bij",
    sends:
      "(?:mijn |je )?sollicitatie (?:nu )?(?:versturen|verzenden|indienen|verstuur|insturen)|(?:verstuur|verzend) (?:mijn |je )?sollicitatie|versturen|verstuur|verzenden|verzend|indienen",
    applies: "solliciteer|solliciteer nu|solliciteren|direct solliciteren",
    moves:
      "volgende|volgende stap|naar (?:de )?volgende stap|verder|ga verder|doorgaan|opslaan en (?:verder|doorgaan)",
    not: "niet|geen|nooit|niemand|zonder|niets",
    got: "ontvangen|verzonden|verstuurd|ingediend|binnengekomen",
    denies:
      "fout|fouten|foutmelding|mislukt|misgegaan|ging iets mis|ongeldig\\p{L}*|probeer het opnieuw|opnieuw proberen|onvolledig\\p{L}*|voltooien|af te ronden|concept|verlopen|gesloten|niet meer beschikbaar|bevestig (?:je|uw)|voer de code in|al gesolliciteerd|bijna klaar|stap \\p{N}+ (?:van )?\\p{N}+|verplicht veld",
    alone:
      "(?:sollicitatiegesprek|gesprek|eerste gesprek|interview|aanbod|arbeidsvoorwaardengesprek|contract)|(?:mijn|je|jouw|uw|alle|eerdere|actieve) sollicitaties(?: \\p{N}+)?|sollicitaties|(?:sollicitatie )?intrekken",
  },
  sv: {
    says: "(?:stort |varmt )?tack för (?:din|er) ansökan|(?:din|er) ansökan (?:är|har|har blivit) (?:nu )?(?:mottagen|skickad|inskickad|skickats|skickats in|tagits emot|registrerats|registrerad)|vi har (?:nu )?(?:tagit emot|mottagit|fått) (?:din|er) ansökan|ansökan (?:är |har )?(?:skickad|inskickad|skickats)|du har (?:nu )?(?:sökt|ansökt till) (?:jobbet|tjänsten)",
    leads: "tack|stort tack|grattis|klart|toppen",
    greets: "hej|hejsan",
    at: "till|hos",
    sends: "skicka (?:in )?(?:min |din )?ansökan|skicka|skicka in|sänd ansökan",
    applies: "sök jobbet|sök tjänsten|ansök|ansök nu",
    moves: "nästa|nästa steg|fortsätt|gå vidare|vidare|spara och (?:fortsätt|gå vidare)",
    not: "inte|ej|ingen|inget|inga|aldrig|utan",
    got: "mottagen|mottagit|skickad|inskickad|skickats|tagit emot|tagits emot|fått|registrerats|registrerad",
    denies:
      "fel|felaktig\\p{L}*|misslyckades|misslyckats|gick fel|ogiltig\\p{L}*|försök igen|ofullständig\\p{L}*|slutföra|slutför|utkast|gått ut|stängd|avslutad|bekräfta din|ange koden|redan (?:sökt|ansökt)|nästan klar\\p{L}*|steg \\p{N}+ (?:av )?\\p{N}+|obligatoriskt fält",
    alone:
      "(?:intervju|första intervjun|erbjudande|anställning)|(?:mina|dina|alla|tidigare) ansökningar(?: \\p{N}+)?|ansökningar|(?:återkalla|dra tillbaka)(?: ansökan)?",
  },
  no: {
    says: "(?:tusen |mange |hjertelig )?takk for (?:søknaden(?: din)?|din søknad)|(?:søknaden(?: din)?|din søknad) (?:er|ble|har blitt) (?:nå )?(?:mottatt|sendt|sendt inn|levert|registrert)|vi har (?:nå )?mottatt (?:søknaden(?: din)?|din søknad)|søknad (?:er )?(?:sendt|levert)|du har (?:nå )?søkt på (?:jobben|stillingen)",
    leads: "takk|tusen takk|gratulerer|flott|ferdig",
    greets: "hei|kjære",
    at: "hos|til",
    sends: "send (?:inn )?(?:søknad|søknaden|min søknad)|send|send inn|lever søknad",
    applies: "søk på (?:jobben|stillingen)|søk nå|søk",
    moves: "neste|neste steg|neste side|fortsett|gå videre|videre|lagre og (?:fortsett|gå videre)",
    not: "ikke|ingen|aldri|uten|intet",
    got: "mottatt|sendt|levert|registrert",
    denies:
      "feil|feilet|mislyktes|gikk galt|ugyldig\\p{L}*|prøv igjen|prøv på nytt|ufullstendig\\p{L}*|fullføre|fullfør|utkast|kladd|utløpt|stengt|lukket|bekreft (?:din|e posten)|skriv inn koden|allerede søkt|nesten ferdig|steg \\p{N}+ (?:av )?\\p{N}+|obligatorisk felt",
    alone:
      "(?:intervju|førstegangsintervju|tilbud|ansettelse)|(?:mine|dine|alle|tidligere) søknader(?: \\p{N}+)?|søknader|trekk (?:søknad|søknaden)",
  },
  da: {
    says: "(?:mange |tusind )?tak for (?:din|jeres) ansøgning|(?:din|jeres) ansøgning (?:er|blev|er blevet) (?:nu )?(?:modtaget|sendt|indsendt|afsendt|registreret)|vi har (?:nu )?modtaget (?:din|jeres) ansøgning|ansøgning(?:en)? (?:er )?(?:sendt|indsendt|afsendt)|du har (?:nu )?søgt (?:jobbet|stillingen)",
    leads: "tak|mange tak|tusind tak|tillykke|færdig",
    greets: "hej|kære",
    at: "hos|til",
    sends:
      "(?:send|indsend) (?:min |din )?(?:ansøgning|ansøgningen)|send|indsend|send ansøgning nu",
    applies: "søg jobbet|søg stillingen|søg nu|ansøg|ansøg nu",
    moves: "næste|næste trin|næste side|fortsæt|gå videre|videre|gem og (?:fortsæt|gå videre)",
    not: "ikke|ingen|intet|aldrig|uden",
    got: "modtaget|sendt|indsendt|afsendt|registreret",
    denies:
      "fejl|fejlede|mislykkedes|gik galt|ugyldig\\p{L}*|prøv igen|ufuldstændig\\p{L}*|færdiggøre|færdiggør|fuldføre|kladde|udkast|udløbet|lukket|bekræft din|indtast koden|allerede (?:søgt|ansøgt)|næsten færdig|trin \\p{N}+ (?:af )?\\p{N}+|obligatorisk felt",
    alone:
      "(?:samtale|jobsamtale|første samtale|tilbud|ansættelse)|(?:mine|dine|alle|tidligere) ansøgninger(?: \\p{N}+)?|ansøgninger|træk (?:ansøgning|ansøgningen) tilbage",
  },
  fi: {
    says: "(?:paljon )?kiitos hakemuksesta(?:si|nne)?|kiitämme hakemuksesta(?:si|nne)|(?:hakemuksesi|hakemuksenne|työhakemuksesi) on (?:nyt )?(?:vastaanotettu|lähetetty|toimitettu)(?: onnistuneesti)?|olemme (?:vastaanottaneet|saaneet) (?:hakemuksesi|hakemuksenne|työhakemuksesi)|hakemus (?:on )?(?:lähetetty|vastaanotettu)(?: onnistuneesti)?",
    leads: "kiitos|paljon kiitoksia|onnittelut|hienoa|valmis",
    greets: "hei|moi|hyvä",
    sends: "lähetä (?:hakemus|hakemuksesi|työhakemus)|lähetä|jätä hakemus",
    applies: "hae (?:työpaikkaa|paikkaa|nyt)|hae",
    moves: "seuraava|seuraava vaihe|seuraava sivu|jatka|eteenpäin|tallenna ja jatka",
    not: "ei|eivät|emme|en|et|ette|älä|ilman|\\p{L}+(?:matta|mättä)",
    got: "vastaanot\\p{L}*|lähete\\p{L}*|saan\\p{L}*|saat\\p{L}*|toimit\\p{L}*",
    denies:
      "virhe\\p{L}*|epäonnistui|epäonnistunut|pieleen|virheellinen|yritä uudelleen|kesken|keskeneräi\\p{L}*|viimeistele|täydennä|luonno\\p{L}*|vanhentunut|sulkeutunut|päättynyt|vahvista|syötä koodi|olet jo hakenut|melkein valmis|vaihe \\p{N}+ \\p{N}+|pakollinen kenttä",
    alone:
      "(?:haastattelu|ensimmäinen haastattelu|tarjous|työtarjous|valinta)|(?:omat|kaikki|aiemmat) (?:hakemukset|hakemukseni)(?: \\p{N}+)?|hakemukset|hakemukseni|peru hakemus",
  },
};
