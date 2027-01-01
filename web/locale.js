const key = 'pocket-english:language';
let selected = 'he';
try { if (localStorage.getItem(key) === 'en') selected = 'en'; } catch {}

const dictionary = {
  freePrivacy: ['הַמִּיקְרוֹפוֹן נִשְׁאָר בַּמַּכְשִׁיר. לֹא נִשְׁמֶרֶת הַקְלָטָה וְלֹא תַּמְלִיל.', 'The microphone stays on this device. No recording and no transcript is saved.'], micListening: ['מַקְשִׁיב…', 'Listening…'],
  headphonesLabel: ['אָזְנִיּוֹת', 'Headphones'],
  micModeLabel: ['מַצַּב מִיקְרוֹפוֹן', 'Microphone mode'], micModePtt: ['לְחִיצָה לְדִבּוּר', 'Tap to talk'], micModeHands: ['שִׂיחָה בְּלִי לִלְחֹץ', 'Hands-free'],
  micModeNote: ['בְּמַצָּב בְּלִי לִלְחֹץ, הַמִּיקְרוֹפוֹן פָּתוּחַ רַק בִּזְמַן הַשִּׂיחָה.', 'Hands-free keeps the mic open only during this chat.'],
  micPause: ['לִסְגֹּר מִיקְרוֹפוֹן', 'Close mic'], micResume: ['לִפְתֹּחַ מִיקְרוֹפוֹן', 'Open mic'],
  micModeLabel: ['אֵיךְ מְדַבְּרִים', 'How we talk'], micModePtt: ['לוֹחְצִים וּמְדַבְּרִים', 'Press and talk'], micModeHands: ['מִיקְרוֹפוֹן פָּתוּחַ', 'Open microphone'], micPaused: ['הַמִּיקְרוֹפוֹן נִסְגַּר. אֶפְשָׁר לִפְתֹּחַ אוֹתוֹ שׁוּב.', 'The mic closed. You can open it again.'],
  micLive: ['מִיקְרוֹפוֹן פָּתוּחַ', 'Mic open'], micOpening: ['פּוֹתֵחַ מִיקְרוֹפוֹן…', 'Opening mic…'],
  micPaused: ['הַמִּיקְרוֹפוֹן סָגוּר.', 'Mic is closed.'],
  autoReady: ['דַּבְּרוּ בְּאַנְגְּלִית. פִּיפְּקִין יַקְשִׁיב.', 'Speak in English. Pipkin is listening.'],
  autoStopSpeech: ['תּוֹרִי לְדַבֵּר', 'My turn to talk'],
  picnicLink: ['פִּיקְנִיק עִם פִּיפְּקִין', 'Picnic with Pipkin'], picnicSub: ['בּוֹחֲרִים מָה לָקַחַת לַפִּיקְנִיק.', 'Choose what to bring to the picnic.'],
  picnicFinish: ['הַסַּל מוּכָן לַפִּיקְנִיק', 'The picnic basket is ready'], picnicEndEarly: ['נִסִּינוּ לְתַכְנֵן פִּיקְנִיק', 'We started planning a picnic'], picnicFinishSub: ['אֶפְשָׁר לִבְחֹר שׁוּב אוֹ לַחֲזֹר לַשִּׂיחָה.', 'Choose again, or go back to the chat.'],
  picnicPrivacy: ['הַקּוֹל וְהַסִּכּוּם לֹא נִשְׁמָרִים בַּתִּרְגּוּל הַזֶּה.', 'Audio and the report are not saved for this practice.'],
  colorLesson: ['מַתָּנָה בְּצֶבַע', 'A gift in colour'], colorHeading: ['אֵיזֶה צֶבַע?', 'Which colour?'],
  revisitLesson: ['פִּיפְּקִין נִזְכָּר', 'Pipkin remembers'], revisitHeading: ['זוֹכְרִים יַחַד', 'Let’s remember'],
  revisitIntro: ['מַקְשִׁיבִים וּבוֹחֲרִים. אֶפְשָׁר לִשְׁמֹעַ שׁוּב.', 'Listen and choose. You can hear it again.'],
  toyshopLesson: ['חֲנוּת הַצַּעֲצוּעִים', 'The toy shop'], toyshopHeading: ['אֵיזֶה צַעֲצוּעַ?', 'Which toy?'],
  toyshopIntro: ['פִּיפְּקִין מְבַקֵּשׁ צֶבַע וְצַעֲצוּעַ. מַקְשִׁיבִים וְלוֹחֲצִים.', 'Pipkin asks for a colour and a toy. Listen, then tap.'],
  micAskTitle: ['לְדַבֵּר עִם פִּיפְּקִין צָרִיךְ מִיקְרוֹפוֹן', 'Talking with Pipkin needs a microphone'], micAskBody: ['הַדַּפְדְּפָן יִשְׁאַל אִם אֶפְשָׁר לְהִשְׁתַּמֵּשׁ בַּמִּיקְרוֹפוֹן. לוֹחֲצִים "אֶפְשָׁר", וְאָז הַכַּפְתּוֹר הַגָּדוֹל פּוֹתֵחַ אֶת הַמִּיקְרוֹפוֹן.', 'The browser will ask whether the microphone may be used. Press allow, then the big button opens the mic.'], micAskGo: ['הֶמְשֵׁךְ', 'Continue'], micAskSkip: ['בְּלִי מִיקְרוֹפוֹן', 'Without a microphone'],
  freeNoMic: ['הַמִּיקְרוֹפוֹן לֹא זָמִין. אֶפְשָׁר לִכְתֹּב אֶת הַתְּשׁוּבָה, אוֹ לְבַקֵּשׁ מִמְּבֻגָּר.', 'The mic is not available. You can type the answer, or ask a grown-up.'],
  sceneNoMic: ['הַמִּיקְרוֹפוֹן לֹא זָמִין. אֶפְשָׁר לִכְתֹּב אֶת הַתְּשׁוּבָה, אוֹ לְבַקֵּשׁ מִמְּבֻגָּר.', 'The mic is not available. You can type the answer, or ask a grown-up.'], sceneNoSound: ['אֵין קוֹל בַּמַּכְשִׁיר. אֶפְשָׁר לְהַמְשִׁיךְ בִּכְתִיבָה.', 'There is no sound on this device. You can keep going by typing.'],
  nextScene: ['הַבָּא', 'Next'], backToScenes: ['כָּל הַשִּׂיחוֹת', 'All conversations'],
  sceneSetTitle: ['שִׂיחוֹת בְּאַנְגְּלִית · A1', 'English conversations · A1'], sceneSetNote: ['שֶׁבַע שִׂיחוֹת קְצָרוֹת בְּסֵדֶר הַלִּמּוּד. כָּל אַחַת כְּשָׁלוֹשׁ שְׁאֵלוֹת וְסִיּוּם.', 'Seven short conversations in learning order. Each one is about three turns and a closing.'],
  dayTitle: ['שְׁלוֹשָׁה צִיּוּרִים מֵהַיּוֹם', 'Three pictures from the day'], dayGoal: ['מְסַדְּרִים אֶת הַיּוֹם בִּשְׁלוֹשָׁה צְעָדִים: קֹדֶם, אַחַר כָּךְ, וּבַסּוֹף.', 'Put the day in order: first, then, last.'],
  inviteTitle: ['הַהַזְמָנָה לַפִּיקְנִיק', 'The picnic invitation'], inviteGoal: ['שׁוֹאֲלִים מָתַי הַפְּעִילוּת, עוֹנִים, וּמַגִּיבִים לְהַזְמָנָה קְצָרָה. לֹא נִשְׁלַחַת הַזְמָנָה אֲמִתִּית.', 'Ask when the activity is, say it back, and answer a short invitation. No real invitation is sent.'], inviteNoteHeading: ['הוֹדָעָה חֲדָשָׁה', 'A new message'], inviteNoteFooting: ['הַהַזְמָנָה הַזּוֹ נִשְׁאֶרֶת בַּמַּסָּךְ. שׁוּם דָּבָר לֹא נִשְׁלַח.', 'This invitation stays on the screen. Nothing is sent.'],
  tripTitle: ['שְׁנֵי צִיּוּרִים מֵהַטִּיּוּל', 'Two pictures from the trip'], tripGoal: ['אוֹמְרִים מָה שׁוֹנֶה בֵּין שְׁתֵּי תְּמוּנוֹת, מְסַפְּרִים אֵיפֹה דָּבָר נִמְצָא, וְשׁוֹאֲלִים עַל פְּרָט שֶׁלֹּא רָאוּ.', 'Say what is different between two pictures, say where something is, and ask about a detail.'],
  acheTitle: ['פִּיפְּקִין לֹא מַרְגִּישׁ טוֹב', 'Pipkin is not feeling well'], acheGoal: ['שׁוֹאֲלִים מַה קָּרָה, אוֹמְרִים מַה כּוֹאֵב, וְעוֹנִים לְשְׁאֵלָה אַחַת. בְּלִי עֵצוֹת רְפוּאִיּוֹת.', 'Ask what is wrong, say what hurts, and answer one question. No medical advice.'],
  mapTitle: ['מַגִּיעִים לַפִּיקְנִיק', 'Getting to the picnic'], mapGoal: ['שׁוֹאֲלִים אֵיפֹה מָקוֹם מֻכָּר, מְבִינִים תְּשׁוּבַת מִקּוּם וּמַצְבִּיעִים עַל הַיַּעַד בַּמַּפָּה.', 'Ask where a place is, understand the answer, and point at it on the map.'],
  weatherTitle: ['מֶזֶג הָאֲוִיר', 'The weather'], weatherGoal: ['שׁוֹאֲלִים עַל מֶזֶג הָאֲוִיר וּבוֹחֲרִים בֶּגֶד מַתְאִים.', 'Ask about the weather and pick something to wear.'],
  cafeTitle: ['בֵּית קָפֶה לַחַיּוֹת', 'The animal cafe'], cafeGoal: ['מְבַקְּשִׁים שְׁתִיָּה, מְבַהֲרִים אֵיזוֹ כּוֹס, וְעוֹנִים לְהַצָּעָה.', 'Ask for a drink, say which cup, and answer one offer.'],
  parkLesson: ['בַּפַּארְק', 'At the park'], parkHeading: ['אֵיפֹה הַכַּדּוּר?', 'Where is the ball?'], parkIntro: ['פִּיפְּקִין אוֹמֵר אֵיפֹה הַכַּדּוּר. אוֹתָם דְּבָרִים בְּמָקוֹם חָדָשׁ. מַקְשִׁיבִים וְלוֹחֲצִים.', 'Pipkin says where the ball is, in a new place. Listen, then tap.'],
  zooLesson: ['בַּגַּן הַחַיּוֹת', 'At the zoo'], zooHeading: ['מָה הוּא יָכוֹל לַעֲשׂוֹת?', 'What can it do?'], zooIntro: ['פִּיפְּקִין אוֹמֵר מָה כָּל חַיָּה יְכוֹלָה לַעֲשׂוֹת. מַקְשִׁיבִים וְלוֹחֲצִים.', 'Pipkin says what each animal can do. Listen, then tap.'],
  birthdayLesson: ['יוֹם הֻלֶּדֶת', 'A birthday'], birthdayHeading: ['כַּמָּה?', 'How many?'],
  birthdayIntro: ['פִּיפְּקִין מְבַקֵּשׁ כַּמָּה בַּלּוֹנִים אוֹ עוּגוֹת. מַקְשִׁיבִים וְלוֹחֲצִים.', 'Pipkin asks for a number of balloons or cakes. Listen, then tap.'],
  putawayLesson: ['מְסַדְּרִים אֶת הַכִּיתָּה', 'Putting things away'], putawayHeading: ['אֵיפֹה לָשִׂים?', 'Where does it go?'],
  putawayIntro: ['פִּיפְּקִין אוֹמֵר לְאָן לָשִׂים כָּל דָּבָר. מַקְשִׁיבִים וְלוֹחֲצִים.', 'Pipkin says where each thing goes. Listen, then tap.'],
  practiceLink: ['מִשְׂחַק שְׁמִיעָה', 'Listening game'], practiceHeading: ['מָה הַחַיָּה עוֹשָׂה?', 'What is the animal doing?'],
  practiceIntro: ['מַקְשִׁיבִים לְפִיפְּקִין וּבוֹחֲרִים תְּמוּנָה.', 'Listen to Pipkin, then tap a picture.'],
  practiceWatch: ['מִסְתַּכְּלִים וּמַקְשִׁיבִים', 'Watch and listen'], practicePick: ['בּוֹחֲרִים תְּמוּנָה', 'Tap a picture'],
  practiceRetry: ['נִשְׁמַע שׁוּב?', 'Hear it again?'], practiceWorked: ['מָצָאנוּ!', 'You found it!'],
  practiceEnd: ['שִׂחַקְנוּ עִם פִּיפְּקִין', 'You played with Pipkin'], practiceNoSound: ['לֹא שָׁמַעְנוּ קוֹל. בִּדְקוּ אֶת הָעָצְמָה וְנַסּוּ שׁוּב.', 'No sound played. Check the volume and try again.'],
  practicePrivacy: ['אֵין מִיקְרוֹפוֹן וְלֹא נִשְׁמָר סִכּוּם.', 'No microphone. This activity does not save a report.'],
  practiceIndependent: ['בחירות מתאימות אחרי שמיעה, לפני ניסיון אחר או רמז:', 'Matching first picture choices after listening, without a hint:'],
  practiceSupported: ['בחירות מתאימות אחרי רמז או ניסיון נוסף:', 'Matching picture choices after a hint or another try:'],
  practiceSkipped: ['בחירות שדילגנו עליהן:', 'Skipped turns:'],
  practiceCaveat: ['בחירה בתמונה אינה דיבור או הוכחת שליטה. שתי תמונות משאירות מקום לניחוש.', 'A picture choice is not speaking or proof of mastery. With two pictures, a guess can be right.'],
  brand: ['פּוֹקֶט אַנְגְּלִית', 'Pocket English'],
  shopBrand: ['חֲנוּת הַחַיּוֹת', 'Pocket Pet Shop'], shopLink: ['חֲנוּת הַחַיּוֹת', 'Pet Shop'], talkLink: ['לַשִּׂיחָה', 'Back to talk'],
  stepOne: ['אֹכֶל', 'Feed Button'], stepTwo: ['מַיִם', 'Give water'], shopKicker: ['פְּעִילוּת', 'ACTIVITY'],
  shopLabel: ['הַחֲנוּת שֶׁל פִּיפְּקִין', 'PIPKIN’S PET SHOP'],
  tap: ['לִלְחֹץ', 'Tap'], talk: ['לְדַבֵּר', 'Talk'], done: ['סִיּוּם', 'Done'], hear: ['לִשְׁמֹעַ', 'Hear it'], hint: ['רֶמֶז', 'Hint'],
  start: ['מַתְחִילִים', 'Start'], listen: ['מַקְשִׁיבִים', 'Listen'], openMic: ['פּוֹתֵחַ מִיקְרוֹפוֹן…', 'Opening mic…'],
  doneSpeaking: ['סִיַּמְתִּי לְדַבֵּר', 'Done speaking'], wait: ['רֶגַע קָטָן…', 'One moment…'], talkButton: ['לִלְחֹץ וּלְדַבֵּר', 'Tap to talk'],
  next: ['הָלְאָה', 'Next'], finish: ['סִיּוּם', 'Finish'], playAgain: ['שׁוּב', 'Play again'],
  speakNow: ['עוֹנִים עַכְשָׁו', 'Speak now'], doneTip: ['סִיַּמְתֶּם? לִחְצוּ עַל הַכַּפְתּוֹר.', 'Tap Done speaking when you finish.'],
  recording: ['●  מַקְשִׁיב', '●  Listening'], mockRecording: ['●  בְּדִיקָה בְּלִי מִיקְרוֹפוֹן', '●  Listening · mock, no microphone'],
  opening: ['עוֹד רֶגַע', 'Get ready'], allowMic: ['אִם קוֹפֶצֶת בַּקָּשָׁה, אַשְּׁרוּ אֶת הַמִּיקְרוֹפוֹן.', 'Allow the microphone if your browser asks.'],
  thinking: ['פִּיפְּקִין חוֹשֵׁב', 'Pipkin is thinking'], thinkingSub: ['אֶפְשָׁר לְהַמְתִּין רֶגַע.', 'You can put the mic down now.'],
  noMic: ['הַמִּיקְרוֹפוֹן לֹא זָמִין. אֶפְשָׁר לִבְחֹר תְּמוּנָה.', 'The mic is unavailable. You can tap a picture.'],
  stoppedMic: ['הַמִּיקְרוֹפוֹן נִסְגַּר כְּשֶׁעֲזַבְתֶּם אֶת הָעַמּוּד.', 'Mic stopped when you left this tab.'],
  noSound: ['אֵין קוֹל. אֶפְשָׁר לְהַמְשִׁיךְ עִם תְּמוּנוֹת.', 'Sound is unavailable. You can keep playing with pictures.'],
  cannotStart: ['כדי לפתוח את השיחה, הפעילו את השרת המקומי וטענו שוב.', 'Start the local server, then reload this page.'],
  parentTitle: ['למבוגרים', 'For the grown-up'], clearSummary: ['למחוק סיכום', 'Clear saved summary'], cleared: ['הסיכום נמחק.', 'Saved summary cleared.'],
  shopSummaryCaveat: ['זיהוי דיבור בודק מה המיקרופון קלט. בחירת תמונה יכולה להראות הבנה, אבל ייתכן שהרמז כבר גילה את התשובה. זה לא ציון הגייה.', 'Speech recognition checks what the mic picked up. Picking a picture can show understanding, but a hint may have given the answer. This is not a pronunciation score.'],
  sceneReplay: ['לְשַׂחֵק שׁוּב', 'Replay scene'], privacy: ['לא נשמרות הקלטות. הסיכום נשאר בדפדפן הזה.', 'Audio isn’t saved. The summary stays in this browser.'],
  mockLabel: ['בדיקה בלי מיקרופון', 'Mock voice reply'], mockMatch: ['תשובה זוהתה', 'Matched phrase'], mockItem: ['הפריט זוהה', 'Matched item, no please'],
  mockMiss: ['מילה אחרת', 'Other word'], mockSilent: ['לא נקלט דיבור', 'Nothing heard'], mockUnavailable: ['המיקרופון לא זמין', 'Voice service unavailable'],
  meet: ['פּוֹגְשִׁים אֶת בַּאטוֹן', 'MEET BUTTON'], helloShop: ['שָׁלוֹם!', 'Hello, helper!'], buttonNeeds: ['בַּאטוֹן צָרִיךְ עֶזְרָה.', 'Button the rabbit needs you.'],
  introWatch: ['מִסְתַּכְּלִים עַל הַמִּיקְרוֹפוֹן.', 'Watch for the microphone.'], practise: ['מְנַסִּים יַחַד', 'Try it with me'],
  feedQ: ['מָה בַּאטוֹן יֹאכַל?', 'What can Button eat?'], waterQ: ['מָה בַּאטוֹן יִשְׁתֶּה?', 'What can Button drink?'],
  sayOrTap: ['אֶפְשָׁר לְדַבֵּר אוֹ לִבְחֹר תְּמוּנָה.', 'Say it or tap a picture.'], tellPipkin: ['מְסַפְּרִים לְפִיפְּקִין מָה לָתֵת.', 'Tell Pipkin what to get.'],
  feedKicker: ['אֹכֶל לְבַּאטוֹן', 'FEED BUTTON'], waterKicker: ['מַיִם לְבַּאטוֹן', 'GIVE WATER'],
  carrotDone: ['הַגֶּזֶר הִגִּיעַ', 'CARROT DELIVERED'], waterDone: ['הַמַּיִם הִגִּיעוּ', 'WATER DELIVERED'],
  crunch: ['קְרַאנְץ׳ קְרַאנְץ׳!', 'Crunch, crunch!'], sip: ['שְׁלוּק שְׁלוּק!', 'Sip, sip!'], helped: ['עֲזַרְתֶּם לְבַּאטוֹן.', 'You helped Button.'],
  lookNeed: ['מִסְתַּכְּלִים מָה בַּאטוֹן צָרִיךְ.', 'Look at what Button needs.'], thankHelper: ['תּוֹדָה עַל הָעֶזְרָה!', 'Thank you, helper!'],
  fullTummy: ['בַּאטוֹן שָׂבֵעַ.', 'Button has a full tummy.'], shopFinish: ['סִיַּמְנוּ', 'ACTIVITY COMPLETE'],
  finishedPicture: ['בחר בתמונה', 'Finished by choosing the picture'], heardItem: ['המיקרופון קלט רק את שם הפריט', 'Speech recognizer heard the item only'],
  heardFull: ['המיקרופון קלט את שם הפריט ואת מילת הנימוס', 'Speech recognizer heard the item and “please”'],
  usedHints: ['נעזרו ב:', 'Used or needed:'], noneNeeded: ['לא נדרש רמז.', 'No hint needed.'], hebrewHint: ['רמז בעברית', 'Hebrew hint'],
  visualHint: ['רמז חזותי', 'visual hint'], wordMisses: ['מילים אחרות זוהו', 'other word(s) heard'], silentTurns: ['תורות ללא קול מזוהה', 'no speech turn(s)'],
  differentPictures: ['תמונות אחרות נבחרו', 'different picture(s) tapped'], rehearsedPicture: ['התרגול התחיל בבחירת תמונה.', 'Rehearsed the phrase by choosing the picture.'],
  replayCarrot: ['נסו לבקש גזר בלי רמז.', 'Try naming the carrot without a hint.'], replayWater: ['נסו לבקש מים בלי רמז.', 'Try asking for water without a hint.'],
  mockMetrics: ['מצב בדיקה: לא הופעל מיקרופון ולא נמדד זמן תגובה.', 'Mock run. No microphone or voice latency was measured.'],
  noMeasurements: ['אין מדידות קול בסבב הזה.', 'No valid voice timing samples in this run.'],
  englishCaption: ['פִּיפְּקִין שׁוֹאֵל בְּאַנְגְּלִית', 'PIPKIN ASKS IN ENGLISH'],
  talkKicker: ['שִׂיחָה קְצָרָה בְּאַנְגְּלִית', 'A LITTLE CHAT IN ENGLISH'],
  talkOpening: ['מְדַבְּרִים עִם פִּיפְּקִין', 'Talk with Pipkin'], talkSub: ['פִּיפְּקִין שׁוֹאֵל. אַתֶּם עוֹנִים בְּקוֹל.', 'Pipkin asks. You answer out loud.'],
  talkStart: ['מַתְחִילִים שִׂיחָה', 'Start a chat'], talkEnd: ['סִיַּמְנוּ לְדַבֵּר', 'That was a good chat'],
  talkEndSub: ['אֶפְשָׁר לְדַבֵּר שׁוּב אוֹ לְבַקֵּר בַּחֲנוּת.', 'Chat again, or visit the pet shop.'],
  talkReady: ['עַכְשָׁו תּוֹרְכֶם', 'Your turn'], talkReadyVoice: ['לִחְצוּ וַעֲנוּ בְּאַנְגְּלִית.', 'Tap to answer in English.'], talkReadySub: ['עוֹנִים בְּאַנְגְּלִית. אֶפְשָׁר גַּם לִבְחֹר.', 'Answer in English, or choose a picture.'],
  talkAsks: ['פִּיפְּקִין שׁוֹאֵל', 'Pipkin asks'], talkReply: ['פִּיפְּקִין עוֹנֶה', 'Pipkin replies'],
  shortEnglish: ['אַנְגְּלִית בַּהַתְחָלָה', 'First English words'],
  notQuite: ['אֶפְשָׁר לִשְׁמֹעַ שׁוּב.', 'You can hear it again.'],
  mockOther: ['תשובה אחרת מהרשימה', 'Different known answer'],
  skipQuestion: ['שְׁאֵלָה אַחֶרֶת', 'Another question'], mockShort: ['תשובה קצרה', 'Short answer'],
  micSteps: ['לוחצים על המיקרופון, עונים, ואז לוחצים סיום', 'Tap, talk, then tap Done'],
  talkTopics: ['נושאים בשיחה:', 'Topics in this chat:'],
  freeLink: ['מְדַבְּרִים עִם פִּיפְּקִין', 'Talk with Pipkin'],
  animalGameLink: ['מִשְׂחַק הַחַיּוֹת עִם נִילִי', 'Animal game with Nili'],
  freeOpening: ['מְדַבְּרִים עַל הַיּוֹם', 'Talking about your day'], freeSub: ['פִּיפְּקִין שׁוֹאֵל, אַתָּה מְסַפֵּר. אֶפְשָׁר לְדַבֵּר אוֹ לִכְתֹּב.', 'Pipkin asks, you tell. You can speak or type.'], didNotHear: ['לֹא שָׁמַעְתִּי. נְסַפֵּר עוֹד פַּעַם?', 'I did not hear you. Tell me again?'],
  topicFriends: ['מִי אַתָּה?', 'Saying hello'], topicAnimals: ['חַיּוֹת', 'Animals'], topicToys: ['צַעֲצוּעִים וּצְבָעִים', 'Toys and colours'], topicFood: ['אֹכֶל וּשְׁתִיָּה', 'Food and drink'],
  correctSpoken: ['תשובות מתאימות שהמיקרופון קלט', 'Matching spoken answers picked up'], assistedTurns: ['תשובות עם רמז או באמצעות בחירה', 'Answers with a hint or using a choice'],
  skippedTurns: ['שאלות שנסגרו בלי תשובה', 'Questions moved on from without an answer'], unclearTurns: ['ניסיונות ללא תשובה קולית ברורה', 'Voice attempts without a clear answer'],
  talkSummaryNotice: ['הסיכום מתאר את השיחה הזאת בלבד. תשובה שהמיקרופון קלט, בחירה והבנה הן לא אותו דבר. זו לא קביעת רמה או ציון הגייה.', 'This report describes this chat only. Speech picked up, picture choice, and comprehension are different. It isn’t a level or pronunciation score.'],
  emptySummary: ['אין עדיין סיכום שיחה.', 'No chat summary yet.'],
  nav: ['ניווט', 'Navigation'], sceneArea: ['איור', 'Illustration'], controlsArea: ['פקדי שיחה', 'Talk controls'], choicesArea: ['תשובות אפשריות', 'Answer choices'], progressArea: ['התקדמות בשיחה', 'Chat progress'],
};

export const currentLanguage = () => selected;
export const tr = (key) => dictionary[key]?.[selected === 'he' ? 0 : 1] ?? key;
export const chooseCopy = (he, en) => selected === 'he' ? he : en;
export function metricsLine(measures) {
  if (!measures.length) return tr('noMeasurements');
  const sorted = [...measures].filter(Number.isFinite).sort((a,b) => a-b);
  if (!sorted.length) return tr('noMeasurements');
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const secs = (median / 1000).toFixed(2);
  return chooseCopy(`מסיום ההקלטה ועד לתחילת התגובה: חציון של ${secs} שניות ב־${sorted.length} תורות. זו הערכה.`, `Done tap to audible reply: ${secs} s median across ${sorted.length} measured turns. This estimates tap-to-reply, not end of speech.`);
}

export function localize(onChange = () => {}) {
  const apply = () => {
    document.documentElement.lang = selected;
    document.documentElement.dir = selected === 'he' ? 'rtl' : 'ltr';
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = tr(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', tr(el.dataset.i18nLabel));
    const button = document.getElementById('langToggle');
    if (button) { button.textContent = selected === 'he' ? 'English' : 'עברית'; button.lang = selected === 'he' ? 'en' : 'he'; }
    onChange();
  };
  document.getElementById('langToggle')?.addEventListener('click', () => {
    selected = selected === 'he' ? 'en' : 'he';
    try { localStorage.setItem(key, selected); } catch {}
    apply();
  });
  apply();
}
