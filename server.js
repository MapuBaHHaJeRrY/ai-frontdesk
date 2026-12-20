"use strict";
/* AI Front Desk — production server for independent hotels.
   Node >= 20, single dependency: pg. No build step.
   DB: PostgreSQL via DATABASE_URL (Supabase Session pooler).
   Without DATABASE_URL runs in-memory (local demo), health db:"memory". */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const DATABASE_URL = process.env.DATABASE_URL || "";
const COOKIE_SECURE = process.env.COOKIE_SECURE === "1";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

/* ---------------- i18n: 12 guest languages ---------------- */
const LANGS = ["en","ru","es","de","fr","pt","it","pl","uk","zh","ja","ko"];
const normLang = l => LANGS.includes(String(l||"").toLowerCase().slice(0,2)) ? String(l).toLowerCase().slice(0,2) : "en";

/* Knowledge answers per topic per language. Placeholders: {hotel} {direct} {ota} {parking} */
const ANSWERS = {
  greeting: {
    en:"Hi! I'm the AI front desk at {hotel}. I answer instantly, day and night. Ask me about rooms, parking, check-in — or tap a question below.",
    ru:"Здравствуйте! Я AI-ресепшн отеля {hotel}. Отвечаю мгновенно, днём и ночью. Спросите про номера, парковку, заезд — или нажмите вопрос ниже.",
    es:"¡Hola! Soy la recepción con IA de {hotel}. Respondo al instante, día y noche. Pregúnteme por habitaciones, estacionamiento o check-in.",
    de:"Hallo! Ich bin die KI-Rezeption von {hotel}. Ich antworte sofort, Tag und Nacht. Fragen Sie mich nach Zimmern, Parken oder Check-in.",
    fr:"Bonjour ! Je suis la réception IA de {hotel}. Je réponds instantanément, jour et nuit. Posez-moi vos questions sur les chambres, le parking ou l'arrivée.",
    pt:"Olá! Sou a recepção com IA do {hotel}. Respondo na hora, dia e noite. Pergunte sobre quartos, estacionamento ou check-in.",
    it:"Ciao! Sono la reception con IA di {hotel}. Rispondo subito, giorno e notte. Chiedimi di camere, parcheggio o check-in.",
    pl:"Cześć! Jestem recepcją AI hotelu {hotel}. Odpowiadam od razu, w dzień i w nocy. Zapytaj o pokoje, parking lub zameldowanie.",
    uk:"Вітаю! Я AI-ресепшн готелю {hotel}. Відповідаю миттєво, вдень і вночі. Запитайте про номери, паркування чи заїзд.",
    zh:"您好！我是 {hotel} 的 AI 前台，全天候即时回复。您可以咨询房间、停车或入住问题。",
    ja:"こんにちは！{hotel} のAIフロントです。昼夜を問わずすぐにお答えします。お部屋、駐車場、チェックインについてどうぞ。",
    ko:"안녕하세요! {hotel}의 AI 프런트데스크입니다. 밤낮으로 즉시 답변드립니다. 객실, 주차, 체크인에 대해 문의하세요."},
  parking: {
    en:"On-site parking is ${parking}/night, one spot per room, right by the hotel. EV charging is available at the front lot. Want me to reserve a spot with your room?",
    ru:"Парковка у отеля — ${parking}/ночь, одно место на номер, прямо у здания. Есть зарядка для электромобилей. Забронировать место вместе с номером?",
    es:"El estacionamiento cuesta ${parking}/noche, un lugar por habitación, junto al hotel. ¿Le reservo un lugar con su habitación?",
    de:"Parken kostet ${parking}/Nacht, ein Stellplatz pro Zimmer, direkt am Hotel. Soll ich einen Platz mit Ihrem Zimmer reservieren?",
    fr:"Le parking coûte ${parking}/nuit, une place par chambre, juste à côté de l'hôtel. Je vous réserve une place avec votre chambre ?",
    pt:"O estacionamento custa ${parking}/noite, uma vaga por quarto, ao lado do hotel. Quer que eu reserve uma vaga com o seu quarto?",
    it:"Il parcheggio costa ${parking}/notte, un posto per camera, proprio accanto all'hotel. Vuoi che prenoti un posto con la camera?",
    pl:"Parking kosztuje ${parking}/noc, jedno miejsce na pokój, tuż przy hotelu. Zarezerwować miejsce razem z pokojem?",
    uk:"Паркування біля готелю — ${parking}/ніч, одне місце на номер. Забронювати місце разом із номером?",
    zh:"酒店停车每晚 ${parking} 美元，每间房一个车位，就在酒店旁。需要我连同房间一起预订车位吗？",
    ja:"駐車場は1泊 ${parking}ドル、1室につき1台分、ホテルのすぐ横です。お部屋と一緒に予約しましょうか？",
    ko:"주차는 1박에 ${parking}달러, 객실당 1대, 호텔 바로 옆입니다. 객실과 함께 예약해 드릴까요?"},
  checkin: {
    en:"Check-in is from 3:00 PM, checkout by 11:00 AM. Arriving early? We can store your bags and text you when the room is ready. Online check-in link is sent by SMS on arrival day.",
    ru:"Заезд с 15:00, выезд до 11:00. Приедете раньше — оставим багаж и напишем SMS, когда номер будет готов. Ссылка онлайн-заезда приходит в день прибытия.",
    es:"El check-in es desde las 3:00 PM y la salida hasta las 11:00 AM. Si llega antes, guardamos su equipaje y le avisamos por SMS.",
    de:"Check-in ab 15:00 Uhr, Check-out bis 11:00 Uhr. Bei früher Ankunft bewahren wir Ihr Gepäck auf und schreiben Ihnen eine SMS.",
    fr:"Arrivée dès 15h00, départ jusqu'à 11h00. En cas d'arrivée anticipée, nous gardons vos bagages et vous envoyons un SMS.",
    pt:"Check-in a partir das 15h e check-out até às 11h. Chegando cedo, guardamos suas malas e avisamos por SMS.",
    it:"Check-in dalle 15:00, check-out entro le 11:00. Se arrivi prima, teniamo i bagagli e ti mandiamo un SMS.",
    pl:"Zameldowanie od 15:00, wymeldowanie do 11:00. Przy wcześniejszym przyjeździe przechowamy bagaż i wyślemy SMS.",
    uk:"Заїзд з 15:00, виїзд до 11:00. Приїдете раніше — залишимо багаж і напишемо SMS, коли номер буде готовий.",
    zh:"入住时间为下午3点起，退房为上午11点前。提前到达可寄存行李，房间准备好后我们会短信通知您。",
    ja:"チェックインは15時から、チェックアウトは11時までです。早く到着した場合は荷物をお預かりし、SMSでお知らせします。",
    ko:"체크인은 오후 3시부터, 체크아웃은 오전 11시까지입니다. 일찍 오시면 짐을 맡아드리고 객실 준비 시 문자로 알려드립니다."},
  latecheckout: {
    en:"Late checkout until 1:00 PM is $35, subject to availability — I can add it to your stay right now. Want me to add it?",
    ru:"Поздний выезд до 13:00 — $35, при наличии свободных номеров. Могу добавить к вашему проживанию прямо сейчас. Добавить?",
    es:"La salida tardía hasta la 1:00 PM cuesta $35, según disponibilidad. ¿La agrego a su estadía?",
    de:"Später Check-out bis 13:00 Uhr kostet $35, je nach Verfügbarkeit. Soll ich ihn hinzufügen?",
    fr:"Le départ tardif jusqu'à 13h00 coûte 35 $, selon disponibilité. Je l'ajoute à votre séjour ?",
    pt:"O check-out tardio até às 13h custa $35, conforme disponibilidade. Quer que eu adicione?",
    it:"Il late check-out fino alle 13:00 costa $35, secondo disponibilità. Lo aggiungo al soggiorno?",
    pl:"Późne wymeldowanie do 13:00 kosztuje $35, w miarę dostępności. Dodać do pobytu?",
    uk:"Пізній виїзд до 13:00 — $35, за наявності вільних номерів. Додати до вашого проживання?",
    zh:"延迟退房至下午1点收费35美元，视房态而定。需要我现在为您添加吗？",
    ja:"13時までのレイトチェックアウトは35ドルです（空室状況によります）。追加しましょうか？",
    ko:"오후 1시까지 레이트 체크아웃은 35달러이며 객실 상황에 따라 가능합니다. 추가해 드릴까요?"},
  beach: {
    en:"Beach chairs and umbrellas are free for guests — pick them up at the front desk, the boardwalk is a 2-minute walk. Towels are in your room.",
    ru:"Пляжные кресла и зонты для гостей бесплатно — заберите на ресепшн, до бордволка 2 минуты пешком. Полотенца в номере.",
    es:"Las sillas y sombrillas de playa son gratis para huéspedes; recójalas en recepción, la playa está a 2 minutos.",
    de:"Strandstühle und Schirme sind für Gäste kostenlos — an der Rezeption abholen, der Boardwalk ist 2 Minuten entfernt.",
    fr:"Chaises et parasols de plage gratuits pour les clients — à récupérer à la réception, la plage est à 2 minutes.",
    pt:"Cadeiras e guarda-sóis de praia são grátis para hóspedes — retire na recepção, a praia fica a 2 minutos.",
    it:"Sedie e ombrelloni da spiaggia gratuiti per gli ospiti — ritirali alla reception, la spiaggia è a 2 minuti.",
    pl:"Leżaki i parasole plażowe gratis dla gości — odbierz w recepcji, plaża jest 2 minuty pieszo.",
    uk:"Пляжні крісла й парасолі для гостей безкоштовно — заберіть на ресепшн, до пляжу 2 хвилини пішки.",
    zh:"客人可免费使用沙滩椅和遮阳伞，在前台领取，步行2分钟到海滩步道。",
    ja:"ビーチチェアとパラソルは宿泊者無料です。フロントでお受け取りください。ボードウォークまで徒歩2分です。",
    ko:"해변 의자와 파라솔은 투숙객 무료입니다. 프런트에서 받아 가세요. 보드워크까지 도보 2분입니다."},
  pets: {
    en:"Yes, we're pet-friendly: dogs up to 50 lbs, $40 per stay, ground-floor pet rooms. Tell me your dates and I'll check a pet room.",
    ru:"Да, мы принимаем с собаками до 23 кг, $40 за проживание, номера на первом этаже. Напишите даты — проверю номер для гостей с питомцем.",
    es:"Sí, aceptamos perros de hasta 23 kg por $40 por estadía, en habitaciones de planta baja. Dígame sus fechas.",
    de:"Ja, Hunde bis 23 kg sind willkommen, $40 pro Aufenthalt, Zimmer im Erdgeschoss. Nennen Sie mir Ihre Daten.",
    fr:"Oui, chiens jusqu'à 23 kg acceptés, 40 $ par séjour, chambres au rez-de-chaussée. Donnez-moi vos dates.",
    pt:"Sim, aceitamos cães até 23 kg por $40 por estadia, quartos no térreo. Me diga suas datas.",
    it:"Sì, cani fino a 23 kg benvenuti, $40 a soggiorno, camere al piano terra. Dimmi le date.",
    pl:"Tak, przyjmujemy psy do 23 kg, $40 za pobyt, pokoje na parterze. Podaj daty, sprawdzę pokój.",
    uk:"Так, приймаємо з собаками до 23 кг, $40 за проживання, номери на першому поверсі. Напишіть дати — перевірю номер.",
    zh:"可以带宠物：23公斤以内的狗狗，每次住宿40美元，一楼宠物房。告诉我日期，我帮您查房。",
    ja:"ペット可です。23kgまでの犬、1滞在40ドル、1階のペットルームです。日程を教えてください。",
    ko:"반려견 동반 가능합니다. 23kg 이하, 숙박당 40달러, 1층 펫 객실입니다. 날짜를 알려주세요."},
  breakfast: {
    en:"Continental breakfast is included, 7:00–10:00 AM in the lobby lounge: coffee, pastries, fruit, yogurt and waffles on weekends.",
    ru:"Континентальный завтрак включён, 7:00–10:00 в лобби: кофе, выпечка, фрукты, йогурт, по выходным вафли.",
    es:"El desayuno continental está incluido, de 7:00 a 10:00 AM en el lobby: café, pasteles, fruta y yogur.",
    de:"Kontinentales Frühstück inklusive, 7:00–10:00 Uhr in der Lobby: Kaffee, Gebäck, Obst und Joghurt.",
    fr:"Petit-déjeuner continental inclus, de 7h00 à 10h00 dans le hall : café, viennoiseries, fruits et yaourt.",
    pt:"Café da manhã continental incluído, das 7h às 10h no saguão: café, pães, frutas e iogurte.",
    it:"Colazione continentale inclusa, 7:00–10:00 nella hall: caffè, dolci, frutta e yogurt.",
    pl:"Śniadanie kontynentalne w cenie, 7:00–10:00 w lobby: kawa, wypieki, owoce i jogurt.",
    uk:"Континентальний сніданок включено, 7:00–10:00 у лобі: кава, випічка, фрукти, йогурт.",
    zh:"含欧陆式早餐，上午7点至10点在大堂：咖啡、糕点、水果和酸奶。",
    ja:"コンチネンタル朝食付き、7:00〜10:00にロビーで。コーヒー、ペストリー、フルーツ、ヨーグルトです。",
    ko:"콘티넨탈 조식 포함, 오전 7시~10시 로비에서 커피, 페이스트리, 과일, 요거트를 제공합니다."},
  wifi: {
    en:"Fast Wi-Fi is free in all rooms and the lobby — network name and password are on the card in your room and in your check-in SMS.",
    ru:"Быстрый Wi-Fi бесплатно во всех номерах и лобби — название сети и пароль на карточке в номере и в SMS при заезде.",
    es:"Wi-Fi rápido gratis en todas las habitaciones y el lobby; la clave está en su habitación y en el SMS de llegada.",
    de:"Schnelles WLAN kostenlos in allen Zimmern und der Lobby — Name und Passwort stehen im Zimmer und in der SMS.",
    fr:"Wi-Fi rapide gratuit partout — le nom du réseau et le mot de passe sont dans votre chambre et par SMS.",
    pt:"Wi-Fi rápido grátis em todos os quartos e no saguão — a senha está no quarto e no SMS de chegada.",
    it:"Wi-Fi veloce gratuito ovunque — nome rete e password sono in camera e nell'SMS di arrivo.",
    pl:"Szybkie Wi-Fi gratis we wszystkich pokojach i lobby — hasło jest w pokoju i w SMS-ie.",
    uk:"Швидкий Wi-Fi безкоштовно в усіх номерах і лобі — пароль на картці в номері та в SMS при заїзді.",
    zh:"全酒店免费高速Wi-Fi，网络名称和密码在房间卡片和入住短信中。",
    ja:"高速Wi-Fiは全室・ロビーで無料です。ネットワーク名とパスワードはお部屋のカードとSMSにあります。",
    ko:"빠른 Wi-Fi가 모든 객실과 로비에서 무료입니다. 비밀번호는 객실 카드와 체크인 문자에 있습니다."},
  pool: {
    en:"Our outdoor pool is open 9:00 AM–9:00 PM in season (May–September), towels provided. The ocean is a 2-minute walk.",
    ru:"Открытый бассейн работает 9:00–21:00 в сезон (май–сентябрь), полотенца выдаём. До океана 2 минуты пешком.",
    es:"La piscina al aire libre abre de 9:00 AM a 9:00 PM en temporada (mayo–septiembre).",
    de:"Unser Außenpool ist in der Saison (Mai–September) 9:00–21:00 Uhr geöffnet.",
    fr:"La piscine extérieure est ouverte de 9h00 à 21h00 en saison (mai–septembre).",
    pt:"A piscina externa funciona das 9h às 21h na temporada (maio–setembro).",
    it:"La piscina all'aperto è aperta 9:00–21:00 in stagione (maggio–settembre).",
    pl:"Basen zewnętrzny czynny 9:00–21:00 w sezonie (maj–wrzesień).",
    uk:"Відкритий басейн працює 9:00–21:00 у сезон (травень–вересень).",
    zh:"室外泳池在旺季（5月至9月）上午9点至晚上9点开放。",
    ja:"屋外プールはシーズン中（5月〜9月）9:00〜21:00に営業しています。",
    ko:"야외 수영장은 시즌(5월~9월) 오전 9시~오후 9시에 운영합니다."},
  directions: {
    en:"We're at the Virginia Beach Oceanfront, 2 minutes from the Boardwalk. From I-264 East take Pacific Ave south; guest parking entrance is behind the hotel.",
    ru:"Мы у Virginia Beach Oceanfront, 2 минуты от Boardwalk. С I-264 East сверните на Pacific Ave на юг; въезд на парковку за отелем.",
    es:"Estamos en Virginia Beach Oceanfront, a 2 minutos del Boardwalk. Desde la I-264 tome Pacific Ave hacia el sur.",
    de:"Wir sind an der Virginia Beach Oceanfront, 2 Minuten vom Boardwalk. Von der I-264 auf die Pacific Ave Richtung Süden.",
    fr:"Nous sommes à Virginia Beach Oceanfront, à 2 minutes du Boardwalk. Depuis l'I-264, prenez Pacific Ave vers le sud.",
    pt:"Estamos em Virginia Beach Oceanfront, a 2 minutos do Boardwalk. Da I-264, pegue a Pacific Ave para o sul.",
    it:"Siamo a Virginia Beach Oceanfront, a 2 minuti dal Boardwalk. Dalla I-264 prendi Pacific Ave verso sud.",
    pl:"Jesteśmy przy Virginia Beach Oceanfront, 2 minuty od Boardwalk. Z I-264 skręć w Pacific Ave na południe.",
    uk:"Ми біля Virginia Beach Oceanfront, 2 хвилини від Boardwalk. З I-264 їдьте Pacific Ave на південь.",
    zh:"我们位于 Virginia Beach Oceanfront，距海滩步道2分钟。从I-264向东转Pacific Ave向南即到。",
    ja:"Virginia Beach Oceanfront、ボードウォークから2分です。I-264からPacific Aveを南へどうぞ。",
    ko:"Virginia Beach Oceanfront, 보드워크에서 2분 거리입니다. I-264에서 Pacific Ave 남쪽으로 오세요."},
  price: {
    en:"Oceanfront King this weekend: ${direct}/night when you book direct with us vs ${ota} on Booking.com — same room, free parking included direct. Shall I hold it? I just need your name, dates and phone.",
    ru:"Oceanfront King на эти выходные: ${direct}/ночь при прямом бронировании у нас против ${ota} на Booking.com — тот же номер, парковка бесплатно. Забронировать? Нужны имя, даты и телефон.",
    es:"Oceanfront King este fin de semana: ${direct}/noche reservando directo vs ${ota} en Booking.com, con estacionamiento gratis. ¿Se lo reservo? Necesito nombre, fechas y teléfono.",
    de:"Oceanfront King dieses Wochenende: ${direct}/Nacht bei Direktbuchung statt ${ota} auf Booking.com, Parken inklusive. Soll ich reservieren? Ich brauche Name, Daten und Telefon.",
    fr:"Oceanfront King ce week-end : ${direct}/nuit en réservant en direct contre ${ota} sur Booking.com, parking offert. Je vous le réserve ? Il me faut nom, dates et téléphone.",
    pt:"Oceanfront King neste fim de semana: ${direct}/noite reservando direto vs ${ota} no Booking.com, estacionamento grátis. Quer que eu reserve? Preciso de nome, datas e telefone.",
    it:"Oceanfront King questo weekend: ${direct}/notte prenotando diretto contro ${ota} su Booking.com, parcheggio incluso. Prenoto? Mi servono nome, date e telefono.",
    pl:"Oceanfront King w ten weekend: ${direct}/noc przy rezerwacji bezpośredniej zamiast ${ota} na Booking.com, parking gratis. Zarezerwować? Potrzebuję imienia, dat i telefonu.",
    uk:"Oceanfront King на ці вихідні: ${direct}/ніч при прямому бронюванні проти ${ota} на Booking.com, паркування безкоштовно. Забронювати? Потрібні ім'я, дати й телефон.",
    zh:"本周末海景大床房：直接预订每晚 ${direct} 美元，Booking.com 上 ${ota} 美元，还含免费停车。需要我预留吗？请提供姓名、日期和电话。",
    ja:"今週末のオーシャンフロント・キングは直接予約で1泊 ${direct}ドル、Booking.comでは ${ota}ドル、駐車場無料付きです。予約しましょうか？お名前、日程、電話番号をどうぞ。",
    ko:"이번 주말 오션프런트 킹: 직접 예약 시 1박 ${direct}달러, Booking.com은 ${ota}달러, 주차 무료 포함입니다. 예약해 드릴까요? 이름, 날짜, 전화번호가 필요합니다."},
  group: {
    en:"We love groups — 5+ rooms get a group rate and one invoice. Tell me dates, room count and your phone, and our manager will confirm within the hour.",
    ru:"Группы принимаем с удовольствием: от 5 номеров — групповой тариф и один счёт. Напишите даты, число номеров и телефон, менеджер подтвердит в течение часа.",
    es:"Recibimos grupos: desde 5 habitaciones, tarifa de grupo y una sola factura. Dígame fechas, habitaciones y teléfono.",
    de:"Gruppen willkommen: ab 5 Zimmern Gruppentarif und eine Rechnung. Daten, Zimmerzahl und Telefon genügen.",
    fr:"Groupes bienvenus : dès 5 chambres, tarif groupe et une seule facture. Dates, nombre de chambres et téléphone suffisent.",
    pt:"Recebemos grupos: a partir de 5 quartos, tarifa de grupo e uma só fatura. Datas, quartos e telefone bastam.",
    it:"Gruppi benvenuti: da 5 camere tariffa di gruppo e un'unica fattura. Date, camere e telefono bastano.",
    pl:"Grupy mile widziane: od 5 pokoi taryfa grupowa i jedna faktura. Wystarczą daty, liczba pokoi i telefon.",
    uk:"Групи приймаємо залюбки: від 5 номерів — груповий тариф і один рахунок. Напишіть дати, кількість номерів і телефон.",
    zh:"欢迎团体预订：5间以上享团体价和统一发票。请提供日期、房间数和电话。",
    ja:"団体歓迎です。5室以上で団体料金と一括請求が可能です。日程、室数、電話番号をどうぞ。",
    ko:"단체 환영합니다. 5실 이상 단체 요금과 통합 청구가 가능합니다. 날짜, 객실 수, 전화번호를 알려주세요."},
  fallback: {
    en:"Good question — I've noted it for our team and they'll follow up by SMS. Meanwhile, I can help with rooms, parking, check-in, breakfast, pets and direct booking prices.",
    ru:"Хороший вопрос — передал команде, они ответят по SMS. А я могу помочь с номерами, парковкой, заездом, завтраком, питомцами и ценами прямого бронирования.",
    es:"Buena pregunta: la pasé a nuestro equipo y le responderán por SMS. Puedo ayudarle con habitaciones, estacionamiento y precios directos.",
    de:"Gute Frage — ich habe sie ans Team weitergegeben, Antwort per SMS. Ich helfe gern bei Zimmern, Parken und Direktpreisen.",
    fr:"Bonne question — je l'ai transmise à l'équipe, réponse par SMS. Je peux aider pour les chambres, le parking et les prix directs.",
    pt:"Boa pergunta — passei para a equipe, que responderá por SMS. Posso ajudar com quartos, estacionamento e preços diretos.",
    it:"Bella domanda — l'ho passata al team, risposta via SMS. Posso aiutare con camere, parcheggio e prezzi diretti.",
    pl:"Dobre pytanie — przekazałem zespołowi, odpowiedź SMS-em. Pomogę w pokojach, parkingu i cenach bezpośrednich.",
    uk:"Гарне питання — передав команді, відповідь буде SMS. А я допоможу з номерами, паркуванням і цінами прямого бронювання.",
    zh:"好问题，我已转交团队，他们会短信回复您。我可以帮您咨询房间、停车和直订价格。",
    ja:"良いご質問です。チームに伝え、SMSでご連絡します。お部屋、駐車場、直接予約料金は私がお答えできます。",
    ko:"좋은 질문입니다. 팀에 전달했고 문자로 답변드리겠습니다. 객실, 주차, 직접 예약 가격은 제가 도와드릴게요."}
};

/* Keyword intents, core words in all 12 languages */
const INTENTS = [
  ["parking", ["parking","park","car","парков","машин","estacionamiento","aparcamiento","parken","parkplatz","stationnement","estacionamento","parcheggio","parking","паркування","停车","駐車","주차"]],
  ["latecheckout", ["late checkout","late check-out","поздн","salida tardía","später check","départ tardif","check-out tardio","late check-out","późne wymeldowanie","пізній виїзд","延迟退房","レイトチェックアウト","레이트 체크아웃"]],
  ["checkin", ["check-in","check in","checkin","checkout","check-out","заезд","выезд","во сколько","llegada","salida","ankunft","abreise","arrivée","départ","chegada","saída","arrivo","partenza","zameldowanie","wymeldowanie","заїзд","виїзд","入住","退房","チェックイン","チェックアウト","체크인","체크아웃"]],
  ["beach", ["beach","umbrella","chair","пляж","зонт","кресл","playa","sombrilla","strand","schirme","plage","parasol","praia","guarda-sol","spiaggia","ombrellone","plaża","leżak","пляж","парасол","沙滩","海滩","ビーチ","해변"]],
  ["pets", ["pet","dog","cat","питом","собак","кошк","mascota","perro","hund","katze","chien","chat","animal","cachorro","cane","gatto","pies","kot","тварин","соба","宠物","狗","ペット","犬","반려","강아지"]],
  ["breakfast", ["breakfast","завтрак","desayuno","frühstück","petit-déjeuner","café da manhã","colazione","śniadanie","сніданок","早餐","朝食","조식"]],
  ["wifi", ["wi-fi","wifi","internet","интернет","вайфай","wlan","无线","网络","ワイファイ","와이파이"]],
  ["pool", ["pool","бассейн","piscina","schwimmbad","piscine","piscina","basen","басейн","泳池","プール","수영장"]],
  ["directions", ["where","address","directions","how to get","адрес","где вы","как доехать","dónde","dirección","adresse","wo sind","où","adresse","onde","endereço","dove","indirizzo","gdzie","adres","де ви","адреса","地址","在哪","住所","주소","어디"]],
  ["group", ["group","wedding","team","групп","свадьб","команд","grupo","boda","gruppe","hochzeit","groupe","mariage","grupo","casamento","gruppo","matrimonio","grupa","wesele","група","весілля","团体","婚礼","団体","단체","결혼"]],
  ["price", ["price","cost","book","room","available","weekend","цена","стоимост","забронир","номер","свобод","выходн","precio","reservar","habitación","preis","zimmer","buchen","prix","chambre","réserver","preço","quarto","reservar","prezzo","camera","prenotare","cena","pokój","rezerwacja","ціна","номер","забронювати","价格","预订","房间","料金","予約","部屋","가격","예약","객실"]]
];
function detectIntent(text){
  const t = " " + String(text||"").toLowerCase() + " ";
  for (const [topic, words] of INTENTS) for (const w of words) if (t.includes(w)) return topic;
  return "fallback";
}

/* ---------------- store ---------------- */
const DEFAULT_SETTINGS = {
  hotel_name:"Seabreeze Inn, Virginia Beach", rooms:"46",
  direct_price:"189", ota_price:"214", parking_price:"15",
  phone:"+1 (757) 555-0146", address:"21st Street, Virginia Beach Oceanfront",
  group_rate:"149", venue_fee:"350",
  notify_webhook_url:"", telegram_bot_token:"", telegram_chat_id:"",
  notify_email:"", resend_api_key:"",
  review_google_url:"https://www.google.com/maps/search/?api=1&query=Seabreeze+Inn+Virginia+Beach",
  review_tripadvisor_url:"https://www.tripadvisor.com/Search?q=Seabreeze+Inn+Virginia+Beach",
  stripe_payment_link:""
};
const SECRET_SETTINGS = ["telegram_bot_token","resend_api_key"];
let pool = null, dbMode = "memory";
const mem = { users:[], sessions:[], conversations:[], messages:[], leads:[], settings:{...DEFAULT_SETTINGS}, knowledge:{}, activity:[],
  notifications:[], guest_sessions:[], reviews:[], ops_tickets:[], rooms_board:[], group_inquiries:[],
  beach_orders:[], parking_passes:[], lost_found:[], broadcasts:[] };
/* Generic collections: table -> columns (id + created_at handled separately) */
const COLLECTIONS = {
  notifications:["type","title","body","channel","status","detail"],
  guest_sessions:["token","lead_id","checkin_data","upsells","total","status"],
  reviews:["lead_id","guest_name","room","rating","comment","status","reply_draft"],
  ops_tickets:["room","type","priority","status","assignee","photo_url","description","source"],
  rooms_board:["room","room_type","status"],
  group_inquiries:["name","phone","email","event_type","checkin","checkout","rooms_count","guests","estimate","status"],
  beach_orders:["guest_name","location","items","total","status"],
  parking_passes:["guest_name","phone","date","plate","vehicle_type","nights","price","code","status"],
  lost_found:["guest_name","contact","item","description","location","status"],
  broadcasts:["title","body","channel","recipients","status"]
};
const JSON_COLS = new Set(["checkin_data","upsells","items"]);
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
function hashPass(p){ const salt=crypto.randomBytes(16).toString("hex");
  return salt+":"+crypto.scryptSync(p,salt,64).toString("hex"); }
function checkPass(p,stored){ try{ const [salt,h]=stored.split(":");
  return crypto.timingSafeEqual(Buffer.from(h,"hex"), crypto.scryptSync(p,salt,64)); }catch{ return false; } }

async function q(sql,params){ return pool.query(sql,params); }
async function initDb(){
  if (!DATABASE_URL){ seedMemory(); return; }
  const { Pool } = require("pg");
  const needsSsl = /supabase|sslmode=require/.test(DATABASE_URL);
  pool = new Pool({ connectionString:DATABASE_URL,
    ssl: needsSsl ? { rejectUnauthorized:false } : undefined,
    max:10, connectionTimeoutMillis:15000, query_timeout:20000 });
  pool.on("error", e => console.error("PostgreSQL pool error:", e.message));
  await q(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE, pass_hash TEXT, role TEXT)`);
  await q(`CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT, expires TIMESTAMPTZ)`);
  await q(`CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY, channel TEXT, guest_name TEXT, phone TEXT, lang TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, conversation_id TEXT, role TEXT, text TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS leads(id TEXT PRIMARY KEY, name TEXT, phone TEXT, checkin TEXT, checkout TEXT, guests INT, room_type TEXT, amount NUMERIC, status TEXT, source TEXT, upsells JSONB DEFAULT '[]', created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT)`);
  await q(`CREATE TABLE IF NOT EXISTS knowledge(topic TEXT PRIMARY KEY, answer_en TEXT)`);
  await q(`CREATE TABLE IF NOT EXISTS activity(id TEXT PRIMARY KEY, text TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`ALTER TABLE activity ADD COLUMN IF NOT EXISTS kind TEXT DEFAULT 'info'`);
  await q(`ALTER TABLE activity ADD COLUMN IF NOT EXISTS ref_id TEXT`);
  await q(`ALTER TABLE activity ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT false`);
  await q(`CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, type TEXT, title TEXT, body TEXT, channel TEXT, status TEXT, detail TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS guest_sessions(id TEXT PRIMARY KEY, token TEXT UNIQUE, lead_id TEXT, checkin_data JSONB DEFAULT '{}', upsells JSONB DEFAULT '[]', total NUMERIC DEFAULT 0, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, lead_id TEXT, guest_name TEXT, room TEXT, rating INT, comment TEXT, status TEXT, reply_draft TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS ops_tickets(id TEXT PRIMARY KEY, room TEXT, type TEXT, priority TEXT, status TEXT, assignee TEXT, photo_url TEXT, description TEXT, source TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS rooms_board(id TEXT PRIMARY KEY, room TEXT UNIQUE, room_type TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS group_inquiries(id TEXT PRIMARY KEY, name TEXT, phone TEXT, email TEXT, event_type TEXT, checkin TEXT, checkout TEXT, rooms_count INT, guests INT, estimate NUMERIC, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS beach_orders(id TEXT PRIMARY KEY, guest_name TEXT, location TEXT, items JSONB DEFAULT '[]', total NUMERIC, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS parking_passes(id TEXT PRIMARY KEY, guest_name TEXT, phone TEXT, date TEXT, plate TEXT, vehicle_type TEXT, nights INT, price NUMERIC, code TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS lost_found(id TEXT PRIMARY KEY, guest_name TEXT, contact TEXT, item TEXT, description TEXT, location TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS broadcasts(id TEXT PRIMARY KEY, title TEXT, body TEXT, channel TEXT, recipients INT, status TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
  for (const t of ["users","sessions","conversations","messages","leads","settings","knowledge","activity",
    "notifications","guest_sessions","reviews","ops_tickets","rooms_board","group_inquiries",
    "beach_orders","parking_passes","lost_found","broadcasts"])
    await q(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
  dbMode = "postgresql";
  const u = await q(`SELECT id FROM users WHERE username='admin'`);
  if (!u.rows.length) await q(`INSERT INTO users VALUES($1,'admin',$2,'admin')`,[uid(),hashPass(ADMIN_PASSWORD)]);
  for (const [k,v] of Object.entries(DEFAULT_SETTINGS))
    await q(`INSERT INTO settings VALUES($1,$2) ON CONFLICT(key) DO NOTHING`,[k,v]);
  const lc = await q(`SELECT count(*)::int c FROM leads`);
  if (!lc.rows[0].c) for (const l of demoLeads()) await insertLead(l);
  await seedCollections();
}
function demoRooms(){ return [["101","Oceanfront King","occupied"],["102","Oceanfront King","clean"],["103","Partial Ocean View","dirty"],
  ["104","Family Suite","inspected"],["105","Oceanfront King","clean"],["106","Partial Ocean View","occupied"],
  ["201","Oceanfront King","dirty"],["202","Family Suite","clean"],["203","Oceanfront King","occupied"],
  ["204","Partial Ocean View","inspected"],["205","Oceanfront King","clean"],["206","Family Suite","dirty"]]
  .map(([room,room_type,status])=>({room,room_type,status})); }
function demoTickets(){ return [
  {room:"103",type:"housekeeping",priority:"high",status:"open",assignee:"Maria",photo_url:"",description:"Checkout clean, guest arriving 3 PM / Уборка после выезда",source:"ops-board"},
  {room:"201",type:"maintenance",priority:"medium",status:"in_progress",assignee:"Alex",photo_url:"",description:"AC filter check / Проверить фильтр кондиционера",source:"guest-link"},
  {room:"106",type:"housekeeping",priority:"low",status:"open",assignee:"",photo_url:"",description:"Extra towels requested / Нужны дополнительные полотенца",source:"guest-link"}]; }
async function seedCollections(){
  if (!(await listRows("rooms_board",1)).length)
    for (const r of demoRooms()) await insertRow("rooms_board",r);
  if (!(await listRows("ops_tickets",1)).length)
    for (const t of demoTickets()) await insertRow("ops_tickets",t);
  if (!(await listRows("reviews",1)).length){
    await insertRow("reviews",{lead_id:"",guest_name:"Sarah M.",room:"101",rating:5,comment:"Clean, quiet, steps from the beach.",status:"published",reply_draft:""});
    await insertRow("reviews",{lead_id:"",guest_name:"Tom H.",room:"203",rating:3,comment:"Room was fine, hallway noisy at night.",status:"recovery",reply_draft:""});
  }
  if (!(await listRows("lost_found",1)).length)
    await insertRow("lost_found",{guest_name:"",contact:"",item:"Blue beach umbrella",description:"Left by the pool, striped",location:"Pool deck",status:"found"});
}
function demoLeads(){ return [
  {name:"Sarah M.",phone:"+1 757 555 0119",checkin:"2026-12-26",checkout:"2026-12-28",guests:2,room_type:"Oceanfront King",amount:378,status:"booked",source:"chat",upsells:["parking"]},
  {name:"James T.",phone:"+1 804 555 0173",checkin:"2026-12-27",checkout:"2026-12-29",guests:4,room_type:"Family Suite",amount:498,status:"booked",source:"missed-call-sms",upsells:["late-checkout"]},
  {name:"Elena R.",phone:"+1 703 555 0128",checkin:"2027-01-02",checkout:"2027-01-04",guests:2,room_type:"Oceanfront King",amount:378,status:"new",source:"voice",upsells:[]},
  {name:"Mike D.",phone:"+1 757 555 0161",checkin:"2026-12-31",checkout:"2027-01-02",guests:2,room_type:"Partial Ocean View",amount:318,status:"contacted",source:"chat",upsells:["bike-rental"]}
];}
function seedMemory(){
  mem.users.push({id:uid(),username:"admin",pass_hash:hashPass(ADMIN_PASSWORD),role:"admin"});
  mem.leads = demoLeads().map(l=>({id:uid(),created_at:now(),...l}));
  mem.activity.push({id:uid(),text:"Demo data seeded (memory mode)",kind:"info",ref_id:"",is_read:false,created_at:now()});
  // seedCollections is async but memory inserts are synchronous in effect
  seedCollections().catch(e=>console.error("seed:",e.message));
}
/* ---- generic collection storage (memory + PostgreSQL) ---- */
async function insertRow(table,row){
  const cols=COLLECTIONS[table]; if(!cols) throw new Error("Unknown table "+table);
  const rec={id:uid(),created_at:now()};
  for (const c of cols) rec[c]=row[c]!==undefined?row[c]:(JSON_COLS.has(c)?(c==="checkin_data"?{}:[]):"");
  if (dbMode==="memory"){ mem[table].unshift(rec); return rec; }
  const vals=cols.map(c=>JSON_COLS.has(c)?JSON.stringify(rec[c]):rec[c]);
  await q(`INSERT INTO ${table}(id,${cols.join(",")}) VALUES($1,${cols.map((_,i)=>"$"+(i+2)).join(",")})`,[rec.id,...vals]);
  return rec;
}
async function listRows(table,limit=200){
  if (dbMode==="memory") return mem[table].slice(0,limit);
  const r=await q(`SELECT * FROM ${table} ORDER BY created_at DESC LIMIT $1`,[limit]); return r.rows;
}
async function findRow(table,key,value){
  if (dbMode==="memory") return mem[table].find(r=>String(r[key])===String(value))||null;
  const r=await q(`SELECT * FROM ${table} WHERE ${key}=$1 LIMIT 1`,[value]); return r.rows[0]||null;
}
async function updateRow(table,id,patch){
  const cols=COLLECTIONS[table].filter(c=>patch[c]!==undefined);
  if (!cols.length) return null;
  if (dbMode==="memory"){ const r=mem[table].find(x=>x.id===id); if(r) Object.assign(r,patch); return r||null; }
  const sets=cols.map((c,i)=>`${c}=$${i+2}`).join(",");
  const vals=cols.map(c=>JSON_COLS.has(c)?JSON.stringify(patch[c]):patch[c]);
  const r=await q(`UPDATE ${table} SET ${sets} WHERE id=$1 RETURNING *`,[id,...vals]);
  return r.rows[0]||null;
}
async function getSettings(){
  if (dbMode==="memory") return {...mem.settings};
  const r = await q(`SELECT key,value FROM settings`);
  const s = {...DEFAULT_SETTINGS}; for (const row of r.rows) s[row.key]=row.value; return s;
}
async function setSettings(obj){
  if (dbMode==="memory"){ Object.assign(mem.settings,obj); return; }
  for (const [k,v] of Object.entries(obj))
    await q(`INSERT INTO settings VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2`,[k,String(v)]);
}
async function getKnowledge(){
  if (dbMode==="memory") return {...mem.knowledge};
  const r = await q(`SELECT topic,answer_en FROM knowledge`);
  const o={}; for (const row of r.rows) o[row.topic]=row.answer_en; return o;
}
async function setKnowledge(topic,answer){
  if (dbMode==="memory"){ mem.knowledge[topic]=answer; return; }
  await q(`INSERT INTO knowledge VALUES($1,$2) ON CONFLICT(topic) DO UPDATE SET answer_en=$2`,[topic,answer]);
}
async function addConversation(channel,lang,phone){
  const c={id:uid(),channel,guest_name:"",phone:phone||"",lang,status:"open",created_at:now()};
  if (dbMode==="memory") mem.conversations.push(c);
  else await q(`INSERT INTO conversations(id,channel,guest_name,phone,lang,status) VALUES($1,$2,'',$3,$4,'open')`,[c.id,channel,c.phone,lang]);
  return c;
}
async function addMessage(cid,role,text){
  const m={id:uid(),conversation_id:cid,role,text,created_at:now()};
  if (dbMode==="memory") mem.messages.push(m);
  else await q(`INSERT INTO messages(id,conversation_id,role,text) VALUES($1,$2,$3,$4)`,[m.id,cid,role,text]);
  return m;
}
async function insertLead(l){
  const lead={id:uid(),status:"new",upsells:[],source:"chat",created_at:now(),...l};
  if (dbMode==="memory") mem.leads.unshift(lead);
  else await q(`INSERT INTO leads(id,name,phone,checkin,checkout,guests,room_type,amount,status,source,upsells)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [lead.id,lead.name,lead.phone,lead.checkin,lead.checkout,lead.guests||2,lead.room_type||"Oceanfront King",
     lead.amount||0,lead.status,lead.source,JSON.stringify(lead.upsells||[])]);
  return lead;
}
async function listLeads(){
  if (dbMode==="memory") return mem.leads;
  const r=await q(`SELECT * FROM leads ORDER BY created_at DESC LIMIT 200`); return r.rows;
}
async function listConversations(){
  if (dbMode==="memory") return mem.conversations.slice(-100).reverse()
    .map(c=>({...c,messages:mem.messages.filter(m=>m.conversation_id===c.id)}));
  const cs=await q(`SELECT * FROM conversations ORDER BY created_at DESC LIMIT 100`);
  const ms=await q(`SELECT * FROM messages ORDER BY created_at ASC LIMIT 1000`);
  return cs.rows.map(c=>({...c,messages:ms.rows.filter(m=>m.conversation_id===c.id)}));
}
async function logActivity(text,kind="info",ref_id=""){
  if (dbMode==="memory") mem.activity.unshift({id:uid(),text,kind,ref_id,is_read:false,created_at:now()});
  else await q(`INSERT INTO activity(id,text,kind,ref_id) VALUES($1,$2,$3,$4)`,[uid(),text,kind,ref_id]);
}
async function listActivity(limit=100){
  if (dbMode==="memory") return mem.activity.slice(0,limit);
  const r=await q(`SELECT * FROM activity ORDER BY created_at DESC LIMIT $1`,[limit]); return r.rows;
}

/* ---------------- owner notifications ----------------
   Channels: generic webhook, Telegram bot, email via Resend-style API.
   Config: admin settings (DB) with env fallbacks. Never crashes the app;
   every attempt is written to the notifications log. */
async function notifyConfig(){
  const s=await getSettings();
  return {
    webhook: s.notify_webhook_url || process.env.NOTIFY_WEBHOOK_URL || "",
    tgToken: s.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || "",
    tgChat:  s.telegram_chat_id  || process.env.TELEGRAM_CHAT_ID  || "",
    email:   s.notify_email      || process.env.NOTIFY_EMAIL      || "",
    resendKey: s.resend_api_key  || process.env.RESEND_API_KEY    || "",
    hotel: s.hotel_name
  };
}
async function fetchTimeout(url,opts,ms=6000){
  const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),ms);
  try{ return await fetch(url,{...opts,signal:ctl.signal}); } finally{ clearTimeout(t); }
}
async function notify(type,title,body){
  const cfg=await notifyConfig().catch(()=>({}));
  const channels=[];
  if (cfg.webhook) channels.push(["webhook",async()=>{
    const r=await fetchTimeout(cfg.webhook,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({type,title,body,hotel:cfg.hotel,ts:now()})});
    if(!r.ok) throw new Error("HTTP "+r.status); }]);
  if (cfg.tgToken && cfg.tgChat) channels.push(["telegram",async()=>{
    const r=await fetchTimeout(`https://api.telegram.org/bot${cfg.tgToken}/sendMessage`,
      {method:"POST",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({chat_id:cfg.tgChat,text:`🏨 ${cfg.hotel}\n${title}\n${body}`})});
    if(!r.ok) throw new Error("HTTP "+r.status); }]);
  if (cfg.email && cfg.resendKey) channels.push(["email",async()=>{
    const r=await fetchTimeout("https://api.resend.com/emails",
      {method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${cfg.resendKey}`},
       body:JSON.stringify({from:"AI Front Desk <onboarding@resend.dev>",to:[cfg.email],
         subject:`[${cfg.hotel}] ${title}`,text:body})});
    if(!r.ok) throw new Error("HTTP "+r.status); }]);
  if (!channels.length){
    const detail = cfg.email && !cfg.resendKey
      ? "Email set but no Resend API key; no webhook/Telegram configured"
      : "No channel configured (webhook / Telegram / email) — event is in the dashboard inbox";
    await insertRow("notifications",{type,title,body,channel:"none",status:"not_configured",detail}).catch(()=>{});
    return {configured:false};
  }
  const results=[];
  for (const [channel,fn] of channels){
    try{ await fn();
      await insertRow("notifications",{type,title,body,channel,status:"sent",detail:""});
      results.push({channel,status:"sent"});
    }catch(e){
      await insertRow("notifications",{type,title,body,channel,status:"failed",detail:String(e.message||e).slice(0,200)}).catch(()=>{});
      results.push({channel,status:"failed"});
    }
  }
  return {configured:true,results};
}
const notifyAsync=(type,title,body)=>{ notify(type,title,body).catch(e=>console.error("notify:",e.message)); };

/* ---------------- chat brain ---------------- */
async function answerFor(text,lang){
  const s = await getSettings(); const kb = await getKnowledge();
  const topic = detectIntent(text);
  let tpl = (lang==="en" && kb[topic]) ? kb[topic] : (ANSWERS[topic][lang] || ANSWERS[topic].en);
  const reply = tpl.replaceAll("{hotel}",s.hotel_name).replaceAll("{direct}",s.direct_price)
    .replaceAll("{ota}",s.ota_price).replaceAll("{parking}",s.parking_price);
  return { topic, reply, settings:s };
}

/* ---------------- guest link / catalogs ---------------- */
const GUEST_UPSELLS=[
  {key:"early-checkin",name_en:"Early check-in (12 PM)",name_ru:"Ранний заезд (12:00)",price:35},
  {key:"late-checkout",name_en:"Late checkout (1 PM)",name_ru:"Поздний выезд (13:00)",price:35},
  {key:"upgrade",name_en:"Room upgrade to Oceanfront King",name_ru:"Апгрейд до Oceanfront King",price:40},
  {key:"parking",name_en:"Reserved parking spot",name_ru:"Забронированное место парковки",price:15},
  {key:"beach-bundle",name_en:"Beach bundle: 2 chairs + umbrella + cooler",name_ru:"Пляжный пакет: 2 кресла + зонт + холодильник",price:25},
  {key:"breakfast-plus",name_en:"Hot breakfast upgrade",name_ru:"Горячий завтрак (апгрейд)",price:12}];
const BEACH_MENU=[
  {key:"burger",name_en:"Boardwalk Burger",name_ru:"Бургер Boardwalk",price:16,cat:"food"},
  {key:"crabcake",name_en:"Crab Cake Sandwich",name_ru:"Сэндвич с крабовым кейком",price:19,cat:"food"},
  {key:"salad",name_en:"Caesar Salad",name_ru:"Салат Цезарь",price:13,cat:"food"},
  {key:"lemonade",name_en:"Fresh Lemonade",name_ru:"Свежий лимонад",price:7,cat:"drink"},
  {key:"coffee",name_en:"Iced Coffee",name_ru:"Айс-кофе",price:6,cat:"drink"},
  {key:"chair",name_en:"Beach chair rental (day)",name_ru:"Аренда пляжного кресла (день)",price:15,cat:"rental"},
  {key:"umbrella",name_en:"Umbrella rental (day)",name_ru:"Аренда зонта (день)",price:20,cat:"rental"},
  {key:"bike",name_en:"Bike rental (day)",name_ru:"Аренда велосипеда (день)",price:25,cat:"rental"}];
const PARKING_TYPES={standard:15,"second-car":25,oversized:35,"boat-trailer":45};
async function ensureGuestLink(lead){
  let gs=await findRow("guest_sessions","lead_id",lead.id);
  if (!gs) gs=await insertRow("guest_sessions",
    {token:crypto.randomBytes(12).toString("hex"),lead_id:lead.id,checkin_data:{},upsells:[],total:0,status:"invited"});
  return gs;
}
async function leadById(id){
  if (dbMode==="memory") return mem.leads.find(l=>l.id===id)||null;
  const r=await q(`SELECT * FROM leads WHERE id=$1`,[id]); return r.rows[0]||null;
}
function reviewReplyDraft(rv,hotel){
  const name=(rv.guest_name||"Guest").split(" ")[0];
  if (rv.rating>=4) return `Dear ${name}, thank you for the ${rv.rating}-star review! We're glad you enjoyed your stay at ${hotel}. `+
    `We'd love to welcome you back — book direct next time for our best rate and free parking. Warm regards, the ${hotel} team.`;
  return `Dear ${name}, thank you for your honest feedback, and I'm sorry your stay fell short. `+
    `We've shared your comments with our team and are addressing them right away. Please contact us directly so we can make it right on your next visit. — Manager, ${hotel}`;
}

/* ---------------- http ---------------- */
function send(res,code,obj,headers={}){
  const body = typeof obj==="string" ? obj : JSON.stringify(obj);
  res.writeHead(code,{"Content-Type": typeof obj==="string" ? "text/html; charset=utf-8" : "application/json",...headers});
  res.end(body);
}
function readBody(req){ return new Promise(r=>{ let d=""; req.on("data",c=>d+=c); req.on("end",()=>{ try{r(JSON.parse(d||"{}"))}catch{r({})} }); }); }
function cookies(req){ const o={}; (req.headers.cookie||"").split(";").forEach(p=>{ const i=p.indexOf("="); if(i>0) o[p.slice(0,i).trim()]=p.slice(i+1).trim(); }); return o; }
async function sessionUser(req){
  const t=cookies(req).fd_session; if(!t) return null;
  if (dbMode==="memory"){ const s=mem.sessions.find(x=>x.token===t && x.expires>Date.now());
    return s ? mem.users.find(u=>u.id===s.user_id) : null; }
  const r=await q(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires>now()`,[t]);
  return r.rows[0]||null;
}
const UPSELL_PRICES={parking:15,"late-checkout":35,"bike-rental":25,"beach-kit":20};

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,"http://x"); const p=url.pathname;
  try{
    if (p==="/api/health") return send(res,200,{ok:true,db:dbMode});
    if (p==="/api/chat" && req.method==="POST"){
      const b=await readBody(req); const lang=normLang(b.lang);
      let cid=b.conversation_id;
      if (!cid){ const c=await addConversation(b.channel||"chat",lang,b.phone); cid=c.id; }
      await addMessage(cid,"guest",String(b.message||""));
      const {topic,reply}=await answerFor(b.message,lang);
      await addMessage(cid,"ai",reply);
      await logActivity(`Chat (${lang}) topic=${topic}`,"chat",cid);
      if (topic==="fallback"){
        await logActivity(`❓ Unanswered guest question (${lang}): ${String(b.message||"").slice(0,120)}`,"unanswered",cid);
        notifyAsync("unanswered_question","❓ Guest question needs a human",
          `Lang: ${lang}\nQuestion: ${String(b.message||"").slice(0,300)}\nOpen the owner dashboard inbox to reply.`);
      }
      return send(res,200,{conversation_id:cid,topic,reply,lang,
        booking_intent:["price","group"].includes(topic),
        upsells: topic==="price" ? ["parking","late-checkout","bike-rental"] : []});
    }
    if (p==="/api/lead" && req.method==="POST"){
      const b=await readBody(req); const s=await getSettings();
      const nights=Math.max(1,Math.round((new Date(b.checkout)-new Date(b.checkin))/864e5)||2);
      const upsells=Array.isArray(b.upsells)?b.upsells.filter(u=>UPSELL_PRICES[u]):[];
      const amount=nights*Number(s.direct_price)+upsells.reduce((a,u)=>a+UPSELL_PRICES[u],0);
      const lead=await insertLead({name:String(b.name||"Guest"),phone:String(b.phone||""),
        checkin:b.checkin||"",checkout:b.checkout||"",guests:Number(b.guests)||2,
        room_type:b.room_type||"Oceanfront King",amount,status:"booked",
        source:b.source||"chat",upsells});
      const gs=await ensureGuestLink(lead);
      await logActivity(`💰 Direct booking: ${lead.name} $${amount} via ${lead.source} (${lead.checkin} → ${lead.checkout})`,"lead",lead.id);
      notifyAsync("new_booking","💰 New direct booking",
        `${lead.name} · ${lead.phone}\n${lead.checkin} → ${lead.checkout} · ${lead.guests} guests · $${amount}\nSource: ${lead.source}. Guest Link sent to guest.`);
      return send(res,200,{ok:true,lead,confirmation:`FD-${lead.id.slice(0,6).toUpperCase()}`,
        guest_link:`/guest/${gs.token}`});
    }
    if (p==="/api/sms-sim" && req.method==="POST"){ /* simulation, no real SMS */
      const b=await readBody(req); const lang=normLang(b.lang);
      const c=await addConversation("missed-call-sms",lang,b.phone);
      const s=await getSettings();
      const SMS_T={
        en:`Hi, this is ${s.hotel_name} — sorry we missed your call! How can we help? Rooms this weekend from $${s.direct_price} direct.`,
        ru:`Здравствуйте, это ${s.hotel_name} — извините, что пропустили звонок! Чем помочь? Номера на выходные от $${s.direct_price} при прямом бронировании.`,
        es:`Hola, somos ${s.hotel_name}: perdón por no contestar. ¿En qué le ayudamos? Habitaciones desde $${s.direct_price} directo.`,
        de:`Hallo, hier ist ${s.hotel_name} — sorry, wir haben Ihren Anruf verpasst! Zimmer ab $${s.direct_price} direkt.`,
        fr:`Bonjour, ici ${s.hotel_name} — désolé pour l'appel manqué ! Chambres dès ${s.direct_price} $ en direct.`,
        pt:`Olá, aqui é o ${s.hotel_name} — desculpe a chamada perdida! Quartos a partir de $${s.direct_price} direto.`,
        it:`Ciao, siamo ${s.hotel_name} — scusa per la chiamata persa! Camere da $${s.direct_price} diretto.`,
        pl:`Cześć, tu ${s.hotel_name} — przepraszamy za nieodebrany telefon! Pokoje od $${s.direct_price} bezpośrednio.`,
        uk:`Вітаємо, це ${s.hotel_name} — вибачте за пропущений дзвінок! Номери від $${s.direct_price} напряму.`,
        zh:`您好，这里是 ${s.hotel_name}，抱歉漏接您的电话！直订房间每晚 $${s.direct_price} 起。`,
        ja:`${s.hotel_name}です。お電話に出られず申し訳ありません。直接予約は1泊 $${s.direct_price} からです。`,
        ko:`안녕하세요, ${s.hotel_name}입니다. 전화를 놓쳐 죄송합니다! 직접 예약 1박 $${s.direct_price}부터입니다.`};
      const sms=SMS_T[lang]||SMS_T.en;
      await addMessage(c.id,"ai",sms);
      return send(res,200,{ok:true,simulation:true,conversation_id:c.id,sms});
    }
    /* ---- Guest Link (pre-arrival page) ---- */
    if (p==="/api/guest/demo" && req.method==="POST"){
      const s=await getSettings();
      const lead=await insertLead({name:"Demo Guest",phone:"+1 757 555 0100",
        checkin:new Date(Date.now()+864e5).toISOString().slice(0,10),
        checkout:new Date(Date.now()+3*864e5).toISOString().slice(0,10),
        guests:2,room_type:"Oceanfront King",amount:2*Number(s.direct_price),
        status:"booked",source:"guest-link-demo",upsells:[]});
      const gs=await ensureGuestLink(lead);
      return send(res,200,{ok:true,guest_link:`/guest/${gs.token}`,token:gs.token});
    }
    const guestMatch=p.match(/^\/api\/guest\/([a-f0-9]{16,})(\/(checkin|upsell|request))?$/);
    if (guestMatch){
      const gs=await findRow("guest_sessions","token",guestMatch[1]);
      if (!gs) return send(res,404,{error:"Guest link not found"});
      const lead=await leadById(gs.lead_id); const s=await getSettings();
      if (req.method==="GET" && !guestMatch[3])
        return send(res,200,{ok:true,lead,session:gs,hotel:s.hotel_name,address:s.address,phone:s.phone,
          upsell_catalog:GUEST_UPSELLS,
          compendium:{wifi:"Network: SeabreezeGuest · password on the room card / check-in SMS",
            breakfast:"7:00–10:00 AM, lobby lounge (included)",
            pool:"Outdoor pool 9 AM–9 PM in season (May–Sep)",
            beach:"Boardwalk 2-minute walk; free chairs & umbrellas at the front desk",
            parking:`On-site $${s.parking_price}/night, EV charging at the front lot`,
            local:"Rudee Inlet fishing & dolphin tours 5 min · Virginia Aquarium 10 min · First Landing State Park 15 min"},
          payment_link:s.stripe_payment_link||""});
      const b=await readBody(req);
      if (guestMatch[3]==="checkin"){
        const data={name:String(b.name||lead?.name||""),phone:String(b.phone||lead?.phone||""),
          eta:String(b.eta||""),guests:Number(b.guests)||lead?.guests||2,requests:String(b.requests||"")};
        const upd=await updateRow("guest_sessions",gs.id,{checkin_data:data,status:"checked_in"});
        await logActivity(`✅ Online check-in: ${data.name} (ETA ${data.eta||"—"})`,"checkin",gs.id);
        notifyAsync("checkin","✅ Guest checked in online",`${data.name} · ETA ${data.eta||"—"} · ${data.requests||"no special requests"}`);
        return send(res,200,{ok:true,session:upd});
      }
      if (guestMatch[3]==="upsell"){
        const keys=Array.isArray(b.items)?b.items:[];
        const chosen=GUEST_UPSELLS.filter(u=>keys.includes(u.key));
        const prev=Array.isArray(gs.upsells)?gs.upsells:[];
        const merged=[...new Set([...prev,...chosen.map(u=>u.key)])];
        const total=GUEST_UPSELLS.filter(u=>merged.includes(u.key)).reduce((a,u)=>a+u.price,0);
        const upd=await updateRow("guest_sessions",gs.id,{upsells:merged,total});
        if (chosen.length){
          await logActivity(`🛎 Guest Link upsell: ${lead?.name||"Guest"} +$${chosen.reduce((a,u)=>a+u.price,0)} (${chosen.map(u=>u.key).join(", ")})`,"upsell",gs.id);
          notifyAsync("upsell","🛎 Guest Link upsell sold",
            `${lead?.name||"Guest"} added: ${chosen.map(u=>u.name_en).join(", ")} (+$${chosen.reduce((a,u)=>a+u.price,0)})`);
        }
        return send(res,200,{ok:true,session:upd,total,
          payment_link:s.stripe_payment_link||"",
          payment_note:s.stripe_payment_link?"Pay securely via the payment link.":"Demo: connect a Stripe Payment Link in settings to collect payment."});
      }
      if (guestMatch[3]==="request"){
        const type=["housekeeping","maintenance","towels","other"].includes(b.type)?b.type:"other";
        const ticket=await insertRow("ops_tickets",{room:String(b.room||""),type:type==="towels"?"housekeeping":type,
          priority:b.priority==="high"?"high":"medium",status:"open",assignee:"",photo_url:String(b.photo_url||""),
          description:String(b.description||type),source:"guest-link"});
        await logActivity(`🧹 Guest request (${type}) room ${b.room||"—"}: ${String(b.description||"").slice(0,100)}`,"ticket",ticket.id);
        notifyAsync("ops_ticket","🧹 New guest request",`${type} · room ${b.room||"—"}\n${String(b.description||"").slice(0,200)}`);
        return send(res,200,{ok:true,ticket});
      }
    }
    /* ---- Review Rescue pulse ---- */
    if (p==="/api/review" && req.method==="POST"){
      const b=await readBody(req); const s=await getSettings();
      const rating=Math.min(5,Math.max(1,Number(b.rating)||5));
      let leadId="";
      if (b.token){ const gs=await findRow("guest_sessions","token",String(b.token)); if(gs) leadId=gs.lead_id; }
      const rv=await insertRow("reviews",{lead_id:leadId,guest_name:String(b.name||"Guest"),
        room:String(b.room||""),rating,comment:String(b.comment||""),
        status:rating<=3?"recovery":"happy",reply_draft:""});
      await logActivity(`${rating<=3?"🚨":"⭐"} Mid-stay pulse ${rating}/5 from ${rv.guest_name} (room ${rv.room||"—"})`,"review",rv.id);
      if (rating<=3) notifyAsync("review_alert","🚨 Unhappy guest — act before checkout",
        `${rv.guest_name} · room ${rv.room||"—"} · ${rating}/5\n"${rv.comment.slice(0,250)}"\nRecovery ticket created in the dashboard.`);
      return send(res,200,{ok:true,review:rv,
        review_links:{google:s.review_google_url,tripadvisor:s.review_tripadvisor_url},
        message:rating<=3?"Thank you — our manager has been alerted and will make it right today."
          :"Thank you! If you have a moment, a public review helps our family hotel a lot."});
    }
    /* ---- Group / wedding / military autopilot ---- */
    if (p==="/api/group-inquiry" && req.method==="POST"){
      const b=await readBody(req); const s=await getSettings();
      const nights=Math.max(1,Math.round((new Date(b.checkout)-new Date(b.checkin))/864e5)||1);
      const roomsCount=Math.max(1,Number(b.rooms_count)||5);
      const estimate=roomsCount*nights*Number(s.group_rate)+Number(s.venue_fee||0);
      const gi=await insertRow("group_inquiries",{name:String(b.name||""),phone:String(b.phone||""),
        email:String(b.email||""),event_type:String(b.event_type||"group"),
        checkin:b.checkin||"",checkout:b.checkout||"",rooms_count:roomsCount,
        guests:Number(b.guests)||roomsCount*2,estimate,status:"new"});
      await logActivity(`🎉 Group inquiry: ${gi.event_type}, ${roomsCount} rooms × ${nights} nights, est. $${estimate}`,"group",gi.id);
      notifyAsync("group_inquiry","🎉 New group/wedding inquiry",
        `${gi.name} · ${gi.phone} · ${gi.email}\n${gi.event_type}: ${roomsCount} rooms, ${gi.checkin} → ${gi.checkout}\nInstant estimate sent: $${estimate}`);
      return send(res,200,{ok:true,inquiry:gi,nights,group_rate:Number(s.group_rate),venue_fee:Number(s.venue_fee||0),
        deposit_link:s.stripe_payment_link||"",
        proposal:`${s.hotel_name} — ${gi.event_type} proposal: ${roomsCount} rooms × ${nights} night(s) at $${s.group_rate} group rate + $${s.venue_fee} venue fee = $${estimate}. Includes breakfast, parking for group leader, one invoice. Hold valid 7 days.`});
    }
    /* ---- Beach / pool QR ordering ---- */
    if (p==="/api/beach-menu") return send(res,200,{ok:true,menu:BEACH_MENU});
    if (p==="/api/beach-order" && req.method==="POST"){
      const b=await readBody(req);
      const items=(Array.isArray(b.items)?b.items:[]).map(i=>{
        const m=BEACH_MENU.find(x=>x.key===i.key); if(!m) return null;
        return {key:m.key,name:m.name_en,price:m.price,qty:Math.max(1,Number(i.qty)||1)};}).filter(Boolean);
      if (!items.length) return send(res,400,{error:"Empty order"});
      const total=items.reduce((a,i)=>a+i.price*i.qty,0);
      const order=await insertRow("beach_orders",{guest_name:String(b.name||"Guest"),
        location:String(b.location||""),items,total,status:"new"});
      await logActivity(`🏖 Beach/pool order $${total} → ${order.location||"—"} (${items.map(i=>i.qty+"× "+i.name).join(", ")})`,"order",order.id);
      notifyAsync("beach_order","🏖 New beach/pool order",
        `${order.guest_name} · ${order.location}\n${items.map(i=>`${i.qty}× ${i.name}`).join("\n")}\nTotal $${total}`);
      return send(res,200,{ok:true,order,eta_minutes:15});
    }
    /* ---- Parking reservation ---- */
    if (p==="/api/parking" && req.method==="POST"){
      const b=await readBody(req); const s=await getSettings();
      const type=PARKING_TYPES[b.vehicle_type]!==undefined?b.vehicle_type:"standard";
      const nights=Math.max(1,Number(b.nights)||1);
      const price=(type==="standard"?Number(s.parking_price):PARKING_TYPES[type])*nights;
      const code="PARK-"+crypto.randomBytes(3).toString("hex").toUpperCase();
      const pass=await insertRow("parking_passes",{guest_name:String(b.name||"Guest"),phone:String(b.phone||""),
        date:b.date||"",plate:String(b.plate||"").toUpperCase(),vehicle_type:type,nights,price,code,status:"reserved"});
      await logActivity(`🅿 Parking reserved: ${pass.plate} (${type}) ${nights} night(s) $${price} ${code}`,"parking",pass.id);
      notifyAsync("parking","🅿 Parking reservation",`${pass.guest_name} · ${pass.plate} · ${type} · ${pass.date} · $${price} · pass ${code}`);
      return send(res,200,{ok:true,pass});
    }
    /* ---- Lost & Found ---- */
    if (p==="/api/lost-found" && req.method==="POST"){
      const b=await readBody(req);
      const rec=await insertRow("lost_found",{guest_name:String(b.name||""),contact:String(b.contact||""),
        item:String(b.item||""),description:String(b.description||""),location:String(b.location||""),status:"reported"});
      await logActivity(`🔎 Lost & found report: ${rec.item} (${rec.location||"—"})`,"lost_found",rec.id);
      notifyAsync("lost_found","🔎 Lost & found report",`${rec.item} — ${rec.description}\nWhere: ${rec.location} · Contact: ${rec.contact}`);
      return send(res,200,{ok:true,record:rec});
    }
    if (p==="/api/login" && req.method==="POST"){
      const b=await readBody(req); let user=null;
      if (dbMode==="memory") user=mem.users.find(u=>u.username===b.username);
      else { const r=await q(`SELECT * FROM users WHERE username=$1`,[b.username]); user=r.rows[0]; }
      if (!user || !checkPass(String(b.password||""),user.pass_hash))
        return send(res,401,{error:"Invalid login or password"});
      const token=crypto.randomBytes(32).toString("hex");
      const expires=Date.now()+14*864e5;
      if (dbMode==="memory") mem.sessions.push({token,user_id:user.id,expires});
      else await q(`INSERT INTO sessions VALUES($1,$2,to_timestamp($3))`,[token,user.id,expires/1000]);
      return send(res,200,{ok:true,username:user.username},
        {"Set-Cookie":`fd_session=${token}; HttpOnly; Path=/; Max-Age=${14*86400}; SameSite=Lax${COOKIE_SECURE?"; Secure":""}`});
    }
    if (p==="/api/logout" && req.method==="POST")
      return send(res,200,{ok:true},{"Set-Cookie":"fd_session=; HttpOnly; Path=/; Max-Age=0"});
    if (p.startsWith("/api/admin/")){
      const user=await sessionUser(req);
      if (!user) return send(res,401,{error:"Login required"});
      if (p==="/api/admin/dashboard"){
        const leads=await listLeads(); const convs=await listConversations(); const s=await getSettings();
        const booked=leads.filter(l=>l.status==="booked");
        const recovered=booked.reduce((a,l)=>a+Number(l.amount||0),0);
        const upsell=leads.reduce((a,l)=>a+(l.upsells||[]).reduce((x,u)=>x+(UPSELL_PRICES[u]||0),0),0);
        for (const l of leads.slice(0,50)) l.guest_link="/guest/"+(await ensureGuestLink(l)).token;
        const [notifications,reviews,tickets,roomsBoard,groups,orders,parking,lost,broadcasts,activity,guestSessions]=
          await Promise.all([listRows("notifications",50),listRows("reviews",50),listRows("ops_tickets",100),
            listRows("rooms_board",100),listRows("group_inquiries",50),listRows("beach_orders",50),
            listRows("parking_passes",50),listRows("lost_found",50),listRows("broadcasts",20),
            listActivity(100),listRows("guest_sessions",100)]);
        const cfg=await notifyConfig();
        const masked={...s}; for (const k of SECRET_SETTINGS) if (masked[k]) masked[k]="••••••••";
        const guestUpsell=guestSessions.reduce((a,g)=>a+Number(g.total||0),0);
        const beachRevenue=orders.reduce((a,o)=>a+Number(o.total||0),0);
        const parkingRevenue=parking.reduce((a,x)=>a+Number(x.price||0),0);
        return send(res,200,{settings:masked,knowledge:await getKnowledge(),
          notify_status:{webhook:!!cfg.webhook,telegram:!!(cfg.tgToken&&cfg.tgChat),
            email:!!(cfg.email&&cfg.resendKey),email_set:!!cfg.email,
            configured:!!(cfg.webhook||(cfg.tgToken&&cfg.tgChat)||(cfg.email&&cfg.resendKey))},
          kpi:{conversations:convs.length,leads:leads.length,booked:booked.length,
            recovered,upsell:upsell+guestUpsell,ota_saved:Math.round(recovered*0.17),
            unread:activity.filter(a=>!a.is_read).length,
            open_tickets:tickets.filter(t=>t.status!=="done").length,
            review_alerts:reviews.filter(r=>r.status==="recovery").length,
            group_pipeline:groups.filter(g=>!["won","lost"].includes(g.status)).length,
            beach_revenue:beachRevenue,parking_revenue:parkingRevenue},
          leads,conversations:convs.slice(0,30),notifications,reviews,tickets,
          rooms_board:roomsBoard.sort((a,b)=>String(a.room).localeCompare(String(b.room))),
          groups,orders,parking,lost,broadcasts,activity,
          beach_menu:BEACH_MENU,guest_upsells:GUEST_UPSELLS});
      }
      if (p==="/api/admin/inbox"){
        const filter=url.searchParams.get("filter")||"all";
        let items=await listActivity(200);
        if (filter!=="all") items=items.filter(a=>a.kind===filter);
        return send(res,200,{ok:true,items,unread:items.filter(a=>!a.is_read).length});
      }
      if (p==="/api/admin/inbox-read" && req.method==="POST"){
        const b=await readBody(req);
        if (dbMode==="memory") mem.activity.forEach(a=>{ if(b.all||a.id===b.id) a.is_read=true; });
        else if (b.all) await q(`UPDATE activity SET is_read=true`);
        else await q(`UPDATE activity SET is_read=true WHERE id=$1`,[b.id]);
        return send(res,200,{ok:true});
      }
      if (p==="/api/admin/notify-test" && req.method==="POST"){
        const r=await notify("test","🔔 Test notification","AI Front Desk notifications are working. Guest bookings and questions will arrive here instantly.");
        return send(res,200,{ok:true,...r});
      }
      const statusRoute=p.match(/^\/api\/admin\/(ticket|room|group|order|parking|lost|review)-status$/);
      if (statusRoute && req.method==="POST"){
        const b=await readBody(req);
        const table={ticket:"ops_tickets",room:"rooms_board",group:"group_inquiries",
          order:"beach_orders",parking:"parking_passes",lost:"lost_found",review:"reviews"}[statusRoute[1]];
        const patch={status:String(b.status||"")};
        if (b.assignee!==undefined) patch.assignee=String(b.assignee);
        const row=await updateRow(table,b.id,patch);
        return send(res,row?200:404,{ok:!!row,row});
      }
      if (p==="/api/admin/ticket" && req.method==="POST"){
        const b=await readBody(req);
        const ticket=await insertRow("ops_tickets",{room:String(b.room||""),type:String(b.type||"housekeeping"),
          priority:String(b.priority||"medium"),status:"open",assignee:String(b.assignee||""),
          photo_url:String(b.photo_url||""),description:String(b.description||""),source:"ops-board"});
        await logActivity(`🧹 Ops ticket room ${ticket.room}: ${ticket.description.slice(0,100)}`,"ticket",ticket.id);
        notifyAsync("ops_ticket","🧹 New ops ticket",`${ticket.type} · room ${ticket.room} · ${ticket.priority}\n${ticket.description.slice(0,200)}`);
        return send(res,200,{ok:true,ticket});
      }
      if (p==="/api/admin/review-reply" && req.method==="POST"){
        const b=await readBody(req); const s=await getSettings();
        const rv=await findRow("reviews","id",b.id);
        if (!rv) return send(res,404,{error:"Review not found"});
        const draft=reviewReplyDraft(rv,s.hotel_name);
        await updateRow("reviews",rv.id,{reply_draft:draft});
        return send(res,200,{ok:true,reply_draft:draft});
      }
      if (p==="/api/admin/broadcast" && req.method==="POST"){
        const b=await readBody(req);
        const leads=await listLeads();
        const recipients=leads.filter(l=>l.phone).length;
        const bc=await insertRow("broadcasts",{title:String(b.title||"Hotel alert"),
          body:String(b.body||""),channel:String(b.channel||"sms-simulated"),
          recipients,status:"simulated_sent"});
        await logActivity(`📣 Broadcast (${bc.channel}, simulated) to ${recipients} guests: ${bc.title}`,"broadcast",bc.id);
        return send(res,200,{ok:true,broadcast:bc,simulation:true,
          note:"Simulation: connect Twilio/Resend to send for real."});
      }
      if (p==="/api/admin/lead-status" && req.method==="POST"){
        const b=await readBody(req);
        if (dbMode==="memory"){ const l=mem.leads.find(x=>x.id===b.id); if(l) l.status=b.status; }
        else await q(`UPDATE leads SET status=$1 WHERE id=$2`,[b.status,b.id]);
        return send(res,200,{ok:true});
      }
      if (p==="/api/admin/settings" && req.method==="POST"){
        const b=await readBody(req);
        const allowed=Object.keys(DEFAULT_SETTINGS);
        const obj={}; for (const k of allowed)
          if (b[k]!==undefined && !(SECRET_SETTINGS.includes(k) && String(b[k]).startsWith("••")))
            obj[k]=String(b[k]);
        await setSettings(obj); return send(res,200,{ok:true,settings:await getSettings()});
      }
      if (p==="/api/admin/knowledge" && req.method==="POST"){
        const b=await readBody(req);
        if (ANSWERS[b.topic]) await setKnowledge(b.topic,String(b.answer||""));
        return send(res,200,{ok:true,knowledge:await getKnowledge()});
      }
      return send(res,404,{error:"Not found"});
    }
    if (p==="/widget.js"){
      const proto=req.headers["x-forwarded-proto"]||"https";
      const origin=`${proto}://${req.headers.host}`;
      return send(res,200,`(function(){var b=document.createElement('button');b.textContent='💬 Chat with us';
b.style.cssText='position:fixed;right:18px;bottom:18px;z-index:99999;background:#0b3b5e;color:#fff;border:0;border-radius:999px;padding:14px 20px;font:600 15px system-ui;box-shadow:0 8px 24px rgba(0,0,0,.3);cursor:pointer';
b.onclick=function(){window.open('${origin}/?embed=1','ai-frontdesk','width=420,height=720')};
document.body.appendChild(b);})();`,{"Content-Type":"application/javascript"});
    }
    if (p==="/" || p==="/index.html" || p.startsWith("/guest/") ||
        ["/review","/beach","/groups","/parking","/lost-found"].includes(p)){
      const f1=path.join(__dirname,"public","index.html"), f2=path.join(__dirname,"index.html");
      const f=fs.existsSync(f1)?f1:f2;
      return send(res,200,fs.readFileSync(f,"utf8"));
    }
    return send(res,404,{error:"Not found"});
  }catch(e){ console.error(e); return send(res,500,{error:"Server error"}); }
});

console.log("AI Front Desk starting: connecting to PostgreSQL (Supabase)...");
initDb().then(()=>{
  console.log(dbMode==="postgresql" ? "Database connected, schema ready." : "No DATABASE_URL — in-memory demo mode.");
  server.listen(PORT,"0.0.0.0",()=>console.log(`AI Front Desk server: http://0.0.0.0:${PORT} (db=${dbMode})`));
}).catch(e=>{
  console.error("Failed to connect to PostgreSQL / initialize schema:",e.message);
  console.error("Check DATABASE_URL (Supabase Session pooler URI) and that the project is not paused.");
  process.exit(1);
});
