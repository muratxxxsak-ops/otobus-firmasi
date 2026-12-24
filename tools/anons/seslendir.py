# Anons parçalarını Piper (tr_TR-fahrettin-medium, CC0) ile seslendirir, mp3 yazar.
# Kullanım: python3 seslendir.py parcalar.json model.onnx cikis_klasoru
import json, sys, os, subprocess, wave, io
from piper import PiperVoice
from piper.config import SynthesisConfig
parcalar = json.load(open(sys.argv[1]))
ses = PiperVoice.load(sys.argv[2])
cikis = sys.argv[3]
os.makedirs(cikis, exist_ok=True)
ayar = SynthesisConfig(length_scale=1.12)
for i, p in enumerate(parcalar):
    hedef = os.path.join(cikis, p["k"] + ".mp3")
    if os.path.exists(hedef):
        continue
    b = io.BytesIO()
    with wave.open(b, "wb") as w:
        ses.synthesize_wav(p["s"], w, syn_config=ayar)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", "-", "-af",
                    "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,highpass=f=120,lowpass=f=6000",
                    "-ac", "1", "-ar", "22050", "-b:a", "32k", hedef], input=b.getvalue(), check=True)
    if i % 100 == 0:
        print(i, len(parcalar), flush=True)
