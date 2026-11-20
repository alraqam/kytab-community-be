"""Dev seed for Kytab Davra: demo data matching the front's mock seed (front/src/lib/mocks).

Creates everything through the real API, like a user would. The only direct DB writes
mark the seed users email-verified, make the first admin, and move three stage dates of
"Qodiriy davrasi" into the past (the API only accepts future dates).

Run inside the api container (the stack must be up and migrated):

    docker compose exec api python scripts/seed_dev.py

Environment: SEED_API_URL (default http://localhost:8000/api/v1) and DATABASE_URL (from backend/.env).
Every seed user has the password Kitob2026!. Running it twice is refused once the seed is complete.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import create_engine, text

API = os.environ.get("SEED_API_URL", "http://localhost:8000/api/v1").rstrip("/")
PASSWORD = "Kitob2026!"
TZ = timezone(timedelta(hours=5))
TODAY = datetime.now(TZ).date()
_engine = None


class ApiErr(Exception):
    pass


def call(method, path, token=None, body=None, form=None, query=None, ok_statuses=()):
    url = API + path + ("?" + urllib.parse.urlencode(query) if query else "")
    headers = {"Accept": "application/json"}
    data = None
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as r:
            text = r.read().decode()
            return json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        detail = e.read().decode()
        if e.code in ok_statuses:
            return None
        raise ApiErr(f"{method} {path} -> {e.code}: {detail[:400]}") from None


def psql(sql):
    """Runs one SQL statement; returns rows as "a|b" lines, like `psql -tA`."""
    global _engine
    if _engine is None:
        url = os.environ.get("DATABASE_URL")
        if not url:
            sys.exit("DATABASE_URL is not set (run inside the api container).")
        _engine = create_engine(url)
    with _engine.begin() as conn:
        result = conn.execute(text(sql))
        if not result.returns_rows:
            return ""
        return "\n".join("|".join("" if v is None else str(v) for v in row) for row in result)


def iso(d: date, hour=20, minute=0):
    return datetime(d.year, d.month, d.day, hour, minute, tzinfo=TZ).isoformat()


def days(n):
    return TODAY + timedelta(days=n)


# ---------------------------------------------------------------- data

USERS = [
    # username, fullname, role, bio
    ("malika", "Malika A.", "user", "Klassika va zamonaviy o'zbek nasri. Kechqurun choy bilan o'qiyman."),
    ("sardor", "Sardor T.", "user", None),
    ("aziza", "Aziza N.", "user", None),
    ("javohir", "Javohir R.", "user", None),
    ("kamola", "Kamola R.", "user", None),
    ("nodir", "Nodir S.", "user", None),
    ("dilnoza", "Dilnoza K.", "user", None),
    ("bekzod", "Bekzod M.", "user", None),
    ("admin", "Admin Kytab", "admin", None),
    ("moderator", "Moderator Kytab", "moderator", None),
    ("kutubxonachi", "Kutubxonachi Kytab", "librarian", None),
]

GENRES = [
    ("Badiiy", "badiiy"), ("Klassika", "klassika"), ("Fantastika", "fantastika"), ("She'riyat", "sheriyat"),
    ("O'zbek adabiyoti", "ozbek-adabiyoti"), ("Roman", "roman"), ("Tarix", "tarix"), ("Non-fikshn", "non-fikshn"),
    ("Detektiv", "detektiv"),
]

AUTHORS = [
    "Abdulla Qodiriy", "Mixail Bulgakov", "Stanisław Lem", "Alisher Navoiy", "Strugatskiy aka-uka", "George Eliot",
    "Cho'lpon", "Abdulla Qahhor", "Oybek", "Mahmudxo'ja Behbudiy", "Fyodor Dostoyevskiy", "Erkin Vohidov",
    "Agatha Christie", "Yuval Noah Harari", "Ursula K. Le Guin", "Lev Tolstoy", "Tog'ay Murod", "Pirimqul Qodirov",
    "Jane Austen", "Gabriel García Márquez", "G'afur G'ulom", "Frank Herbert", "O'tkir Hoshimov", "Chingiz Aytmatov",
    "George Orwell", "Antoine de Saint-Exupéry", "Paulo Coelho", "Xudoyberdi To'xtaboyev", "Said Ahmad",
]
AUTHOR_BIOS = {
    1: "Abdulla Qodiriy (1894–1938) — o'zbek romanchiligining asoschisi. \"O'tkan kunlar\" va \"Mehrobdan chayon\" romanlari o'zbek adabiyotining oltin fondiga kirgan.",
    4: "Alisher Navoiy (1441–1501) — shoir, mutafakkir va davlat arbobi. Turkiy tilda yozilgan \"Xamsa\" dostonlar turkumining muallifi.",
    7: "Cho'lpon (Abdulhamid Sulaymon o'g'li, 1897–1938) — shoir, dramaturg va romannavis, jadid adabiyotining yirik vakili.",
    15: "Ursula K. Le Guin (1929–2018) — amerikalik yozuvchi, \"Yer dengizi\" turkumi va ijtimoiy fantastika romanlari muallifi.",
    22: "Frank Herbert (1920–1986) — amerikalik fantast yozuvchi, \"Dune\" turkumining muallifi.",
    23: "O'tkir Hoshimov (1941–2013) — xalq yozuvchisi, \"Ikki eshik orasi\" romani va \"Dunyoning ishlari\" qissasi muallifi.",
}

# id: (title, author ids, genre ids, lang, description)
WORKS = {
    1: ("O'tkan kunlar", [1], [2, 5, 6], "uz", "O'zbek adabiyotidagi birinchi roman: Otabek va Kumushning muhabbati, XIX asr Turkistoni fonida."),
    2: ("Мастер и Маргарита", [2], [2, 6], "ru", None),
    3: ("Solaris", [3], [3], "pl", None),
    4: ("Hayrat ul-abror", [4], [2, 4, 5], "uz", None),
    5: ("Пикник на обочине", [5], [3], "ru", None),
    6: ("Middlemarch", [6], [2, 6], "en", None),
    7: ("Kecha va kunduz", [7], [2, 5, 6], "uz", None),
    8: ("Sarob", [8], [5, 6], "uz", None),
    9: ("Ufq", [9], [5, 6], "uz", None),
    10: ("Farhod va Shirin", [4], [2, 4, 5], "uz", None),
    11: ("Padarkush", [10], [2, 5], "uz", None),
    12: ("Jinoyat va jazo", [11], [2, 6], "ru", None),
    13: ("Tanlangan she'rlar", [12], [4, 5], "uz", None),
    14: ("Sharqiy ekspressdagi qotillik", [13], [9], "en", None),
    15: ("Sapiens", [14], [8, 7], "en", None),
    16: ("Yer dengizi sehrgari", [15], [3], "en", None),
    17: ("Anna Karenina", [16], [2, 6], "ru", None),
    18: ("Otamdan qolgan dalalar", [17], [5, 6], "uz", None),
    19: ("Yulduzli tunlar", [18], [5, 6, 7], "uz", None),
    20: ("Pride and Prejudice", [19], [2, 6], "en", None),
    21: ("Yolg'izlikning yuz yili", [20], [1, 6], "es", None),
    22: ("Shum bola", [21], [5, 1], "uz", "Toshkent ko'chalarida sarson bola sarguzashtlari: kulgili va achchiq qissa."),
    23: ("Dune", [22], [3], "en", "Arrakis cho'li, ziravor va Atreides xonadoni taqdiri haqidagi epik fantastika."),
    24: ("Ikki eshik orasi", [23], [5, 6], "uz", "Urush va undan keyingi yillarda bir mahalla odamlarining taqdiri."),
    25: ("Ota", [23], [5, 1], "uz", None),
    26: ("Mehrobdan chayon", [1], [2, 5, 6], "uz", "Anvar va Ra'no muhabbati, Qo'qon xonligi saroyidagi fitnalar fonida."),
    27: ("Dunyoning ishlari", [23], [5, 1], "uz", "Ona haqidagi hikoyalar turkumi."),
    28: ("Layli va Majnun", [4], [2, 4, 5], "uz", None),
    29: ("Sab'ai sayyor", [4], [2, 4, 5], "uz", None),
    30: ("Saddi Iskandariy", [4], [2, 4, 5], "uz", None),
    31: ("Atuan maqbaralari", [15], [3], "en", None),
    32: ("Eng uzoq sohil", [15], [3], "en", None),
    33: ("Asrga tatigulik kun", [24], [2, 6], "ru", None),
    34: ("Oq kema", [24], [2, 6], "ru", None),
    35: ("1984", [25], [3, 6], "en", None),
    36: ("Kichkina shahzoda", [26], [1], "fr", None),
    37: ("Alkimyogar", [27], [1, 6], "pt", None),
    38: ("Sariq devni minib", [28], [5, 1], "uz", None),
    39: ("Dyuna masihi", [22], [3], "en", None),
    40: ("Jimjitlik", [29], [5, 6], "uz", None),
}
SERIES = [("Xamsa", [4, 10, 28, 29, 30]), ("Yer dengizi", [16, 31, 32]), ("Dyuna", [23, 39])]
PAGES = {
    1: 368, 2: 480, 3: 224, 4: 160, 5: 192, 6: 880, 7: 304, 8: 416, 9: 512, 10: 240, 11: 96, 12: 608,
    13: 280, 14: 256, 15: 512, 16: 208, 17: 864, 18: 400, 19: 448, 20: 432, 21: 448,
    22: 176, 23: 688, 24: 640, 25: 224, 26: 320, 27: 192, 28: 312, 29: 288, 30: 336, 31: 192,
    32: 256, 33: 432, 34: 160, 35: 328, 36: 96, 37: 208, 38: 240, 39: 336, 40: 384,
}
YEARS = {
    1: 1926, 2: 1967, 3: 1961, 4: 1483, 5: 1972, 6: 1871, 7: 1936, 8: 1937, 9: 1974, 10: 1484, 11: 1913,
    12: 1866, 13: 1981, 14: 1934, 15: 2011, 16: 1968, 17: 1878, 18: 1994, 19: 1979, 20: 1813, 21: 1967,
    22: 1936, 23: 1965, 24: 1986, 25: 1984, 26: 1929, 27: 1982, 28: 1484, 29: 1484, 30: 1485, 31: 1971,
    32: 1972, 33: 1980, 34: 1970, 35: 1949, 36: 1943, 37: 1988, 38: 1968, 39: 1969, 40: 1988,
}
PUBLISHERS = {1: "G'afur G'ulom nashriyoti", 7: "Sharq", 24: "Yangi asr avlodi", 26: "G'afur G'ulom nashriyoti"}

# name, type, language, genre ids, description, owner, tone, join question, members (usernames)
U = ["malika", "sardor", "aziza", "javohir", "kamola", "nodir", "dilnoza", "bekzod"]
CLUBS = [
    ("Qodiriy davrasi", "public", "O'zbekcha", [2, 5], "O'zbek adabiyoti klassikasini birga o'qiymiz. Haftasiga bitta bosqich, shoshilmasdan va spoylersiz.", "malika", 1, None, ["sardor", "aziza", "javohir", "kamola", "nodir"]),
    ("Patriarx hovuzi", "private", "Rus, O'zbek", [2, 6], "Rus klassikasini asl tilida va tarjimada o'qiymiz. Har oy bitta kitob, oy oxirida jonli suhbat.", "sardor", 2, "Bulgakovning qaysi asarini o'qigansiz va nimasi yoqqan?", ["aziza", "dilnoza"]),
    ("Tungi fantastika", "public", "O'zbek, Ingliz", [3], "Ilmiy fantastika ixlosmandlari uchun kechki davra.", "javohir", 4, None, ["malika", "nodir", "dilnoza", "bekzod", "aziza"]),
    ("Navoiy o'qishlari", "public", "O'zbekcha", [4, 5, 2], "Navoiy merosini sharhlar bilan o'qiymiz.", "aziza", 3, None, ["kamola", "bekzod"]),
    ("Стругацкие по вечерам", "private", "Rus", [3], "Strugatskiylar asarlari, har kecha bir bob.", "nodir", 5, "Strugatskiylarning sevimli asaringiz qaysi?", ["javohir"]),
    ("English Classics Club", "private", "Ingliz", [2, 6], "Victorian novels, slowly and together.", "dilnoza", 6, "Which classic made you love reading?", ["kamola"]),
    ("Xamsa davrasi", "private", "O'zbekcha", [2, 4, 5], "Navoiyning \"Xamsa\"sini dostonma-doston o'qiymiz.", "aziza", 6, "Navoiyning qaysi dostonini o'qigansiz?", []),
    ("Jadidlar asarlari", "public", "O'zbekcha", [2, 5, 7], "Jadid adabiyoti va uning davri haqida o'qiymiz, bahslashamiz.", "sardor", 4, None, ["nodir", "bekzod", "kamola"]),
    ("Kechki klassika", "private", "O'zbek, Rus", [2, 6], "Jahon klassikasi kechqurun, choy bilan.", "kamola", 2, "Oxirgi o'qigan klassik asaringiz?", ["dilnoza"]),
    ("She'riyat kechalari", "public", "O'zbekcha", [4, 5], "Har hafta bitta shoir, bitta kecha.", "bekzod", 7, None, ["aziza"]),
    ("Detektiv klubi", "public", "O'zbek, Ingliz", [9], "Kim qotil? Har bosqichda taxminlarimizni yozamiz.", "nodir", 8, None, ["javohir", "kamola", "malika"]),
    ("Non-fikshn davrasi", "public", "O'zbekcha", [8, 7], "Ilmiy-ommabop kitoblar: tarix, psixologiya, iqtisod.", "dilnoza", 1, None, ["sardor", "bekzod", "javohir", "nodir"]),
    ("Yosh kitobxonlar", "public", "O'zbekcha", [1, 3], "16–25 yoshdagilar uchun ochiq davra.", "javohir", 3, None, ["aziza", "bekzod", "dilnoza", "kamola", "nodir", "sardor"]),
    ("Tolstoy yili", "private", "Rus", [2, 6], "Bir yil davomida Tolstoyning asosiy romanlari.", "sardor", 7, "Nega aynan Tolstoy?", []),
    ("Tog'ay Murod muxlislari", "public", "O'zbekcha", [5, 6], "Tog'ay Murod va zamonaviy o'zbek nasri.", "aziza", 5, None, ["sardor"]),
    ("Tarixiy romanlar", "public", "O'zbekcha", [7, 6, 5], "Tarixiy romanlarni tarixiy manbalar bilan solishtirib o'qiymiz.", "bekzod", 2, None, ["malika", "nodir", "kamola"]),
    ("Austen & co", "private", "Ingliz", [2, 6], "Regency romances and their modern readings.", "dilnoza", 6, "Elizabeth or Darcy?", []),
    ("Magik realizm", "public", "O'zbek, Rus", [1, 6], "Markes, Borxes va ularning izdoshlari.", "kamola", 3, None, ["javohir"]),
    ("Ofis kitob klubi", "private", "O'zbekcha", [8], "Tushlik tanaffusida 20 bet.", "bekzod", 4, "Qaysi jamoada ishlaysiz?", []),
    ("Ingliz tilida o'qiymiz", "public", "Ingliz", [1, 6], "Practice English by reading together. All levels welcome.", "nodir", 1, None, ["aziza", "sardor", "dilnoza", "bekzod"]),
    ("Kitob va kino", "public", "O'zbek, Rus", [1, 6], "Avval kitob, keyin kino — va farqlari haqida bahs.", "javohir", 8, None, ["kamola"]),
    ("Bolalar adabiyoti", "public", "O'zbekcha", [1], "Ota-onalar uchun: farzandlarimizga nima o'qib beramiz?", "dilnoza", 5, None, []),
    ("Oybek o'qishlari", "private", "O'zbekcha", [2, 5], "Oybekning romanlari va she'riyati.", "aziza", 7, "Oybekning qaysi asarini o'qigansiz?", []),
    ("Maxfiy davra", "secret", "O'zbekcha", [2], "Faqat taklif bilan.", "malika", 2, None, []),
]
# Current book (work id) per club index; the first club gets the full session below.
CLUB_WORK = {0: 1, 2: 3, 7: 11, 10: 14, 11: 15, 12: 16, 15: 19}

REVIEWS = [
    (1, "aziza", 5, "Har safar qayta o'qiganimda yangi narsa topaman. Qodiriyning tili — alohida zavq: eski so'zlar ko'p, lekin o'qish oson.", False),
    (1, "sardor", 5, "Kumushning o'limi sahnasi meni butunlay larzaga soldi. Otabekning so'nggi maktubi esa ||Kumush o'g'il tug'ib, keyin zaharlanadi|| — buni kutmagandim.", True),
    (1, "bekzod", 4, "Birinchi boblar sekin, lekin Marg'ilon safaridan keyin to'xtay olmadim. Klub bilan o'qish ancha qiziqroq.", False),
    (1, "kamola", 4.5, "Tarixiy fon juda boy. Toshkent va Marg'ilon tasvirlari ko'z oldimda jonlandi.", False),
    (1, "nodir", None, "Maktabda majburan o'qigandim, endi o'z xohishim bilan qayta o'qiyapman — butunlay boshqa kitob ekan.", False),
    (3, "javohir", 5, "Okean-sayyora — fantastikadagi eng g'alati va eng chiroyli g'oyalardan biri.", False),
    (3, "dilnoza", 4, "Oxiri ochiq qolgani menga yoqmadi: ||Kelvin sayyorada qoladi va Hari qaytmaydi||.", True),
    (7, "aziza", 5, "Cho'lponning nasri she'rdek. Zebining taqdiri uzoq vaqt yodimdan chiqmadi.", False),
    (23, "javohir", 5, "Dunyo qurilishi bo'yicha tengi yo'q. Birinchi 100 betga sabr qiling.", False),
    (26, "kamola", 4.5, "\"O'tkan kunlar\"dan keyin o'qisangiz, Qodiriy qanchalik o'sganini ko'rasiz.", False),
]
MALIKA_READING = {1: [40, 32, 28, 30, 20], 3: [50, 44, 58], 4: [12, 10]}
MALIKA_WANT = [7, 8, 9, 22, 23, 12]
MALIKA_READ = {26: 5, 24: 5, 27: 4, 19: 5, 2: 5, 21: 5, 36: 5, 38: 4.5}
MALIKA_DNF = [34]
MALIKA_CUSTOM = ("O'zbek klassikasi", [1, 26, 24, 7, 8, 11, 19])

LEGAL = {
    "terms_of_service": "# Foydalanish shartlari\n\nKytab Davra — kitob klublari uchun platforma. Platformadan foydalanib, siz ushbu shartlarga rozilik bildirasiz.\n\n## Akkaunt\n\nAkkauntingiz xavfsizligi uchun o'zingiz javobgarsiz.\n\n## Kontent\n\nBoshqalarni hurmat qiling va spoylerlarni belgilang.",
    "privacy_policy": "# Maxfiylik siyosati\n\nBiz faqat xizmat ishlashi uchun zarur ma'lumotlarni saqlaymiz: email, foydalanuvchi nomi va o'qish faoliyatingiz.\n\n## Ma'lumotlarni o'chirish\n\nAkkauntingizni istalgan vaqtda o'chirishingiz mumkin.",
    "community_guidelines": "# Hamjamiyat qoidalari\n\n1. Spoylerlarni belgilang.\n2. Boshqa kitobxonlarni hurmat qiling.\n3. Reklama va spam taqiqlanadi.",
}


# ---------------------------------------------------------------- steps

def step(msg):
    print(f"• {msg}", flush=True)


def main():
    if psql("select count(*) from reading_goals g join users u on u.id=g.user_id where u.username='malika'") != "0":
        sys.exit("Malika already has a reading goal: the DB looks seeded. Aborting.")

    # users
    step("users")
    ids = {}
    for username, fullname, _, _ in USERS:
        if psql(f"select count(*) from users where username='{username}'") == "0":
            call("POST", "/auth/register", body={"username": username, "email": f"{username}@kytabdavra.uz", "password": PASSWORD, "fullname": fullname})
    names = ",".join(f"'{u[0]}'" for u in USERS)
    psql(f"update users set is_verified=true where username in ({names})")
    psql("update users set role='admin' where username='admin'")
    tok = {}
    for username, *_ in USERS:
        t = call("POST", "/auth/login", form={"username": username, "password": PASSWORD})
        tok[username] = t["access_token"]
        ids[username] = call("GET", "/auth/me", tok[username])["id"]
    for username, _, role, _ in USERS:
        if role not in ("user", "admin"):
            call("PUT", f"/admin/users/{ids[username]}/role", tok["admin"], body={"role": role})
    # Legal documents (current versions), then consent so the ConsentGate does not block seed users.
    if not call("GET", "/document/", query={"is_current": "true"}):
        for dtype, text in LEGAL.items():
            call("POST", "/document/", tok["admin"], body={"document_type": dtype, "document_version": "1.0", "is_current": True, "content": text})
    docs = call("GET", "/document/", query={"is_current": "true"}) or []
    for username in tok:
        for d in docs:
            call("POST", "/consent/create-consent", tok[username], body={"document_id": d["id"]}, ok_statuses=(400, 409))

    lib = tok["kutubxonachi"]

    # catalog
    step("catalog: genres, authors, works, editions, series")
    if psql("select count(*) from genres where slug='ozbek-adabiyoti'") != "0":
        genre, work, edition = load_catalog()
    else:
        genre, work, edition = make_catalog(lib)
    return_after_catalog(tok, ids, genre, work, edition)


def load_catalog():
    slug_id = dict(r.split("|") for r in psql("select slug, id from genres").splitlines())
    genre = {i: int(slug_id[slug]) for i, (_, slug) in enumerate(GENRES, 1)}
    work, edition = {}, {}
    for wid in WORKS:
        row = psql(f"select w.id, e.id from works w join editions e on e.work_id=w.id where e.google_books_id='seed-gb-{wid}'")
        w, e = row.split("|")
        work[wid], edition[wid] = int(w), int(e)
    return genre, work, edition


def make_catalog(lib):
    genre = {}
    for i, (name, slug) in enumerate(GENRES, 1):
        genre[i] = call("POST", "/librarian/genre/", lib, body={"name": name, "slug": slug})["id"]
    author = {}
    for i, name in enumerate(AUTHORS, 1):
        author[i] = call("POST", "/librarian/author/", lib, body={"name": name, "bio": AUTHOR_BIOS.get(i)})["id"]
    work, edition = {}, {}
    for wid, (title, aids, gids, lang, desc) in WORKS.items():
        w = call("POST", "/librarian/work/", lib, body={"canonical_title": title, "description": desc, "primary_language": lang})
        work[wid] = w["id"]
        for order, aid in enumerate(aids):
            call("PUT", f"/librarian/author/{author[aid]}/work/add", lib, body={"work_id": w["id"], "order": order})
        for gid in gids:
            call("PUT", f"/librarian/genre/{genre[gid]}/work/add", lib, body={"work_id": w["id"]})
        e = call("POST", "/librarian/edition/", lib, body={
            "work_id": w["id"], "title": title, "language": lang,
            "google_books_id": f"seed-gb-{wid}", "open_library_id": f"seed-ol-{wid}",
            "publisher": PUBLISHERS.get(wid), "published_year": YEARS[wid], "pages_count": PAGES[wid], "is_primary": True,
        })
        edition[wid] = e["id"]
    for name, wids in SERIES:
        s = call("POST", "/librarian/series/", lib, body={"name": name})
        for n, wid in enumerate(wids, 1):
            call("PUT", f"/librarian/series/{s['id']}/work/add", lib, body={"work_id": work[wid], "sequence_number": n})
    return genre, work, edition


def return_after_catalog(tok, ids, genre, work, edition):
    m = tok["malika"]

    for username, fullname, _, bio in USERS:
        call("PUT", f"/profile/{ids[username]}/profile", tok[username], body={"bio": bio, "favorite_genres": ["Klassika", "O'zbek adabiyoti"]})

    # clubs
    step("clubs")
    club = {}
    existing = dict(r.rsplit("|", 1) for r in psql("select name, id from clubs where not is_archived").splitlines() if r)
    if CLUBS[0][0] in existing:
        club = {i: int(existing[c[0]]) for i, c in enumerate(CLUBS)}
        step("clubs and sessions exist, skipping")
    else:
        make_clubs(tok, ids, genre, work, club)
    qodiriy(tok, ids, work, edition, club)


def make_clubs(tok, ids, genre, work, club):
    for i, (name, ctype, language, gids, desc, owner, tone, question, members) in enumerate(CLUBS):
        c = call("POST", "/clubs/", tok[owner], body={"name": name, "description": desc})
        club[i] = c["id"]
        upd = {"club_type": ctype, "language": language, "cover_tone": tone, "genre_ids": [genre[g] for g in gids]}
        if question:
            upd["join_question"] = question
        call("PUT", f"/clubs/{c['id']}", tok[owner], body=upd)
        for m in members:
            if ctype == "public":
                call("POST", f"/clubs/{c['id']}/membership/", tok[m])
            else:
                jr = call("POST", "/join-request/", tok[m], body={"club_id": c["id"], "answer": "Hammasi yoqadi!" if question else None})
                if jr:
                    call("PUT", f"/join-request/{jr['id']}/accept", tok[owner])
    # pending join request to Patriarx hovuzi from Malika (shows "So'rov yuborildi")
    call("POST", "/join-request/", tok["malika"], body={"club_id": club[1], "answer": "Usta va Margarita — eng sevimli kitobim."})
    call("PUT", f"/clubs/{club[0]}/membership/assign-moderator", tok["malika"], body={"user_id": ids["sardor"]})

    # current books for a few clubs (simple sessions, one milestone)
    step("reading sessions")
    for ci, wid in CLUB_WORK.items():
        if ci == 0:
            continue
        owner = CLUBS[ci][5]
        s = call("POST", f"/clubs/{club[ci]}/sessions/", tok[owner], body={"work_id": work[wid], "deadline": iso(days(30))})
        half = PAGES[wid] // 2
        call("POST", f"/clubs/{club[ci]}/sessions/{s['id']}/milestone/", tok[owner], body={"label": "1-bosqich", "boundary_type": "page", "boundary_value": half, "target_date": str(days(10)), "order_index": 0})
        call("POST", f"/clubs/{club[ci]}/sessions/{s['id']}/milestone/", tok[owner], body={"label": "2-bosqich", "boundary_type": "page", "boundary_value": PAGES[wid], "target_date": str(days(25)), "order_index": 1})



def qodiriy(tok, ids, work, edition, club):
    if psql(f"select count(*) from milestones m join reading_sessions r on r.id=m.session_id where r.club_id={club[0]}") != "0":
        step("Qodiriy davrasi already has stages, skipping")
        return library(tok, ids, work, edition, club)
    # Qodiriy davrasi: full session from the design
    step("Qodiriy davrasi: session, stages, threads, posts")
    q = club[0]
    m = tok["malika"]
    active = call("GET", f"/clubs/{q}/sessions/active", m, ok_statuses=(404,)) or []
    s = active[0] if active else call("POST", f"/clubs/{q}/sessions/", m, body={"work_id": work[1], "deadline": iso(days(4))})
    sb = f"/clubs/{q}/sessions/{s['id']}"
    stones = []
    plan = [("1-bosqich", 92, -24), ("2-bosqich", 184, -17), ("3-bosqich", 276, -10), ("4-bosqich", 368, 4)]
    for i, (label, value, d) in enumerate(plan):
        stones.append(call("POST", f"{sb}/milestone/", m, body={"label": label, "boundary_type": "page", "boundary_value": value, "target_date": str(days(i + 1)), "order_index": i})["id"])
    # The API refuses past dates; backdate the seed rows so stages 1-3 are already open.
    psql(f"update reading_sessions set created_at=now() - interval '31 days' where id={s['id']}")
    for sid, (_, _, d) in zip(stones, plan):
        psql(f"update milestones set target_date='{days(d)}' where id={sid}")

    def set_progress(user, idx):
        row = call("POST", f"{sb}/milestone/{stones[idx]}/progress/", tok[user])
        return row

    # Malika finished stage 1; the others are on stage 3/4.
    set_progress("malika", 0)
    for user, idx in [("sardor", 2), ("aziza", 2), ("javohir", 2), ("kamola", 3), ("nodir", 1)]:
        set_progress(user, idx)

    def thread(user, idx, title):
        return call("POST", f"{sb}/milestone/{stones[idx]}/thread/", tok[user], body={"title": title})["id"]

    def post(user, idx, tid, body, spoiler=False, parent=None):
        return call("POST", f"{sb}/milestone/{stones[idx]}/thread/{tid}/post/", tok[user], body={"body": body, "is_spoiler": spoiler, "parent_post_id": parent})["id"]

    t2 = thread("aziza", 0, "Eski so'zlar ko'p — qaysi nashrni o'qiyapsiz?")
    post("aziza", 0, t2, "Men 1926-yilgi nashrning qayta ishlanganini o'qiyapman, izohlari juda foydali.")
    post("malika", 0, t2, "Men ham shu nashrni o'qiyapman — lug'at oxirida bor, juda qulay.")
    t1 = thread("sardor", 1, "Otabekning Marg'ilonga safari — sizga qaysi lavha yoqdi?")
    p1 = post("sardor", 1, t1, "Qodiriy bozorni shunday tasvirlaydiki, o'qib turib shovqinini eshitgandek bo'ldim.")
    post("aziza", 1, t1, "Menga karvonsaroy sahnasi yoqdi — har bir detal o'z o'rnida.", parent=p1)
    t3 = thread("sardor", 2, "Birinchi taassurotlar")
    post("sardor", 2, t3, "Bu qismda voqealar keskin tezlashdi. Qodiriy tasvirlari shunchalik jonliki, ba'zi sahifalarni ikki marta o'qidim. Sizlarga qaysi o'rin ko'proq ta'sir qildi?")
    post("aziza", 2, t3, "Kumushning maktubi meni yig'latdi. Bu sahnani hech kutmagan edim.", spoiler=True)
    post("javohir", 2, t3, "Homid bilan bog'liq burilish oldindan sezilgan edi, lekin baribir kuchli yozilgan.", spoiler=True)
    post("kamola", 2, t3, "Yusufbek hojining nutqi — romanning eng kuchli joylaridan biri deb o'ylayman.")

    g1 = call("POST", f"/clubs/{q}/thread/", m, body={"title": "Davra qoidalari va jadval"})["id"]
    call("POST", f"/clubs/{q}/thread/{g1}/post/", m, body={"body": "Har dushanba yangi bosqich ochiladi. Muhokamalarda spoyler belgisini unutmang!", "is_spoiler": False})
    call("PUT", f"/clubs/{q}/thread/{g1}/pin", m)
    g2 = call("POST", f"/clubs/{q}/thread/", tok["javohir"], body={"title": "Keyingi kitob uchun takliflar"})["id"]
    call("POST", f"/clubs/{q}/thread/{g2}/post/", tok["javohir"], body={"body": "Cho'lponning \"Kecha va kunduz\"ini taklif qilaman.", "is_spoiler": False})

    step("Qodiriy davrasi: event and poll")
    call("POST", f"/clubs/{q}/events/", m, body={
        "title": "Ikkinchi yarim — onlayn suhbat", "description": "3–4-bosqichlar bo'yicha jonli suhbat. Kamera ixtiyoriy.",
        "start_at": iso(days(3), 20), "end_at": iso(days(3), 21, 30), "timezone": "Asia/Tashkent",
        "location_text": "Google Meet", "meeting_url": "https://meet.google.com/kyt-abd-avr",
    })
    poll = call("POST", f"/clubs/{q}/poll/", m, body={"title": "Keyingi kitob?", "description": "Dekabr uchun kitob tanlaymiz.", "closes_at": iso(days(5), 23, 59)})
    cands = [call("POST", f"/clubs/{q}/poll/{poll['id']}/candidate/", m, body={"work_id": work[w]})["id"] for w in (7, 8, 9)]
    for user, ci in [("malika", 0), ("sardor", 0), ("aziza", 0), ("javohir", 1), ("kamola", 1), ("nodir", 2)]:
        call("POST", f"/clubs/{q}/poll/{poll['id']}/vote/", tok[user], body={"candidate_id": cands[ci]})

    library(tok, ids, work, edition, club)


def library(tok, ids, work, edition, club):
    m = tok["malika"]
    step("Malika's library")
    shelves = {s["name"]: s["id"] for s in call("GET", "/shelf/my", m)}

    def add(shelf_name, wid):
        return call("POST", f"/shelf/{shelves[shelf_name]}/item/", m, body={"work_id": work[wid], "edition_id": edition[wid]})

    for wid, chunks in MALIKA_READING.items():
        item = add("currently_reading", wid)
        base = f"/shelf/{shelves['currently_reading']}/item/{item['id']}/period"
        periods = call("GET", f"{base}/", m) or []
        period = periods[0] if periods else call("POST", f"{base}/", m)
        for k, pages in enumerate(chunks):
            note = "Marg'ilon safari boshlandi." if wid == 1 and k == len(chunks) - 1 else None
            call("POST", f"{base}/{period['id']}/progress/", m, body={"pages": pages, "note": note}, ok_statuses=(400, 409))
    for wid in MALIKA_WANT:
        add("want_to_read", wid)
    for wid, rating in MALIKA_READ.items():
        add("read", wid)
        text = "Qodiriyning ikkinchi romani — saroy fitnalari va Anvarning jasorati. Qayta o'qishga arziydi." if wid == 26 else None
        call("POST", f"/works/{work[wid]}/reviews/", m, body={"rating": rating, "text": text, "contains_spoiler": False})
    for wid in MALIKA_DNF:
        add("did_not_finish", wid)
    custom = call("POST", "/shelf/", m, body={"name": MALIKA_CUSTOM[0]})
    for wid in MALIKA_CUSTOM[1]:
        call("POST", f"/shelf/{custom['id']}/item/", m, body={"work_id": work[wid], "edition_id": edition[wid]})
    call("POST", "/reading_goal/", m, body={"year": TODAY.year, "target_count": 24})

    step("reviews, likes, comments")
    review_ids = []
    for wid, user, rating, text, spoiler in REVIEWS:
        r = call("POST", f"/works/{work[wid]}/reviews/", tok[user], body={"rating": rating, "text": text, "contains_spoiler": spoiler})
        review_ids.append((wid, r["id"], user))
    for wid, rid, author_name in review_ids:
        for liker in U[1:5]:
            if liker != author_name:
                call("POST", f"/works/{work[wid]}/reviews/{rid}/likes/", tok[liker], ok_statuses=(400, 409))
    wid, rid, _ = review_ids[0]
    call("POST", f"/works/{work[wid]}/reviews/{rid}/comments/", tok["javohir"], body={"text": "Rozi man! Ayniqsa Kumushning maktublari."})
    call("POST", f"/works/{work[wid]}/reviews/{rid}/comments/", tok["sardor"], body={"text": "Qaysi nashrini o'qiyapsiz? Izohlilari yaxshi."})

    step("follows")
    for a, b in [("malika", "sardor"), ("malika", "aziza"), ("malika", "javohir"), ("sardor", "malika"), ("aziza", "malika"), ("kamola", "malika"), ("javohir", "aziza")]:
        call("POST", "/follow/", tok[a], body={"followed_id": ids[b]}, ok_statuses=(400, 409))

    print("\nDone. Log in as any of:", ", ".join(u[0] for u in USERS), f"— password {PASSWORD}")


if __name__ == "__main__":
    try:
        main()
    except ApiErr as e:
        sys.exit(f"\nFAILED: {e}")
