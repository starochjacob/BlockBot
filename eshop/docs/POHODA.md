# Napojení e-shopu na POHODU

E-shop zapisuje doklady do účetního systému POHODA (Stormware) přes jeho oficiální XML rozhraní (schéma `version_2`):

| V e-shopu | V POHODĚ | Kdy |
| --- | --- | --- |
| nová objednávka | **Objednávky přijaté** (s rezervací zásob) | hned po odeslání objednávky |
| faktura | **Vydané faktury**, propojené s objednávkou | když objednávku poprvé označíte jako Zaplacenou, Odeslanou nebo Vyřízenou (lze vystavit i ručně) |
| stav skladu, ceny | čte ze **Zásob** | pravidelně, nebo tlačítkem „Načíst sklad teď“ |

Jsou dva způsoby napojení. Vybírá se v administraci: **POHODA → Režim**.

- **Automaticky (mServer)**: doklady se zapisují samy během několika sekund. Vyžaduje POHODU řady E1, která obsahuje POHODA mServer (ověřte u své licence).
- **XML soubor**: e-shop připraví XML a vy ho v POHODĚ ručně naimportujete. Funguje s každou POHODOU, která má XML import.

## 1. Příprava v POHODĚ

### Skladové zásoby

Párování probíhá **podle kódu**. Kód zásoby u produktu v e-shopu (pole „Kód zásoby“) musí být **přesně stejný** jako kód skladové karty v POHODĚ. Například `BV-PA23-VH`.

- Když kód sedí, objednávka v POHODĚ zarezervuje zásobu a faktura ji vyskladní.
- Když v POHODĚ karta s kódem neexistuje, POHODA doklad odmítne. Opravte kód, nebo v administraci vypněte „Párovat položky se skladovými kartami“. Položky se pak zapíšou jako text bez vazby na sklad.
- Doprava, platba a uplatněné body se zapisují jako textové položky s kódy `DOPRAVA`, `PLATBA` a `BODY`.

### Číselné řady

- E-shop čísluje sám: **RR + řada + pořadí**. Výchozí řada pro objednávky je `11` (`261100001`), pro faktury `21` (`262100001`).
- Číslo objednávky slouží zároveň jako variabilní symbol.
- Řady změníte v **Nastavení obchodu**.
- S volbou „Použít číslo objednávky z e-shopu i v POHODĚ“ se doklady v POHODĚ založí pod stejnými čísly a POHODA kontroluje duplicity.
- **Zvolte řady, které se nekříží s řadami, jež POHODA používá pro doklady zadané ručně.** Nejlépe si pro e-shop v POHODĚ založte vlastní číselné řady se stejným formátem.

### Uživatel pro e-shop

Založte v POHODĚ samostatného uživatele, například `eshop`, s heslem. Uživatel potřebuje:

- právo **POHODA mServer** (Práva → Administrátorské funkce);
- právo na **XML import/export** (datová komunikace);
- právo zapisovat do agend **Objednávky přijaté** a **Vydané faktury**;
- právo číst agendu **Zásoby** (pro načítání skladu a cen).

Nepoužívejte účet administrátora POHODY.

## 2. Režim „Automaticky (mServer)“

### Spuštění mServeru

POHODA mServer je součást POHODY, která přijímá XML požadavky přes HTTP. Běží na počítači nebo serveru s POHODOU.

1. V POHODĚ otevřete **Soubor → Datová komunikace → POHODA mServer**.
2. Založte nový mServer:
   - zvolte název a port (například `444`);
   - vyberte účetní jednotku, do které se má zapisovat.
3. Spusťte ho. Pro trvalý provoz ho nastavte tak, aby se spouštěl automaticky. Pokud to vaše verze umí, spouštějte ho jako službu Windows, aby běžel i bez přihlášeného uživatele.
4. Ve Windows Firewallu povolte příchozí spojení na zvolený port.

Postup se mezi verzemi POHODY může lišit. Podrobnosti najdete v nápovědě POHODY pod heslem „POHODA mServer“.

### Spojení e-shopu s mServerem

Server s e-shopem musí na mServer dosáhnout po síti.

- Když e-shop běží ve stejné síti jako POHODA, stačí vnitřní adresa, například `http://192.168.1.10:444`.
- Když e-shop běží na hostingu a POHODA v kanceláři, doporučujeme **VPN** (například WireGuard) mezi serverem a kanceláří.
- Pokud port zveřejníte do internetu, použijte HTTPS a povolte přístup jen z IP adresy serveru s e-shopem. Přihlašovací údaje se posílají v hlavičce HTTP Basic.

### Nastavení v e-shopu

Do souboru `.env` doplňte:

```
POHODA_URL=http://192.168.1.10:444
POHODA_USER=eshop
POHODA_PASSWORD=heslo-uzivatele-v-pohode
POHODA_ICO=12345678
```

- `POHODA_ICO` je IČO účetní jednotky. Pokud nesedí, POHODA import odmítne.
- Po úpravě `.env` e-shop restartujte.

Pak v administraci otevřete **POHODA**:

1. Klikněte na **Otestovat spojení**. Mělo by se zobrazit „mServer idle“ a název účetní jednotky.
2. Přepněte režim na **Automaticky (mServer)** a uložte.
3. Vyzkoušejte jednu objednávku. V detailu objednávky v administraci uvidíte stav „zapsáno“ a číslo dokladu v POHODĚ.

### Fronta a opakování

- Každý doklad se zapíše jako úloha do fronty. Přehled je v administraci: **POHODA → Fronta a historie**.
- U každé úlohy se dá zobrazit odeslané XML i odpověď POHODY.
- Když POHODA neodpoví (počítač je vypnutý, mServer neběží) nebo doklad odmítne, e-shop to zkusí znovu za 1, 2, 5, 10, 30, 60, 120 a 240 minut.
- Po posledním pokusu se úloha označí jako **chyba**. V menu administrace se zobrazí počet chyb. Po opravě příčiny klikněte na **Zkusit znovu**.
- Doklad se nezapíše dvakrát. Pokud ho POHODA už má (stejné číslo), e-shop to bere jako úspěch.
- Faktura se odešle až po objednávce, aby se v POHODĚ propojila s objednávkou přijatou.

### Načítání skladu a cen

V sekci **Sklad** zapněte „Pravidelně načítat stav zásob z POHODY“ a nastavte interval.

- E-shop si načte zásoby a u každého produktu se stejným kódem nastaví dostupné množství: stav zásoby minus množství rezervované v objednávkách přijatých.
- Volitelně přebírá i prodejní cenu s DPH. Pak cenu měňte jen v POHODĚ, jinak ji synchronizace přepíše.
- Pole „Sklad v POHODĚ“ omezí načítání na jeden sklad (zkratka skladu). Prázdné pole znamená všechny sklady.

## 3. Režim „XML soubor“ (ruční import)

1. Přepněte režim na **XML soubor**. Nové objednávky a faktury se začnou řadit do exportu.
2. V administraci **POHODA → Ruční import → Stáhnout XML pro POHODU** stáhnete jeden soubor se všemi čekajícími doklady. Objednávky jsou vždy před fakturami.
3. V POHODĚ zvolte **Soubor → Datová komunikace → XML import/export**, vyberte stažený soubor a import spusťte.
4. Výsledek importu si zkontrolujte v protokolu POHODY. Stažené doklady se v e-shopu označí jako „v XML exportu“. Starší exporty zůstávají ve složce `data/pohoda-export`.

## 4. Účetní údaje dokladů

V administraci **POHODA → Účetní údaje dokladů**:

| Pole | Význam | Příklad |
| --- | --- | --- |
| Členění DPH | členění DPH pro položky | `UD` (tuzemské plnění) |
| Předkontace | předkontace faktur | `3Fv` |
| Bankovní účet | zkratka účtu v POHODĚ, na který se platí | `KB` |
| Středisko | zkratka střediska | `ESHOP` |
| Kódování XML | Windows-1250 (výchozí, nejspolehlivější) nebo UTF-8 | |

V **Nastavení obchodu** lze u každého způsobu platby a dopravy vyplnit zkratku z POHODY:

- u platby **formu úhrady**;
- u dopravy **dopravce**.

Bez zkratky se forma úhrady pošle podle typu: převodem, dobírkou nebo hotově.

Pokud firma **není plátce DPH** (Nastavení obchodu), položky se posílají bez DPH.

## 5. Zkouška bez POHODY

Součástí e-shopu je **zkušební mServer**. Chová se jako POHODA:

- kontroluje přihlášení, IČO a pořadí prvků v XML;
- odmítá duplicitní čísla dokladů;
- vrací odpovědi ve stejném tvaru jako POHODA.

```bash
npm run pohoda:mock        # běží na http://localhost:4444, uživatel eshop / eshop, IČO 12345678
```

Do `.env` nastavte:

```
POHODA_URL=http://localhost:4444
POHODA_USER=eshop
POHODA_PASSWORD=eshop
POHODA_ICO=12345678
```

Po restartu e-shopu vyzkoušejte celé napojení:

1. test spojení;
2. objednávku;
3. zaplacení, které vystaví fakturu;
4. načtení skladu.

Automatické testy (`npm test`) projdou stejný scénář.

## 6. Před ostrým provozem

- **Nejdřív zkoušejte na kopii účetní jednotky**, ne na ostrém účetnictví. Založte si kopii, nastavte na ni mServer a pošlete několik zkušebních objednávek:
  - s různými způsoby dopravy a platby;
  - se slevou úrovně;
  - s uplatněnými body;
  - na firmu s IČO.
- Zkontrolujte v POHODĚ:
  - částky a DPH;
  - rezervace a vyskladnění zásob;
  - propojení faktury s objednávkou;
  - formy úhrady.
- **Zaokrouhlení:** e-shop zaokrouhluje celkovou částku na celé koruny matematicky. Do POHODY posílá stejné pravidlo: zaokrouhlení dokladu „matematicky na koruny“, DPH se nezaokrouhluje. Pokud by se součty v POHODĚ lišily o haléře, upravte způsob zaokrouhlení v nastavení dokladů v POHODĚ.
- **Sleva úrovně** se posílá jako procentní sleva na každé položce. **Uplatněné body** se posílají jako záporná položka se sazbou 21 %.
- **Storno:** když objednávku v e-shopu stornujete, e-shop:
  - vrátí zboží na sklad e-shopu;
  - vrátí zákazníkovi body;
  - do historie objednávky zapíše upozornění.

  **Doklady v POHODĚ je potřeba stornovat ručně** (objednávku přijatou, případně vystavit opravný daňový doklad). E-shop do účetnictví nic nemaže.
- E-shop do POHODY neposílá platby. Úhradu faktury spárujete v POHODĚ z bankovního výpisu podle variabilního symbolu, který odpovídá číslu objednávky.

## Řešení potíží

| Hláška | Příčina a řešení |
| --- | --- |
| Spojení odmítnuto nebo vypršel čas | mServer neběží, port blokuje firewall, nebo je v `POHODA_URL` špatná adresa. Zkuste adresu otevřít z prohlížeče na serveru s e-shopem: `…/status`. |
| HTTP 401 nebo chyba přihlášení | Špatné jméno nebo heslo uživatele POHODY, nebo uživatel nemá právo na XML import. |
| Chybné IČO | `POHODA_ICO` neodpovídá účetní jednotce, na kterou je mServer nastavený. |
| Zásoba nenalezena | Kód produktu v e-shopu neodpovídá kódu skladové karty. Opravte kód, nebo vypněte párování se skladem. |
| Číslo dokladu už existuje | Doklad v POHODĚ už je. E-shop to bere jako úspěch. Pokud jde o jiný doklad, změňte číselnou řadu e-shopu. |

U každé úlohy v administraci (**POHODA → Fronta a historie → číslo úlohy**) je k dispozici přesné XML, které se posílalo, i odpověď POHODY. To pomůže i technické podpoře Stormware.
