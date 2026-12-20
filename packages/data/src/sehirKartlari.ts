// Şehir bilgi kartları: bir şehre ilk sefer ulaşınca açılır, albümde toplanır.
// Biçim: kimlik | simge | tanıtım | yemekler (;) | görülecek yerler (;) | biliyor muydunuz
// Sadece iyi bilinen, doğrulanabilir bilgiler yazıldı. Düzeltmek için kod değişmez, bu metin değişir.

export interface SehirKarti { simge: string; tanitim: string; yemek: string[]; yer: string[]; bilgi: string }

const KARTLAR = `
1|🌶️|Çukurova'nın kalbi, Seyhan Nehri kıyısında kurulmuş, sıcak ve bereketli bir şehir.|Adana kebabı;şalgam;bici bici|Taşköprü;Sabancı Merkez Camii;Varda Köprüsü|Taşköprü, dünyada hâlâ kullanılan en eski köprülerden biri sayılır.
2|⛰️|Nemrut Dağı'nın eteklerinde, Fırat'a yakın tarihi bir Anadolu şehri.|çiğ köfte;içli köfte;Adıyaman tava|Nemrut Dağı;Cendere Köprüsü;Perre Antik Kenti|Nemrut Dağı'ndaki dev heykeller UNESCO Dünya Mirası listesindedir.
3|🧈|Kaymağı, lokumu ve kalesiyle tanınan, termal kaynakları bol bir Ege şehri.|Afyon kaymağı;sucuk;ağzaçık|Afyonkarahisar Kalesi;Frig Vadisi;Afyon Arkeoloji Müzesi|Şehrin adı, şehrin ortasında yükselen siyah kayalıklı kaleden gelir.
4|🏔️|Türkiye'nin en yüksek dağı Ağrı Dağı'na ev sahipliği yapan doğu şehri.|abdigör köftesi;hingel;ayran aşı|İshak Paşa Sarayı;Ağrı Dağı;Meteor Çukuru|Ağrı Dağı 5.137 metreyle Türkiye'nin en yüksek zirvesidir.
5|🍎|Yeşilırmak kıyısında, kayalara oyulmuş kral mezarlarıyla ünlü şehir.|Amasya elması;keşkek;bakla dolması|Kral Kaya Mezarları;Yalıboyu Evleri;Ferhat ile Şirin Su Kanalı|Coğrafyacı Strabon Amasya'da doğmuştur.
6|🏛️|Türkiye Cumhuriyeti'nin başkenti, Anadolu'nun ortasında büyük bir şehir.|Ankara tava;döner;Beypazarı kurusu|Anıtkabir;Ankara Kalesi;Anadolu Medeniyetleri Müzesi|Ankara 13 Ekim 1923'te başkent olmuştur.
7|🏖️|Turkuaz koyları, antik kentleri ve güneşiyle Türkiye'nin turizm başkenti.|piyaz;şiş köfte;tandır|Kaleiçi;Düden Şelalesi;Aspendos Tiyatrosu|Aspendos Antik Tiyatrosu bugün hâlâ konserlere ev sahipliği yapar.
8|🌲|Kaçkar Dağları'nın yeşil vadileri ve Çoruh Nehri'yle kaplı Karadeniz şehri.|kuymak;Artvin tava;pancar çorbası|Macahel;Şavşat Karagöl;Hatila Vadisi|Macahel, UNESCO biyosfer rezerv alanıdır.
9|🫒|İnciri, zeytini ve antik kentleriyle zengin bir Ege şehri.|Aydın inciri;çökertme kebabı;keşkek|Priene;Afrodisias;Didim Apollon Tapınağı|Afrodisias, heykel okuluyla ünlü bir antik kentti ve UNESCO listesindedir.
10|🫒|Hem Marmara'ya hem Ege'ye kıyısı olan, zeytinyağı ve höşmerimiyle bilinen şehir.|höşmerim;Balıkesir kuzu tandırı;zeytinyağlılar|Cunda Adası;Kazdağları;Saat Kulesi|Kazdağları, oksijeni bol havasıyla ünlüdür.
11|🕌|Osmanlı Devleti'nin kurulduğu topraklarda küçük bir Marmara şehri.|Osmaneli ayvası;nohut dürmesi;tarhana|Ertuğrul Gazi Türbesi;Söğüt;Orhan Gazi Camii|Söğüt, Osmanlı Beyliği'nin ilk merkezi olarak bilinir.
12|🍯|Bal ve yüzen adalarıyla bilinen, dağlarla çevrili doğu şehri.|Bingöl balı;keledoş;mastuva|Yüzen Adalar (Solhan);Kale Köyü;Bingöl Dağları|Solhan'daki gölde turba adalar suyun üstünde yüzer.
13|🌋|Nemrut Kalderası ve Ahlat'ın Selçuklu mezar taşlarıyla tanınan şehir.|büryan kebabı;Bitlis köftesi;tatlı|Ahlat Selçuklu Meydan Mezarlığı;Nemrut Krater Gölü;Bitlis Kalesi|Nemrut Krater Gölü, dünyanın büyük krater göllerinden biridir.
14|🌲|Ormanları ve gölleriyle doğa tatillerinin vazgeçilmez şehri.|Mengen pilavı;Bolu keşkeği;cevizli çörek|Abant Gölü;Yedigöller;Gölcük Tabiat Parkı|Mengen ilçesi aşçılarıyla ünlüdür, her yıl aşçılık festivali yapılır.
15|🏞️|Göller Bölgesi'nin sakin şehri, Burdur Gölü kıyısında.|Burdur şiş;ceviz ezmesi;Burdur köftesi|Salda Gölü;Sagalassos;İnsuyu Mağarası|Salda Gölü'nün beyaz kumsalı Mars'ın bazı bölgelerine benzetilir.
16|🌳|Osmanlı'nın ilk başkentlerinden, Uludağ'ın eteğindeki yeşil şehir.|İskender kebap;kestane şekeri;pideli köfte|Ulu Cami;Uludağ;Cumalıkızık|Cumalıkızık köyü, Bursa ile birlikte UNESCO Dünya Mirası listesine girdi.
17|🐎|İki kıtayı ayıran boğazda, Truva ve Gelibolu'nun şehri.|peynir helvası;sardalya;Ezine peyniri|Truva Antik Kenti;Gelibolu Yarımadası;Bozcaada|Truva filmindeki tahta at bugün Çanakkale sahilinde sergilenir.
18|🧂|Tuz mağarası ve yaren geleneğiyle bilinen İç Anadolu şehri.|tutmaç;keşkek;kuru üzüm|Çankırı Tuz Mağarası;Taş Mescit;Ilgaz Dağı|Yaren sohbetleri Çankırı'nın yüzyıllık geleneksel toplantılarıdır.
19|🏺|Hititlerin başkenti Hattuşa'nın bulunduğu, leblebisiyle ünlü şehir.|Çorum leblebisi;iskilip dolması;Hingel|Hattuşa;Alacahöyük;Saat Kulesi|Hattuşa, Hitit İmparatorluğu'nun başkentiydi ve UNESCO listesindedir.
20|🐓|Bembeyaz Pamukkale travertenleri ve horozuyla tanınan şehir.|Denizli kebabı;yaprak sarması;tandır|Pamukkale;Hierapolis;Laodikeia|Denizli horozu uzun ötüşüyle bilinir.
21|🍉|Dicle kıyısında, kara bazalt surlarıyla çevrili kadim bir şehir.|kaburga dolması;Diyarbakır karpuzu;meftune|Diyarbakır Surları;Ulu Cami;On Gözlü Köprü|Diyarbakır Surları dünyanın en uzun surlarından biridir.
22|🕌|Avrupa'ya açılan kapı, Selimiye Camii'nin ve yağlı güreşin şehri.|Edirne tava ciğeri;badem ezmesi;deva-i misk|Selimiye Camii;Meriç Köprüsü;Kırkpınar|Kırkpınar Yağlı Güreşleri yüzyıllardır yapılan dünyanın en eski spor organizasyonlarından biridir.
23|🍇|Harput'un tarihi ve Hazar Gölü'yle bilinen şehir.|Harput köftesi;orcik;ekşili köfte|Harput Kalesi;Hazar Gölü;Keban Barajı|Hazar Gölü'nün altında batık bir şehir olduğu bilinir.
24|🧀|Fırat'ın doğduğu topraklarda, tulum peyniriyle tanınan şehir.|Erzincan tulum peyniri;ayran aşı;kesme aşı|Kemaliye;Girlevik Şelalesi;Altıntepe|Kemaliye'deki Taş Yol, sarp kayalara oyulmuş bir yoldur.
25|❄️|Kayak merkezleri, cağ kebabı ve Çifte Minareli Medresesiyle ünlü yüksek şehir.|cağ kebabı;kadayıf dolması;su böreği|Çifte Minareli Medrese;Palandöken;Üç Kümbetler|Erzurum, Türkiye'nin en yüksek rakımlı büyük şehirlerinden biridir.
26|🎓|Porsuk Çayı'nın içinden aktığı genç öğrenci şehri.|çiğ börek;met helvası;balaban kebabı|Odunpazarı Evleri;Sazova Parkı;Lületaşı Müzesi|Lületaşı, dünyada en çok Eskişehir'de çıkarılan beyaz bir taştır.
27|🥙|Baklavası ve mutfağıyla UNESCO Yaratıcı Şehirler ağına giren gastronomi şehri.|baklava;beyran;ali nazik|Zeugma Mozaik Müzesi;Gaziantep Kalesi;Bakırcılar Çarşısı|Çingene Kızı mozaiği Zeugma Mozaik Müzesi'nde sergilenir.
28|🌰|Fındığın başkenti sayılan yeşil bir Karadeniz şehri.|fındık;Giresun pidesi;karalahana çorbası|Giresun Adası;Giresun Kalesi;Kümbet Yaylası|Giresun Adası, Doğu Karadeniz'in en büyük adasıdır.
29|🍬|Pestil ve köme ile ünlü, dağlar arasında küçük bir şehir.|pestil;köme;kuşburnu marmelatı|Karaca Mağarası;Santa Harabeleri;Zigana|Gümüşhane'nin adı eskiden çıkarılan gümüş madenlerinden gelir.
30|🏔️|Türkiye'nin en güneydoğusunda, yüksek dağlarla çevrili şehir.|kelecoş;Hakkari bal;dolma|Cilo Dağları;Zap Vadisi;Meydan Medresesi|Cilo Dağları'nda Türkiye'nin buzullarından bazıları bulunur.
31|🥘|Medeniyetlerin buluştuğu, mutfağı UNESCO'ca tescilli Akdeniz şehri.|künefe;oruk;haytalı|Saint Pierre Kilisesi;Hatay Arkeoloji Müzesi;Harbiye Şelaleleri|Antakya'daki Saint Pierre, ilk Hristiyan mağara kiliselerinden biri olarak bilinir.
32|🌹|Gülü ve gölleriyle bilinen, Göller Bölgesi'nin merkezi.|Isparta kebabı;gül reçeli;yumurtalı ekmek|Eğirdir Gölü;Davraz Dağı;Kovada Gölü|Dünyadaki gül yağının önemli bir kısmı Isparta'da üretilir.
33|🍋|Limanı, narenciyesi ve antik kentleriyle canlı bir Akdeniz şehri.|tantuni;cezerye;kerebiç|Kızkalesi;Cennet ve Cehennem Obrukları;Tarsus|Tarsus, Aziz Paulus'un doğduğu şehir olarak bilinir.
34|🌉|İki kıta üzerinde, imparatorluklara başkentlik etmiş dev şehir.|balık ekmek;simit;İskender ve döner|Ayasofya;Topkapı Sarayı;Galata Kulesi|İstanbul, Bizans ve Osmanlı'ya toplam 1.500 yılı aşkın başkentlik etti.
35|⛵|Körfezi, Kordon'u ve rahat havasıyla Ege'nin incisi.|boyoz;kumru;İzmir köfte|Saat Kulesi;Kemeraltı;Efes Antik Kenti|Efes'teki Celsus Kütüphanesi antik dünyanın büyük kütüphanelerindendi.
36|🧀|Kaşarı, kazı ve Ani harabeleriyle ünlü sınır şehri.|Kars kaşarı;kaz eti;Kars gravyeri|Ani Harabeleri;Kars Kalesi;Çıldır Gölü|Ani, "1001 kilise şehri" olarak anılır.
37|🌲|Ormanları ve ahşap konaklarıyla Karadeniz'in batısında bir şehir.|etli ekmek;Kastamonu pastırması;banduma|Kastamonu Kalesi;Ilgaz Dağı;Valla Kanyonu|Kastamonu'daki Mahmut Bey Camii'nin ahşap iç süslemeleri meşhurdur.
38|🥟|Erciyes Dağı'nın eteğinde, mantısı ve pastırmasıyla ünlü ticaret şehri.|Kayseri mantısı;pastırma;yağlama|Erciyes Dağı;Kayseri Kalesi;Kültepe|Kültepe'de bulunan tabletler Anadolu'nun yazılı tarihinin başlangıcı sayılır.
39|🌻|Trakya'nın ormanlarla kaplı, Bulgaristan sınırındaki şehri.|Kırklareli köftesi;hardaliye;peynir helvası|Dupnisa Mağarası;İğneada Longoz Ormanları;Demirköy Dökümhanesi|İğneada'daki longoz ormanları Türkiye'nin nadir su basar ormanlarındandır.
40|🎵|Abdallık geleneği ve Neşet Ertaş'la anılan İç Anadolu şehri.|çullama;Kırşehir köftesi;mahluta|Cacabey Medresesi;Aşıkpaşa Türbesi;Kesikköprü|Usta sazcı Neşet Ertaş'ın türküleri Kırşehir'le özdeşleşmiştir.
41|🏭|İzmit Körfezi kıyısında Türkiye'nin sanayi merkezlerinden biri.|pişmaniye;Kandıra yoğurdu;Kandıra peyniri|Saat Kulesi;Kartepe;Seka Park|Pişmaniye İzmit'in en bilinen tatlısıdır.
42|🕌|Selçuklu'nun başkenti, Mevlânâ'nın şehri.|etli ekmek;fırın kebabı;bamya çorbası|Mevlânâ Müzesi;Meram Bağları;Alaaddin Tepesi|Çatalhöyük, insanlığın bilinen en eski yerleşimlerinden biridir ve Konya'nın Çumra ilçesindedir.
43|🏺|Çinisi ve termal kaplıcalarıyla bilinen Ege şehri.|cimcik;sıkma;Kütahya tarhanası|Aizanoi;Kütahya Kalesi;Çini Müzesi|Aizanoi'deki Zeus Tapınağı, Anadolu'nun en iyi korunmuş tapınaklarındandır.
44|🍑|Türkiye'nin kayısı başkenti.|kayısı;kağıt kebabı;Malatya köftesi|Arslantepe;Nemrut'a çıkış yolu;Battalgazi|Arslantepe Höyüğü 2021'de UNESCO Dünya Mirası listesine alındı.
45|🍇|Sultan üzümü ve mesir macunu şenliğiyle tanınan Ege şehri.|mesir macunu;Manisa kebabı;sultaniye üzüm|Spil Dağı;Sardes Antik Kenti;Muradiye Camii|Mesir Macunu Festivali UNESCO listesinde yer alır.
46|🍦|Dövme dondurması ve kahramanlığıyla ünlü şehir.|Maraş dondurması;tarhana;eli böğründe|Kahramanmaraş Kalesi;Ulu Cami;Germanicia|Maraş dondurması salep ve keçi sütüyle yapılır, uzar ama erimez gibi durur.
47|🏰|Mezopotamya ovasına bakan taş evleriyle masalsı bir şehir.|kaburga dolması;sembusek;Mardin kebabı|Deyrulzafaran Manastırı;Zinciriye Medresesi;Dara Antik Kenti|Eski Mardin'in taş evleri yamaçta basamak basamak dizilir.
48|⛵|Bodrum, Marmaris ve Fethiye ile Türkiye'nin en ünlü tatil kıyıları.|çökertme kebabı;keşkek;balık|Bodrum Kalesi;Ölüdeniz;Saklıkent Kanyonu|Bodrum'daki Halikarnas Mozolesi antik dünyanın yedi harikasından biriydi.
49|🌷|Muş Ovası ve lalesiyle bilinen doğu şehri.|Muş köftesi;hirise;ayran aşı|Malazgirt Meydan Muharebesi Anıtı;Muş Lalesi;Haspet Kalesi|Malazgirt Zaferi 1071'de Muş'un Malazgirt ilçesinde kazanıldı.
50|🎈|Kapadokya'nın peri bacaları ve balonlarıyla dünyaca ünlü şehir.|testi kebabı;Nevşehir tavası;aşure|Göreme;Derinkuyu Yeraltı Şehri;Uçhisar Kalesi|Derinkuyu Yeraltı Şehri birkaç kat aşağı iner ve binlerce kişiyi barındırabiliyordu.
51|🥔|Aladağlar'ın eteğinde, patatesi ve elmasıyla bilinen şehir.|Niğde tava;Bor köftesi;dövme|Aladağlar;Gümüşler Manastırı;Niğde Kalesi|Gümüşler Manastırı Kapadokya'nın en iyi korunmuş manastırlarından biridir.
52|🌰|Fındık bahçeleri ve teleferikle çıkılan Boztepe'nin şehri.|Ordu pidesi;pancar çorbası;fındık|Boztepe;Yason Burnu;Perşembe Yaylası|Boztepe'ye şehir merkezinden teleferikle çıkılır.
53|🍵|Çay bahçeleri ve yaylalarıyla Türkiye'nin çay şehri.|muhlama;Rize simidi;hamsi|Ayder Yaylası;Zil Kale;Fırtına Vadisi|Türkiye'de üretilen çayın büyük kısmı Rize'den gelir.
54|🚗|Sapanca Gölü ve ıslama köftesiyle bilinen Marmara şehri.|ıslama köfte;Sakarya kabağı;Akyazı köftesi|Sapanca Gölü;Acarlar Longozu;Justinianus Köprüsü|Sakarya'nın Akyazı ve Adapazarı ilçeleri köfteleriyle meşhurdur.
55|⛵|Milli Mücadele'nin başladığı şehir, Karadeniz'in en büyük limanlarından.|Samsun pidesi;nokul;Bafra pidesi|Bandırma Vapuru;Amisos Tepesi;Kızılırmak Deltası|Atatürk 19 Mayıs 1919'da Samsun'a çıkarak Milli Mücadele'yi başlattı.
56|🧶|Battaniyesi, büryan kebabı ve fıstığıyla bilinen şehir.|büryan kebabı;perde pilavı;Siirt fıstığı|Veysel Karani Türbesi;Botan Vadisi;Ulu Cami|Siirt battaniyesi tiftik keçisinin yününden dokunur.
57|⛵|Türkiye'nin en kuzey ucunda, sakin ve doğal bir liman şehri.|Sinop mantısı;nokul;Boyabat pastırması|Sinop Cezaevi;Hamsilos Koyu;İnceburun|Türkiye'nin en kuzey noktası İnceburun Sinop'tadır.
58|🏛️|Selçuklu eserleri ve Sivas Kongresi'nin şehri.|Sivas köftesi;madımak;kesme çorbası|Divriği Ulu Camii;Gök Medrese;Kongre Binası|Divriği Ulu Camii ve Darüşşifası UNESCO Dünya Mirası listesindedir.
59|🍷|Marmara kıyısında, köftesi ve bağlarıyla Trakya şehri.|Tekirdağ köftesi;peynir helvası;hayrabolu tatlısı|Rakoczi Müzesi;Şarköy;Uçmakdere|Macar prensi Rakoczi sürgünde Tekirdağ'da yaşadı.
60|🍲|Tokat kebabı ve yaprak sarmasıyla tanınan, tarihi han ve hamamlı şehir.|Tokat kebabı;bat;yaprak sarma|Taşhan;Ballıca Mağarası;Gök Medrese|Ballıca Mağarası'nın havası astım hastalarına iyi geldiği söylenir.
61|🏔️|Sümela Manastırı'yla, hamsisiyle ve Karadeniz kültürüyle ünlü şehir.|Akçaabat köftesi;hamsi tava;kuymak|Sümela Manastırı;Uzungöl;Atatürk Köşkü|Sümela Manastırı sarp bir kayalığın ortasına kurulmuştur.
62|🏞️|Munzur Vadisi'nin şehri, Türkiye'nin en az nüfuslu illerinden.|kavut;zerfet;tirit|Munzur Vadisi Milli Parkı;Munzur Gözeleri;Uzunçayır Barajı|Munzur Vadisi, ülkenin en büyük milli parklarından biridir.
63|🐟|Peygamberler şehri, Balıklıgöl ve Göbeklitepe'nin bulunduğu şehir.|Urfa kebabı;çiğ köfte;isot|Göbeklitepe;Balıklıgöl;Harran Evleri|Göbeklitepe yaklaşık 11.000 yıllık, bilinen en eski tapınak alanı sayılır.
64|🧵|Halısı ve antik Lidya hazineleriyle bilinen Ege şehri.|tarhana;Uşak köftesi;keşkek|Ulubey Kanyonu;Uşak Arkeoloji Müzesi;Blaundos|Karun Hazinesi'nin parçaları Uşak Arkeoloji Müzesi'nde sergilenir.
65|🐈|Van Gölü, kahvaltısı ve iki renk gözlü kedisiyle ünlü şehir.|Van kahvaltısı;otlu peynir;murtuğa|Akdamar Adası;Van Kalesi;Muradiye Şelalesi|Van kedilerinin bir gözü mavi, diğeri sarı olabilir.
66|🌾|Bozok yaylasında, tarihi ve sade bir İç Anadolu şehri.|Yozgat testi kebabı;arabaşı çorbası;tandır|Çamlık Milli Parkı;Sorgun Termal;Kerkenes|Yozgat Çamlığı Türkiye'nin ilk milli parkıdır.
67|⛏️|Kömürü ve Karadeniz kıyısındaki mağaralarıyla bilinen şehir.|Zonguldak pidesi;mısır ekmeği;kara lahana|Gökgöl Mağarası;Filyos;Kapuz Plajı|Türkiye'de taş kömürü ilk kez Zonguldak'ta bulundu.
68|⛰️|Hasan Dağı'nın eteğinde, Ihlara Vadisi'nin şehri.|Aksaray tava;pilavlı mantı;höşmerim|Ihlara Vadisi;Tuz Gölü;Sultanhanı Kervansarayı|Sultanhanı, Anadolu'nun en büyük Selçuklu kervansaraylarından biridir.
69|🏔️|Türkiye'nin en küçük nüfuslu illerinden, dağların arasında sakin bir şehir.|Bayburt tava;lor dolması;hasuta|Bayburt Kalesi;Baksı Müzesi;Aydıntepe Yeraltı Şehri|Baksı Müzesi, köy içinde kurulmuş ödüllü bir çağdaş sanat müzesidir.
70|📜|Karamanoğulları'nın başkenti, Türkçenin resmi dil ilan edildiği şehir.|Karaman tava;arabaşı;bıçak arası|Karaman Kalesi;Binbirkilise;Manazan Mağaraları|Karamanoğlu Mehmet Bey 1277'de Türkçeyi resmi dil ilan etti.
71|⚙️|Ankara'ya komşu, Kızılırmak kıyısında bir sanayi şehri.|keşkek;tarhana;bulgur pilavı|Hasandede Türbesi;Kapulukaya Barajı;Silah Müzesi|Kırıkkale'de makine ve silah sanayisinin köklü fabrikaları vardır.
72|🛢️|Hasankeyf'e yakın, Türkiye'nin petrol şehri.|perde pilavı;içli köfte;Batman kebabı|Hasankeyf;Malabadi Köprüsü;Raman Dağı|Türkiye'de ilk ticari petrol Batman'daki Raman Dağı'nda çıkarıldı.
73|⛰️|Cudi Dağı'nın eteğinde, sınırda yer alan dağlık bir şehir.|içli köfte;perde pilavı;bulgur pilavı|Cudi Dağı;Cizre Kalesi;Nuh Nebi Türbesi|Bir rivayete göre Nuh'un Gemisi Cudi Dağı'na oturmuştur.
74|🏖️|Amasra'nın şirin koylarıyla bilinen küçük bir Karadeniz şehri.|Amasra salatası;Bartın pidesi;pumpum çorbası|Amasra;İnkumu;Güzelcehisar Lav Sütunları|Amasra, Roma ve Ceneviz izleri taşıyan bir yarımada kasabasıdır.
75|🦢|Çıldır Gölü üstünde atlı kızaklarıyla bilinen yayla şehri.|kaz eti;Ardahan balı;erişte|Çıldır Gölü;Şeytan Kalesi;Ardahan Kalesi|Kışın donan Çıldır Gölü'nde atlı kızakla gezilir.
76|🍑|Ağrı Dağı'na en yakın bakış açısına sahip sınır şehri.|Iğdır kayısısı;bozbaş;Iğdır köftesi|Ağrı Dağı manzarası;Tuzluca Tuz Mağaraları;Kanlı Göl|Iğdır, Ermenistan, İran ve Azerbaycan'a (Nahçıvan) sınırı olan tek ildir.
77|🌸|Termal kaynakları ve çiçek seralarıyla bilinen küçük Marmara şehri.|Yalova sütlüsü;Çınarcık balığı;kiraz|Termal;Karaca Arboretumu;Atatürk Köşkü|Yalova, Türkiye'nin süs bitkisi üretim merkezlerindendir.
78|🏘️|Safranbolu'nun tarihi Osmanlı evleriyle dünyaca tanınan şehir.|Safranbolu lokumu;yaprak sarma;bükme|Safranbolu Evleri;Yörük Köyü;İncekaya Su Kemeri|Safranbolu, UNESCO Dünya Mirası listesindeki bir Osmanlı kasabasıdır.
79|🫒|Suriye sınırında, zeytini ve üzümüyle bilinen küçük şehir.|Kilis tava;cennet çamuru;zeytin|Ravanda Kalesi;Kilis Mevlevihanesi;Oylum Höyük|Kilis, Türkiye'nin yüz ölçümü en küçük illerinden biridir.
80|🥜|Yer fıstığının merkezi, Çukurova'nın doğusunda bir şehir.|yer fıstığı;Osmaniye kebabı;cartlak kebabı|Karatepe-Aslantaş;Hemite Kalesi;Zorkun Yaylası|Karatepe'de Fenike ve Luvi dillerinde yazılmış ünlü bir yazıt bulunur.
81|🌲|Ormanları ve şelaleleriyle iki büyük şehir arasında yeşil bir mola.|mısır ekmeği;Akçakoca balığı;fındık|Güzeldere Şelalesi;Konuralp;Akçakoca|Akçakoca, fındık bahçeleri arasında Karadeniz kıyısındadır.
SOF|🏛️|Bulgaristan'ın başkenti, Vitoşa Dağı'nın eteğinde.|banitsa;şopska salatası;kebapçe|Aleksandr Nevski Katedrali;Vitoşa Bulvarı;Banya Başı Camii|Banya Başı Camii'ni Mimar Sinan inşa etti.
FIL|🎭|Bulgaristan'ın ikinci büyük şehri, Roma tiyatrosuyla ünlü.|banitsa;kebapçe;lyutenitsa|Roma Tiyatrosu;Eski Şehir;Cuma Camii|Filibe, Avrupa'nın sürekli yerleşilen en eski şehirlerinden biri sayılır.
BUR|⛱️|Karadeniz kıyısında, Bulgaristan'ın büyük liman şehri.|balık çorbası;banitsa;şopska salatası|Deniz Bahçesi;Atanasovsko Gölü;Nesebar|Yakınındaki Nesebar UNESCO Dünya Mirası listesindedir.
VAR|⚓|Bulgaristan'ın deniz başkenti sayılan Karadeniz şehri.|midye;kebapçe;banitsa|Deniz Bahçesi;Taş Orman;Altın Kumlar|Varna'da bulunan altın eserler dünyanın en eski işlenmiş altınları arasında sayılır.
SEL|🌊|Yunanistan'ın ikinci büyük şehri, Atatürk'ün doğduğu yer.|gyros;bugatsa;koulouri|Beyaz Kule;Atatürk'ün doğduğu ev;Rotunda|Atatürk 1881'de Selanik'te doğdu, evi bugün müzedir.
GUM|🕌|Batı Trakya'da, Türk azınlığın yoğun yaşadığı şehir.|börek;köfte;baklava|Eski Cami;Saat Kulesi;Rodop Dağları|Gümülcine'de Türkçe tabelalar ve camiler sıkça görülür.
ISK|🏘️|Nestos Nehri'ne yakın, tütünüyle bilinen Batı Trakya şehri.|börek;balık;köfte|Eski Şehir;Nestos Vadisi;Abdera|Antik Abdera, filozof Demokritos'un memleketiydi.
ATI|🏛️|Yunanistan'ın başkenti, demokrasinin doğduğu antik şehir.|souvlaki;musakka;Yunan salatası|Akropolis;Parthenon;Plaka|Parthenon, tanrıça Athena için yapılmış bir tapınaktır.
BUK|🏛️|Romanya'nın başkenti, geniş bulvarlarıyla "Küçük Paris" denilen şehir.|sarmale;mici;papanaşi|Parlamento Sarayı;Eski Şehir;Herastrau Parkı|Bükreş'teki Parlamento Sarayı dünyanın en büyük binalarından biridir.
USK|🗿|Kuzey Makedonya'nın başkenti, Vardar Nehri kıyısında.|tavçe gravçe;Üsküp kebabı;ayvar|Taş Köprü;Eski Çarşı;Kale|Şehrin simgesi Taş Köprü, Vardar Nehri'nin iki yakasını birleştirir.
PRI|🕌|Kosova'nın başkenti, genç nüfuslu bir Balkan şehri.|flija;burek;tavë kosi|Sultan Mehmet Fatih Camii;Gazimestan;Ulusal Kütüphane|Kosova'da Türkçe resmi diller arasında sayılan bölgeler vardır.
SAR|🌉|Bosna-Hersek'in başkenti, Doğu ile Batı'nın buluştuğu şehir.|ćevapi;burek;Boşnak kahvesi|Başçarşı;Gazi Hüsrev Bey Camii;Latin Köprüsü|I. Dünya Savaşı'nı başlatan suikast Saraybosna'daki Latin Köprüsü yakınında oldu.
BAT|🌴|Gürcistan'ın Karadeniz kıyısındaki tatil ve liman şehri.|Acara haçapurisi;hinkali;çurçhela|Batum Bulvarı;Ali ve Nino heykeli;Botanik Bahçesi|Ali ve Nino heykelleri her gün yavaşça birbirinin içinden geçer.
TIF|⛪|Gürcistan'ın başkenti, Kura Nehri kıyısında tarihi bir şehir.|hinkali;haçapuri;lobio|Narikala Kalesi;Barış Köprüsü;Eski Tiflis hamamları|Tiflis'in adı Gürcüce "sıcak" anlamındaki sözcükten gelir, kaplıcalarıyla ünlüdür.
NAH|🕌|Azerbaycan'a bağlı, Türkiye'ye komşu özerk cumhuriyetin merkezi.|Nahçıvan kebabı;dolma;pakhlava|Mümine Hatun Türbesi;Nuh Türbesi;Duzdağ Tuz Mağarası|Nahçıvan'ın Türkiye ile ortak sınırı yaklaşık 10 kilometredir.
BAK|🔥|Azerbaycan'ın başkenti, Hazar Denizi kıyısında petrol şehri.|plov;dolma;şekerbura|İçerişehir;Alev Kuleleri;Kız Kalesi|Bakü, deniz seviyesinin altındaki başkentlerden biridir.
GEN|🏛️|Azerbaycan'ın ikinci büyük şehri, şair Nizami'nin memleketi.|Gence kebabı;piti;pakhlava|Nizami Gencevi Türbesi;Cavad Han Türbesi;Göygöl|Nizami Gencevi, Farsça yazdığı Hamse ile tanınan büyük bir şairdir.
TEB|🧶|İran'ın kuzeybatısında, Türkçe konuşulan tarihi ticaret şehri.|Tebriz köftesi;aş;şirni|Tebriz Kapalı Çarşısı;Gök Cami;Arg-e Tebriz|Tebriz Kapalı Çarşısı UNESCO listesindeki dünyanın en büyük kapalı çarşılarındandır.
TAH|🏙️|İran'ın başkenti, Elburz Dağları'nın eteğinde dev bir şehir.|çelo kebab;gorme sebzi;fesencan|Gülistan Sarayı;Azadi Kulesi;Tahran Kapalı Çarşısı|Gülistan Sarayı UNESCO Dünya Mirası listesindedir.
AKT|⛴️|Hazar Denizi'nin doğu kıyısında, Kazakistan'ın liman şehri.|beşbarmak;baursak;kımız|Hazar sahili;Mangışlak Yaylası;Şakpak Ata Yeraltı Camii|Aktau'ya Bakü'den Hazar Denizi'ni geçen feribotlarla gidilir.
ALM|🍎|Kazakistan'ın en büyük şehri, Tanrı Dağları'nın eteğinde.|beşbarmak;manti;Almatı elması|Medeu;Şımbulak;Yirmi Sekiz Panfilovcu Parkı|Almatı'nın adı "elmalı" anlamına gelir; elmanın anavatanlarından biri sayılır.
EZA|🌹|Trakya Ovası'nda, geniş caddeleri ve ıhlamur ağaçlarıyla bilinen Bulgaristan şehri.|banitsa;kebapçe;şopska salatası|Roma Forumu;Eski Cami;Ayazmoto Parkı|Şehrin ortasındaki Eski Cami, Bulgaristan'ın en eski camilerinden biri sayılır.
HAS|🕊️|Türkiye sınırına yakın, Bulgaristan'ın güneyinde bir Trakya şehri.|banitsa;kebapçe;kavarma|Meryem Ana Anıtı;Eski Cami;Uzundere|Hasköy'deki Meryem Ana heykeli dünyanın en yüksek Meryem heykellerinden biri olarak kayıtlara geçti.
KRC|⛰️|Rodop Dağları'nda, Türk nüfusun yoğun yaşadığı Bulgaristan şehri.|börek;kebapçe;Rodop fasulyesi|Perperikon;Kırcaali Barajı;Bölge Tarih Müzesi|Yakınındaki Perperikon, kayalara oyulmuş çok eski bir Trak kutsal kentidir.
RUS|🌉|Tuna kıyısında, Bulgaristan ile Romanya'yı köprüyle bağlayan liman şehri.|banitsa;Tuna balığı;kebapçe|Tuna Köprüsü;Özgürlük Meydanı;Rusçuk Tarih Müzesi|Rusçuk ile Romanya'daki Yerköy (Giurgiu) arasındaki köprü, Tuna'nın iki ülke arasındaki ilk köprüsüdür.
PLE|🛡️|Kuzey Bulgaristan'da, 1877 Plevne Savunması'yla tarihe geçen şehir.|banitsa;kebapçe;lyutenitsa|Plevne Panoraması;Kaylaka Parkı;Bölge Tarih Müzesi|Gazi Osman Paşa'nın Plevne Savunması, "Plevne Marşı" ile bugün de anılır.
SUM|🏰|Kuzeydoğu Bulgaristan'da, büyük camisi ve kalesiyle tanınan şehir.|banitsa;kebapçe;Şumnu birası|Tombul Camii;Şumnu Kalesi;Madara Atlısı|Yakınındaki Madara Atlısı kaya kabartması UNESCO Dünya Mirası listesindedir.
YAM|🌳|Tunca Nehri kıyısında, Trakya Ovası'nın doğusunda bir Bulgaristan şehri.|banitsa;kebapçe;şopska salatası|Eski Cami;Bezisten;Kabile Antik Kenti|Yanbolu'daki Bezisten, 15. yüzyıldan kalma kapalı bir Osmanlı çarşısıdır.
TIR|🏯|Yantra Nehri'nin kıvrımlarında, Orta Çağ Bulgar başkenti olan tepe şehri.|banitsa;kavarma;kebapçe|Tsarevets Kalesi;Samovodska Çarşısı;Arbanasi|Tırnova, İkinci Bulgar Devleti döneminde başkentti.
KAV|⚓|Ege kıyısında, tepedeki kalesi ve su kemeriyle bilinen liman şehri.|balık;gyros;bugatsa|Kavala Kalesi;Su Kemeri;Mehmet Ali Paşa'nın evi|Mısır valisi Kavalalı Mehmet Ali Paşa bu şehirde doğdu.
DED|🗼|Batı Trakya'da, Meriç'e yakın Ege kıyısında bir liman şehri.|balık;gyros;midye|Deniz Feneri;Meriç Deltası;Dadya Ormanı|Şehrin simgesi olan deniz feneri 19. yüzyılda yapıldı.
LAR|🌾|Teselya Ovası'nın ortasında, Yunanistan'ın büyük tarım şehri.|souvlaki;musakka;pita|Birinci Antik Tiyatro;Alkazar Parkı;Pinios Nehri|Larissa'nın Türkçedeki eski adı Yenişehir'dir.
DRA|💧|Kuzey Yunanistan'da, kaynak sularıyla bilinen yeşil bir şehir.|börek;gyros;tatlılar|Ayia Varvara Parkı;Alistrati Mağarası;Filippi|Yakınındaki Filippi antik kenti UNESCO Dünya Mirası listesindedir.
OHR|🏞️|Ohri Gölü kıyısında, kiliseleriyle ünlü bir Balkan şehri.|Ohri alabalığı;tavçe gravçe;burek|Ohri Gölü;Samuil Kalesi;Aziz Yovan Kaneo Kilisesi|Ohri Gölü Avrupa'nın en eski göllerinden biridir ve UNESCO listesindedir.
BIT|🏛️|Kuzey Makedonya'nın güneyinde, Osmanlı'da Manastır adıyla bilinen şehir.|tavçe gravçe;burek;ayvar|Şirok Sokak;Heraklea Linkestis;Askeri İdadi binası|Atatürk, Manastır Askeri İdadisi'nde okudu.
PRZ|🕌|Şar Dağları'nın eteğinde, Osmanlı mimarisiyle bilinen Kosova şehri.|flija;burek;Prizren köftesi|Sinan Paşa Camii;Taş Köprü;Prizren Kalesi|Prizren'de Türkçe konuşan bir topluluk yaşar ve Türkçe belediyede resmi dildir.
TRN|🏙️|Arnavutluk'un başkenti, renkli binalarıyla bilinen bir şehir.|tavë kosi;byrek;fërgesë|İskender Bey Meydanı;Ethem Bey Camii;Dajti Dağı|Tiran'ın kurucusu olarak 17. yüzyılda Süleyman Paşa kabul edilir.
DRC|🏖️|Adriyatik kıyısında, Arnavutluk'un en büyük limanı.|balık;byrek;tavë kosi|Draç Amfitiyatrosu;Venedik Kulesi;Sahil Bulvarı|Draç Amfitiyatrosu Balkanlar'ın en büyük Roma amfitiyatrolarından biridir.
BEL|🏰|Sırbistan'ın başkenti, Tuna ile Sava'nın birleştiği yerde.|ćevapi;pljeskavica;burek|Kalemegdan Kalesi;Knez Mihailova Caddesi;Bayraklı Camii|Bayraklı Camii, Belgrad'da bugün açık olan tek camidir.
NIS|🏯|Güney Sırbistan'da, Nişava Nehri kıyısında bir sanayi şehri.|pljeskavica;burek;ćevapi|Niş Kalesi;Kafatası Kulesi;Mediana|Roma imparatoru Büyük Konstantin Niş'te doğdu.
NPZ|🕌|Sancak bölgesinin merkezi, Boşnak nüfuslu Sırbistan şehri.|Novi Pazar ćevapi;mantija;burek|Altun-Alem Camii;Eski Çarşı;Sopoćani Manastırı|Şehrin adı Osmanlı döneminde kurulan "yeni pazar"dan gelir.
TUZ|🧂|Kuzeydoğu Bosna'da, tuz yataklarının üstüne kurulmuş şehir.|ćevapi;burek;baklava|Pannonica Tuz Gölleri;Kapija Meydanı;Turalibey Camii|Şehrin adı, Türkçe "tuz" sözcüğünden gelir.
POD|🌉|Karadağ'ın başkenti, Moraça Nehri kıyısında.|kačamak;ćevapi;Njeguši peyniri|Binyıl Köprüsü;Eski Şehir (Stara Varoš);Saat Kulesi|Eski şehirdeki Saat Kulesi Osmanlı döneminde yapıldı.
KOS|⛵|Karadeniz kıyısında, Romanya'nın en büyük limanı.|mici;sarmale;balık|Kumarhane binası;Büyük Mahmudiye Camii;Mamaia Plajı|Büyük Mahmudiye Camii'nin minaresinden bütün liman görülür.
BRS|🏔️|Karpat Dağları'yla çevrili, Orta Çağ sokaklarıyla ünlü Romanya şehri.|mici;sarmale;papanaşi|Kara Kilise;Konsey Meydanı;Bran Kalesi|Yakınındaki Bran Kalesi, Drakula efsanesiyle bilinir.
KUT|🏛️|Batı Gürcistan'ın merkezi, Rioni Nehri kıyısında tarihi bir şehir.|İmereti haçapurisi;hinkali;çurçhela|Bagrati Katedrali;Gelati Manastırı;Prometheus Mağarası|Gelati Manastırı UNESCO Dünya Mirası listesindedir.
AHI|🏰|Türkiye sınırına yakın, büyük kalesiyle bilinen Gürcistan şehri.|haçapuri;hinkali;lobio|Rabati Kalesi;Vardzia;Sapara Manastırı|Ahıska Türkleri bu bölgeden adlarını alır.
SEK|🏯|Kafkas Dağları'nın eteğinde, İpek Yolu üzerindeki Azerbaycan şehri.|Şeki pitisi;Şeki halvası;dolma|Şeki Han Sarayı;Kervansaray;Kiş Kilisesi|Şeki Han Sarayı'nın renkli cam pencereleri çivi ve yapıştırıcı kullanılmadan yapıldı.
LEN|🍵|Hazar kıyısında, çay bahçeleriyle bilinen güney Azerbaycan şehri.|levengi;çay;balık|Lenkeran Kalesi;Hirkan Milli Parkı;Deniz Feneri|Lenkeran bölgesi Azerbaycan'ın çay üretiminin merkezidir.
URM|🏞️|Urmiye Gölü'ne yakın, Türkçe konuşulan İran şehri.|köfte;kebap;Urmiye üzümü|Urmiye Gölü;Cuma Camii;Bend Plajı|Urmiye Gölü, Orta Doğu'nun en büyük göllerinden biridir.
HOY|🌻|Türkiye sınırına yakın, ayçiçeği tarlalarıyla bilinen İran şehri.|kebap;aş;helva|Şems-i Tebrizi Türbesi;Motalleb Han Camii;Eski Kapılar|Mevlânâ'nın dostu Şems-i Tebrizi'ye ait olduğu söylenen türbe Hoy'dadır.
ERD|♨️|Sebalan Dağı'nın eteğinde, kaplıcalarıyla ünlü Türkçe konuşulan İran şehri.|Erdebil aşı;bal;helva|Şeyh Safi Türbesi;Sebalan Dağı;Sarein Kaplıcaları|Şeyh Safiyüddin Türbesi UNESCO Dünya Mirası listesindedir.
KAZ|🕌|Tahran'ın batısında, Safevi döneminde başkentlik yapmış bir İran şehri.|kebap;baklava;fıstıklı tatlılar|Çehel Sütun Sarayı;Cuma Camii;Alamut Kalesi|Kazvin, İsfahan'dan önce Safevi Devleti'nin başkentiydi.
ZAH|⛰️|Irak'ın kuzeyinde, dağlarla çevrili bir Kürdistan şehri.|dolma;kebap;kubba|Duhok Barajı;Amadiye;Lalış|Habur sınır kapısından en kolay ulaşılan Irak şehirlerinden biridir.
ERB|🏰|Irak'ın kuzeyinde, şehrin ortasında yükselen tarihi kalesiyle ünlü şehir.|kebap;dolma;kubba|Erbil Kalesi;Kayseri Çarşısı;Minare Parkı|Erbil Kalesi UNESCO Dünya Mirası listesindedir.
MUS|🕌|Dicle kıyısında, Irak'ın büyük tarihi şehri.|kubba;dolma;kebap|Nebi Yunus;Ninova Harabeleri;Nuri Camii|Dicle'nin karşı kıyısında antik Asur başkenti Ninova'nın kalıntıları bulunur.
KER|🔥|Irak'ın kuzeyinde, Türkmen nüfusuyla bilinen petrol şehri.|Kerkük kebabı;dolma;kubba|Kerkük Kalesi;Baba Gurgur;Kayseri Çarşısı|Kerkük, Irak Türkmenlerinin en önemli şehirlerinden biridir.
SUL|🎨|Irak'ın kuzeydoğusunda, dağlarla çevrili bir kültür şehri.|dolma;kebap;kubba|Emna Süreka Müzesi;Goizha Dağı;Süleymaniye Müzesi|Şehir 1784'te Baban beyliği tarafından kuruldu ve adını Süleyman Paşa'dan aldı.
`;

export const SEHIR_KARTLARI: Record<string, SehirKarti> = Object.fromEntries(
  KARTLAR.trim().split("\n").map((satir) => {
    const [id, simge, tanitim, yemek, yer, bilgi] = satir.split("|");
    return [id!, { simge: simge!, tanitim: tanitim!, yemek: yemek!.split(";"), yer: yer!.split(";"), bilgi: bilgi! }];
  }),
);
