"""Build the public lessons site in docs/ from web/.

Only the tap-a-picture lessons are published. There is no microphone, no
recognizer and no conversation here: those stay on the local machine.

Run from the repo root: python scripts/build_site.py
"""
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / 'web'
OUT = ROOT / 'docs'

LESSONS = [
    ('colors', 'מַתָּנָה בְּצֶבַע', 'בּוֹחֲרִים צֶבַע שׁוֹמְעִים: אָדֹם אוֹ כָּחֹל.', 'red, blue, ball'),
    ('revisit', 'פִּיפְּקִין נִזְכָּר', 'שְׁלוֹשָׁה סִבּוּבִים קְצָרִים בְּסְבִיבָה אַחֶרֶת, בְּלִי הַדְגָּמָה.', 'water, apple, jump, run'),
    ('toyshop', 'חֲנוּת הַצַּעֲצוּעִים', 'צֶבַע וְצַעֲצוּעַ בְּיַחַד, אַרְבַּע אֶפְשָׁרוּיוֹת.', 'the blue ball, please'),
    ('putaway', 'מְסַדְּרִים אֶת הַכִּיתָּה', 'אֵיפֹה לָשִׂים כָּל דָּבָר: בַּתִּיק אוֹ עַל הַשֻּׁלְחָן.', 'put the book in the bag'),
    ('park', 'בַּפַּארְק', 'אֵיפֹה הַכַּדּוּר: מִתַּחַת לָעֵץ אוֹ בַּמַּיִם.', 'the blue ball is under the tree'),
    ('zoo', 'בַּגַּן הַחַיּוֹת', 'מָה כָּל חַיָּה יְכוֹלָה לַעֲשׂוֹת: לִקְפֹּץ, לָרוּץ אוֹ לִשְׂחוֹת.', 'the fish can swim'),
    ('birthday', 'יוֹם הֻלֶּדֶת', 'כַּמָּה בַּלּוֹנִים אוֹ עוּגוֹת: שְׁתַּיִם אוֹ שָׁלוֹשׁ.', 'two balloons, please'),
]

FILES = [
    'icon.svg', 'display.woff2', 'hebrew.woff2', 'shop.svg', 'talk-room.svg', 'style.css',
    'art.js', 'locale.js', 'narrator.js', 'practice.js',
    'practice.json', 'colors.json', 'revisit.json', 'toyshop.json', 'putaway.json', 'birthday.json', 'zoo.json', 'park.json',
]
AUDIO = ['colors', 'revisit', 'toyshop', 'putaway', 'birthday', 'zoo', 'park']


# The A1 conversations, in curriculum order. They are listed here, not linked:
# a scene needs the local server for the microphone, the recognizer and the
# scene turns, so the published site can only show what they are.
SCENES = [
    ('A01', 'בֵּית קָפֶה לַחַיּוֹת', 'מְבַקְּשִׁים שְׁתִיָּה וּמְבַהֲרִים אֵיזוֹ כּוֹס.', 'Can I have some water, please?'),
    ('A02', 'מַגִּיעִים לַפִּיקְנִיק', 'שׁוֹאֲלִים אֵיפֹה הַתַּחֲנָה וּמַצְבִּיעִים עַל הַמַּפָּה.', "Where's the bus stop?"),
    ('A03', 'מֶזֶג הָאֲוִיר', 'שׁוֹאֲלִים עַל מֶזֶג הָאֲוִיר וּבוֹחֲרִים בֶּגֶד.', "What's the weather like?"),
    ('A04', 'פִּיפְּקִין לֹא מַרְגִּישׁ טוֹב', 'שׁוֹאֲלִים מַה קָּרָה וְאוֹמְרִים מַה כּוֹאֵב.', "What's the matter?"),
    ('A05', 'שְׁנֵי צִיּוּרִים מֵהַטִּיּוּל', 'אוֹמְרִים מָה שׁוֹנֶה בֵּין שְׁתֵּי תְּמוּנוֹת.', 'Here it is sunny, but here it is cloudy.'),
    ('A06', 'הַהַזְמָנָה לַפִּיקְנִיק', 'שׁוֹאֲלִים מָתַי הַפְּעִילוּת וְעוֹנִים לְהַזְמָנָה.', 'When is the picnic?'),
    ('A07', 'שְׁלוֹשָׁה צִיּוּרִים מֵהַיּוֹם', 'מְסַדְּרִים אֶת הַיּוֹם: קֹדֶם, אַחַר כָּךְ, וּבַסּוֹף.', 'First a bottle, then the picnic.'),
]

INDEX = """<!doctype html>
<html lang="he" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>פּוֹקֶט אַנְגְּלִית · מִשְׂחֲקֵי שְׁמִיעָה</title>
<link rel="icon" href="icon.svg" type="image/svg+xml">
<style>
  :root { color-scheme: light; }
  body { margin: 0; background: #f7efdc; color: #2c4438; font-family: "Noto Hebrew", Arial, sans-serif; }
  @font-face { font-family: "Noto Hebrew"; src: url("hebrew.woff2") format("woff2"); font-weight: 700; font-display: swap; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 56px; }
  h1 { font-size: 30px; margin: 0 0 6px; }
  .lead { margin: 0 0 26px; color: #5c6b5f; line-height: 1.5; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  li a { display: block; padding: 16px 18px; border-radius: 16px; background: #fffdf6; border: 1px solid #e2d6ba; text-decoration: none; color: inherit; box-shadow: 0 2px 8px #46351b10; }
  li a:hover { border-color: #b7c6a9; }
  .name { font-size: 19px; font-weight: 700; }
  .what { display: block; margin-top: 4px; color: #5c6b5f; font-size: 14px; line-height: 1.45; }
  .words { display: block; margin-top: 6px; color: #8a7a5c; font-size: 12px; direction: ltr; text-align: right; }
  .note { margin-top: 26px; padding-top: 16px; border-top: 1px solid #e2d6ba; color: #6b7566; font-size: 13px; line-height: 1.6; }
  .scenes { margin-top: 34px; }
  .scenes h2 { font-size: 20px; margin: 0 0 4px; }
  .scenes .scene-lead { margin: 0 0 14px; color: #5c6b5f; font-size: 14px; line-height: 1.5; }
  .scene-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 12px; }
  .scene-card { padding: 14px 16px; border-radius: 16px; background: #fffdf6; border: 1px solid #e2d6ba; box-shadow: 0 2px 8px #46351b10; }
  .scene-top { display: flex; align-items: center; gap: 8px; }
  .scene-order { font-size: 12px; color: #8a7a5c; border: 1px solid #e2d6ba; border-radius: 8px; padding: 1px 6px; direction: ltr; }
  .scene-name { font-size: 17px; font-weight: 700; }
  .scene-what { display: block; margin-top: 6px; color: #5c6b5f; font-size: 13px; line-height: 1.45; }
  .scene-words { display: block; margin-top: 6px; color: #8a7a5c; font-size: 12px; direction: ltr; text-align: right; }
</style></head>
<body><main>
<h1>פּוֹקֶט אַנְגְּלִית</h1>
<p class="lead">מִשְׂחֲקֵי שְׁמִיעָה לִילָדִים בַּהַתְחָלָה. מַקְשִׁיבִים לְפִיפְּקִין וְלוֹחֲצִים עַל הַתְּמוּנָה הַמַּתְאִימָה.</p>
<ul>
__ITEMS__
</ul>
<section class="scenes">
<h2>שִׂיחוֹת בְּאַנְגְּלִית · A1</h2>
<p class="scene-lead">שֶׁבַע שִׂיחוֹת קְצָרוֹת בְּסֵדֶר הַלִּמּוּד. כָּל אַחַת כְּשָׁלוֹשׁ שְׁאֵלוֹת וְסִיּוּם. הֵן רָצוֹת עַל הַמַּחְשֵׁב שֶׁלְּךָ בַּבַּיִת, כִּי הֵן צְרִיכוֹת מִיקְרוֹפוֹן וְזִהוּי דִּבּוּר.</p>
<div class="scene-grid">
__SCENES__
</div>
</section>
<p class="note">הַתַּרְגִּילִים כָּאן הֵם הַקְלָטָה בִּלְבַד: אֵין מִיקְרוֹפוֹן, אֵין זִהוּי דִּבּוּר וְלֹא נִשְׁמָר סִכּוּם. הַשִּׂיחָה עִם פִּיפְּקִין וְהַקּוֹל רָצִים רַק עַל הַמַּחְשֵׁב שֶׁלְּךָ, בַּבַּיִת.</p>
</main></body></html>
"""


def rewrite(text):
    text = text.replace("url('/", "url('")
    text = text.replace('href="/', 'href="').replace('src="/', 'src="')
    return text


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    for name in FILES:
        source = WEB / name
        target = OUT / name
        if source.suffix in ('.css', '.js', '.html'):
            target.write_text(rewrite(source.read_text(encoding='utf-8')), encoding='utf-8')
        else:
            shutil.copy2(source, target)
    for lesson in AUDIO:
        shutil.copytree(WEB / 'audio' / lesson, OUT / 'audio' / lesson)

    page = rewrite((WEB / 'practice.html').read_text(encoding='utf-8'))
    # The conversation page is not published, so drop the link that leads to it.
    page = re.sub(r'<a class="local" href="[^"]*" data-i18n="talkLink">[^<]*</a>', '', page)
    page = re.sub(r'<title>.*?</title>', '<title>פּוֹקֶט אַנְגְּלִית · מִשְׂחַק שְׁמִיעָה</title>', page, count=1)
    (OUT / 'practice.html').write_text(page, encoding='utf-8')

    items = '\n'.join(
        f'<li><a href="practice.html?lesson={key}"><span class="name">{name}</span>'
        f'<span class="what">{what}</span><span class="words">{words}</span></a></li>'
        for key, name, what, words in LESSONS
    )
    scene_cards = '\n'.join(
        f'<div class="scene-card"><div class="scene-top"><span class="scene-order">{badge}</span>'
        f'<span class="scene-name">{name}</span></div>'
        f'<span class="scene-what">{what}</span><span class="scene-words">{words}</span></div>'
        for badge, name, what, words in SCENES
    )
    (OUT / 'index.html').write_text(INDEX.replace('__ITEMS__', items).replace('__SCENES__', scene_cards), encoding='utf-8')
    (OUT / '.nojekyll').write_text('', encoding='utf-8')

    clips = sum(1 for _ in OUT.rglob('*.wav'))
    print(f'built {OUT.relative_to(ROOT)}: {len(list(OUT.rglob("*")))} files, {clips} clips')


if __name__ == '__main__':
    main()
