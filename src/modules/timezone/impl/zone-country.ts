/** IANA tzdb 2024+ 各国全部区（含 backward 别名）。国家名取 dev-modules timezone 的 DEFAULT_ZONE_LABELS 口径。 */
const BR = ["America/Sao_Paulo", "America/Noronha", "America/Belem", "America/Fortaleza", "America/Recife", "America/Araguaina",
  "America/Maceio", "America/Bahia", "America/Campo_Grande", "America/Cuiaba", "America/Santarem", "America/Porto_Velho",
  "America/Boa_Vista", "America/Manaus", "America/Eirunepe", "America/Rio_Branco", "America/Porto_Acre",
  "Brazil/Acre", "Brazil/DeNoronha", "Brazil/East", "Brazil/West"];
const MX = ["America/Mexico_City", "America/Cancun", "America/Merida", "America/Monterrey", "America/Matamoros",
  "America/Chihuahua", "America/Ciudad_Juarez", "America/Ojinaga", "America/Mazatlan", "America/Bahia_Banderas",
  "America/Hermosillo", "America/Tijuana", "America/Ensenada", "America/Santa_Isabel",
  "Mexico/BajaNorte", "Mexico/BajaSur", "Mexico/General"];
const CN = ["Asia/Shanghai", "Asia/Urumqi", "Asia/Chongqing", "Asia/Chungking", "Asia/Harbin", "Asia/Kashgar", "PRC"];
const VN = ["Asia/Ho_Chi_Minh", "Asia/Saigon"];
const table: Record<string, string> = {};
for (const z of BR) table[z] = "巴西";
for (const z of MX) table[z] = "墨西哥";
for (const z of CN) table[z] = "中国";
for (const z of VN) table[z] = "越南";
export const ZONE_COUNTRY: Readonly<Record<string, string>> = Object.freeze(table);
