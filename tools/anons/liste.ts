// Seslendirilecek anons parçalarının listesini yazar: npx tsx tools/anons/liste.ts > /tmp/parcalar.json
import { loadAllCities } from "../../packages/data/src/index.ts";
import { BOT_ADLARI } from "../../packages/sim-core/src/bot.ts";
import { tumParcalar } from "../../apps/client/src/anonsParca.ts";
const p = tumParcalar(loadAllCities().map((c) => c.ad), BOT_ADLARI);
process.stdout.write(JSON.stringify(p.map((x) => ({ k: x.k, s: x.s ?? x.y }))));
