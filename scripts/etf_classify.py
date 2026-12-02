"""Classify an NSE ETF into a group and an index label from its symbol and names (NSE gives no category field)."""
import re

# (regex on the combined upper-case text, group, index label); first match wins, so more specific rules come first
RULES = [
    (r"HOSPITAL|HOSPI\b", "Sectoral & thematic", "Pharma & healthcare"),
    (r"MSCI ?INDIA|MSCIINDIA|MSCIADD|MSCI360|ABSLMSCIN|MSCI ?(360|IND)", "Broad market", "MSCI India"),
    (r"FTSE ?INDIA|HFTSEINDIA", "Broad market", "FTSE India"),
    (r"TOTAL ?MARKET|BIRLATOTAL", "Broad market", "BSE Total Market"),
    (r"SELECT ?IPO|SELECTIPO|MOIPO", "Factor & strategy", "BSE Select IPO"),
    (r"SECTOR ?LEADERS|SECLEDBETA", "Factor & strategy", "BSE Sector Leaders"),
    (r"LIQUID|OVERNIGHT|MONEY ?MKT|CASH\b|LIQUIDCASE|LIQUIDETF|LIQUIDBEES|LIQUIDADD|LIQUIDIETF|LIQUIDSHRI|^LIQ", "Debt & liquid", "Liquid / overnight"),
    (r"GILT|GSEC|G-SEC|G SEC|SDL|T-?BILL|BHARATBOND|BOND|10YR|5YR|8-13|CORPBOND|CRISIL IBX|NIFTY.*YR", "Debt & liquid", "Government & corporate bonds"),
    (r"GOLD", "Gold & silver", "Gold"),
    (r"SILVER", "Gold & silver", "Silver"),
    (r"NASDAQ|NYSE|FANG|S&?P ?500|SP500|HANG ?SENG|HNGSNG|MON100|MAFANG|N100|NASD|NAS100|MAHKTECH|HKTECH|CHINA|JAPAN|EUROPE|GERMAN|US ?(TOTAL|TECH|EQUITY)|GLOBAL|INTERNATIONAL|WORLD|MASPTOP50|TOP ?50 ?US|MOSPTOP|MIRAEAMC-NYSE|SMLCAP ?US|MOVALUE\b.*US", "International", "International equity"),
    (r"MOMENTUM|\bMOM\d|MOMENTM|\bQUALITY|\bQLTY|\bQUAL\d|LOW ?VOL|LOWVOL|LOVOL|\bALPHA|VALUE ?(20|30|50)|\bVALUE\b|MOVALUE|NV20|EQUAL|\bEQW|DIVOPP|DIVIDEND|DIVIDND|DIV ?OPP|SHARIAH|\bESG|HIGH ?BETA|MULTI ?FACTOR|FACTOR|SENSEX ?NEXT", "Factor & strategy", None),
    (r"PSU ?BANK|PSUBNK|PSUBANK|PVT ?BANK|PRIVATE ?BANK|PVTBANK|BANK|BANKBEES|BANKNIFTY|BANKIETF|BANKETF|FINANCIAL|FINSERV|FIN ?SERV|NBFC|CAPITAL ?MARKET|INSURANCE", "Sectoral & thematic", "Banking & financial services"),
    (r"\bIT\b|ITBEES|ITETF|ITIETF|NIFTYIT|TECH(?!NO)|DIGITAL|SOFTWARE", "Sectoral & thematic", "IT & technology"),
    (r"PHARMA|HEALTH|HLTH|MOHEALTH|HEALTHCARE|LIFE ?SCI", "Sectoral & thematic", "Pharma & healthcare"),
    (r"AUTO|MOBILITY|EV\b|NEWAGE|NEW ?AGE|MOVEHICLE", "Sectoral & thematic", "Auto & mobility"),
    (r"FMCG|CONSUMPTION|CONSUMER|CONSUM|NONCYC|NON ?CYCLICAL|TOURISM|SERVICE|MOSERVICES|RETAIL", "Sectoral & thematic", "Consumption & services"),
    (r"INFRA|MANUF|MAKE ?IN ?INDIA|CAPITAL ?GOODS|INDUSTRIAL|DEFENCE|LOGISTIC|CPSE|PSE\b|PSUETF|PSU|BHARAT ?22|BHARAT22|PSUBEES|CPSEBEES", "Sectoral & thematic", "Infrastructure, manufacturing & PSU"),
    (r"METAL|MATERIAL|CHEMICAL|COMMODIT|REALTY|REAL ?ESTATE|OIL|GAS|ENERGY|POWER|UTILIT|PETRO|COMMODITIES|RENEWABLE", "Sectoral & thematic", "Energy, metals & real estate"),
    (r"NEXT ?50|NXT50|MANXT50|JUNIOR|NEXT50|NEXT ?30", "Broad market", "Nifty Next 50"),
    (r"LARGE ?MID|LMC250|LARGEMID|FLEXI", "Broad market", "Large & midcap"),
    (r"MIDSMALL|MID ?SMALL", "Broad market", "Midcap & smallcap"),
    (r"MIDCAP|MID ?150|MID150|MID100|MIDCAPETF|MIDCAP150|MIDQ50", "Broad market", "Nifty Midcap"),
    (r"SMALL ?CAP|SMLCAP|SMALL250|SMALL ?100|SMALL ?50", "Broad market", "Nifty Smallcap"),
    (r"BSE ?500|BSE500", "Broad market", "BSE 500"),
    (r"SENSEX|BSE ?(100|200)|BSLSENETFG|SENSEXETF|SETFSENSEX|HDFCSENSEX|ABSLSENSEX", "Broad market", "Sensex"),
    (r"NIFTY ?500|N500|NIFTY500|500ETF|\b500\b|TOP ?500", "Broad market", "Nifty 500"),
    (r"NIFTY ?200|N200|\b200\b", "Broad market", "Nifty 200"),
    (r"NIFTY ?100|\b100\b|TOP ?100|LARGE ?CAP|LARGECAP|HDFCNIF100|NIF100", "Broad market", "Nifty 100"),
    (r"NIFTY|NIF50|\b50\b|TOP ?50|N50|NV50", "Broad market", "Nifty 50"),
]
CRE = [(re.compile(p, re.I), g, i) for p, g, i in RULES]


def classify(symbol, *names):
    t = " ".join([symbol] + [n for n in names if n]).upper()
    for rx, g, i in CRE:
        if rx.search(t):
            if i is None:
                if re.search(r"EQUAL|\bEQW", t): i = "Equal weight"
                elif re.search(r"MOMENTUM|\bMOM\d", t): i = "Momentum"
                elif re.search(r"\bQUALITY|\bQLTY|\bQUAL\d", t): i = "Quality"
                elif re.search(r"LOW ?VOL|LOVOL", t): i = "Low volatility"
                elif re.search(r"ALPHA", t): i = "Alpha"
                elif re.search(r"VALUE|MOVALUE|NV20", t): i = "Value"
                elif re.search(r"EQUAL|\bEQW", t): i = "Equal weight"
                elif re.search(r"DIV", t): i = "Dividend"
                elif re.search(r"ESG|SHARIAH", t): i = "ESG & Shariah"
                else: i = "Other factor"
            return g, i
    return "Other", "Other"
