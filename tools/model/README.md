# tools/model

`otobus.py`: şehirlerarası otobüs modelini Blender'ın Python modülüyle (bpy, PyPI) kodla kurar. Marka ve logo yok, kendi üretimimiz.

Kurulum (bpy Python 3.11 ister):

    uv venv -p 3.11 /tmp/bpyenv && VIRTUAL_ENV=/tmp/bpyenv uv pip install bpy

Üretim ve sıkıştırma:

    /tmp/bpyenv/bin/python tools/model/otobus.py /tmp/otobus-ham.glb /tmp/onizleme.png   # png isteğe bağlı (Cycles, ~35 sn)
    npx gltfpack -i /tmp/otobus-ham.glb -o apps/client/public/modeller/otobus.glb -cc -kn -km

`-km` malzeme adlarını korur, `-cc` meshopt sıkıştırır (oyunda MeshoptDecoder ile açılır).

Eksen ve ölçü (glTF): burun +X, üst +Y, kapılar sağ yanda +Z, yer y=0. Gövde 48 x 14 x 12 birim; aynalar öne 26'ya, klima 15'e, aynalar yanda ±7'ye taşar. Ölçeklemeden (1 birim = 1) kullanın.

Malzemeler: govde (firma rengi), cam, teker, jant, far, stop, metal, koyu (siyah çerçeve, tampon, ızgara).
