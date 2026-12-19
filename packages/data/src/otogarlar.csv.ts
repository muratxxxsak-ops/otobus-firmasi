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
36,40.61036,43.09685,Kars İlçe Otogarı,1
37,41.41919,33.79229,Kastamonu Otobüs Terminali,1
38,38.74908,35.40318,Kayseri Terminalı,1
39,41.73117,27.22444,Kırklareli Otobüs Terminali,1
40,39.17054,34.14975,Kırşehir Otogarı,1
41,40.77610,29.97423,Kocaeli Şehirlerarası Otobüs Terminali,1
42,37.86469,32.50365,Karatay Otobüs Terminali,1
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
57,42.02483,35.14185,Sinop Şehiriçi Otogarı,1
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
72,37.90440,41.11532,Batman İlçe Otogarı,1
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
`;
