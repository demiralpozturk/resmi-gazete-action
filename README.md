# Resmî Gazete Alerts

[![CI](https://github.com/demiralpozturk/resmi-gazete-action/actions/workflows/ci.yml/badge.svg)](https://github.com/demiralpozturk/resmi-gazete-action/actions/workflows/ci.yml)
[![Smoke test](https://github.com/demiralpozturk/resmi-gazete-action/actions/workflows/smoke.yml/badge.svg)](https://github.com/demiralpozturk/resmi-gazete-action/actions/workflows/smoke.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A GitHub Action that tells you when Turkey's Official Gazette (Resmî Gazete) publishes something you care about. Give it keywords or topic categories; it checks the day's gazette and sends the matching items to **Slack**, **Discord**, **Telegram** or **GitHub Issues**, and hands them to later steps as outputs.

> **Unofficial; not affiliated with the Presidency of the Republic of Türkiye or the Resmî Gazete.**
> Always rely on the official text that each notification links to.

Creator: **Demiralp Öztürk** · [GitHub](https://github.com/demiralpozturk) · [LinkedIn](https://www.linkedin.com/in/demiralp-%C3%B6zt%C3%BCrk/)

*Türkçe açıklama aşağıda: [Türkçe](#türkçe)*

---

## Contents

- [Quick start](#quick-start)
- [Examples](#examples)
- [Inputs](#inputs)
- [Outputs](#outputs)
- [Matching rules](#matching-rules)
- [Categories](#categories)
- [How it works](#how-it-works)
- [Security](#security)
- [Versioning and releases](#versioning-and-releases)
- [Development](#development)
- [Disclaimer](#disclaimer)
- [License](#license)

## Quick start

```yaml
- uses: demiralpozturk/resmi-gazete-action@v1
  with:
    keywords: gümrük, ithalat, dahilde işleme
    categories: gumruk, dis-ticaret
    slack-webhook: ${{ secrets.SLACK_WEBHOOK_URL }}
```

No checkout and no API key are needed. Without any notification target the action still writes a job summary and sets its outputs.

For the gazette of 30 November 2026 this produced the following Slack message (each title links to the official PDF/HTM):

```text
Resmî Gazete · 30.11.2026 · 3 eşleşen madde
Anahtar kelimeler: gümrük, ithalat, dahilde işleme · Kategoriler: gumruk, dis-ticaret

2026 Yılı Ekim Ayına Ait Dahilde İşleme İzin Belgelerinin (D1) Listesi
Tebliğ · 30.11.2026 · Sayı 33446

2026 Yılı Ekim Ayına Ait Firma Talebine İstinaden İptal Edilen Dahilde İşleme İzin Belgeleri Listesi
Tebliğ · 30.11.2026 · Sayı 33446

2026 Yılı Ekim Ayına Ait Resen İptal Edilen Dahilde İşleme İzin Belgeleri Listesi
Tebliğ · 30.11.2026 · Sayı 33446

Gayriresmî bildirim · resmi-gazete-action
```

Messages are Turkish by default; set `language: en` for English labels (the gazette titles themselves stay Turkish).

## Examples

### Daily customs alerts to Slack at 07:30 (Istanbul)

GitHub cron runs in UTC. Türkiye is UTC+3 all year, so 07:30 Europe/Istanbul is **04:30 UTC**.

```yaml
# .github/workflows/resmi-gazete.yml
name: Resmî Gazete customs alerts

on:
  schedule:
    - cron: "30 4 * * *" # 07:30 Europe/Istanbul = 04:30 UTC
  workflow_dispatch:

permissions: {}

jobs:
  gazette:
    runs-on: ubuntu-latest
    steps:
      - uses: demiralpozturk/resmi-gazete-action@v1
        with:
          keywords: |
            gümrük
            ithalat
            ihracat
            dahilde işleme
            hariçte işleme
            antidamping
            menşe
            serbest bölge
            yetkilendirilmiş yükümlü
          categories: gumruk, dis-ticaret
          slack-webhook: ${{ secrets.SLACK_WEBHOOK_URL }}
```

Create the webhook in Slack (*Apps → Incoming Webhooks*) and store it as the repository secret `SLACK_WEBHOOK_URL`.

### Telegram

```yaml
      - uses: demiralpozturk/resmi-gazete-action@v1
        with:
          keywords: KDV, ÖTV, gelir vergisi, vergi usul
          categories: vergi
          telegram-bot-token: ${{ secrets.TELEGRAM_BOT_TOKEN }}
          telegram-chat-id: ${{ secrets.TELEGRAM_CHAT_ID }}
```

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Add the bot to your group or channel (as an admin for channels).
3. Use the group id (e.g. `-1001234567890`) or `@channelname` as `telegram-chat-id`.

### Discord

```yaml
      - uses: demiralpozturk/resmi-gazete-action@v1
        with:
          categories: enerji
          discord-webhook: ${{ secrets.DISCORD_WEBHOOK_URL }}
          language: en
```

### One GitHub issue per item

```yaml
name: Resmî Gazete issues

on:
  schedule:
    - cron: "30 4 * * *" # 07:30 Europe/Istanbul
  workflow_dispatch:

permissions:
  issues: write

concurrency:
  group: resmi-gazete-issues

jobs:
  gazette:
    runs-on: ubuntu-latest
    steps:
      - uses: demiralpozturk/resmi-gazete-action@v1
        with:
          keywords: gümrük, ithalat rejimi, dahilde işleme
          lookback-days: 1 # safe: items that already have an issue are skipped
          create-issue: true
          issue-label: resmi-gazete
```

Each issue gets the label, the item's details and the official link, plus a hidden marker with the item id. Before opening issues the action reads the existing issues with that label (open **and** closed), so an item is never opened twice. Keep the `concurrency` group so two runs cannot race each other.

### Use the outputs in later steps

```yaml
      - id: rg
        uses: demiralpozturk/resmi-gazete-action@v1
        with:
          categories: ihale

      - if: steps.rg.outputs.count != '0'
        env:
          ITEMS: ${{ steps.rg.outputs.items }}
        run: echo "$ITEMS" | jq -r '.[] | "\(.tarih)  \(.baslik)  \(.url)"'
```

Pass outputs through `env` as above rather than inlining `${{ }}` into `run:`; gazette titles are untrusted text.

## Inputs

| Input | Default | Description |
|---|---|---|
| `keywords` | | Comma or newline separated keywords. Matched case-insensitively (Turkish-aware) against title, institution and type. |
| `categories` | | Comma or newline separated category slugs (see [Categories](#categories)). Names such as `Gümrük` work too. Unknown values fail the step. |
| `match-mode` | `any` | With both keywords and categories: `any` = keyword **or** category, `all` = keyword **and** category. |
| `diacritics` | `ignore` | `ignore`: `gumruk` matches `Gümrük`. `strict`: Turkish letters stay distinct (still case-insensitive). |
| `date` | `today` | `YYYY-MM-DD`, `today` (Europe/Istanbul) or `latest` (most recent published day). |
| `lookback-days` | `0` | Also include this many days before `date` (0–90). |
| `slack-webhook` | | Slack incoming webhook URL (use a secret). |
| `discord-webhook` | | Discord webhook URL (use a secret). |
| `telegram-bot-token` | | Telegram bot token (use a secret). Requires `telegram-chat-id`. |
| `telegram-chat-id` | | Chat, group or channel id, e.g. `-1001234567890` or `@mychannel`. |
| `create-issue` | `false` | Open one issue per matching item, skipping items that already have one. Needs `permissions: issues: write`. |
| `issue-label` | `resmi-gazete` | Label for created issues; also used to find existing ones. Created if missing. |
| `github-token` | `${{ github.token }}` | Token used for issues. |
| `max-items` | `50` | Max items per run in chat messages and max new issues (1–500). Outputs and the job summary always list every match. |
| `fail-if-none` | `false` | Fail the step when nothing matches. |
| `language` | `tr` | Language of summary and messages: `tr` or `en`. |
| `base-url` | public site | Base URL of the open data. Change only if you host a fork of resmi-gazete-takip. |

With neither `keywords` nor `categories`, every item of the day matches.

## Outputs

| Output | Description |
|---|---|
| `count` | Number of matching items. |
| `items` | JSON array of the matching items (schema below). |
| `markdown` | Markdown summary, the same text as the job summary. |
| `issues` | JSON array of issues opened in this run: `{ "id", "number", "url" }`. |

Each element of `items` is the item as published in the open data, plus `match`:

```json
{
  "id": "20261130-2",
  "tarih": "2026-11-30",
  "sayi": 33446,
  "mukerrer": 0,
  "bolum": "YÜRÜTME VE İDARE BÖLÜMÜ",
  "tur": "TEBLİĞLER",
  "tur_kisa": "Tebliğ",
  "baslik": "2026 Yılı Ekim Ayına Ait Dahilde İşleme İzin Belgelerinin (D1) Listesi",
  "kurum": null,
  "url": "https://www.resmigazete.gov.tr/eskiler/2026/11/20261130-2.pdf",
  "bicim": "pdf",
  "sira": 2,
  "kategoriler": ["gumruk"],
  "match": { "keywords": ["dahilde işleme"], "categories": ["gumruk"] }
}
```

`tarih` = date, `sayi` = issue number, `mukerrer` = repeated (extra) issue number, `0` for the main issue, `bolum` = section, `tur` / `tur_kisa` = type, `baslik` = title, `kurum` = institution (`null` if unknown), `url` / `bicim` = official text and its format (`htm` or `pdf`), `kategoriler` = topic categories.

## Matching rules

- A keyword matches when it appears anywhere in the item's **title**, **institution** or **type** (`tur`, `tur_kisa`). It is a substring match: `ihracat` also finds `İhracatçı`.
- Case-insensitive in the Turkish way: `İ` ↔ `i` and `I` ↔ `ı`. `İTHALAT` matches `ithalat`.
- With `diacritics: ignore` (default) `ç ğ ı ö ş ü` are folded to `c g i o s u`, so keywords typed on an English keyboard (`gumruk`, `ISIK`) still work. Use `strict` when the difference matters.
- Circumflexes are always ignored: `ilan` matches `İlân`.
- Items that appear on several days are reported once.

## Categories

Categories are assigned by the resmi-gazete-takip project ([`data/kategoriler.json`](https://demiralpozturk.github.io/resmi-gazete-takip/data/kategoriler.json)).

| Slug | Name | Covers |
|---|---|---|
| `gumruk` | Gümrük | Customs legislation, tariff, regimes, authorised economic operator, free zones, smuggling |
| `dis-ticaret` | İthalat / İhracat | Foreign trade, import and export regimes, anti-dumping, safeguards, export support |
| `vergi` | Vergi | Taxes, fees, collection, Revenue Administration |
| `finans` | Finans ve Bankacılık | Central Bank, exchange rates, banking, capital markets, insurance |
| `enerji` | Enerji ve Maden | Electricity, natural gas, oil, renewables, mining |
| `saglik` | Sağlık | Health services, medicines, medical devices, cosmetics |
| `tarim-gida` | Tarım ve Gıda | Agriculture, food, livestock, plant health, fisheries, forestry |
| `egitim` | Eğitim | Universities, Ministry of National Education, higher education |
| `ihale` | İhale | Public tenders and auctions |
| `calisma` | Çalışma ve Sosyal Güvenlik | Labour law, social security, minimum wage, employment |
| `ulastirma` | Ulaştırma ve Lojistik | Road, maritime, aviation, rail, transport |
| `imar` | İmar ve Yapı | Zoning, construction, expropriation, urban renewal, disasters |
| `cevre` | Çevre ve İklim | Environment, climate, waste, emissions, protected areas, EIA |
| `kamu-personeli` | Kamu Personeli | Civil service promotions, titles, contract staff, appointments |
| `sanayi-yatirim` | Sanayi ve Yatırım | Industrial zones, incentives, R&D, development agencies, industrial property |
| `yargi` | Yargı Kararları | Constitutional Court, Court of Cassation, Council of State and other rulings |

## How it works

```text
resmigazete.gov.tr ──(daily, by resmi-gazete-takip)──► open JSON on GitHub Pages
                                                          │
            this action ◄── data/YYYY/MM/DD.json, latest.json, kategoriler.json
                 │
                 ├─ filter by keywords / categories
                 ├─ outputs + job summary
                 ├─ Slack / Discord / Telegram digest
                 └─ GitHub issues (deduplicated)
```

1. The [resmi-gazete-takip](https://github.com/demiralpozturk/resmi-gazete-takip) project reads the gazette's daily index every morning and publishes it as open JSON and RSS at <https://demiralpozturk.github.io/resmi-gazete-takip/>.
2. This action downloads only that JSON: one small file per requested day (`data/YYYY/MM/DD.json`), plus `kategoriler.json` when you filter by category. **It never contacts resmigazete.gov.tr.**
3. Requests use a timeout and retry on network errors, HTTP 429 and 5xx. A day without a file yet (HTTP 404) is reported as "no data yet", not as an error.
4. Messages are sent only when something matched. Every item links to its official HTM/PDF text.

**Timing.** The open data is normally updated around **07:15 Europe/Istanbul**; repeated (mükerrer) issues published later in the day are picked up around 23:30. Scheduled GitHub workflows can start late, so 07:30 or later is a good time for your run. If today's file is not there yet, the step logs a warning and matches nothing. For issues, `lookback-days: 1` is a safe way to catch late items because duplicates are skipped. For chat targets it would repeat yesterday's items, so prefer a later schedule instead.

## Security

- Webhook URLs and bot tokens are masked in logs (`core.setSecret`) before anything else runs. Validation errors never echo them, and failure messages name the target ("Slack webhook failed with HTTP 404") instead of the URL.
- Always pass them from [encrypted secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets), never as plain text in the workflow.
- The action needs no repository permissions unless `create-issue: true` (`issues: write`). Use `permissions: {}` otherwise.
- Discord messages disable all mentions; Slack and Telegram link previews are turned off.

## Versioning and releases

Releases follow semantic versioning. Pin a moving major tag (`@v1`) for automatic fixes, or a full version or commit SHA for strict reproducibility.

Release plan:

1. Merge to `main` with CI green (the CI job fails if `dist/` is out of date).
2. Tag the release and move the major tag:

   ```bash
   git tag -a v1.0.0 -m "v1.0.0"
   git push origin v1.0.0
   git tag -fa v1 -m "v1 -> v1.0.0" v1.0.0
   git push origin v1 --force
   ```

3. Create a GitHub release from the `v1.0.0` tag (this is where the action is published to the Marketplace).
4. For every later `v1.x.y`, repeat step 2 so `v1` points to the newest `v1` release. Breaking changes go to `v2`.

## Development

```bash
npm ci
npm test        # node:test, no network needed (fixtures + local HTTP server)
npm run build   # bundles src/ into dist/ with @vercel/ncc; commit dist/
```

- `src/` is plain JavaScript (ES modules) on Node 24; `dist/index.js` is the committed bundle that GitHub runs.
- The **CI** workflow runs the tests and checks that `dist/` matches the sources. The **Smoke test** workflow runs the action itself against the live open data without notification targets.

## Disclaimer

Unofficial; not affiliated with the Presidency of the Republic of Türkiye or the Resmî Gazete. This project does not use any official logo. The data comes from an automated, best-effort index and may be incomplete, late or mis-categorised. It is not legal advice; the official text on resmigazete.gov.tr is authoritative.

## License

[MIT](LICENSE) © Demiralp Öztürk

---

## Türkçe

**Resmî Gazete Alerts**, Resmî Gazete'de ilgilendiğiniz bir şey yayımlandığında size haber veren bir GitHub Action'dır. Anahtar kelimeleri veya konu kategorilerini verirsiniz; günün gazetesini tarar, eşleşen maddeleri **Slack**, **Discord**, **Telegram** ya da **GitHub Issues** üzerinden gönderir ve sonraki adımlara çıktı olarak verir.

> **Gayriresmîdir; T.C. Cumhurbaşkanlığı veya Resmî Gazete ile bir bağlantısı yoktur.**
> Her bildirimdeki resmî metin bağlantısını esas alın.

Geliştiren: **Demiralp Öztürk** · [GitHub](https://github.com/demiralpozturk) · [LinkedIn](https://www.linkedin.com/in/demiralp-%C3%B6zt%C3%BCrk/)

### Hızlı başlangıç

Her sabah 07:30'da (Türkiye saati) gümrükle ilgili maddeleri Slack'e gönderen iş akışı. GitHub cron saatleri UTC'dir; Türkiye yıl boyunca UTC+3 olduğu için 07:30 TSİ = **04:30 UTC**.

```yaml
# .github/workflows/resmi-gazete.yml
name: Resmî Gazete gümrük bildirimi

on:
  schedule:
    - cron: "30 4 * * *" # 07:30 TSİ = 04:30 UTC
  workflow_dispatch:

permissions: {}

jobs:
  gazete:
    runs-on: ubuntu-latest
    steps:
      - uses: demiralpozturk/resmi-gazete-action@v1
        with:
          keywords: |
            gümrük
            ithalat
            ihracat
            dahilde işleme
            antidamping
            menşe
          categories: gumruk, dis-ticaret
          slack-webhook: ${{ secrets.SLACK_WEBHOOK_URL }}
```

Telegram için `telegram-bot-token` ve `telegram-chat-id`, Discord için `discord-webhook` kullanın. Her madde için ayrı GitHub issue açmak isterseniz `create-issue: true` verin ve iş akışına `permissions: issues: write` ekleyin; aynı madde için ikinci kez issue açılmaz (kapalı issue'lar da sayılır). Ayrıntılı örnekler yukarıdaki [Examples](#examples) bölümünde.

### Girdiler

| Girdi | Varsayılan | Açıklama |
|---|---|---|
| `keywords` | | Virgül veya satır sonuyla ayrılmış anahtar kelimeler. Başlık, kurum ve tür içinde aranır. |
| `categories` | | Kategori kodları (ör. `gumruk`, `dis-ticaret`, `vergi`) ya da adları (`Gümrük`). Bilinmeyen değer adımı başarısız kılar. |
| `match-mode` | `any` | İkisi birden verildiğinde: `any` = kelime **veya** kategori, `all` = kelime **ve** kategori. |
| `diacritics` | `ignore` | `ignore`: `gumruk` yazınca `Gümrük` de bulunur. `strict`: Türkçe harfler ayrı tutulur. |
| `date` | `today` | `YYYY-AA-GG`, `today` (İstanbul saatiyle bugün) veya `latest` (yayımlanmış son gün). |
| `lookback-days` | `0` | `date`'ten önceki kaç gün daha taransın (0–90). |
| `slack-webhook` | | Slack gelen webhook adresi (secret olarak verin). |
| `discord-webhook` | | Discord webhook adresi (secret olarak verin). |
| `telegram-bot-token` | | Telegram bot jetonu (secret olarak verin). `telegram-chat-id` ile birlikte kullanılır. |
| `telegram-chat-id` | | Sohbet, grup veya kanal kimliği: `-1001234567890` ya da `@kanaladi`. |
| `create-issue` | `false` | Her eşleşen madde için bir issue açar; daha önce açılmışları atlar. |
| `issue-label` | `resmi-gazete` | Issue etiketi; mevcut issue'ları bulmak için de kullanılır. |
| `github-token` | `${{ github.token }}` | Issue açmak için kullanılan jeton. |
| `max-items` | `50` | Sohbet mesajlarına girecek ve açılacak en fazla madde sayısı (1–500). |
| `fail-if-none` | `false` | Hiçbir madde eşleşmezse adımı başarısız say. |
| `language` | `tr` | Özet ve mesaj dili: `tr` veya `en`. |
| `base-url` | herkese açık site | Açık verinin adresi. Yalnızca resmi-gazete-takip'in kendi kopyasını yayımlıyorsanız değiştirin. |

### Çıktılar

| Çıktı | Açıklama |
|---|---|
| `count` | Eşleşen madde sayısı. |
| `items` | Eşleşen maddeler (JSON dizi; açık verideki alanlar ve eşleşmeyi gösteren `match`). |
| `markdown` | Markdown özet; iş akışı özetine (job summary) de yazılır. |
| `issues` | Bu çalışmada açılan issue'lar: `{ "id", "number", "url" }`. |

### Eşleştirme kuralları

- Büyük/küçük harf duyarsızdır ve Türkçe kurallara uyar: `İ` ↔ `i`, `I` ↔ `ı`. `İTHALAT` yazmak da `ithalat` yazmak da aynıdır.
- Varsayılan olarak `ç ğ ı ö ş ü` harfleri `c g i o s u` sayılır; Türkçe klavyesi olmayan biri `gumruk` yazsa da sonuç alır. Ayrım önemliyse `diacritics: strict` kullanın.
- Şapkalı harfler her zaman yok sayılır: `ilan` yazınca `İlân` da bulunur.
- Kelime, başlığın bir parçası olarak aranır: `ihracat` yazınca `İhracatçı` da eşleşir.

### Nasıl çalışır?

1. [resmi-gazete-takip](https://github.com/demiralpozturk/resmi-gazete-takip) projesi her sabah Resmî Gazete fihristini okur ve <https://demiralpozturk.github.io/resmi-gazete-takip/> adresinde açık JSON olarak yayımlar.
2. Bu action yalnızca o JSON dosyalarını indirir (istenen her gün için `data/YYYY/AA/GG.json`). **resmigazete.gov.tr'ye hiçbir istek atmaz.**
3. Açık veri genellikle **07:15 TSİ** civarında güncellenir. Planlanmış GitHub iş akışları gecikebileceği için 07:30 veya sonrası uygundur. O günün dosyası henüz yoksa adım uyarı yazar ve eşleşme bulmaz.
4. Mesaj yalnızca eşleşme varsa gönderilir; her madde resmî HTM/PDF metnine bağlantı verir.

### Güvenlik

Webhook adresleri ve jetonlar loglarda maskelenir, hata mesajlarında asla gösterilmez. Bunları her zaman repository secret olarak verin.

### Sorumluluk reddi

Gayriresmîdir; T.C. Cumhurbaşkanlığı veya Resmî Gazete ile bir bağlantısı yoktur. Hiçbir resmî logo kullanılmaz. Veriler otomatik ve en iyi çaba esasıyla derlenir; eksik, gecikmeli veya hatalı etiketlenmiş olabilir. Hukuki tavsiye değildir; bağlayıcı olan resmigazete.gov.tr'deki resmî metindir.

### Lisans

[MIT](LICENSE) © Demiralp Öztürk
