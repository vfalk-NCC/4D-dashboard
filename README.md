# 4D-dashboard – insticksprogram för Trimble Connect

Ett fristående insticksprogram (Extension) som visar en översikt och
nyckeltal för produktionsplaneringen. Läser samma datalager (filerna
`plan_items.json` och `plan_item_comments.json` i det privata repot
`vfalk-NCC/4D-data`) som **4D-planering** skriver till – och skriver
aldrig något till dem själv. Dashboarden skriver däremot till egna,
separata filer (milstolpar, bemanning, leveransplan, säkerhet,
besiktningar, hinder) via små formulär i respektive panel – se "Vad det
gör" nedan för detaljer. Bygger på **Trimble Connect Workspace API**
(https://developer.trimble.com/docs/connect/workspace-api/).

## Snabbguide – alla funktioner

En kort översikt över vad du hittar var. Samma lista finns överst i appen (📚 *Guide – alla funktioner*) och i en längre guide (`docs/guide.html`, öppnas med länken i guiden). Detaljer finns i avsnitten "Vad det gör" och "Nyare funktioner" längre ner.

| Område | Funktioner |
| --- | --- |
| **Gantt-schema** | Staplar/Tavla, period (2 v/4 v/3 mån/Allt/eget), gruppera, färga efter, filter, sök, baseline, verkligt, pilar, hovring, Ctrl-markering, Uppdatera, Helskärm, Dölj knappar, utskrift (A4/A3) |
| **3D i Trimble Connect** | Lägen **Alla · Kopplade · Okopplade · ⏱ Tid**, dragstreck över Gantten, färger och opacitet per status, Klart-opacitet, Kommande, Pulsera pågående, Markera pågående, Läs in modeller, Bubblor |
| **Redigera** | Dra/dubbelklicka, Väntar på med glapp, ＋ Aktivitet, Temporär, Rivning, Egen färg efter slut, Objekt i aktiviteten, resurser, ångra |
| **Powerproject** | Import i 4D-planering; **Exportera till Powerproject** (MS Project-XML med mall) |
| **Video editor** | Kameravyer på datum, provbilder, förhandsvisning, rendering upp till 4K med grafik |
| **Mängdavtagning** | Betong (m³), form (m²), längd, vikt ur modellen; jämförelse mot mängdförteckningen (Excel); CSV |
| **Övriga block** | Översikt, Statusfördelning, Framdrift, Kommande veckor, Försenade, S-kurva, Cykeltid, Resurskurva, Milstolpar, Bemanning, Leveranser, Säkerhet, Kvalitet, Hinder, Väder, Kommentarer |
| **Export** | Excel, Kalender (.ics), PDF |
| **Samspel** | Dashboardens Gantt har företräde i TC:s 3D-vy mot 4D-planering |

## Vad det gör

- **Översikt**: en KPI-rad högst upp – totalt antal objekt, andel klara,
  andel försenade, genomsnittlig framdrift och antal ej planerade objekt.
- **Statusfördelning**: ett stapeldiagram med antal (och andel) objekt per
  status – samma statusar och färger som i 4D-planering, så de två
  apparna känns igen som en helhet.
- **Filtrering**: tre filter (område, aktivitet, entreprenör) längst upp
  som styr hela sidan – KPI:er, statusfördelning och framdriftspanelerna
  räknas om direkt i webbläsaren, utan ny hämtning från databasen.
- **Framdrift per område** och **Framdrift per entreprenör**: två paneler
  med horisontella staplar som visar genomsnittlig framdrift (%), antal
  objekt och antal försenade per grupp.
- **Kommande veckor**: en lookahead-tabell (denna vecka + två veckor
  framåt) som visar hur många objekt som ska starta respektive vara
  klara varje vecka, samt hur många av de sistnämnda som redan ligger
  som försenade. Bygger på `start_date`/`end_date` i `plan_items`.
- **Försenade objekt**: en lista sorterad på flest dagar över planerat
  slutdatum längst upp. Baseras på `end_date` jämfört med dagens datum
  (inte bara statusfältet), så listan fångar även objekt vars status
  inte hunnit uppdateras manuellt.
- **Framdrift över tid (S-kurva)**: en kurva med två linjer – "Planerat"
  (andel objekt vars slutdatum har passerat, vecka för vecka) och
  "Utfall" (genomsnittlig verklig framdrift, hämtad ur den nya tabellen
  `plan_item_progress_history`). Historiken fylls på helt automatiskt av
  en databastrigger i 4D-planering, så dashboarden bara läser den.
- **Milstolpar**: en lista (t.ex. "Stomresning klar", "Tätt hus") med
  måldatum, en kryssruta för att markera klar och ett litet formulär för
  att lägga till nya. Förfallna, ej klara milstolpar flaggas rött.
  Skriver till `plan_milestones`.
- **Bemanning**: ett rutnät med antal personer per entreprenör för denna
  vecka och de två kommande, med ett litet formulär för att
  registrera/uppdatera bemanningen per vecka. Skriver till
  `plan_staffing`.
- **Leveransplan**: en lista över planerade leveranser (beskrivning,
  leverantör, entreprenör, område, datum, status) med ett formulär för
  att lägga till nya. Skriver till `plan_deliveries`.
- **Säkerhet**: en logg över tillbud, olyckor, skyddsronder,
  riskobservationer eller valfri egen kategori (typen är fritext med
  förslag, inte en låst lista), med allvarlighetsgrad, ett valfritt
  bifogat PDF/bild och ett formulär för att registrera nya händelser.
  Skriver till `plan_safety_events`.
- **Kvalitet & besiktningar**: en logg över besiktningar (egenkontroll,
  besiktning, slutbesiktning, myndighetsbesiktning eller valfri egen
  kategori) med resultat (godkänd/anmärkning/underkänd), valfritt
  bifogat PDF/bild och valfritt kopplad till ett specifikt objekt.
  Skriver till `plan_inspections`.
- **Väder**: aktuellt väder och en 4-dagarsprognos från
  [Open-Meteo](https://open-meteo.com/) (gratis, ingen API-nyckel),
  baserat på koordinater som anges i inställningarna. Ingen egen fil –
  koordinaterna sparas lokalt i webbläsaren, precis som GitHub-token:en.
- **Lösenordsgrind**: extensionen visar "Du har ej åtkomst" tills rätt
  lösenord anges (se avsnittet i 4D-planerings README). Enbart en enkel
  klientsidesspärr, inte riktig säkerhet.
- **Senaste kommentarer**: ett flöde med de senaste kommentarerna från
  `plan_item_comments` (samma tabell som kommentarerna i 4D-planering),
  för objekt som matchar den aktuella filtreringen.
- **Uppdatera-knapp** (↻) i headern hämtar senaste data på begäran; sidan
  visar även när den senast uppdaterades.
- **Kalenderexport (.ics)**: knappen "Kalender ⤓" i headern laddar ner
  milstolpar och leveransplan som en `.ics`-fil (heldagshändelser), redo
  att importera i Outlook eller Google Kalender. Ren nedladdning – ingen
  delningslänk eller levande koppling, samma GitHub-token som resten av
  appen behövs inte av mottagaren.
- **Cykeltidsanalys**: en panel som jämför planerad varaktighet (start-
  till slutdatum) mot verklig varaktighet per aktivitet, för klarmarkerade
  objekt med start-, slut- och verkligt avslutsdatum ifyllda. Visar
  snittavvikelsen i dagar och antal objekt per aktivitet, störst avvikelse
  överst – en indikation på vilka aktiviteter som systematiskt tar längre
  (eller kortare) tid än planerat. Verklig varaktighet räknas från
  **Verklig start** (fylls i valfritt i 4D-planering, se dess README) när
  den finns – annars faller den tillbaka på planerat startdatum som en
  ungefärlig proxy. Metaraden för varje aktivitet visar hur många av
  objekten som räknats med en riktig verklig start (t.ex. "3 av 5 med
  verklig start"), så du ser direkt hur tillförlitlig siffran är och kan
  avgöra om det är värt att börja fylla i Verklig start mer konsekvent.
- **Excel / Powerproject** (Victors önskemål 2026-10-06): växeln överst visar
  antingen 4-veckorsplaneringen från Excel eller tidplanen från Powerproject
  (importeras i 4D-planering → Import & verktyg, sparas i `projects/<id>/pp/`).
  Bara planeringens egna tabeller (aktiviteter, delaktiviteter, kommentarer,
  historik) byts – milstolpar, leveranser, hinder m.m. är gemensamma. Valet
  sparas i webbläsaren.
- **Tavlan på en rad och beroenden** (Victors önskemål 2026-10-06): lapparna
  är kompakta – statusprick, namn, aktivitet/entreprenör och datum i grått på
  en rad, framdriften som en tunn linje i underkanten ("En rad" kan slås av).
  En lapp som är för kort för sin text (t.ex. en endagsaktivitet) får en ljus
  förlängning till höger med namn och aktivitet; den färgade delen är fortfarande
  exakt aktivitetens längd och tavlan håller platsen fri.
- **Baseline** (Victors önskemål 2026-10-06): kryssrutan "Baseline" visar
  baseline-datumen (baseline_start_date/baseline_end_date) som en grå stapel under
  den planerade, och på tavlan som en grå linje under lappen med hur mycket den
  flyttats (+5 d / −2 d). Baseline sätts vid importen i 4D-planering (förra
  importen, en Powerproject-baseline .ppb, eller Excels Plan. start/slut);
  `plan_baseline.json` säger varifrån och visas i förklaringen.
  Färgen är valbar (förvalt gul). På tavlan går en streckad länk från
  baseline-linjen till lappen; pekar man på en lapp lyfts dess baseline fram och
  de andra tonas ned, pekar man på en linje får lappen en ram.
  Namngivna baselines (t.ex. Kontraktstidplan + Rev 1 – ÄTA 12, se
  `plan_baselines.json`): välj vilken som visas och jämför mot en andra
  samtidigt (tunnare linje/stapel i egen färg).
  "Bara ± dagar" (syns när Baseline är på): bara förskjutningen (+5 d / −2 d) på
  aktiviteterna, utan baseline-linjerna.
- **Helskärm** (⛶ i Gantt-schemats verktygsrad): panelen fyller skärmen – webbläsarens
  helskärm om Trimble Connect tillåter det, annars hela tilläggets yta. Esc stänger.
  "☰ Dölj knappar" (uppe till höger i panelen, även utanför helskärm) gömmer alla
  verktygsrader – bara färgförklaringen och schemat syns; valet sparas.
- **Sök** (🔍 i Gantt-schemats verktygsrad): område, aktivitet, namn eller entreprenör; flera
  ord = alla ska finnas, å/ä/ö spelar ingen roll; visar "N av M"; Esc rensar.
- **Modellen ↔ schemat**: klick på en kopplad aktivitet markerar och zoomar in objekten i TC;
  markerar man objekt i modellen ramas deras aktiviteter in i schemat (scrollar dit, pulserar,
  fäller ut hopfällda grupper, "Visa" om de ligger utanför perioden). Bara när schemat syns.
- **Pilar** (kan släckas): kopplingarna som mjuka kurvor i staplar och tavla; den hovrade
  aktivitetens pilar lyser, röd streckad = efterföljaren startar innan föregångaren är klar.
  När man drar (Redigerbar) glider beroende aktiviteter med och pilarna följer – Shift = utan.
- **＋ Aktivitet** / högerklick "Ny aktivitet efter den här": egen aktivitet med samma uppbyggnad
  som de importerade (område, aktivitet, entreprenör, datum, framdrift, väntar på). Märks
  "Egen" (origin manuell) – Powerproject-importen rör den inte. Ångra direkt efteråt.
- **Hovring**: aktiviteten lyfts mjukt, och den närmaste kopplade aktiviteten bakåt
  (föregångaren som slutar senast) och framåt (efterföljaren som startar först) – högst
  en åt varje håll – pulserar diskret med etiketten "◀ Före" / "Efter ▶".
  Högerklicka en lapp för att se vad den väntar på och vad som följer den,
  ta bort ett beroende med ✕ eller lägga till ett med "Väntar på…"/"Följs
  av…" och ett klick på den andra lappen (kräver Redigerbar). Startar lappen
  innan föregångaren är klar erbjuds en flytt till dagen efter. Cirkulära
  beroenden stoppas. Sparas som `depends_on` (samma som 4D-planering) och går
  att ångra.
- **Skriv ut Gantt-schemat** (🖨 Skriv ut i schemats verktygsrad, Victors
  önskemål 2026-10-06): välj papper (A4/A3) och riktning, sedan skrivs
  schemat ut – eller sparas som PDF – med rubrik (projekt, vy, gruppering,
  period, filter), statusförklaring, tidshuvudet överst på varje sida och
  sidnummer. Staplarna anpassas till sidbredden; tavlan delas i perioder om
  några veckor så att lapparna går att läsa, och en lapp som fortsätter i
  nästa period märks med ◂/▸. Hopfällda grupper kan tas med. Skärmens
  inställningar (zoom, period, redigerbart läge) påverkas inte.
- **Gantt-schema**: en rad per objekt (planerat start- till slutdatum),
  läsbarhetsuppdaterat 2026-09-17 (och en gång till samma dag efter
  feedback om att det fortfarande var svårläst). Tidsaxeln visar månads-
  och veckogridlinjer, veckonummer, helgskuggning (lör-sön) och en tydlig
  "Idag"-linje – alla tre hålls medvetet dämpade/bakgrundstysta så de inte
  konkurrerar med staplarna om uppmärksamheten. Varje stapel har en fast,
  alltid synlig bottenfärg, en heldragen kant i statusfärgen (bär
  identiteten, syns även för ljusa statusfärger) och en solid fyllning som
  motsvarar objektets framdrift i procent, samt en tunn ring i panelens
  egen bakgrundsfärg som lyfter den från rutnätet bakom. Staplar har en
  minsta synlig bredd så att även korta delaktiviteter (någon enstaka dag)
  inte försvinner helt vid utzoomning. En hover-/tabb-tooltip visar status,
  datum, framdrift och entreprenör (ersätter webbläsarens inbyggda
  title-rutor), och en färgförklaring ovanför visar statusarna samt vad
  verkligt/helg/idag betyder. Objekt med sparade delaktiviteter (från
  4D-planerings "Koppla markering") har en utfällbar pil som visar
  delaktiviteterna som egna, mindre staplar under objektet; klick på ett
  objektnamn markerar det i 3D-modellen (där koppling finns). Kryssrutan
  "Visa verkligt" lägger till en extra, randig stapel med verklig
  start/avslut bredvid den planerade – bara för objekt som har **båda**
  fälten ifyllda i 4D-planering (av som standard). Toolbaren låter dig
  gruppera raderna (Område/Entreprenör/Aktivitet, med hopfällbara
  grupphuvuden), sortera (Startdatum/Entreprenör/Status/Namn), växla
  radtäthet (Kompakt/Bekväm) och zooma in/ut (med horisontell scroll vid
  inzoomning) – och "Visa från/till" låter dig begränsa vilket
  datumintervall som visas (objekt helt utanför intervallet döljs, med en
  hint om hur många). Objekt-, delaktivitets- och gruppnamnen är
  fastklistrade i vänsterkanten och förblir alltid synliga även när man
  skrollar i sidled i inzoomat läge. Alla dessa inställningar (utom "Visa
  verkligt", som medvetet alltid är av vid sidladdning) sparas i
  webbläsaren och gäller vid nästa besök. Delaktiviteter har ännu inga egna
  verkliga datum, så de
  visas alltid bara med sin planerade stapel.
  **Beroenden** (Victors förfrågan 2026-09-21): ett objekt kan i
  4D-planering ("Koppla markering" → "Beroenden") sättas att bero på ett
  eller flera andra objekt (t.ex. "Gjutning Pelare A" beror på "Formning
  Pelare A"). Ett objekt vars beroende inte är klarmarkerat OCH vars
  (verkliga, annars planerade) slutdatum krockar med objektets egen
  planerade start får en varnande streckad ring i Gantt-schemat – en
  konkret, synlig konsekvens av förseningen, inte bara "har ett beroende".
  Ett 🔗/⚠-märke i objektnamnet går att klicka (eller klicka själva
  stapeln) för att highlighta hela kedjan (alla uppströms- och
  nedströms-objekt, transitivt) och tona ned resten av schemat; hover-
  tooltipen visar alltid både "Beroende av" och – minst lika viktigt –
  "Blockerar" (vilka objekt som drabbas om DET HÄR blir försenat). Cykler
  (A beror på B som beror på A) går inte att skapa – skyddas redan i
  sökrutan i 4D-planering.
  **Redigerbar Gantt**: kryssrutan "Redigerbar (dra för att schemalägga
  om)" i verktygsraden gör huvudstaplarna dragbara direkt i dashboarden –
  dra i mitten för att flytta hela objektet, eller i vänster-/högerkanten
  för att bara ändra start- respektive slutdatum. Sparas direkt till
  samma `plan_items.json` som 4D-planerings formulär skriver till (och
  loggar en baseline-historikrad, se Planstabilitet nedan) – schemat är
  alltså inte längre strikt read-only, men fortfarande av som standard så
  ett oavsiktligt klick aldrig råkar flytta något. Ett vanligt klick (utan
  att dra) highlightar beroendekedjan som vanligt, oavsett om redigerbart
  läge är på eller av.
- **Statusfärger** (i inställningarna, kugghjulet): de sex statusfärgerna
  (Ej planerad/Planerad/Pågående/Försenad/Klar/Pausad) går att byta ut mot
  egna via en färgruta per status – ändringen syns direkt i Gantt-schemat,
  cirkeldiagrammet och statusfördelningen, utan att behöva klicka Spara.
  Sparas i webbläsaren och gäller vid nästa besök. "Återställ
  standardfärger" nollställer alla sex till de ursprungliga.
- **Resurstimmar (planerat)**: ett enkelt planeringsunderlag som fördelar
  varje objekts – eller, om objektet har delaktiviteter, varje
  delaktivitets – "Uppskattade timmar" (fylls i i 4D-planering) jämnt
  över dess datumintervall och summerar timmarna per vecka och
  entreprenör, ungefär som ett bemanningsschema. Objekt utan ifyllda
  timmar och/eller datum räknas inte med (en hint visar hur många). Visar
  bara planerad tidsåtgång i denna omgång, ingen jämförelse mot verkligt
  nedlagd tid ännu.
- **Bevakningsbanner** (Victors förfrågan 2026-09-21, "ingen
  bevakning/notiser"): en alltid synlig rad direkt under headern (ovanför
  filtren) som sammanfattar försenade objekt, passerade eller snart
  förestående milstolpar (tröskeln ställs in i inställningarna, standard 7
  dagar) och objekt som riskerar försening pga ett beroende – grön bock om
  allt ser bra ut, annars klickbara varningsrutor som scrollar dig direkt
  till rätt panel. Det här täcker "se det direkt när man öppnar appen"; för
  en riktig ping UTAN att behöva öppna dashboarden alls finns nu även ett
  schemalagt GitHub Actions-jobb i `4D-data`-repot som mejlar dig
  automatiskt (och valfritt kan posta till Slack/Teams/Discord via en egen
  webhook-hemlighet) – se `BEVAKNING_SETUP.md` i det repot.
- **Planstabilitet** (Victors förfrågan 2026-09-21, "ingen baseline"): en
  ny panel som visar hur mycket varje objekts start-/slutdatum har flyttats
  sedan de först planerades (t.ex. "Start: 2026-03-01 → 2026-03-15") och
  hur många gånger – till för att hitta de kroniskt instabila delarna av
  projektet, inte bara "planerat vs verkligt" för ett enskilt objekt.
  Bygger på en ny historikfil, `plan_item_baseline_history.json`, som
  fylls på automatiskt varje gång ett datum ändras (i 4D-planerings
  formulär ELLER via en drag-omschemaläggning här i dashboarden) – exakt
  samma mönster som den befintliga framdriftshistoriken
  (`plan_item_progress_history.json`).
- **Synliga block**: i inställningarna (kugghjulet) kan du bocka ur vilka
  block som ska visas i dashboarden. Ett urbockat block försvinner direkt
  och tas heller inte med i PDF-exporten (utskriften) – och för de block
  som har en egen Excel-fil (Cykeltidsanalys, Milstolpar, Bemanning,
  Leveransplan, Leveransplan handlingar, Hinder, Säkerhet, Besiktningar,
  Väder) utesluts den filen ur Excel-exporten också. Den grundläggande
  objektlistan (planeringsobjekt) hör inte till något enskilt block och
  tas alltid med. Valet sparas lokalt i webbläsaren.

Alla filer som paneler ovan använder (`plan_item_progress_history.json`,
`plan_item_baseline_history.json`, `plan_milestones.json`,
`plan_staffing.json`, `plan_deliveries.json`,
`plan_document_deliveries.json`, `plan_safety_events.json`,
`plan_inspections.json`, `plan_blockers.json`,
`plan_blocker_comments.json`) skapas automatiskt av `github-storage.js`
första gången något skrivs dit för ett projekt – inget separat
migreringssteg krävs. Fram tills dess visar panelerna bara sina tomma
lägen (dashboarden hanterar det utan att krascha).

Bilagorna (PDF/bild) på Säkerhet och Kvalitet & besiktningar lagras som
binärfiler i samma privata repo, under
`projects/<projekt-id>/attachments/<safety|inspections>/` – ingen
separat uppsättning krävs, det fungerar med samma GitHub-token som
resten av datan.

## Högupplöst foto med bubblor (december 2026)
**Foto med bubblor** tar nu bilden ur Trimble Connect i 2×, 3× (standard) eller 4× TC-vyns storlek, t.ex. ca 6000×3900 px från en vanlig skärm.
- Kameran står kvar på samma punkt och vrids mot en ruta i taget med smalare synfält (parallellvy: flyttas i sidled med mindre orthoSize). Rutorna överlappar och sätts ihop exakt, eftersom en vridning runt kamerans punkt är en ren homografi. TC:s navigeringskub kommer inte med.
- Varje gång mäts bildens geometri (brännvidd och mittpunkt) med två provbilder, och rutornas zoom finmäts ruta mot ruta. Fotomotorn går förbi "3D-styrning av" (model-guard) för sina egna kamerarörelser.
- Efteråt jämförs den hopsatta bilden (förminskad) med vanliga fotot. Avviker den visas den ändå, med en varning om att kontrollera skarvarna på ⓘ-raden.
- **Spara PNG** sparar förlustfritt men mindre (`docs/png-compact.js`: RGB utan alfa, bästa radfilter, zlib): samma pixlar, ofta ca 40 % mindre fil.
- **Spara JPG** (kvalitet 95 %): ser likadan ut som PNG men är ca en sjättedel så stor (8000×5200 px: ca 5 MB mot 27 MB förlustfri PNG).
- Kameraknappen öppnar nu fotot direkt i SketchUp-lägesbilden (knappen **Gamla redigeraren** där, eller `localStorage['4ddash-phb-ui'] = 'tc'`, ger den tidigare bildredigeraren). **Interaktiv HTML** sparas som fil ("+ flik" lägger vyn i en befintlig interaktiv lägesbild).
- **IFC ⤓** (sidhuvudet) och **IFC som i TC…** (lägesbilden): allt som syns i 3D-vyn just nu blir en sammanslagen IFC-fil. Modellerna hämtas från TC i den version som visas (REST-API:t, användaren godkänner behörigheten en gång), de synliga objekten plockas ut (`ifcSubset`, kopierad från 4D-planering), färgerna kommer ur vyns presentation eller de färger dashboarden satt, och olika längdenheter räknas om till den största modellens. Kod: `docs/ifc-tc-export.js`. Test: `test/test_ifc_tc_export.js` (geometrin jämförs med web-ifc om det finns) och `test/test_ifc_tc_flow.js`.
- **Lägesbild (SketchUp-design)** öppnar fotot i SketchUp-tilläggets egen lägesbild (`docs/lagesbild/lagesbild.html`, hämtas ur NSV-SketchUp med `python3 tools/lagesbild_fran_sketchup.py ../NSV-SketchUp`). Samma bubbeldesigner, lista med mini-Gantt, färgförklaring, titel, loggor, QR, beroenden, milstolpar, egna bubblor, låsta lägen och SVG. `docs/lagesbild-host.js` ersätter SketchUps callbacks: fotot och "Ny bild från TC-kameran" kommer ur TC (högupplöst), vyerna sparas med TC-kameran i webbläsaren, "Hela TC-fotot" ger full upplösning. Ritningslayout, interaktiv HTML, IFC och jämförelse mot tidigare tidplan finns bara i SketchUp än. Test: `test/test_lagesbild_tc.js`.
- **⧉ Egen flik** i bildredigerarens nedre rad lyfter ut redigeraren till en egen webbläsarflik (t.ex. på en andra skärm). Koden körs kvar i tillägget, så "Ta om", vyer och TC fungerar; stängs fliken flyttas redigeraren tillbaka med allt kvar. **⧉ Tillbaka** flyttar tillbaka. Test: `test/test_photo_popout.js`.
- Välj upplösning under **Allmänt › Upplösning på fotot**, **Ta om** tar om fotot från samma kamera och behåller bubblorna. Ca 0,5–1 s per ruta, Esc avbryter. Kameran i TC ställs tillbaka efteråt.
- Kod: `docs/photo-hires.js`, test: `test/test_photo_hires.js` (låtsas-TC som ritar en 3D-scen, jämförs med facit i N× storlek).

## Nyare funktioner (oktober 2026) – så använder du dem

### 3D-lägen i Gantten
Raden **3D** ovanför Gantten styr vad som visas i Trimble Connects modell (ett läge i taget):
- **Alla** – modellen rörs inte.
- **Kopplade** – bara det som är kopplat till de aktiviteter som visas (följer sök och filter). *Bara dessa* i Ctrl-raden visar bara de markerade.
- **Okopplade** – det kopplade döljs, bara det okopplade visas.
- **⏱ Tid** – läget ett visst datum. Det som inte startat är släckt (kryssa *Kommande* för att visa det i kommande-färgen).
**Läs in modeller** läser in alla modeller som aktiviteterna är kopplade till. **Uppdatera** läser om data (ikonen snurrar).

### Tidsraden (⏱ Tid)
- **Dragstreck** över Gantten: dra det, eller använd reglaget, datumet, *Idag* och ▶. **Från/Till/Auto** sätter spannet. 3D uppdateras i realtid.
- **Färger** för pågående, försenad, klart och kommande, och **opacitet per status** (reglage bredvid färgen, 0 = osynligt). **Klart** styr hur synligt färdigt arbete är. Aktiviteter kan ha *Egen färg efter slut*.
- **Pulsera pågående** (▾: färger, hastighet, stil, styrka) och **Markera pågående** (TC:s egen markering).
- **Sammanfattning**: *N klara · N pågår · N försenade · N kvar* och *N i 3D*.
- Tidslinje-ikonen vid *Helskärm*/*Dölj knappar* slår på dragaren även när knapparna är dolda.
- **Fasreglerna** (samma som 4D-planering): pågående kräver minst 1 % framdrift, annars försenad; före planerad start är aktiviteten *planerad* (även om den har framdrift idag, för tidigare datum); Temporär syns bara mellan start och slut; Rivning syns före start och försvinner efter slut.

### Markera flera, bubblor
- **Ctrl/Cmd-klick** på flera aktiviteter markerar dem (alla objekt i varje aktivitet). Raden *Visa i 3D* / *Bara dessa* / ✕ visas; Esc rensar.
- **💬 Bubblor**: en info-bubbla per aktivitet vid dess objekt (namn, datum, framdrift, område, aktivitet). TC ritar bara text utan ruta, så raderna är korta och färgade efter läge, med en linje ner till objektet. ⚙ väljer vilka och vilka fält.

### Redigera aktivitet
Dubbelklicka en lapp/stapel. Förutom namn, område, entreprenör, datum, framdrift och *Väntar på*: under **Avancerat** finns resurser, **Temporär**, **Rivning** och **Egen färg efter slut** (färg + opacitet). **Objekt i aktiviteten** listar objekten – klick markerar och zoomar i TC, ✕ tar bort bara det objektet (efter fråga). Fönstret scrollar och ryms i bilden.

### Exportera till Powerproject
⇪ i Gantt-raden: välj *egna*, *markerade*, *de som visas* eller *alla* aktiviteter. Området blir sammanfattningsrader. Powerproject godtar bara en fil byggd på en mall från Powerproject: exportera en liten tidplan där (*Exportera till Microsoft Project® XML*) och välj den som mall – den sparas i webbläsaren. *Ta med föregångare* låter beroenden följa med (länkar utanför exporten utelämnas). Resurser är valfria. Din Powerproject-fil ändras aldrig.

### Video editor
Blocket under Resurskurvan gör en film av tidplanen på TC-modellen:
1. **Kameravyer**: flytta kameran i TC, välj datum, *＋ Lägg till vy från kameran*. Kameran glider mellan vyerna (jämnt per bild); före första och efter sista står den still.
2. **Film**: Från/Till, Längd, Bilder/s, **Upplösning** (som TC-vyn, 1080p, 1440p, 4K), **Kvalitet** (Normal/Hög/Max), Väntetid (minst 100 ms). Grafik: datumskylt (veckan rullar), Pågår nu per område, förloppsring, milstolpsrubrik, tidslinje med månader/veckor/dagar – samma som i 3D-editorn.
3. **Provbild**: reglaget *Bild* (och ◀ ▶) hoppar TC-vyn till bildens kamera och datum (*Visa i TC*). *Provbild på vald bild* eller *på varje vy*; samlas, kan förstoras och sparas som PNG.
4. **Förhandsvisa** och **Rendera video**: bilderna tas en i taget (tar minuter) och sätts ihop till en MP4/WebM som sparas på datorn. Bäst resultat med en stor TC-vy.

### Mängdavtagning
Blocket under Video editor tar fram mängder ur modellen (TC:s egenskaper via `getObjectProperties`, t.ex. *Calculated Geometry Values → Volume*):
- **Urval**: det som visas i Gantten / hela planen / markering i TC. **Läge**: *Klara* vid ett datum (Ganttens regel) eller alla.
- **Mängdslag**: Betong (m³), Form (m²), Längd (m), Armering (kg). Enheten (m³/mm³, m²/mm²) kontrolleras mot objektens mått.
- **Summera** rader efter valfri egenskap (t.ex. *Product Object Type*), område, aktivitet eller entreprenör; kolumner valfritt; textfilter. Klick på en rad markerar i TC. **CSV** exporteras för Excel.
- **Jämför mot mängdförteckningen**: välj Excel-filen (läses i webbläsaren, ändras aldrig). Koppla *typ → post* (förslag, t.ex. Basic Wall → ESE.21) och *område → byggnad* (förslag efter namn och områdeskod); valen sparas. Tabellen visar Kontrakt, Prognos, Modell klar, Modell totalt, Klart av prognos och Kvar per post och byggnad, med färgmarkering vid avvikelse. "Modell totalt" är objekten som är kopplade i planen.

### Samspel med 4D-planering
Dashboardens Gantt har högsta prioritet i TC:s 3D-vy. Medan ett 3D-läge (Kopplade, Okopplade, Tid) är på skriver 4D-planering inget automatiskt till modellen, och dess tidslinjereglage flyttar Tid-lägets datum här. Kommunikationen sker via en gemensam kanal (`BroadcastChannel "4d-gantt-link"`, filen `planning-link.js`) och kräver att båda ligger på samma adress.

### Opacitet, Resurskurva m.m.
Resurskurvan (resurser per vecka) och övriga block finns kvar som tidigare. Se `docs/guide.html` för en sida per område.

## Arkitektur

```
docs/     -> Frontend som körs inuti Trimble Connect (sidopanel)
             index.html + app.js + github-storage.js + style.css + manifest.json
             Hostas gratis via GitHub Pages direkt från DETTA (publika) repot.
```

```
Trimble Connect (3D-visare)
   -> docs/ (statiska filer på GitHub Pages, gratis, direkt från repot)
        -> GitHub Contents API (läsning + skrivning) mot det PRIVATA
           repot vfalk-NCC/4D-data
```

Ingen egen databas krävs – dashboarden pratar mot exakt samma privata
`4D-data`-repo som 4D-planering redan har satt upp, med egna JSON-filer
per projekt (se "Vad det gör" ovan). Se **4D-planering**s README för
hela bakgrunden till den här arkitekturen (varför två repon, hur
GitHub-token:en fungerar) om den inte redan är bekant.

## Kom igång

### 1. Skapa ett nytt GitHub-repo

1. Skapa ett nytt, tomt repo på GitHub, t.ex. `4D-dashboard`.
2. Pusha upp den här mappens innehåll till `main`-branchen.

### 2. Publicera frontend (GitHub Pages)

Precis som 4D-planering är det här en helt statisk webbsida, så den
hostas gratis direkt från repot:

1. Gå till repots **Settings → Pages**.
2. Under **Build and deployment**, välj **Deploy from a branch**.
3. Välj branch `main` och mapp `/docs`, spara.
4. Efter någon minut är sidan live på
   `https://<ditt-github-användarnamn>.github.io/4D-dashboard/`.
5. Uppdatera `url` i `docs/manifest.json` om adressen skiljer sig från
   den som redan står där.

### 3. Koppla dashboarden till datalagret

1. Öppna projektet i Trimble Connect for Browser och aktivera
   extensionen (se steg 4 om den inte redan är tillagd).
2. Om lösenordsgrinden visas ("Du har ej åtkomst"): ange lösenordet.
3. Klicka på kugghjulet (⚙) uppe till höger i panelen.
4. Klistra in **samma** GitHub-token som du använder i 4D-planering (se
   `GITHUB_TOKEN_SETUP.md`). Vill du även visa väder, ange projektets
   latitud/longitud i samma dialog (valfritt, används bara av
   väderpanelen).
5. Klicka **Spara**. Varningen om saknad token ska försvinna och
   KPI:erna fyllas i.

### 4. Registrera extensionen i Trimble Connect

1. Öppna projektet i Trimble Connect for Browser.
2. Inställningar → Extensions.
3. Ange manifest-URL:en, t.ex.
   `https://<ditt-github-användarnamn>.github.io/4D-dashboard/manifest.json`,
   och lägg till.
4. Aktivera extensionen under "Custom Extensions".

## Vidareutveckling

De sju funktionerna ovan (S-kurva, milstolpar, bemanning, leveransplan,
säkerhet, kvalitet/besiktningar, väder) är byggda. Kvarstående, öppna
uppslag:

- **"Planerat"-formeln i S-kurvan** är en enkel första version (andel
  objekt vars slutdatum har passerat). Går att förfina senare, t.ex.
  genom att vikta objekt olika efter storlek/omfattning istället för att
  räkna dem lika.
- **Milstolpar i "Kommande veckor"**: milstolpar visas idag i en egen
  panel, inte som markörer i lookahead-tabellen – kan slås ihop senare
  om det efterfrågas.
- **plan_item_progress_history.json växer kontinuerligt** (en rad per
  ändring av progress/status). Inga problem i nuvarande skala, men en
  enkel städrutin (t.ex. behåll bara en rad per objekt och dag) kan
  behövas längre fram om filen blir väldigt stor.

## Snabbreferens: navigering i Trimble Connect (för framtida uppdateringar)

- **Program och funktioner** (lägga till/hantera extensions): öppna ett
  projekt → kugghjulet (⚙) längst ned i vänstermenyn → "Program och
  funktioner" → "Lägg till anpassad" → klistra in manifest-URL:en.
- **GitHub Pages**: repots **Settings → Pages** → "Deploy from a branch"
  → branch `main`, mapp `/docs` → Save. Vid en helt tom repo måste första
  filen laddas upp via `.../upload` (utan branch) innan `main` finns –
  därefter fungerar `.../upload/main/docs` för nya filer i `docs/`-mappen.
