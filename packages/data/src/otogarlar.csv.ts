// OpenStreetMap verisinden (OpenFreeMap karoları) tools/otogar-bul.mjs ile üretildi. kaynak=1: haritadan bulundu, 0: il merkezi kullanıldı.
export const OTOGARLAR_CSV = `id,lat,lon,ad,kaynak
1,36.99738,35.26361,Adana Merkez Otogar,1
2,37.77245,38.32240,Adıyaman Otogar,1
3,38.79054,30.51056,Afyonkarahisar Şehirlerarası Otobüs Terminali,1
4,39.71397,43.05271,Ağrı Otogarı,1
5,40.70578,35.80265,Amasya Şehirler Arası Otobüs Terminali,1
6,39.91821,32.81278,Ankara Şehirlerarası Otobüs Terminali,1
7,36.92218,30.66629,Antalya Şehirlerarası Terminali,1
8,41.17784,41.84354,Artvin Otogarı,1
9,37.79744,27.84040,Aydın Otogar,1
10,39.67741,27.94243,Balıkesir Belediyesi Şehirler Arası Otobüs Terminali,1
11,40.13376,30.02184,Bilecik Belediyesi Otobüs Terminali,1
12,38.90547,40.54339,Bingöl Otogarı,1
13,38.39801,42.10483,Bitlis Otogar,1
14,40.73421,31.56862,Bolu Şehirlerarası Otobüs Terminali,1
15,37.73748,30.30964,Burdur Otogarı,1
16,40.26534,29.05309,Bursa Şehirlerarası Otobüs Terminali,1
17,40.15060,26.45644,Çanakkale 15 Temmuz Demokrasi Otogarı,1
18,40.59266,33.62015,Çankırı Otobüs Terminali,1
19,40.53774,34.92382,Çorum Şehirler Arası Otobüs Terminali,1
20,37.78473,29.09132,Denizli Büyükşehir Belediyesi Şehirler Arası Otobüs Terminali,1
21,37.92002,40.13522,Diyarbakır Otogarı,1
22,41.63195,26.61844,Edirne Şehirlerarası Otobüs Terminali,1
23,38.64618,39.20879,Elazığ Şehirlerarası Otobüs Terminali,1
24,39.73222,39.53439,Erzincan Binali Yıldırım Otobüs Terminali,1
25,39.96108,41.22059,Erzurum Büyükşehir Belediyesi Şehirlearası Otobüs Terminali,1
26,39.77572,30.55291,Eskişehir Şehirlerarası Otobüs Terminali,1
27,37.10191,37.40092,Gaziantep Otogar,1
28,40.91075,38.34534,Giresun Şehirler Arası Otobüs Terminali,1
29,40.46062,39.47256,Gümüşhane Otogarı,1
30,37.57823,43.73805,Hakkari Otogarı,1
31,36.23162,36.13639,Antakya Otogarı,1
32,37.80996,30.53812,Isparta Otogarı,1
33,36.85393,34.58927,Mersin Otogarı,1
34,41.04022,28.89442,Esenler İstanbul Otogar,1
35,38.43109,27.21420,İzmir Şehirlerarası Otobüs Terminali,1
36,40.56889,43.09956,Kars Şehirlerarası Otobüs Terminali,1
37,41.41919,33.79229,Kastamonu Otobüs Terminali,1
38,38.74908,35.40318,Kayseri Terminalı,1
39,41.73117,27.22444,Kırklareli Otobüs Terminali,1
40,39.17054,34.14975,Kırşehir Otogarı,1
41,40.77610,29.97423,Kocaeli Şehirlerarası Otobüs Terminali,1
42,37.94971,32.50933,Konya Şehirlerarası Otobüs Terminali,1
43,39.44260,30.00652,Kütahya Şehirler Arası Otobüs Terminali,1
44,38.34164,38.25610,Malatya Otogarı - MAŞTİ,1
45,38.63920,27.44536,Manisa Şehirlerarası Otobüs Terminali,1
46,37.55273,36.92064,Kahramanmaraş Otogarı,1
47,37.32724,40.75925,Mardin Şehirler Arası Otogarı,1
48,37.19555,28.35160,Muğla Otogar,1
49,38.77774,41.49879,Muş Otogarı,1
50,38.58947,34.67883,Nevşehir otogar,1
51,37.95762,34.70141,Nigde Otogar,1
52,40.95933,37.90357,Ordu Şehirlerarası Otobüs Terminali,1
53,41.03234,40.51117,Rize Otogar,1
54,40.72978,30.38020,Sakarya Büyükşehir Terminali,1
55,41.28723,36.28969,Samsun Otogar,1
56,37.92215,41.91554,Siirt Otogarı,1
57,42.00735,35.08602,Sinop Şehirlerarası Otobüs Terminali,1
58,39.73357,37.01654,Sivas Otogarı,1
59,41.00084,27.50922,Süleymanpaşa Şehirlerarası Otobüs Terminali,1
60,40.32851,36.55939,Tokat Otogarı,1
61,40.99059,39.75023,Trabzon Şehirler Arası Otobüs Terminali,1
62,39.10824,39.54586,Tunceli Otogarı,1
63,37.18638,38.80451,Şanlıurfa Otogarı,1
64,38.67441,29.39039,Uşak Beiediyesi Şehirlerarası Otobüs Terminali,1
65,38.51368,43.37742,Van Şehirler Arası Otobüs Terminali (Otogar),1
66,39.82386,34.81684,Yozgat Şehirlerarası Otobüs - Otogar,1
67,41.45316,31.77725,Zonguldak Otogarı,1
68,38.35855,33.98425,Aksaray Şehirlerarası Otobüs Terminali,1
69,40.26285,40.20671,Otogar Bayburt,1
70,37.18363,33.19365,Karaman Otogar,1
71,39.85636,33.48442,Kırıkkale Şehirler Arası Otobüs Terminali,1
72,37.90674,41.11105,Batman Otogarı,1
73,37.50178,42.41744,Şırnak Şehirlerarası Otobüs Terminali,1
74,41.57496,32.32613,Yeni Terminal,1
75,41.09921,42.70918,Ardahan otogari,1
76,39.93873,44.08466,Iğdır Otogarı,1
77,40.63395,29.27375,Yalova Belediyesi Şehirlerarası Otobüs Terminali,1
78,41.19641,32.62531,Karabük Otogarı,1
79,36.71002,37.11897,Kilis Otogarı,1
80,37.10102,36.24430,Osmaniye Otogarı,1
81,40.82822,31.16781,Düzce Belediyesi Şehirlerarası Otobüs Terminali,1
SOF,42.71034,23.32323,Централна автогара София,1
FIL,42.13601,24.74428,Автогара Юг,1
BUR,42.50304,27.45813,Автогара Запад,1
VAR,43.21627,27.89686,Автогара Варна,1
SEL,40.64412,22.92952,ΚΤΕΛ Θεσσαλονίκης,1
GUM,41.11415,25.40265,ΚΤΕΛ - Σταθμός Υπεραστικών Λεωφορείων Νομού Ροδόπης,1
ISK,41.13372,24.89211,ΚΤΕΛ - Σταθμός Υπεραστικών Λεωφορείων Νομού Ξάνθης,1
ATI,37.99764,23.69907,ΚΤΕΛ - Σταθμός Υπεραστικών Λεωφορείων (Κηφισού),1
BUK,44.44267,26.09117,General Berthelot,1
USK,41.99846,21.42339,“Ким Автобуска”,1
PRI,42.64980,21.14678,Priştine Otogarı,1
SAR,43.85883,18.39687,Autobuska stanica Sarajevo,1
BAT,41.64361,41.65042,ბათუმის ავტოსადგური,1
TIF,41.75107,44.77846,დიდუბის ავტოსადგური ოკრიბა,1
NAH,39.21862,45.40274,Avtobus vağzalı,1
BAK,40.41792,49.79856,Mərkəzi Avtovağzal Bakı - Giriş 2,1
GEN,40.65305,46.35052,Gence Otogarı,1
TEB,38.07844,46.29098,Tebriz Otogarı,1
TAH,35.70054,51.38698,پایانه کاوه,1
AKT,43.65976,51.17391,Aktau Otogarı,1
ALM,43.24459,76.85832,Сайран автобекеті,1
1-ceyhan,37.02648,35.83880,Ceyhan Şehirlerarası Otobüs Terminali,1
1-kozan,37.46185,35.82345,Kozan Şehirlerarası Otobüs Terminali,1
2-kahta,37.78712,38.62185,Kahta Otogarı,1
2-besni,37.69029,37.86543,Besni Otogarı,1
3-sandikli,38.44628,30.26064,Sandıklı Otogarı,1
3-dinar,38.05656,30.14646,Dinar Otobüs Terminali,1
4-patnos,39.23982,42.83370,Patnos Otogarı,1
4-dogubayazit,39.54960,44.05227,Doğubayazıt Otogarı,1
5-merzifon,40.86808,35.46558,Merzifon Otogarı,1
5-suluova,40.82408,35.63575,Suluova Otogarı,1
6-polatli,39.57372,32.14502,Polatlı Otobüs Terminali,1
6-beypazari,40.16658,31.92385,Beypazarı Otogarı,1
7-alanya,36.55387,31.97777,Alanya Şehirlerarası Otobüs Terminali,1
7-manavgat,36.77896,31.42626,Manavgat Otogarı,1
7-serik,36.91285,31.08423,Serik Otogarı,1
7-kemer,36.60062,30.54332,Kemer Otogarı,1
7-kas,36.21392,29.67656,Kaş Otogarı,1
7-kumluca,36.36368,30.30397,Kumluca Otobüs Terminali,1
7-gazipasa,36.26986,32.31386,Gazipaşa Otogarı,1
8-hopa,41.38719,41.41237,Hopa Otogarı,1
9-nazilli,37.91052,28.32306,Nazilli Şehirlerarası Otobüs Terminali,1
9-soke,37.76446,27.42283,Söke Otogarı,1
9-kusadasi,37.84924,27.26056,Kuşadası Otogarı,1
9-didim,37.37405,27.27646,Didim Otogarı,1
10-edremit,39.59390,27.01411,Edremit Şehirlerarası Otobüs Terminali,1
10-bandirma,40.31642,28.00895,Bandırma Şehirlerarası Otobüs Terminali,1
10-ayvalik,39.31775,26.72099,Ayvalık Otogarı,1
10-gonen,40.10958,27.64963,Gönen Otogarı,1
10-burhaniye,39.51224,26.97733,Burhaniye Şehirler arası Otobüs Terminali,1
11-bozuyuk,39.89841,30.04323,Bozüyük Şehirlerarası Otobüs Terminali,1
13-tatvan,38.51324,42.27879,Tatvan Otogarı,1
14-gerede,40.79702,32.20242,Gerede Şehirlerarası Otobüs Terminali,1
15-bucak,37.46450,30.56240,Bucak Otogarı,1
16-inegol,40.08681,29.50930,İnegöl Şehirlerarası Otobüs Terminali,1
16-gemlik,40.42315,29.16168,Gemlik Terminali,1
16-mustafakemalpasa,40.04952,28.37346,Mustafakemalpaşa Şehirlerarası Otobüs Terminali,1
16-karacabey,40.21577,28.35496,Karacabey Şehirlerarası Otobüs Terminali,1
16-orhangazi,40.48777,29.30964,Orhangazi Otogarı,1
16-iznik,40.42634,29.72236,İznik İlçe Terminali,1
17-biga,40.24234,27.22598,Biga Terminali,1
17-can,40.02805,27.05305,Çan Otogarı,1
17-gelibolu,40.40740,26.66434,Gelibolu Otogarı,1
19-sungurlu,40.15997,34.36310,Sungurlu Otogarı,1
19-osmancik,40.97183,34.82137,Osmancık Otobüs Terminali,1
20-acipayam,37.42866,29.35230,Acıpayam Otogarı,1
21-bismil,37.84398,40.68644,Bismil Otogarı,1
21-silvan,38.15146,40.96922,Silvan İlçe Otogarı,1
22-kesan,40.86755,26.62537,Keşan Otogarı,1
22-uzunkopru,41.26324,26.70869,Uzunköprü Şehirlerarası Otobüs Terminali,1
25-oltu,40.54271,41.99221,Oltu Otogarı,1
27-nizip,36.99981,37.80113,Nizip Otogarı,1
28-bulancak,40.93913,38.23578,Bulancak Otogarı,1
28-tirebolu,41.00770,38.81334,Tirebolu Otobüs Terminali,1
30-yuksekova,37.57258,44.27967,Yüksekova Otogarı,1
31-iskenderun,36.58210,36.18027,İskenderun Otogarı,1
31-kirikhan,36.49820,36.37184,Kırıkhan Otogarı,1
32-yalvac,38.28427,31.17146,Yalvaç Otogarı,1
32-egirdir,37.87397,30.85132,Eğirdir Otogarı,1
33-tarsus,36.92403,34.92629,Tarsus Şehirlerarası Otogarı,1
33-erdemli,36.61416,34.32180,Erdemli Otogarı,1
33-silifke,36.37492,33.93549,Silifke Şehirlerarası Otobüs Terminali,1
33-anamur,36.07233,32.83449,Anamur Otogarı,1
33-mut,36.64570,33.43546,Mut Otogarı,1
34-silivri,41.07278,28.26386,Silivri Otogarı,1
34-sile,41.16709,29.61095,Şile Terminali,1
35-odemis,38.22794,27.97817,Ödemiş Otogarı,1
35-torbali,38.16924,27.34711,Torbalı Otogarı,1
35-bergama,39.11337,27.18091,Bergama Garajı,1
35-tire,38.09456,27.74408,Tire Otogarı,1
35-cesme,38.31559,26.30484,Çeşme Otogarı,1
35-aliaga,38.79082,26.97063,Aliağa Otogarı,1
35-dikili,39.07998,26.89625,Dikili Otogarı,1
37-tosya,41.00770,34.06056,Tosya Otogarı,1
37-inebolu,41.97160,33.75499,İnebolu Şehirlerarası Otobüs Terminali,1
38-develi,38.38966,35.49322,Develi Terminali,1
39-luleburgaz,41.40413,27.34679,Lüleburgaz Otogarı,1
39-babaeski,41.42827,27.09818,Babaeski Otobüs Terminali,1
41-gebze,40.79117,29.44385,Gebze Otogarı,1
41-golcuk,40.71677,29.80977,Gölcük Otogarı,1
41-karamursel,40.69140,29.61784,Karamürsel Terminali,1
42-eregli,37.52403,34.03585,Ereğli Otogarı,1
42-aksehir,38.37001,31.43793,Akşehir Otogarı,1
42-beysehir,37.69396,31.72430,Beyşehir Otogarı,1
42-seydisehir,37.43134,31.85197,Seydişehir Otogarı,1
42-ilgin,38.28837,31.91857,Ilgın Otogarı,1
42-cihanbeyli,38.65534,32.92034,Cihanbeyli Otogarı,1
42-kulu,39.09593,33.07743,Kulu Otogarı,1
42-cumra,37.57193,32.77216,Çumra İlçe Otobüs Terminali,1
43-tavsanli,39.53921,29.49154,Tavşanlı Otogarı,1
43-simav,39.09253,28.98032,Simav Şehirlerarası Otobüs Terminali,1
43-gediz,38.98639,29.39601,Gediz Şehirlerarası Otobüs Terminali,1
45-akhisar,38.93380,27.83538,Akhisar Otogarı,1
45-salihli,38.48716,28.13480,Salihli Otogarı,1
45-turgutlu,38.49504,27.73823,Turgutlu Otogarı,1
45-soma,39.18050,27.60859,Soma Otobüs Terminali,1
45-alasehir,38.35752,28.53809,Alaşehir Otogarı,1
46-elbistan,38.20716,37.19558,Elbistan Otogarı,1
46-afsin,38.24405,36.91150,Afşin Otogarı,1
47-kiziltepe,37.18822,40.59199,Kızıltepe Otogarı,1
47-nusaybin,37.08961,41.22404,Nusaybin Şehirler Arası Otobüs Terminali,1
47-midyat,37.41160,41.37529,Midyat Otogarı,1
48-bodrum,37.06388,27.46362,Bodrum Şehirlerarası Otobüs Terminali,1
48-fethiye,36.62401,29.13118,Fethiye Otogarı,1
48-milas,37.32610,27.77589,Milas Otobüs Terminali,1
48-marmaris,36.86481,28.27622,Marmaris Otogarı,1
48-dalaman,36.76567,28.80671,Dalaman Otogarı,1
48-ortaca,36.83813,28.76382,Ortaca Otogarı,1
48-datca,36.73209,27.68179,Datça Şehirlerarası Otobüs Terminali,1
50-urgup,38.63036,34.91223,Ürgüp Otogarı,1
50-avanos,38.71199,34.84273,Avanos Otogarı,1
51-bor,37.90673,34.56547,Bor Otogarı,1
52-unye,41.11615,37.31031,Ünye Şehirlerarası Otobüs Terminali,1
52-fatsa,41.03426,37.49452,Fatsa Otobüs Terminali,1
53-ardesen,41.19312,40.98747,Ardeşen Şehirlerarası Otobüs Terminali,1
53-pazar,41.18000,40.89277,Pazar Otobüs Terminali,1
54-hendek,40.79986,30.74351,Hendek Şehirlerarası Otobüs Terminali,1
54-karasu,41.09564,30.68790,Karasu Otobüs Terminali,1
54-sapanca,40.69160,30.27385,Sapanca Otobüs Terminali,1
55-bafra,41.55864,35.90512,Bafra Otogarı,1
55-carsamba,41.20633,36.69967,Çarşamba Otogarı,1
55-terme,41.20350,37.00471,Terme Otogarı,1
55-havza,40.96214,35.66739,Havza Otogarı,1
56-kurtalan,37.92774,41.70289,Kurtalan İlçe Otogarı,1
59-corlu,41.17689,27.80522,Çorlu Otogarı,1
59-cerkezkoy,41.27708,27.99556,Çerkezköy Otogarı,1
59-malkara,40.88476,26.91455,Malkara Otogarı,1
59-sarkoy,40.61489,27.11074,Şarköy Otogarı,1
60-erbaa,40.68471,36.57362,Erbaa Otogarı,1
60-turhal,40.39174,36.08799,Turhal Otogarı,1
60-niksar,40.59077,36.94247,Niksar Otogarı,1
61-akcaabat,41.02461,39.56707,Akçaabat Otobüs Terminali,1
61-of,40.94532,40.26504,Of Otobüs Terminali,1
61-arakli,40.93577,40.05955,Araklı Otogarı,1
61-vakfikebir,41.05476,39.22837,Vakfıkebir Otogarı,1
63-siverek,37.75005,39.31691,Siverek Otogarı,1
63-viransehir,37.22836,39.79609,Viranşehir Şehirlerarası Otobüs Terminali,1
63-suruc,36.98246,38.42572,Suruç Otogarı,1
63-birecik,37.03149,37.97752,Birecik Otogarı,1
65-ercis,39.05786,43.32507,Erciş Otogarı,1
66-sorgun,39.81252,35.18894,Sorgun Otogarı,1
66-yerkoy,39.64105,34.46972,Yerköy Şehirlerarası Otobüs Terminali,1
67-karadenizeregli,41.27461,31.48758,Kdz. Ereğli Otobüs Terminali,1
67-caycuma,41.42494,32.09146,Çaycuma Otogarı,1
67-devrek,41.22703,31.96318,Devrek Otogarı,1
73-cizre,37.31944,42.18781,Cizre Otogarı,1
73-silopi,37.24686,42.43550,Silopi Otogarı,1
74-amasra,41.74759,32.38237,Amasra Otogarı,1
78-safranbolu,41.23898,32.67550,Safranbolu Otogarı,1
80-kadirli,37.34590,36.07802,Kadirli Otogarı,1
80-duzici,37.24332,36.45520,Düziçi Otogarı,1
81-akcakoca,41.08631,31.17536,Akçakoca Şehirlerarası Otobüs Terminali,1
EZA,42.41976,25.63269,Eski Zağra Otogarı,1
HAS,41.93282,25.56188,Hasköy Otogarı,1
KRC,41.63364,25.37735,Kırcaali Otogarı,1
RUS,43.83493,25.95798,Rusçuk Otogarı,1
PLE,43.42016,24.61606,Plevne Otogarı,1
SUM,43.27015,26.94216,Şumnu Otogarı,1
YAM,42.47995,26.50554,Yanbolu Otogarı,1
TIR,43.07623,25.63279,Tırnova Otogarı,1
KAV,40.93578,24.40847,Kavala Otogarı,1
DED,40.84628,25.87525,Dedeağaç Otogarı,1
LAR,39.64336,22.41897,Yenişehir (Larissa) Otogarı,1
DRA,41.14812,24.14525,Drama Otogarı,1
OHR,41.12458,20.81216,Ohri Otogarı,1
BIT,41.02002,21.34192,Manastır Otogarı,1
PRZ,42.21271,20.72972,Prizren Otogarı,1
TRN,41.33297,19.80115,Tiran Otogarı,1
BEL,44.80612,20.41531,Belgrad Otogarı,1
NIS,43.32522,21.89084,Niş Otogarı,1
NPZ,43.14580,20.52137,Yeni Pazar Otogarı,1
TUZ,44.53478,18.65768,Tuzla Otogarı,1
POD,42.43222,19.26818,Podgorica Otogarı,1
KOS,44.17039,28.63219,Köstence Otogarı,1
BRS,45.66108,25.61243,Braşov Otogarı,1
AHI,41.64438,42.98275,Ahıska Otogarı,1
SEK,41.19370,47.17469,Şeki Otogarı,1
URM,37.54697,45.06842,Urmiye Otogarı,1
HOY,38.52881,44.96631,Hoy Otogarı,1
ERD,38.26795,48.31055,Erdebil Otogarı,1
ZAH,36.86129,42.99577,Duhok Otogarı,1
MUS,36.34049,43.13468,Musul Otogarı,1
KER,35.46769,44.39072,Kerkük Otogarı,1
SUL,35.55501,45.44195,Süleymaniye Otogarı,1
`;
