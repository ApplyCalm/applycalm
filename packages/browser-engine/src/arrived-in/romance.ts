// French, Spanish, Portuguese, Italian and Romanian.
import type { ArrivedWords } from "./words.ts";

export const ROMANCE: Readonly<Record<"fr" | "es" | "pt" | "it" | "ro", ArrivedWords>> = {
  fr: {
    says: "(?:votre|ta) candidature a (?:bien )?été (?:bien )?(?:envoyée|reçue|transmise|enregistrée|soumise|déposée)(?: avec succès)?|(?:votre|ta) candidature est bien (?:envoyée|arrivée|enregistrée)|nous avons bien reçu (?:votre|ta) candidature|candidature (?:envoyée|transmise|soumise|déposée)(?: avec succès)?|vous avez postulé avec succès",
    leads: "merci|merci beaucoup|félicitations|bravo|c est fait|parfait",
    greets: "bonjour|bonsoir|cher|chère|madame|monsieur",
    at: "chez|auprès de|à",
    sends:
      "(?:j )?(?:envoyer|envoie|envoyez|soumettre|transmettre|déposer|valider et envoyer|valider)(?: (?:ma|la|votre|une) candidature)?|envoyer le formulaire",
    applies: "postuler|je postule|postuler maintenant|candidater",
    moves:
      "suivant|suivante|étape suivante|page suivante|continuer|poursuivre|(?:enregistrer|sauvegarder) et (?:continuer|poursuivre)|passer à (?:l étape suivante|la suite)",
    goes: "(?:(?:enregistrer|sauvegarder) et )?(?:continuer|poursuivre|continuez|poursuivez)|passer|passez|aller|accéder",
    to: "vers|à|au|aux|sur|avec|par|la|le|les|l|d|de|des|du|ma|mon|mes|votre|vos|notre|nos|toutes|tous|autres|consulter|voir|chercher|parcourir",
    ends: "(?:page d )?accueil|page principale|site(?: web| internet| carrières?)?|(?:page|espace|site) (?:carrières?|emploi|recrutement)|offres?(?: d emploi)?|emplois?|postes|annonces|navigation|recherche(?: d (?:emploi|offres))?|liste des (?:offres|postes|candidatures)(?: d emploi)?|compte|candidatures|suivi de (?:mes|vos) candidatures",
    not: "ne|n|pas|jamais|aucune?|sans|personne|rien",
    got: "envoyée?s?|reçue?s?|transmise?s?|enregistrée?s?|soumise?s?|déposée?s?|parvenue?s?|arrivée?s?|envoyer|transmettre|recevoir|enregistrer|soumettre|déposer|aboutir|parvenir|terminée?s?|finalisée?s?|complète?s?|achevée?s?|finie?s?|(?:confirmer|vérifier|valider) (?:la )?(?:bonne )?réception",
    denies:
      "erreurs?|échoué|échec|invalides?|réessayer|réessayez|nouvelle tentative|incomplète?s?|finaliser|finalisez|compléter|complétez|brouillon|expirée?|clôturée?|fermée|plus disponible|plus en ligne|confirmez|vérifiez|saisissez le code|déjà (?:postulé|candidaté)|presque (?:fini|terminé)|étape \\p{N}+ (?:sur )?\\p{N}+|champs? obligatoires?|terminer|terminez|achever|achevez|finir|finissez|(?:confirmer|vérifier|valider)(?! (?:la )?(?:bonne )?réception)|confirme (?:ton|ta)|vérifie (?:ton|ta)|validez|réessaye|impossible d\\p{L}*|n a pas pu|malheureusement",
    trouble:
      "problème (?:est survenu|a été rencontré|s est produit)|rencontr(?:é|ons) (?:un |des )?(?:\\p{L}+ )?(?:problème|difficulté)s?|il y a (?:eu )?un (?:\\p{L}+ )?problème|problèmes? techniques?",
    stillSends:
      "^envoi en cours$|pendant l envoi de (?:votre|ta|la) candidature|envoi de (?:votre|ta|la) candidature (?:est )?en cours|candidature (?:est )?(?:en cours d envoi|en train d être envoyée)",
    mayCome: "si|s il|en cas|au cas|aucun\\p{L}*|sans|tout problème|tous problèmes",
    alone:
      "(?:entretien|premier entretien|entretien téléphonique|offre|proposition|embauche|présélection)|(?:mes|vos|toutes les|anciennes) candidatures(?: \\p{N}+)?|candidatures|retirer(?: ma| la)?(?: candidature)?",
  },
  es: {
    says: "(?:tu|su|la) (?:solicitud|candidatura|postulación) (?:ha sido|fue|se ha|se) (?:enviada|recibida|registrada|presentada|enviado|recibido|registrado|presentado|envió|recibió|registró)(?: correctamente| con éxito| exitosamente)?|hemos recibido (?:correctamente )?(?:tu|su) (?:solicitud|candidatura|postulación)|(?:solicitud|candidatura|postulación) (?:enviada|presentada)(?: correctamente| con éxito| exitosamente)?|te has postulado (?:correctamente|con éxito)|te has inscrito (?:correctamente |con éxito )?en (?:esta|la) oferta|te postulaste (?:correctamente|con éxito|exitosamente)",
    leads: "gracias|muchas gracias|enhorabuena|felicidades|felicitaciones|listo|perfecto|genial",
    greets: "hola|estimado|estimada|buenos días",
    at: "en|a",
    sends:
      "(?:enviar|envía|presentar|finalizar) (?:mi |tu |la )?(?:solicitud|candidatura|postulación|inscripción)|enviar|enviar formulario",
    applies:
      "inscribirme|inscribirme en esta oferta|inscribirse|postular|postularme|postularse|aplicar|aplicar ahora|solicitar empleo|solicitar",
    moves:
      "siguiente|siguiente paso|página siguiente|continuar|seguir|avanzar|guardar y (?:continuar|seguir)",
    goes: "(?:guardar y )?(?:continuar|seguir|continúa|avanzar)|(?:pasar|ir|acceder)(?= al? )",
    to: "con|a|al|hacia|en|por|el|la|las|los|de|del|mi|mis|tu|tus|su|sus|nuestra|nuestras|otras|otros|todas|todos|más|viendo|buscando|explorando|navegando",
    ends: "(?:página (?:de )?)?(?:inicio|principal)|portada|sitio(?: web)?|web|(?:web|página|portal|sitio) de (?:empleo|empleos|carreras)|empleos?|trabajos?|ofertas?(?: de (?:empleo|trabajo))?|vacantes?|puestos|navegando|explorando|buscando|búsqueda(?: de (?:empleo|trabajo|ofertas))?|(?:lista|listado) de (?:empleos|ofertas|vacantes|trabajos|solicitudes|candidaturas)(?: de (?:empleo|trabajo))?|cuenta|solicitudes|candidaturas|postulaciones|inscripciones",
    not: "no|nunca|ningun\\p{L}*|ningún|sin|nadie|nada|tampoco",
    got: "enviad\\p{L}*|envió|recibid\\p{L}*|recibimos|recibió|registrad\\p{L}*|registró|presentad\\p{L}*|enviar|enviarse|recibir|registrar|registrarse|presentar|terminad\\p{L}*|completad\\p{L}*|finalizad\\p{L}*|complet[ao]|list[ao]|(?:confirmar|verificar|validar) (?:la )?recepción",
    denies:
      "error|errores|falló|fallado|fallida|ha ido mal|salió mal|inválid\\p{L}*|vuelve a intentarlo|inténtalo de nuevo|intente de nuevo|inténtelo de nuevo|incomplet\\p{L}*|completar|completa (?:tu|su)|borrador|caducad\\p{L}*|expirad\\p{L}*|expiró|cerrad\\p{L}*|ya no está disponible|confirma tu|confirme su|verifica tu|verifique su|introduce el código|ingresa el código|ya te has (?:inscrito|postulado)|ya te postulaste|casi (?:listo|terminado|has terminado)|paso \\p{N}+ (?:de )?\\p{N}+|campos? obligatorios?|no (?:se )?(?:ha|han|hemos) podido|no se pudo|no pudimos|no (?:es|fue|ha sido) posible|terminar|termina (?:tu|su)|termine su|finalizar|finaliza (?:tu|su)|finalice|complete (?:tu|su|el|la|los|las)|concluir|(?:confirmar|verificar|validar)(?! (?:la )?recepción)|confirma|confirme|verifica|verifique|valid[ae] (?:tu|su)|lamentablemente",
    trouble:
      "(?:hubo|hay|habido|tuvimos|tenemos|tenido|encontramos|encontrado|existe) un (?:\\p{L}+ )?problema|(?:ocurrido|ocurrió|surgido|surgió|producido|produjo) un (?:\\p{L}+ )?problema|problemas técnicos",
    stillSends:
      "^envío (?:en curso|pendiente)$|(?:solicitud|candidatura) (?:se está enviando|está siendo enviada|está pendiente de envío)|se está enviando (?:tu|su|la) (?:solicitud|candidatura)|^(?:estamos )?enviando (?:(?:tu|su|la) )?(?:solicitud|candidatura)$",
    mayCome:
      "si|en caso|se (?:tiver|tiveres|houver|encontrar|ocorrer|surgir\\p{L}*)|caso (?:tenha|haja|ocorra)|sin|sem|cualquier|qualquer|quaisquer|ningún|ningun\\p{L}*|nenhum\\p{L}*|para problemas",
    alone:
      "(?:entrevista|primera entrevista|entrevista telefónica|oferta|propuesta|contratación|preselección)|(?:mis|tus|sus|todas las) (?:solicitudes|candidaturas|postulaciones)(?: \\p{N}+)?|solicitudes|candidaturas|postulaciones|retirar(?: (?:mi |la )?(?:candidatura|solicitud|postulación))?",
  },
  pt: {
    says: "(?:a )?(?:sua|tua) candidatura foi (?:enviada|recebida|submetida|registrada|registada|concluída|realizada)(?: com sucesso)?|recebemos (?:a )?(?:sua|tua) candidatura|candidatura (?:enviada|submetida|realizada)(?: com sucesso)?|(?:você se candidatou|candidatou se) com sucesso",
    leads: "obrigado|obrigada|muito obrigado|muito obrigada|parabéns|pronto|sucesso|tudo certo",
    greets: "olá|oi|prezado|prezada|caro|cara|bom dia",
    at: "na|no|à|ao|em",
    sends:
      "(?:enviar|submeter|finalizar|concluir) (?:minha |a minha |a |sua |a sua )?(?:candidatura|inscrição)|enviar|enviar formulário|submeter",
    applies:
      "candidatar se|candidatar me|candidate se|quero me candidatar|candidatar|me candidatar|candidatar se agora",
    moves:
      "próximo|próxima|próximo passo|próxima etapa|seguinte|passo seguinte|continuar|avançar|prosseguir|(?:salvar|guardar) e (?:continuar|avançar)",
    goes: "(?:(?:salvar|guardar) e )?(?:continuar|avançar|prosseguir|continue|prossiga)|(?:ir|passar)(?= (?:para|ao?s?|às?) )",
    to: "para|a|ao|aos|à|às|com|em|por|o|os|as|de|da|do|das|minha|minhas|meu|sua|suas|seu|nossas|outras|outros|todas|mais|vendo|procurando|buscando|explorando",
    ends: "(?:página )?(?:inicial|principal)|início|home|site|(?:página|site|portal) de (?:carreiras|vagas|empregos?)|vagas?|empregos?|ofertas?(?: de (?:emprego|trabalho))?|navegando|procurando|buscando|explorando|(?:busca|pesquisa) de (?:vagas|empregos?)|lista de (?:vagas|empregos|ofertas|candidaturas)|conta|candidaturas|inscrições",
    not: "não|nunca|nenhum\\p{L}*|sem|ninguém|nada",
    got: "enviad\\p{L}*|recebid\\p{L}*|recebemos|submetid\\p{L}*|registrad\\p{L}*|registad\\p{L}*|concluíd\\p{L}*|realizad\\p{L}*|enviar|receber|registrar|registar|submeter|pront[ao]|complet[ao]|terminad\\p{L}*|finalizad\\p{L}*|(?:confirmar|verificar|validar) (?:o )?recebimento",
    denies:
      "erro|erros|falhou|falha|deu errado|correu mal|inválid\\p{L}*|tente novamente|tentar novamente|incomplet\\p{L}*|completar|complete (?:a |o )?(?:sua|seu)|concluir (?:a )?sua|rascunho|expirad\\p{L}*|expirou|encerrad\\p{L}*|já não está disponível|não está mais|confirme (?:o )?(?:seu|teu)|verifique (?:o )?(?:seu|sua)|(?:digite|insira|introduza) o código|já se candidatou|quase (?:lá|pronto)|(?:passo|etapa) \\p{N}+ (?:de )?\\p{N}+|campos? obrigatórios?|não foi possível|não conseguimos|não pôde|finalizar|finalize (?:a |o )?(?:sua|seu)|terminar|termine (?:a |o )?(?:sua|seu)|concluir|conclua|(?:confirmar|verificar|validar)(?! (?:o )?recebimento)|confirme|verifique|valide|infelizmente",
    trouble:
      "(?:houve|há|tivemos|temos|encontramos|encontrámos|ocorreu|surgiu) um (?:\\p{L}+ )?problema|problemas técnicos",
    stillSends:
      "^envio (?:em (?:andamento|curso)|pendente)$|(?:candidatura|inscrição) está (?:sendo enviada|a ser enviada)|^(?:estamos )?(?:enviando|a enviar) (?:(?:a )?(?:sua|tua) )?candidatura$",
    mayCome:
      "se|caso|(?<!para )si|en caso|sin|sem|cualquier|qualquer|quaisquer|ningún|ningun\\p{L}*|nenhum\\p{L}*|para problemas",
    alone:
      "(?:entrevista|primeira entrevista|proposta|oferta|contratação|triagem)|(?:minhas|as minhas|suas|as suas|todas as) candidaturas(?: \\p{N}+)?|candidaturas|(?:retirar|cancelar)(?: (?:a )?candidatura)?",
  },
  it: {
    says: "la (?:tua|sua) candidatura è stata (?:inviata|ricevuta|trasmessa|registrata|presentata)(?: correttamente| con successo)?|abbiamo ricevuto (?:correttamente )?la (?:tua|sua) candidatura|candidatura (?:inviata|trasmessa|presentata)(?: correttamente| con successo)?|ti sei candidat[oa] (?:correttamente|con successo)",
    leads: "grazie|grazie mille|congratulazioni|complimenti|fatto|perfetto|ottimo",
    greets: "ciao|gentile|buongiorno|salve|caro|cara",
    at: "presso|a|in|da",
    sends:
      "(?:invia|inviare|invio|presenta|conferma e invia) (?:la )?(?:tua |mia |la mia )?candidatura|invia|inviare|invia modulo|invia domanda",
    applies: "candidati|candidati ora|candidati subito|mi candido",
    moves:
      "avanti|successivo|prossimo|passo successivo|pagina successiva|continua|prosegui|procedi|salva e (?:continua|prosegui)",
    goes: "(?:salva e )?(?:continua|continuare|prosegui|proseguire|procedi|procedere|avanti)|vai|passa",
    to: "con|a|al|alla|alle|ai|agli|all|verso|su|in|il|la|le|i|gli|l|di|del|della|mio|mia|miei|mie|tuo|tua|tuoi|tue|nostro|nostre|altre|altri|tutte|tutti|vedere|cercare|navigare",
    ends: "home(?: ?page)?|pagina (?:iniziale|principale|carriere|delle carriere)|sito(?: web)?|(?:offert[ae]|annunci|annuncio)(?: di lavoro)?|posizioni(?: aperte)?|lavori|lavoro|navigare|cercare|ricerca(?: (?:di )?(?:lavoro|offerte))?|(?:elenco|lista) (?:delle|dei|di) (?:offerte|annunci|posizioni|candidature)(?: di lavoro| aperte)?|account|candidature",
    not: "non|mai|nessun\\p{L}*|senza|nulla|niente",
    got: "inviat\\p{L}*|ricevut\\p{L}*|trasmess\\p{L}*|registrat\\p{L}*|presentat\\p{L}*|inviare|ricevere|trasmettere|registrare|presentare|complet[ao]|completat\\p{L}*|terminat\\p{L}*|conclus\\p{L}*|finit\\p{L}*|(?:confermare|verificare) (?:la )?ricezione",
    denies:
      "errore|errori|fallit\\p{L}*|andato storto|non valid\\p{L}*|riprova|riprovare|incomplet\\p{L}*|completare|completa (?:la|il)|bozza|scadut\\p{L}*|chius\\p{L}*|non è più disponibile|conferma (?:la tua|il tuo|l)|verifica (?:la tua|il tuo|l)|inserisci il codice|già candidat\\p{L}*|quasi (?:finito|fatto)|(?:passo|passaggio|fase) \\p{N}+ (?:di )?\\p{N}+|camp[oi] obbligator\\p{L}*|non è stato possibile|impossibile|non siamo riusciti|non è possibile|concludere|concludi|terminare|finire|finisci|ultimare|completi|(?:confermare|verificare)(?! (?:la )?ricezione)|confermi|conferma (?:la|il) su[ao]|verifichi|verifica|convalid\\p{L}*|purtroppo",
    trouble:
      "verificato un (?:\\p{L}+ )?problema|c è (?:stato )?un (?:\\p{L}+ )?problema|(?:riscontrato|avuto|abbiamo) un (?:\\p{L}+ )?problema|problemi tecnici",
    stillSends:
      "^invio in corso$|candidatura (?:è )?in (?:corso|fase) di invio|^stiamo inviando (?:la )?(?:tua|sua) candidatura$",
    mayCome: "se|in caso|qualsiasi|eventual\\p{L}*|nessun\\p{L}*|senza",
    alone:
      "(?:colloquio|primo colloquio|colloquio telefonico|offerta|proposta|assunzione|selezione)|(?:le mie|le tue|tutte le) candidature(?: \\p{N}+)?|candidature|(?:ritira|ritirare)(?: (?:la )?candidatura)?",
  },
  ro: {
    says: "(?:aplicația|candidatura) (?:ta|dumneavoastră|dvs) a fost (?:trimisă|primită|înregistrată|transmisă|depusă)(?: cu succes)?|am primit (?:aplicația|candidatura) (?:ta|dumneavoastră|dvs)|(?:ai|ați) aplicat cu succes|(?:aplicație|candidatură) trimisă(?: cu succes)?",
    leads: "mulțumim|îți mulțumim|vă mulțumim|felicitări|gata|succes",
    greets: "bună|bună ziua|salut|stimate|stimată|dragă",
    at: "la",
    sends: "(?:trimite|trimiteți|depune) (?:aplicația|candidatura|cererea)|trimite|trimiteți",
    applies: "aplică|aplică acum|aplicați",
    moves:
      "următorul|următoarea|înainte|pasul următor|pagina următoare|continuă|continuați|mai departe|salvează și continuă",
    goes: "(?:salvează și )?(?:continuă|continuați)|mai departe|mergi|mergeți|treci|treceți",
    to: "la|spre|către|cu|pe|în|să|meu|mea|mele|tău|ta|tale|dumneavoastră|noastre|noastră|toate|alte|cauți|căutați",
    ends: "pagina (?:principală|de start|de cariere)|acasă|site|siteul|site ul|locuri(?:le)? de muncă|joburi|joburile|posturi|posturile|anunțuri|anunțurile|oferte|ofertele|lista (?:de |cu )(?:joburi|locuri de muncă|posturi|oferte|aplicații)|căutare|căutarea|cont|contul|aplicațiile|candidaturi|candidaturile",
    not: "nu|n|niciodată|nici|fără|nimeni|nimic|niciun|nicio",
    got: "trimis\\p{L}*|primit\\p{L}*|înregistrat\\p{L}*|transmis\\p{L}*|depus\\p{L}*|trimite|primi|înregistra|transmite|depune|finalizat\\p{L}*|complet|completă|gata|încheiat\\p{L}*|terminat\\p{L}*|(?:confirma|verifica) primirea",
    denies:
      "eroare|erori|eșuat|greșit|nevalid\\p{L}*|invalid\\p{L}*|încearcă din nou|încercați din nou|reîncearcă|incomplet\\p{L}*|finaliza|finalizează|completează|completați|ciornă|schiță|expirat\\p{L}*|închis\\p{L}*|nu mai este|confirmă|confirmați|verifică|verificați|introdu codul|introduceți codul|ai aplicat deja|ați aplicat deja|aproape gata|pasul \\p{N}+ (?:din )?\\p{N}+|câmp\\p{L}* obligatori\\p{L}*|nu am putut|nu s a putut|nu a putut|nu (?:este|a fost) posibil|a încheia|încheie|încheiați|a termina|termină|a completa|finalizați|definitiva|(?:confirma|verifica)(?! primirea)|confirmi|verifici|validează|validați|din păcate",
    trouble:
      "(?:apărut|intervenit|fost|există|avut|întâmpinat) o (?:\\p{L}+ )?problemă|probleme tehnice",
    stillSends:
      "^(?:trimitere în curs|în curs de trimitere)$|(?:candidatura|cererea)(?: ta| dumneavoastră)? (?:este )?în curs de trimitere|se trimite (?:candidatura|cererea)",
    mayCome: "dacă|în caz\\p{L}*|orice|nicio|fără",
    alone:
      "(?:interviu|primul interviu|interviu telefonic|ofertă|angajare)|(?:aplicațiile|candidaturile) (?:mele|tale)(?: \\p{N}+)?|aplicații|candidaturi|(?:retrage|retrageți)(?: (?:aplicația|candidatura))?",
  },
};
