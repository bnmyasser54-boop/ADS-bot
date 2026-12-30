# OasisBot Hub

<div dir="rtl">

لوحة تحكم واحدة لكذا أكونت على [OasisBot](https://github.com/Silkroad-Developer-Community/OasisBot) (بوت Silkroad Online). كل أكونت له تاب، ونسخة بوت، وبورت، وtoken لوحده.

</div>

![Hub](docs/screenshots/running.png)

<div dir="rtl">

## المشروع بيشتغل إزاي

المشروع جزئين بيكلموا بعض:

</div>

```
OasisBot-Hub.exe  ──HTTP, 127.0.0.1:7710-7799──►  RSBot.WebBridge.dll  ──►  OasisBot.exe
   (src + src-tauri)                               (bridge-plugin)
```

<div dir="rtl">

1. الـ Hub بيفتح `OasisBot.exe` ويبعتله البورت والـ token ورقم الأكونت كـ environment variables.
2. البوت بيحمّل البلجن من `Data/Plugins`، والبلجن بيفتح سيرفر HTTP على جهازك بس.
3. الـ Hub بيقرا الحالة من البلجن ويبعتله الأوامر بالـ token.

## التشغيل

1. نزّل نسخة nightly من OasisBot بتاريخ `2026-12-22`. النسخة المستقرة `2.10.1` قديمة على البلجن. البلجن بيتجرّب على `2026-12-09` كمان، والنسخ اللي قبلها ناقصها PyPlugins والبحث عن party.
2. حط `RSBot.WebBridge.dll` في `Data/Plugins` جوه فولدر البوت.
3. افتح `OasisBot-Hub.exe`. ويندوز هيسألك على صلاحية الـ administrator، وافق عليها، لأن OasisBot مش بيتفتح من غيرها.
4. دوس Add account وحدد مكان `OasisBot.exe`، وبعدها دوس Open bot.

زرار X بيخفي الـ Hub جنب الساعة ومش بيقفله. عشان تقفله خالص: كليك يمين على أيقونته هناك، ثم Quit.

**افتح البوت من الـ Hub**، مش بإيدك. الـ Hub بيدي لكل بوت البورت والـ token بتوعه وهو بيفتحه. البوت اللي بتفتحه بنفسك بيشتغل على بورت `7700` بـ token تاني، والـ Hub مش هيلاقيه لوحده.

البوت بيتجاهل أي بلجن مش متوافق **من غير رسالة خطأ**. لو البلجن اشتغل هتلاقي تاب اسمه Web Bridge جوه البوت، ومكتوب فيه البورت. لو التاب مش موجود، راجع نسخة البوت الأول.

لازم الـ exe والـ DLL يكونوا من نفس الإصدار. لو البلجن قديم، الـ Hub بيقفل الصفحة اللي إعداداتها ناقصة بدل ما يخمّن.

صفحة **Actions** بتعرض نافذة اللعبة جوه الـ Hub على الويندوز، لكنها مش بتدخل لوحدها: دوس **Embed game** فوق عند Native status، واللعبة تفضل فوق منطقة اللعبة في الصفحة وهي بتتنقل بين الصفحات (بتختفي لما تروّح صفحة تانية وترجع لما ترجع). ودوس **Detach game** لو عايزها ترجع نافذة عادية على الديسكتوب. اللعبة مش child window جوه الـ Hub: هي نافذة من غير إطار ومملوكة للـ Hub ومتركّبة على مكانها بالظبط، لأن Windows بيسكت صوت أي نافذة مش هي النافذة النشطة (foreground) — فالصوت بيشتغل أول ما تدوس على اللعبة، وبيقف لو دوست على حاجة في الـ Hub. عشان الميزة دي تشتغل محتاج الـ exe الجديد والـ `RSBot.WebBridge.dll` الجديد مع بعض.

## الـ workflows

| الملف | بيعمل build لإيه | الناتج في Artifacts | الـ tag اللي بيعمل release |
| --- | --- | --- | --- |
| `hub-exe.yml` | برنامج الويندوز والـ installer | `OasisBot-Hub-windows` | `hub-v*` |
| `webbridge-plugin.yml` | بلجن البوت | `RSBot.WebBridge` | `plugin-v*` |
| `web.yml` | نسخة المتصفح (ملف HTML واحد) | `OasisBot-Hub-web` | مفيش |

كل workflow بيشتغل لوحده لما ملفاته تتغير، وكلهم بكاش.

`webbridge-plugin.yml` كمان بيشغّل نفس الـ DLL جوه نوافذ OasisBot الحقيقية بشخصية وهمية، وبيتأكد إن كل إعداد بيتحفظ صح. بيعمل ده مرتين: في أحدث نسخة وفي نسخة أقدم، لأن الإعداد اللي نوعه اتغير بين النسختين بيبوظ في واحدة منهم بس. لو غيرت `OASISBOT_REF` وحاجة في البوت اتغير اسمها، هيقولك هي إيه.

## عايز تعدل إيه؟

| التعديل | المكان |
| --- | --- |
| الشكل والصفحات | `src/components`، وصفحات الإعدادات في `src/components/menus` |
| الأكونتات والبورتات | `src/hooks/use-accounts.ts` |
| الكلام مع البلجن | `src/lib/bridge/http-bridge.ts` |
| تشغيل البوت من الـ exe | `src-tauri/src/lib.rs` |
| تثبيت نافذة اللعبة جوه Actions | `src-tauri/src/game_window.rs`، وواجهة `src/components/GamePanel.tsx` |
| اسم البرنامج والنافذة والـ installer | `src-tauri/tauri.conf.json` |
| أوامر البوت وكل الزراير | `bridge-plugin/RSBot.WebBridge/Services/BotActions.cs` |
| قراءة وحفظ إعدادات البوت | `bridge-plugin/RSBot.WebBridge/Services/BotSettings.cs` |
| البيانات اللي الصفحات بتعرضها | `bridge-plugin/RSBot.WebBridge/Services/BotData.cs` |
| نافذة اللعبة والـ process بتوعها | `bridge-plugin/RSBot.WebBridge/Services/GameClient.cs` |
| الوحوش والـ party على الخريطة، والـ HP بتاعهم | `bridge-plugin/RSBot.WebBridge/Services/Surroundings.cs` |
| صور اللعبة (الأيقونات والخريطة) | `Pictures.cs` في نفس الفولدر، و`src/lib/bridge/pictures.ts` في الـ Hub |
| شكل خريطة الـ Dashboard | `src/lib/map-scene.ts`، وصفحة Map في `src/components/menus/WorldMap.tsx` |
| المساعد (Ctrl + K) | `src/components/Assistant.tsx`، والملاحظات في `src/hooks/use-assistant.tsx`، وإعداداته في `src/lib/assistant.ts` |
| سرعة الخريطتين (Map frames per second) | الحدود والرقم الافتراضي في `src/hooks/use-settings.ts`، ونعومة الحركة في `src/lib/glide.ts` |
| الحاجات اللي البلجن بيستخدمها من جوه البوت | `bridge-plugin/RSBot.WebBridge/Interop/Upstream.cs` |
| اختبارات البلجن | `bridge-plugin/Tests` |
| نسخة OasisBot اللي البلجن بيتبني عليها | `OASISBOT_REF` في `webbridge-plugin.yml` |

## التشغيل على جهازك

الـ Hub محتاج Node 22، والـ exe محتاج Rust كمان:

</div>

```bash
npm ci
npm run dev           # المتصفح، ومحتاج بوت شغال عشان يتصل بيه
npm run tauri dev     # برنامج الويندوز
npm run typecheck
```

<div dir="rtl">

البلجن محتاج .NET 8 SDK على ويندوز، وسورس OasisBot في فولدر `OasisBot` جوه الريبو (الفولدر ده في `.gitignore`):

</div>

```bash
git clone https://github.com/Silkroad-Developer-Community/OasisBot OasisBot
git -C OasisBot checkout e0c3aa693b924627f4fa38ba58857904c8a1bb6a
dotnet build bridge-plugin/RSBot.WebBridge/RSBot.WebBridge.csproj -c Release
# الناتج: OasisBot/Build/Data/Plugins/RSBot.WebBridge.dll
```

<div dir="rtl">

## عمل release

رقم نسخة الـ Hub بييجي من `package.json`، ولازم يطابق الـ tag:

</div>

```bash
npm version 0.2.0 --no-git-tag-version
git commit -am "Hub 0.2.0" && git push
git tag hub-v0.2.0 && git push origin hub-v0.2.0
```
