# Anons kayıtları

Piper ile seslendirildi: ses modeli tr_TR-fahrettin-medium (veri kümesi NabuCasa voice-datasets, CC0).
Model dosyası k2-fsa/sherpa-onnx "tts-models" sürümündeki vits-piper-tr_TR-fahrettin-medium paketinden.

Yeniden üretmek için (yeni şehir ya da yeni cümle eklenince):

    pip install piper-tts
    npx tsx tools/anons/liste.ts > /tmp/parcalar.json
    python3 tools/anons/seslendir.py /tmp/parcalar.json tr_TR-fahrettin-medium.onnx apps/client/public/anons

Var olan dosyalar atlanır. Parçaların listesi apps/client/src/anonsParca.ts içinde.
