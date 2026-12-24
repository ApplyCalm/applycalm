// The English words a form is likely to hold, by which the guard tells that it can read a field's
// words (meaning.ts). A word left out costs the agent one more call. One that another language's
// forms ask with too, as "data", "pin" and "pan", is left out on purpose.

// The little words of a sentence.
const LITTLE = `
  a about above across after again against all along also although am an and another any anyone
  anything anywhere are aren around as at away back be because been before behind being below
  beside besides between beyond both but by can cannot could couldn did didn do does doesn doing
  don done down during each either else ever every everyone everything except few first for from
  further get give given go going had has hasn have haven having he her here hers him his how
  however if in inside instead into is isn it its itself just last least less let like ll many may
  maybe me might mine more most much must my myself near neither never next no none nor not
  nothing now of off often on once one only onto or other others otherwise our ours out outside
  over own per please rather re really same several shall she should shouldn since so some someone
  something sometimes somewhere soon still such than that the their theirs them themselves then
  there these they thing things this those though through thus to together too toward towards two
  under unless until up upon us ve very via was wasn way we well were what whatever when where
  whether which while who whom whose why will with within without won would wouldn yes yet you
  your yours yourself
`;
// What a form says to ask or to answer.
const ASKING = `
  accept accurate acknowledge act action add afternoon agree allow answer apply applying asexual
  ask attach authorise authorize avoid base based begin believe belong best born bring browse
  build call cancel change check choice choose clear click close closest come comment complete
  confirm consent consider consist contact contain continue contribute copy cover create cut date
  decide declare define delete describe detail dial differ different disclose discuss drag drawn
  drop earliest earn edit enable end ensure enter eur exceed exist expect expectation explain
  express facebook fail feel file fill find finish follow form format found gbp github gitlab
  glassdoor google greatest hardest headhunter hear help hide highest hold identify imply include
  indeed indicate info inform instagram interest interested keep know known latest learn leave
  lent limit linkedin list listen live look make manage mark match mean meet mention mistake move
  name nearest need note notice nowhere obtain offer open openings opt option optional overflow
  panel paste pick plan possess posting prefer preference preferred prepare present press prevent
  proceed process prove provide question reach read receive recent record refer regard relate
  relevant remain remember remove reply report request require requirement research reset respond
  response result return review save saw say search section see seek select send sent separate set
  sexual share show sign skip solve speak specify stack start state step stop store submit suggest
  summarise summarize support switch take talk telegram tell think tick today transfer translate
  try turn twitter type understand undone united unknown update upload uppercase usd use used
  using valid value verify view visit wait want welcome whatsapp wish wonder word write written
  wrong
`;
// What it asks of a person.
const PERSON = `
  accessibility accessible accommodation address adjustment african age alaska allergy american
  apartment area asian associate attention background binary black block blood building citizen
  citizenship city code condition country county couple current disability disabled discharge
  discharged district door dr duty email emergency ethnic ethnicity family father female flat
  floor fluent forename friend full gender guard hawaiian health hispanic home house human id
  identity indigenous initial international islander joined kin language latina latino legal
  letter line link local location maiden male man married medical men middle military mobile
  mother mr mrs ms multiracial municipality mx national nationality native nickname num number
  orientation origin original pacific parent partner people permanent person personal phone photo
  picture place post postal postcode pregnant primary private prof profile pronoun pronounce
  pronunciation protected province public race region relationship relative religion religious
  reserve residence resident residential room secondary served service sex sibling single son
  spoken spouse status street suburb suffix surname telephone title town transgender unit url
  vaccinated vaccine veteran village web website white woman women work zip zone
`;
// What it asks of their work and their studies.
const WORK = `
  ability able academic accomplishment account accounting achieve achievement active activity
  additional administration administrator advertise advertisement agency agent agreement ai alert
  amount analysis analyst analytics annual applicant application appointment architect
  architecture art assess assessment assist assistant attend audit authorisation authorised
  authority authorization authorized availability available award bachelor bank bar barista basis
  beneficiary benefit board bonus book box branch break brief budget business busy camera campaign
  candidate capacity car care career carer case cashier category certificate certification
  certified chance channel charity chart chef child children class clean cleaner cleaning client
  clinic clinical cloud coach coding colleague college commission commitment communicate
  communication community company compensation competitor computer concern conduct conference
  connect consultancy consultant contract contractor control conversation convict conviction cook
  cooking corporate cost council course court craft creative credit crew crime criminal culture
  currency currently customer cv cyber daily database day deadline deal dealing decision degree
  deliver delivery demonstrate department dependent deploy design designer desk desktop develop
  developer development diploma direct direction director discipline discover discovery diverse
  diversity division doctor document documentation dollar domain drive driver driving duties early
  economics editor education effective effort electrical electrician eligibility eligible employ
  employed employee employer employment engage engineer engineering english entry environment
  equal equality equipment equity essay euro evening event evidence evolve exam example excellent
  excite excited exciting executive existing experience expert expertise external extra facility
  fact factory familiar farm fast favorite favourite fee feedback field figure final finance
  financial fine firm fit flexibility flexible focus food force foreign former forward framework
  free freelance french frequency fresh friday front fulfil function fund future gap garden
  gardener general german global goal good government grade graduate graduation graphic great
  gross ground group grow growth guide handle handling hard head headline healthcare heavy height
  high higher highlight hire hiring history hobby holiday hospital hotel hour hourly hybrid idea
  ideal immediate immediately immigration impact important improve incident income independent
  individual industry influence information infrastructure initiative innovation innovative
  inquiry institute institution instruction insurance integrity intend interact intern internal
  internet internship interview introduction invest investment invite issue item job join journey
  junior justice key kind kitchen knowledge label labor labour laptop large late law lawyer lead
  leader leadership leading learning lecturer length lesson level liability library licence
  license licensed life lift light limited logistics london long lower lunch machine mail main
  maintain maintenance major management manager manual manufacture market marketing master
  material maths matter maximum media member membership mentor message method midwife mind minimum
  minor minute mission mode model modern moment monday month monthly morning motivate motivation
  multiple museum music necessary negotiable net network new news newsletter night nights non
  normal notification notify nurse nursing objective occupation occupational office officer online
  operate operation operations opinion opportunity orchard order organisation organise
  organization organize outcome outdoor overtime overview package page paper paragraph part
  participate particular partnership party passion past patient pay payment payroll peer pension
  percentage perfect perform performance period permission permit phase phd physical piece
  planning platform play player point policy political politician pool portal portfolio position
  positive possible potential power practical practice pressure previous previously price pricing
  principle prior priority problem procedure product production professional proficiency
  proficient program programme programming progress project promote promotion proof property
  proposal prospective proud psychology publication publish purchase purpose qualification
  qualified qualify quality quantity quarter quick quote range rate rating ready reason recently
  recommend recommendation recruit recruiter recruiting recruitment reduce referee reference
  referral referred regular regulation regulatory reject relation release relocate relocation
  remote remotely remuneration repair replace representative reputation resource responsibility
  responsible restaurant restriction retail retire reward risk role rota rule salary sale sales
  sample satisfied saturday schedule scholarship school science scientist scope score screen
  screening script season seasonal sector secure security self sell semester senior sense sentence
  server session shift shop short shortlist signature significant similar site situation size
  skill skilled small social society software solution source space spanish special specialise
  specialism specialist specialize specific spend sponsor sponsorship sport staff stage
  stakeholder standard statement statistics steward stock strategy strength strong student study
  subject success successful successfully suit suitable summary summer sunday superior supervisor
  supply sure survey system table talent target task tax teach teacher teaching team technical
  technician technique technology temporary term test testing text thank thanks theory thought
  threshold thursday time timeline timezone tool top topic total tough tour track trade
  traditional train trainer training transcript transition transport travel treat treatment true
  truth tuesday typical unable uncertain uniform unique university unlimited urgent user usual
  vacancy vacation variety various vehicle vendor version video visa vision voluntary volunteer
  wage warehouse waste water weakness wednesday week weekday weekend weekends weekly weight whole
  wide winter wire workday worker workforce working workplace world x year yearly years young
  youtube
`;
// Months, short forms and the rest of what real forms held.
const MORE = `
  abroad accommodate accommodations advanced advert africa alcohol always america apple applied
  approximate approximately april arab arabia arabic asia attract attracted august australia
  autocomplete autumn baker basic bee beekeeper beginner bend bic biggest bilingual birth
  birthdate birthday blank blog body briefly britain british cairo california canada captcha card
  carry challenge challenging character characters charge charges china chosen collaborate
  collaboration collaborative collapse column comfortable commute commuting compete completion
  complex compliance confident conflict conflicts content conversational convicted cookie cookies
  cross curious custom cvv dd december declaration desired determine dietary difficult digit
  digits disagree discord dismiss dismissed distance dob doc docx dozen dropdown drug dubai eager
  easy eeo eeoc eg egypt eight elected elementary eleven emirates empty england enjoy entitled
  error essential establishment etc eu europe european expand expiration expiry export exposed
  extremely fae fall faq february five fluency footer four france francisco functional gallery
  garnish gcse gdpr germany glad gpa halal half happy harvest header hen hh hir hive honestly hope
  hundred iban ideally identification ie incorrect india inspire inspired intermediate interviewed
  invalid ireland italy january japan jpg july june kb keen kg kilometre km kosher ksa lane lawful
  lawfully lbs learned leaving legally letters love mandatory march max mb meadow meal meetup menu
  mile miles million min missing mm moderately navigation nda neutral nin nine noon noun november
  october ofccp offence offense official offline ok ongoing onsite outreach oven overseas passcode
  passport password pdf pending percent placeholder planet plus pm png podcast politically
  portrait pounds privacy pronouns proudest radius rarely reasonable rehire relatives required
  resign resigned restrictions resume rights riyadh robot roughly routing row rtf san sat saudi
  scotland second seen seldom september seven shelf shirt shoe sidebar simple six slightly sole
  solicitation somewhat sort spain spring ssn stand strongly substance swift symbol taxpayer
  teamwork ten terminate terminated terms third thousand three toggle tongue tree tshirt twelve
  txt uae uk upcoming usa username usually utr vegan vegetarian vs wales wechat words xe xem york
  yy yyyy ze
`;
// Everyday words a question may hold.
const EVERYDAY = `
  access accident admin advice ago agricultural air alone already among animal animate announce
  apart appear applicable approval apron archive arrange arrive arrow article aside asleep assert
  attachment aunt await baby bad badge bag bake ball band basket bath battery beach bean bear beat
  became become bed beer begun bell belt bicycle bike bird bite blanket blind bloom blow boat bone
  bookmark boot bottle bottom bound bowl boy brain bread breakfast bridge bright broken broom
  brother brought brush bucket bus bush butter button buy byte cable cake calculate calendar calm
  came camp candle canvas cap cash cast castle cat catalog catalogue catch cattle caught cause
  cedar ceiling cell centre chain chair chase chat cheap cheese chemical chicken chore chose
  church cinema circle cite clerk cliff climb cloak clock cloth club coal coast coat coffee coin
  cold collar collect color colour comb comfort command common compare comparison concert concrete
  confirmation connection construct corn corner correct correction cotton cough count courage
  cousin cow crane crash cream crop crowd cry cue cup cupboard curtain curve cushion cycle dad
  dairy damage dance danger dark daughter dawn dead deaf dear death deep deer defence dentist
  depend depot depth description desert device dialog dialogue diet dig digest dining dinner dirt
  dirty disclosure discount dish display dive divider doll donkey double doubt draft draw
  drawer drawing dream dress drew drill drink dry duck dull duplicate dust ear earlier earth east
  eat edge egg elbow electric electronic elephant elsewhere embed energy engine enjoyable enough
  envelope escape even evil exact excluded exclusion excuse exercise expense expensive expire
  explanation extension extreme eye face fade fair false fan far fare farmer fashion fat fault
  fear feather feed fence festival fever fight fire fish flag flavour flaw flight float flour flow
  flower fly fold folder foot football forest forget forgive fork fox frame fridge fruit fuel
  funny fur furniture game garage gas gate gather gave gentle gift giraffe girl glass glide glove
  goat gold gone got grain grandfather grandmother grape grass gray green grey grill guess guest
  guitar gun hair hall hammer hand handmade handyman hang harbour harm hat heal heart heat heaven
  hedge held hidden hike hill hole hollow honest honey hook hop horse hot hover hungry hunt hurt
  husband hut ice icon idle ill image import inch input insect install intact interface interrupt
  interval invent invoice iron island jacket jam jar jewel juggle jump kayak kettle keyboard kick
  kilo kite knee knife knit knock lack ladder lady laid lake lamb lamp land laugh launch laundry
  layer lazy leaf leak lean leather leg lemon lend lettuce lid lie lip lipstick liquid lit litre
  load loaf loan lock log login lonely loose lord lose loss lot loud lovely low luck luggage lung
  made magazine map mask mass mat meant meat melt memo memory mend metal migrate milk mill mirror
  mix mixture modal moon motor motto mount mountain mouse mouth mud mum nail narrow nature
  navigate neat neck needle neighbour nerve nest newest noise north nose nut oak object obsolete
  ocean oil old onion orange ordinary outdated outfit outline overall overlay owl owner pack
  packer pain paint pair park parking partial pattern pause peace pen pencil pepper pet phrase
  picnic pie pig pile pillow pilot pine pink pipe plain plane plant plastic plate plenty plumber
  pocket poem poison polite poor popular populate popup pot potato pound powder prayer precede
  predecessor preparation pretty pride priest prince print prison prize prompt propose provisional
  pull pump pupil pure push puzzle queen query questionnaire queue quiet quit radio rail rain
  raise raw readable recover rectangle red redirect ref refresh refusal refuse regional register
  registration reload remind removal rename rent reopen repeat rescue rest restore retain retry
  rice rich ride ring rise river road rob rock roll roof root rope rough round rubber ruin run
  rural rush sad safe safety said sail salad salt sand satellite sauce saving scale scarf scene
  scheme scissors scout scrap scroll sea seat secret seed selection sensor serious setting settle
  sew shade shadow shake shallow shame shape sharp shawl sheep sheet shell shelter shine ship
  shock shoot shore shortcut shout shown shrink shut sick side sight signal silence silk silver
  sing sink sister sit skate ski skin skirt sky sled sleep slept slide slip slope slot slow smell
  smile smoke smooth snake snow soap sock soft soil sorry soul sound soup sour south spade spare
  spell spider spin spirit split spoil spoke spoon spot spray spread square squirrel stairs stamp
  star station stay steal steam steel steep stick stiff sting stomach stone storage storm story
  stove straight strange straw stream stretch strike string strip stripe stuck studio stupid style
  subfolder subtitle sudden sugar sun surf surface surprise swallow sweep sweet swim sword tab tag
  tail tailor taken tall tank tap tape taste taught taxi tea tear television template tennis tent
  textarea theatre thick thief thin thirsty thread throat throw thumb thunder ticket tidy tie
  tight tile till tin tiny tire toe told tomato tomorrow took toolbar tooth torch touch towel
  tower toy tractor tram trap trash tray treasure triangle trick trigger trip tropical trouble
  trousers truck trust tube tune tunnel twice twin tyre ugly umbrella unavailable uncle undo
  unread unsaved unsigned upset upstairs van vegetable veil violin visible voice wake walk wall
  ward warm warn wash watch wave wax weak wealth wear weather wedding weed weigh went west wet
  wheat wheel whenever wherever whichever whisper whistle whoever widow width wife wild wind
  window wine wing wise wool workshop workspace wound wrap wrote yard yesterday zoom
`;
// Countries and the people of some.
const PLACES = `
  abu afghanistan alabama albania alexandria algeria alto amman amsterdam angeles angola argentina
  arizona arkansas armenia atlanta austin austria azerbaijan bahrain bangladesh barcelona beirut
  belarus belgium berlin bolivia bosnia boston brazil bulgaria cambodia cameroon carolina chicago
  chile colombia colorado columbia connecticut croatia cuba cyprus czech dakota dallas delaware
  denmark denver dhabi diego doha dublin ecuador estonia ethiopia finland florida georgia ghana
  giza greece hamburg hawaii houston hungary iceland idaho illinois indiana indonesia iowa iran
  iraq islands israel jeddah jersey jordan jose kansas kazakhstan kentucky kenya korea kuwait
  lanka latvia lebanon libya lisbon lithuania los louisiana luxembourg madrid maine malaysia malta
  manchester maryland massachusetts melbourne mexico miami michigan milan minnesota mississippi
  missouri moldova montana montreal morocco munich nebraska nepal netherlands nevada nigeria
  norway ohio oklahoma oman oregon oslo pakistan palestine palo paris pennsylvania peru
  philippines poland portugal prague qatar republic rhode romania rome russia rwanda seattle
  senegal serbia singapore slovakia slovenia somalia sri stockholm sudan sweden switzerland sydney
  syria taiwan tanzania tennessee texas thailand tokyo toronto tunisia turkey uganda ukraine
  uruguay utah vancouver venezuela vermont vienna vietnam virginia warsaw washington wisconsin
  wyoming yemen zambia zealand zimbabwe zurich
`;
// Languages.
const TONGUES = `
  albanian armenian bengali bosnian bulgarian burmese cantonese catalan chinese croatian danish
  dutch estonian farsi filipino finnish greek gujarati hebrew hindi hungarian icelandic indonesian
  irish italian japanese khmer korean latvian lithuanian malay mandarin marathi norwegian pashto
  persian polish portuguese punjabi romanian russian serbian slovak slovenian somali swahili
  swedish tagalog tamil telugu thai turkish ukrainian urdu vietnamese welsh zulu
`;

// Words of an employer's own questions, as why the person applies and what they did.
const QUESTIONS = `
  accordance according accuracy accurately achievements acquaintance acquire actively actual
  actually adapt adjust ads affect affirm aim align alike amazing ambition anonymous anonymously
  anticipate anticipated anybody appeal approve arbitration armed aspect assigned assume asterisk
  attempt auditory automate automatic automatically aware awareness backend behave belief big
  billboard biodata bit broad broader built campus candidacy careful carefully center champion
  chronic clarify clearly closely cognitive com combine comma commerce commit committed committee
  component confidential confidentiality consideration console constant consult contingent
  convince core correctly crucial deeply demand demo demographic despite difference difficulty
  disqualify due easily eastern economy effect efficient element emotional encourage encouraged
  enjoyed enthusiastic especially establish evaluate exactly exception explore extent failed
  failure feature felt filter finally fix frequently frontend frustrating fully fun gain
  generation goals grew grown guardian guideline habit happen helpful hesitate hub huge ideas
  implement impressive improvement inclusion inclusive increase independently informed
  institutional interesting introduce investigate involve involved judge kept learnt lessons lgbtq
  lgbtqia likely located manner marked meaningful measure mental met miss mistakes mobility module
  motivated natural nearby nobody notable obstacle obvious occasion okay omission optimize
  overcome ownership pace paid passionate perceived perhaps personally perspective pre prioritize
  produce productive promise put quickly racial react reader real realistic receipt recovery
  reflect reliability reliable repo represent resolve respect retention routine serve signed
  smoothly speed strengths stress structure struggle substantially succeed suggestion superpower
  surrounding symmetry tech tend theme thrive throughout tradeoff tricky typically understood
  useful valuable values vary virtual visual weaknesses willing win withdraw workflow worst worth
`;

export const ENGLISH_WORDS: ReadonlySet<string> = new Set(
  [LITTLE, ASKING, PERSON, WORK, MORE, EVERYDAY, PLACES, TONGUES, QUESTIONS].flatMap((list) =>
    list.trim().split(/\s+/),
  ),
);
