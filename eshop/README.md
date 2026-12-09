# Vinotéka – e-shop s vínem a proseccem

Hotový e-shop pro prodej vína a prosecca:

- **zákaznický účet**: registrace, přihlášení, zapomenuté heslo, historie objednávek a faktur;
- **věrnostní program**: body za nákupy a trvalá sleva podle celkové útraty;
- **napojení na účetní systém POHODA**: objednávky, faktury a stav skladu;
- **co zákazníci od e-shopu čekají**: platba kartou, výběr Zásilkovny na mapě, slevové kódy, hodnocení, termín doručení, feedy pro Heureku, Zboží.cz a Google.

Vše je česky, ceny jsou v Kč včetně DPH. Platba převodem zobrazí QR kód pro mobilní bankovnictví.

Ukázkový název „Vinotéka Sklípek“, firma, vinařství i vína jsou smyšlené. Před spuštěním je nahraďte svými (viz [Před spuštěním](#před-spuštěním)).

## Spuštění

Potřebujete **Node.js 22.13 nebo novější**. Databáze je SQLite vestavěná v Node.js, nic dalšího se neinstaluje.

```bash
cd eshop
cp .env.example .env      # a doplňte údaje
npm install
npm start                 # http://localhost:3000
```

Při prvním spuštění se vytvoří:

- databáze `data/eshop.sqlite`;
- ukázkové kategorie a 18 vín;
- účet administrátora.

Heslo administrátora se vezme z `ADMIN_PASSWORD`. Pokud ho nevyplníte, vygeneruje se náhodné a vypíše do konzole. Administrace je na `/admin`.

| Příkaz | Co dělá |
| --- | --- |
| `npm start` | spustí obchod |
| `npm run dev` | spustí obchod a po změně kódu ho restartuje |
| `npm test` | testy: ceny, body, slevové kódy, doručení, platba kartou, feedy, hodnocení, XML pro POHODU a napojení na zkušební mServer |
| `npm run seed` | doplní ukázková data do prázdné databáze |
| `npm run pohoda:mock` | spustí zkušební mServer na portu 4444 (viz [docs/POHODA.md](docs/POHODA.md)) |

## Co obchod umí

**Nákup**

- Úvodní stránka: bannery s akcemi (mění se v administraci), kategorie, nejprodávanější vína, akce, novinky a vinařství.
- Katalog:
  - filtry podle sladkosti, odrůdy, vinařství, země, ročníku, přívlastku a ceny, „jen skladem“ a „jen v akci“;
  - řazení (doporučené, nejprodávanější, cena, ročník, hodnocení) a stránkování;
  - stránky Akce a Novinky, vyhledávání.
- Karta vína v seznamu: štítek (Akce −10 %, Novinka, Tip sommeliéra), hodnocení, dostupnost, cena za litr a tlačítko „Do košíku“.
- Detail vína:
  - fotka se zvětšením, parametry, doporučení k jídlu;
  - kdy víno odešleme a kdy dorazí (počítá s víkendy, svátky a uzávěrkou ve 13 h);
  - hodnocení zákazníků, „Zákazníci také kupují“;
  - u vyprodaného vína „Hlídat dostupnost“: zákazník dostane e-mail, až bude skladem.
- Přidání do košíku bez přenačtení stránky; okno ukáže, kolik zbývá do kartonu se slevou a do dopravy zdarma.
- Košík:
  - **sleva za karton** (ve výchozím nastavení 6 lahví libovolných vín = 5 %);
  - slevový kód, ukazatel „do dopravy zdarma zbývá…“, tipy k dokoupení.
- Pokladna na jedné stránce:
  - doprava Zásilkovna (výdejní místo vybrané na mapě), PPL nebo osobní odběr; doprava zdarma od nastavené částky;
  - platba **kartou online** (Comgate), převodem s QR kódem, dobírkou nebo na místě;
  - nákup na firmu s IČO a DIČ, doručení na jinou adresu;
  - možnost založit si účet rovnou při objednávce.
- Ověření věku 18+ při vstupu a souhlas v pokladně. Tlačítko „Objednat s povinností platby“ odpovídá zákonu.
- Po objednávce:
  - potvrzení e-mailem a QR platba, u karty přesměrování na platební bránu;
  - faktura (daňový doklad), kterou lze vytisknout nebo uložit jako PDF;
  - e-maily při změně stavu objednávky.

**Marketing a vyhledávače**

- Odběr novinek v patičce s uvítacím slevovým kódem (jednorázový, s platností).
- Slevové kódy: procenta nebo částka, minimální nákup, platnost od–do, počet použití, jednou na zákazníka.
- Feedy pro **Heureku**, **Zboží.cz** a **Google Merchant** (doprava, cena s dobírkou, parametry vína).
- `sitemap.xml`, `robots.txt`, popisky stránek, kanonické adresy a strukturovaná data produktů (cena, dostupnost, hodnocení).

**Věrnostní program** (vše se nastavuje v administraci)

- Body: ve výchozím nastavení 1 bod za každých 10 Kč a 1 bod = 1 Kč slevy.
  - Body se připíšou, až je objednávka vyřízená.
  - V pokladně se dají uplatnit od 100 bodů, nejvýše na 30 % ceny zboží.
  - Za registraci je bonus 100 bodů.
- Trvalá sleva podle celkové útraty:

  | Úroveň | Od útraty | Sleva | Body |
  | --- | --- | --- | --- |
  | Ochutnávač | 0 Kč | 0 % | ×1 |
  | Znalec | 5 000 Kč | 3 % | ×1 |
  | Sběratel | 15 000 Kč | 5 % | ×1,25 |
  | Sommelier | 40 000 Kč | 8 % | ×1,5 |

- Sleva úrovně se v košíku uplatní sama, bez kódu.
- Administrátor může zákazníkovi ručně přičíst nebo odečíst body a nastavit úroveň (například VIP).
- Při stornu se body vrátí a připsané body odeberou.

**Administrace** (`/admin`)

- Přehled: tržby, objednávky k vyřízení, docházející zásoby a kontrolní seznam před spuštěním.
- Objednávky:
  - změna stavu (Zaplacená, Odeslaná nebo Vyřízená automaticky vystaví fakturu, pokud ještě není);
  - interní poznámky a historie;
  - ruční odeslání do POHODY.
- Produkty: ceny, akce (přeškrtnutá cena), štítek, sklad, fotky a parametry vína. Po naskladnění se rozešlou e-maily hlídacího psa.
- Bannery na úvodu: obrázek, nadpis, odkaz a platnost (vánoční akce zmizí sama).
- Slevové kódy: zakládání, vypnutí a přehled použití.
- Hodnocení: schválení, skrytí, odpověď obchodu.
- Odběratelé novinek: seznam a export do CSV pro e-mailingový nástroj.
- Zákazníci: body, úroveň a jejich objednávky.
- Nastavení:
  - údaje firmy, IBAN a číselné řady;
  - doprava a platby;
  - pravidla věrnostního programu;
  - prodej: sleva za karton, uzávěrka expedice, uvítací kód, zveřejňování hodnocení;
  - platba kartou, Zásilkovna a srovnávače;
  - napojení na POHODU.

## Napojení na POHODU

Podrobný návod je v [docs/POHODA.md](docs/POHODA.md). Stručně:

- **Automaticky (mServer)**:
  - každá objednávka se hned zapíše do *Objednávek přijatých* a každá faktura do *Vydaných faktur*;
  - když POHODA neběží, doklady čekají ve frontě a e-shop je odešle později;
  - stav skladu a ceny se mohou pravidelně načítat z POHODY.
- **XML soubor**: v administraci stáhnete XML a v POHODĚ ho naimportujete. Hodí se pro POHODU bez mServeru.

## Před spuštěním

Kontrolní seznam je i na úvodní stránce administrace.

1. **Nastavení obchodu**: vyplňte název firmy, adresu, IČO, DIČ, plátcovství DPH, e-mail, telefon a **IBAN**. Bez platného IBAN se QR platba nezobrazí.
2. **E-maily**: v `.env` nastavte SMTP. Bez něj se e-maily jen ukládají do `data/outbox`.
3. **Obchodní podmínky a ochrana osobních údajů**:
   - texty v `src/views/pages/` jsou **jen šablona**;
   - nechte je zkontrolovat a doplnit (reklamace, odstoupení od smlouvy, správce osobních údajů);
   - pro prodej alkoholu ověřte i povinnosti podle zákona o spotřebních daních a o ochraně zdraví před škodlivými účinky návykových látek.
4. **Produkty**:
   - smažte nebo upravte ukázková vína a nahrajte vlastní fotky (viz [Fotografie](#fotografie));
   - **kód zásoby musí být stejný jako kód skladové karty v POHODĚ**.
5. **Platba kartou, Zásilkovna, srovnávače**: viz [další sekci](#platba-kartou-zásilkovna-a-srovnávače).
6. **Bannery na úvodu**: nahraďte ukázkové bannery svými akcemi (Administrace → Bannery na úvodu).
7. **POHODA**: nejdřív vyzkoušejte na kopii účetní jednotky (viz návod).
8. Změňte heslo administrátora (Můj účet → Heslo).

## Platba kartou, Zásilkovna a srovnávače

Všechno se zapíná v **Administrace → Nastavení obchodu → Platba kartou, Zásilkovna a srovnávače**. Dokud údaje nevyplníte, obchod funguje bez nich: platba kartou se nenabízí a výdejní místo zákazník napíše ručně.

**Platba kartou (Comgate)**

1. Uzavřete smlouvu s [Comgate](https://www.comgate.cz) a v klientském portálu si založte propojení obchodu. Dostanete *identifikátor e-shopu* (merchant) a *heslo* (secret).
2. Heslo dejte do `.env` jako `COMGATE_SECRET`. Do kódu ani do administrace ho nepište.
3. Identifikátor vyplňte v administraci. Nechte zapnutý **Testovací režim**, dokud nezkusíte celou platbu.
4. V portálu Comgate nastavte (přesné adresy vypíše administrace):
   - URL pro předání výsledku platby: `https://váš-web/platba/comgate/notifikace`;
   - návratové URL pro zaplaceno, zrušeno i nevyřízeno: `https://váš-web/platba/navrat?id=${id}&refId=${refId}`;
   - povolenou IP adresu vašeho serveru.
5. Zkuste testovací platbu: objednávka musí po zaplacení přejít do stavu *Zaplacená* a vystavit se jí faktura. Teprve pak testovací režim vypněte.

E-shop používá protokol HTTP POST (verze 1.0): platbu založí na pozadí a zákazníka pošle na bránu. Stav platby si vždy ověří dotazem na Comgate, údajům z notifikace samotným nevěří. Než obchod spustíte, porovnejte parametry s aktuální [dokumentací Comgate](https://apidoc.comgate.cz/en/api/post/). Pokud Comgate mezitím protokol změnil, upravte `src/lib/comgate.js`. Když platba nevyjde, objednávka zůstane přijatá a zákazník ji může zaplatit znovu z jejího detailu.

**Zásilkovna: výběr výdejního místa na mapě**

- API klíč najdete v klientské sekci Zásilkovny (client.packeta.com). Vložte ho do administrace.
- Mapa nabízí jen výdejní místa s obsluhou, která ověří věk (`livePickupPoint`). Víno se nesmí doručovat do Z-BOXu.
- Číslo výdejního místa se uloží k objednávce, takže zásilku pak snadno založíte v klientské sekci.

**Heureka, Zboží.cz, Google Nákupy**

Adresy feedů vložte při registraci obchodu u srovnávače. Feed se vytváří při každém stažení, takže ceny a sklad jsou vždy aktuální.

| Srovnávač | Adresa feedu |
| --- | --- |
| Heureka | `https://váš-web/feed/heureka.xml` |
| Zboží.cz | `https://váš-web/feed/zbozi.xml` |
| Google Merchant Center | `https://váš-web/feed/google.xml` |
| Vyhledávače (Google Search Console, Seznam) | `https://váš-web/sitemap.xml` |

- Kategorii pro Heureku lze změnit v administraci.
- Ve feedu jsou ceny dopravy (i s dobírkou), dostupnost a parametry vína.
- Fotky se posílají jako originální JPEG, protože ne každý srovnávač zatím bere formát WebP.

**Hodnocení, novinky, hlídací pes**

- Hodnocení píšou přihlášení zákazníci. Kdo víno u vás koupil, má označení „Ověřený nákup“ a jeho hodnocení se zveřejní hned. Ostatní hodnocení čekají na schválení v administraci (lze změnit v nastavení).
- Odběratele novinek vyexportujete do CSV a nahrajete do e-mailingového nástroje (Ecomail, SmartEmailing, Mailchimp). Odkaz pro odhlášení je v každém uvítacím e-mailu.
- Hlídací pes pošle e-mail, jakmile je víno znovu skladem. Spustí se po uložení produktu v administraci i po načtení skladu z POHODY.

## Fotografie

Ukázková vína mají fotky vyrenderované ve 3D: lahve i etikety jsou vymyšlené. Před spuštěním je nahraďte fotkami skutečných vín.

- **Fotka produktu**: lahev na bílém pozadí, na výšku, ideálně 2160 × 3840 px (4K) nebo větší. Nahrajte ji v administraci u produktu. E-shop si ji sám uloží jako originál JPEG pro zvětšení na detailu a vytvoří zmenšené verze WebP (360, 720 a 1440 px). Telefon pak stahuje malý soubor a detail vína zůstává ostrý.
- **Atmosférické fotky** (úvodní stránka, kategorie, věrnostní program) jsou ve složce `public/img/foto` jako `<název>-<šířka>.webp`:
  - `uvod` (na šířku 16 : 9) a `uvod-mobil` (na výšku 9 : 16);
  - `bila-vina`, `cervena-vina`, `ruzova-vina`, `prosecco-a-sumiva` (3 : 2, název podle adresy kategorie);
  - `vernost` (3 : 2).

  Zmenšené verze vyrobí příkaz `npm run foto -- <soubor> <název>`, například `npm run foto -- ~/Fotky/sklep.jpg uvod`. Šířky lze zadat i vlastní (`npm run foto -- sklep.jpg uvod 800,1600,2400,3840`), e-shop je zjistí ze souborů po restartu.

## Nasazení na server

Celý postup je v [docs/SPUSTENI.md](docs/SPUSTENI.md):

- volba mezi vlastním e-shopem a platformami jako Shoptet, WooCommerce a Shopify;
- doména, e-mail a server;
- instalace krok za krokem, HTTPS;
- propojení s POHODOU v kanceláři;
- zálohy a aktualizace.

Připravené soubory jsou ve složce `deploy/`:

- `vinoteka.service`: služba pro systemd;
- `Caddyfile`: reverzní proxy s automatickým HTTPS;
- `zaloha.sh`: denní záloha databáze a fotek.

Všechna data jsou ve složce `DATA_DIR` (výchozí `data/`): databáze, nahrané fotky, e-maily a XML exporty. **Tuto složku zálohujte.**

## Technické poznámky

- Node.js 22.13+:
  - Express 5 a šablony EJS; stránky se vykreslují na serveru;
  - bez JavaScriptu obchod funguje také, JavaScript jen zpříjemňuje filtry a pokladnu;
  - databáze přes vestavěný `node:sqlite`.
- Částky se ukládají v haléřích (celá čísla). Celková cena se zaokrouhluje na celé koruny stejně jako v POHODĚ, takže součty sedí.
- Zabezpečení:
  - hesla hashovaná přes scrypt;
  - CSRF token u všech formulářů;
  - session v databázi s cookie HttpOnly a SameSite;
  - omezení počtu pokusů o přihlášení;
  - bezpečnostní hlavičky a CSP (adresy Comgate a Zásilkovny se povolí, jen když je služba nastavená);
  - výsledek platby kartou se vždy ověřuje dotazem na bránu.
- Struktura:

  ```
  src/
    config.js          proměnné prostředí (.env)
    server.js          Express aplikace
    db/                schéma SQLite, přístup k databázi, ukázková data
    lib/               ceny, věrnost, slevové kódy, doručení, Comgate, přihlášení, QR platba, e-maily…
    services/orders.js objednávky, stavy, faktury
    pohoda/            XML pro POHODU, klient mServeru, fronta, zkušební mServer
    routes/            obchod, košík, pokladna, platba, feedy, účet, administrace
    views/             šablony stránek a e-mailů
  public/              CSS, JavaScript, písma
  test/                testy (npm test)
  docs/POHODA.md       návod k napojení na POHODU
  docs/SPUSTENI.md     jak e-shop spustit: doména, server, platformy, zálohy
  deploy/              systemd služba, Caddyfile, zálohovací skript
  ```
