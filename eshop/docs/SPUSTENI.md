# Jak e-shop spustit

Návod má tři části:

1. **Rozhodnutí:** vlastní e-shop (ten v této složce), nebo hotová platforma jako Shoptet, WordPress/WooCommerce či Shopify.
2. **Co je potřeba vyřešit vždy:** firma, právo, doména, e-mail.
3. **Zprovoznění vlastního e-shopu krok za krokem:** od pronájmu serveru po zálohy.

Ceny jsou orientační, bez DPH, podle stavu z konce roku 2026. Před objednáním je ověřte u poskytovatele.

---

## 1. Vlastní e-shop, nebo platforma?

| | Vlastní e-shop (tento) | Shoptet | WordPress + WooCommerce | Shopify |
| --- | --- | --- | --- | --- |
| **Kdo se stará o provoz** | vy nebo programátor (server, aktualizace, zálohy) | Shoptet | vy (aktualizace WordPressu a pluginů) | Shopify |
| **Měsíčně za platformu** | server cca 150–500 Kč | Basic 440 Kč (do 100 produktů), Business 1 490 Kč (do 1 000 produktů) | hosting cca 100–300 Kč + placené pluginy | desítky dolarů + placené aplikace |
| **Napojení na POHODU** | hotové, napřímo přes mServer, bez dalších poplatků | doplněk třetí strany, např. Dativery (faktury od cca 14 €/měs. + jednorázové zřízení) | doplněk třetí strany (např. Dativery) | aplikace třetích stran (Dativery, XML exportér, Alena pro mPOHODU) |
| **Věrnostní body a sleva podle útraty** | hotové přesně podle zadání | doplněk (např. Ellity) + slevy pro skupiny zákazníků | plugin | aplikace |
| **Platba kartou, Zásilkovna, srovnávače** | hotové: karta přes Comgate, mapa výdejních míst Zásilkovny, feedy pro Heureku, Zboží.cz a Google (zapne se v administraci) | vše hotové, zapne se v administraci | české pluginy (často placené) | horší podpora českých služeb |
| **Úpravy na míru** | cokoliv | v mezích platformy | hodně, ale přes pluginy | v mezích platformy |

### Doporučení

- **Nemáte nikoho technického a chcete prodávat co nejdřív → Shoptet.**
  - Je to nejrozšířenější platforma v Česku: české platby, dopravci a srovnávače jsou hotové.
  - Nemusíte řešit server ani zabezpečení.
  - Za to platíte měsíční poplatek a za napojení na POHODU a věrnostní program doplňky navíc.
  - Vlastní e-shop z této složky pak může posloužit jako přesné zadání, jak má fungovat věrnostní program.
- **Máte programátora (nebo jste technicky zdatní) a chcete věrnostní program a POHODU přesně po svém, bez měsíčních poplatků za platformu → vlastní e-shop.**
  - Platba kartou, Zásilkovna a srovnávače jsou hotové. Co zbývá doplnit, je v [kapitole 10](#10-co-ještě-doprogramovat).
  - Někdo se musí starat o server.
- **WordPress/WooCommerce** dává smysl, když už WordPress používáte. Jinak přináší starosti s údržbou jako vlastní e-shop a k tomu závislost na desítkách pluginů.
- **Shopify** je silné pro prodej do zahraničí. Pro český vinný e-shop s POHODOU ho nedoporučuji: české platby, dopravci a účetnictví se řeší složitěji.

**Ověřte si také, jakou POHODU máte.** Vlastní e-shop se napojuje na klasickou POHODU nainstalovanou na počítači, přes doplněk POHODA mServer. mServer není ve všech variantách POHODY; ověřte u Stormware nebo svého prodejce, jestli ho vaše licence obsahuje. Bez mServeru funguje ruční import XML. Pokud používáte **mPOHODU** (online verzi), napojení v tomto e-shopu nefunguje. Potřebovalo by úpravu na API mPOHODY.

---

## 2. Co vyřešit vždy, bez ohledu na platformu

Tohle není právní rada. Každý bod si ověřte s účetní nebo právníkem.

- **Živnostenské oprávnění** na maloobchod (volná živnost).
  - Víno a prosecco nejsou lihoviny, takže koncese na lihoviny by neměla být potřeba. Ověřte to na živnostenském úřadě.
  - Pokud byste prodávali i destiláty, koncese potřeba je.
- **Spotřební daň:**
  - Tiché víno má sazbu 0 Kč.
  - Šumivé víno (prosecco spumante) má sazbu 2 340 Kč/hl.
  - Když nakupujete od českého distributora, daň je už v ceně.
  - **Když budete prosecco dovážet přímo z Itálie**, stáváte se dovozcem a daň řešíte s celní správou sami.
- **Evidence vína:** Státní zemědělská a potravinářská inspekce (SZPI) vyžaduje u obchodu s vínem evidenci. Zeptejte se, co platí pro malý obchod.
- **Ověření věku:**
  - Podle stanoviska ministerstva zdravotnictví samotné zaškrtnutí „je mi 18 let“ nestačí.
  - Věk je potřeba ověřit i při předání zásilky. U Zásilkovny a dalších dopravců objednávejte doručení s ověřením věku (předání jen proti dokladu).
  - Zásilky s ověřením věku Zásilkovna nedoručuje do Z-BOXů, jen na výdejní místa s obsluhou.
- **Obchodní podmínky a ochrana osobních údajů:**
  - Texty v e-shopu jsou jen šablona.
  - Nechte je připravit právníkovi, nebo použijte placenou službu se šablonami pro e-shopy, která je aktualizuje podle změn zákonů.
- **Cookies:** e-shop zatím používá jen nezbytné cookies (přihlášení, košík, potvrzení věku), lišta se souhlasem proto není potřeba. Jakmile přidáte Google Analytics, Meta Pixel a podobné nástroje, souhlas potřeba je.

---

## 3. Doména

1. **Vyberte název.** Krátký, bez diakritiky, snadno se diktuje, například `vinotekasklipek.cz`. Dostupnost ověříte u kteréhokoli registrátora nebo na [nic.cz](https://www.nic.cz/whois/).
2. **Zaregistrujte ji u registrátora.** Doména `.cz` stojí cca 150–250 Kč za první rok.
   - **Sledujte cenu prodloužení.** Akční registrace bývá levná, prodloužení u některých registrátorů stojí přes 400 Kč ročně.
   - Čeští registrátoři: VEDOS (Wedos), Forpsi, Active24, Webglobe.
3. **Zapněte automatické prodloužení a DNSSEC.** Bez prodloužení po roce o doménu přijdete.
4. Pro Shoptet nebo Shopify doménu jen nasměrujete podle jejich návodu. Pro vlastní e-shop nastavíte DNS záznamy v [kapitole 6](#6-instalace-krok-za-krokem).

Doménu registrujte **na sebe nebo na firmu**, ne na programátora či agenturu.

---

## 4. E-mail

Potřebujete dvě věci:

1. **Schránku** `obchod@vasedomena.cz` pro komunikaci se zákazníky.
   - Poštovní hosting u registrátora: desítky Kč měsíčně.
   - Nebo Google Workspace či Microsoft 365, pokud je už používáte.
2. **Odesílání e-mailů z e-shopu** (SMTP): potvrzení objednávek, faktury, obnova hesla.
   - Pro začátek stačí SMTP vaší schránky.
   - Při větším objemu použijte službu na transakční e-maily, například Brevo, Mailgun nebo Amazon SES.
   - Přihlašovací údaje vyplníte do `.env` (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`).

V DNS domény nastavte záznamy **SPF, DKIM a DMARC** podle návodu poskytovatele e-mailu. Bez nich budou potvrzení objednávek padat do spamu.

---

## 5. Server

Vlastní e-shop běží na Node.js, takže **běžný webhosting pro PHP a WordPress nestačí**. Potřebujete **VPS** (virtuální server).

- Stačí nejmenší varianta: 1–2 vCPU, 2 GB RAM, 20–40 GB disk, systém **Ubuntu 24.04 LTS**.
- Poskytovatelé:
  - čeští: Wedos, Forpsi, Active24 a další, cca 150–500 Kč měsíčně;
  - zahraniční: například Hetzner (Německo), cca 5–6 € měsíčně.
- **Zapněte si u poskytovatele automatické zálohy nebo snapshoty** serveru. Za pár korun měsíčně se vyplatí.

---

## 6. Instalace krok za krokem

Předpokládá Ubuntu 24.04 a přístup přes SSH. Místo `vasevinoteka.cz` všude dosaďte svou doménu.

### DNS

U registrátora domény nastavte záznamy na IP adresu serveru:

| Typ | Název | Hodnota |
| --- | --- | --- |
| A | `@` (doména sama) | IPv4 adresa serveru |
| A | `www` | IPv4 adresa serveru |
| AAAA | `@` a `www` | IPv6 adresa serveru (pokud ji máte) |

Změna DNS se projeví během minut až hodin.

### Příprava serveru

```bash
ssh root@IP_SERVERU

# aktualizace a nástroje
apt update && apt upgrade -y
apt install -y git sqlite3 ufw caddy

# Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
node -v            # musí být 22.13 nebo vyšší

# firewall: jen SSH a web
ufw allow OpenSSH
ufw allow 80
ufw allow 443
ufw enable
```

### Instalace e-shopu

Kód je teď ve větvi `claude/inspiring-dirac-iwyh9b`. Až ji sloučíte do `main`, parametr `-b …` vynechte.

```bash
adduser --system --group --home /srv/vinoteka vinoteka
git clone -b claude/inspiring-dirac-iwyh9b https://github.com/starochjacob/BlockBot.git /srv/vinoteka/app

cd /srv/vinoteka/app/eshop
npm ci --omit=dev
mkdir -p data
cp .env.example .env
nano .env
```

V `.env` vyplňte minimálně:

```
NODE_ENV=production
PORT=3000
BASE_URL=https://vasevinoteka.cz
TRUST_PROXY=true
ADMIN_EMAIL=vas@email.cz
ADMIN_PASSWORD=silne-heslo-ktere-po-prihlaseni-zmenite
SMTP_HOST=…
SMTP_USER=…
SMTP_PASS=…
MAIL_FROM="Vinotéka Sklípek <obchod@vasevinoteka.cz>"
```

Přístupy a spuštění služby:

```bash
chown -R vinoteka:vinoteka /srv/vinoteka
chmod 600 /srv/vinoteka/app/eshop/.env

cp deploy/vinoteka.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now vinoteka
systemctl status vinoteka        # musí být „active (running)“
```

### HTTPS

[Caddy](https://caddyserver.com) zajistí HTTPS certifikát automaticky a sám ho obnovuje.

```bash
cp deploy/Caddyfile /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile        # nahraďte vasevinoteka.cz svou doménou
systemctl reload caddy
```

Za chvíli by měl e-shop běžet na `https://vasevinoteka.cz`. Administrace je na `/admin`.

**Repozitář na GitHubu je veřejný.** V kódu nejsou žádná hesla (`.env` se do Gitu neukládá), ale pokud nechcete, aby kód viděl kdokoli, přepněte repozitář v nastavení GitHubu na soukromý. Pro stahování na server pak použijte deploy key.

---

## 7. Napojení na POHODU v kanceláři

POHODA obvykle běží na počítači nebo serveru v kanceláři, e-shop na VPS v datacentru. Nejjednodušší bezpečné propojení je VPN přes **Tailscale**. Alternativou je WireGuard nebo VPN, kterou už ve firmě máte.

1. Na serveru s e-shopem:

   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   tailscale up
   ```

2. Na počítač s POHODOU nainstalujte aplikaci Tailscale pro Windows a přihlaste ho do stejného účtu.
3. V POHODĚ spusťte mServer podle [POHODA.md](POHODA.md). Ve firewallu Windows povolte jeho port, například 444.
4. Do `.env` na serveru zadejte Tailscale adresu počítače s POHODOU:

   ```
   POHODA_URL=http://100.x.y.z:444
   POHODA_USER=eshop
   POHODA_PASSWORD=…
   POHODA_ICO=…
   ```

5. Restartujte e-shop (`systemctl restart vinoteka`). V administraci → POHODA klikněte na **Otestovat spojení**.

Počítač s POHODOU nemusí běžet nonstop. Když je vypnutý, doklady čekají ve frontě a odešlou se, jakmile se zase zapne. Tailscale je pro pár zařízení zdarma; podmínky pro firemní použití si ověřte na jeho webu.

**Nejdřív testujte na kopii účetní jednotky**, viz [POHODA.md](POHODA.md).

---

## 8. Zálohy a aktualizace

### Denní záloha

Skript `deploy/zaloha.sh` zálohuje databázi (bezpečně i za běhu) a nahrané fotky. Zálohy starší 30 dní maže.

```bash
mkdir -p /srv/vinoteka/zalohy && chown vinoteka:vinoteka /srv/vinoteka/zalohy
crontab -u vinoteka -e
# přidejte řádek:
15 3 * * * /srv/vinoteka/app/eshop/deploy/zaloha.sh
```

Záloha na stejném serveru nepomůže, když server odejde. Zapněte proto i zálohy nebo snapshoty u poskytovatele VPS, případně zálohy kopírujte jinam (například přes `rclone` do cloudového úložiště).

### Aktualizace e-shopu

```bash
cd /srv/vinoteka/app
sudo -u vinoteka git pull
cd eshop && sudo -u vinoteka npm ci --omit=dev
systemctl restart vinoteka
```

### Aktualizace systému

Bezpečnostní aktualizace Ubuntu nechte instalovat automaticky:

```bash
apt install -y unattended-upgrades
dpkg-reconfigure -plow unattended-upgrades
```

Jednou za čas spusťte `apt update && apt upgrade`.

### Kde hledat chyby

`journalctl -u vinoteka -n 100` vypíše posledních 100 řádků logu e-shopu.

---

## 9. Kontrolní seznam před ostrým spuštěním

- [ ] Administrace → **Nastavení obchodu**: firma, IČO, DIČ, plátce DPH, adresa, e-mail, telefon, **IBAN**, číselné řady.
- [ ] **Doprava a platba**: ceny, doprava zdarma od…, zkratky pro POHODU.
- [ ] **Platba kartou**: smlouva s Comgate, `COMGATE_SECRET` v `.env`, ID obchodu v administraci, adresy notifikace a návratu v portálu Comgate. Testovací platba projde a objednávka se označí jako zaplacená, pak vypnout testovací režim.
- [ ] **Zásilkovna**: API klíč v administraci (mapa výdejních míst) a doručení s ověřením věku ve smlouvě.
- [ ] **Srovnávače**: registrace na Heurece, Zboží.cz a v Google Merchant Center s adresami feedů. Sitemap v Google Search Console.
- [ ] **Bannery a slevové kódy**: ukázkové bannery nahradit vlastními akcemi.
- [ ] **Věrnostní program**: zkontrolujte pravidla, nebo je upravte.
- [ ] **Produkty**: smazat ukázková vína, nahrát vlastní s fotkami. Kódy musí sedět se skladovými kartami v POHODĚ.
- [ ] **Obchodní podmínky a ochrana osobních údajů** od právníka (`src/views/pages/`).
- [ ] **Testovací objednávka**: přijde e-mail? Funguje QR platba? Vystaví se faktura?
- [ ] **POHODA** vyzkoušená na kopii účetní jednotky, potom přepnutá na ostrou.
- [ ] Heslo administrátora změněné, zálohy běží.

---

## 10. Co ještě doprogramovat

Platba kartou, výběr výdejního místa, feedy pro srovnávače, slevové kódy, hodnocení a SEO už e-shop umí (viz README). Zbývá:

1. **Měření návštěvnosti** (Google Analytics, Meta Pixel a podobně) a s ním lišta se souhlasem s cookies. Bez souhlasu se měřicí skripty nesmí spustit.
2. **Automatické zakládání zásilek** v Zásilkovně a PPL přes jejich API a tisk štítků z administrace. Dnes se zásilka zakládá ručně v klientské sekci dopravce, číslo výdejního místa je u objednávky.
3. **Ověřeno zákazníky** od Heureky: dotazník po nákupu. Přidá se jedním skriptem na stránku s poděkováním, až budete mít účet u Heureky.
4. Napojení na e-mailingový nástroj (Ecomail, SmartEmailing) přes API. Dnes se odběratelé exportují do CSV.

Každá z těchto částí je samostatná úprava, kterou lze do e-shopu doplnit.

---

### Zdroje cen a informací

- Ceník Shoptetu 2026: [eshopradar.cz](https://eshopradar.cz/blog/shoptet-cenik-tarify-2026), [biztools.cz](https://biztools.cz/articles/shoptet-cenik-2026-tarify-ceny-a-skryte-poplatky-v-kc)
- POHODA pro Shoptet, WooCommerce a Shopify: [Dativery](https://www.dativery.com/en/s/transfer-invoices-from-shoptet-premium-to-pohoda), [Dativery WooCommerce](https://www.dativery.com/en/s/woocommerce-to-pohoda/), [XML Exporter for Pohoda (Shopify)](https://apps.shopify.com/xml-exporter-for-pohoda), [Alena – mPOHODA (Shopify)](https://apps.shopify.com/alena)
- Věrnostní program pro Shoptet: [Ellity](https://en.ellity.eu/bonusovy-system-shoptet)
- Ceny domén .cz: [testado.cz](https://www.testado.cz/registratori-domen/)
- Ověření věku při prodeji alkoholu online: [stanovisko MZ ČR (PDF)](https://mzd.gov.cz/wp-content/uploads/2020/06/217_2020_A.pdf), [CNN Prima News](https://cnn.iprima.cz/overeni-veku-je-mi-18-e-shop-nezachrani-kontrolori-pozaduji-realny-dukaz-525029)
- Spotřební daň z vína: [rulecalc.com – šumivé víno](https://rulecalc.com/cs/dan/spotrebni-dan-vino-sumive), [SZPI – evidence](https://www.szpi.gov.cz/docDetail.aspx?docid=2649527&docType=ART&nid=13361)
- POHODA mServer: [Stormware – pro vývojáře](https://www.stormware.cz/pohoda/xml/mserver/provyvojare/)
- Hetzner ceny 2026: [Better Stack](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/)
- Platební brána Comgate, protokol HTTP POST: [apidoc.comgate.cz](https://apidoc.comgate.cz/en/api/post/)
- Widget Zásilkovny v6: [old.docs.packeta.com](https://old.docs.packeta.com/01-pickup-point-selection/02-widget-v6.html)
