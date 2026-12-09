# Vinotéka – e-shop s vínem a proseccem

Hotový e-shop pro prodej vína a prosecca:

- **zákaznický účet**: registrace, přihlášení, zapomenuté heslo, historie objednávek a faktur;
- **věrnostní program**: body za nákupy a trvalá sleva podle celkové útraty;
- **napojení na účetní systém POHODA**: objednávky, faktury a stav skladu.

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
| `npm test` | testy: ceny, body, XML pro POHODU a celé napojení na zkušební mServer |
| `npm run seed` | doplní ukázková data do prázdné databáze |
| `npm run pohoda:mock` | spustí zkušební mServer na portu 4444 (viz [docs/POHODA.md](docs/POHODA.md)) |

## Co obchod umí

**Nákup**

- Katalog podle kategorií s filtry (sladkost, země, cena, skladem), řazením a vyhledáváním.
- Detail vína: parametry, doporučení k jídlu, zbytkový cukr a podobně.
- Pokladna:
  - doprava Zásilkovna, PPL nebo osobní odběr; doprava zdarma od nastavené částky;
  - platba převodem, dobírkou nebo na místě;
  - nákup na firmu s IČO a DIČ;
  - možnost založit si účet rovnou při objednávce.
- Ověření věku 18+ při vstupu a souhlas v pokladně. Tlačítko „Objednat s povinností platby“ odpovídá zákonu.
- Po objednávce:
  - potvrzení e-mailem a QR platba;
  - faktura (daňový doklad), kterou lze vytisknout nebo uložit jako PDF;
  - e-maily při změně stavu objednávky.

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
- Produkty: ceny, akce (přeškrtnutá cena), sklad, fotky a parametry vína.
- Zákazníci: body, úroveň a jejich objednávky.
- Nastavení:
  - údaje firmy, IBAN a číselné řady;
  - doprava a platby;
  - pravidla věrnostního programu;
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
5. **POHODA**: nejdřív vyzkoušejte na kopii účetní jednotky (viz návod).
6. Změňte heslo administrátora (Můj účet → Heslo).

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
  - bezpečnostní hlavičky a CSP.
- Struktura:

  ```
  src/
    config.js          proměnné prostředí (.env)
    server.js          Express aplikace
    db/                schéma SQLite, přístup k databázi, ukázková data
    lib/               ceny, věrnost, přihlášení, session, QR platba, e-maily…
    services/orders.js objednávky, stavy, faktury
    pohoda/            XML pro POHODU, klient mServeru, fronta, zkušební mServer
    routes/            obchod, košík, pokladna, účet, administrace
    views/             šablony stránek a e-mailů
  public/              CSS, JavaScript, písma
  test/                testy (npm test)
  docs/POHODA.md       návod k napojení na POHODU
  docs/SPUSTENI.md     jak e-shop spustit: doména, server, platformy, zálohy
  deploy/              systemd služba, Caddyfile, zálohovací skript
  ```
