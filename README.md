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

1. نزّل نسخة nightly من OasisBot بتاريخ `2026-12-22`. النسخة المستقرة `2.10.1` قديمة على البلجن.
2. حط `RSBot.WebBridge.dll` في `Data/Plugins` جوه فولدر البوت.
3. افتح `OasisBot-Hub.exe`، ودوس Add account، واختار Bot bridge وحدد مكان `OasisBot.exe`.

البوت بيتجاهل أي بلجن مش متوافق **من غير رسالة خطأ**. لو الـ Hub مش قادر يتصل، راجع نسخة البوت الأول.

## الـ workflows

| الملف | بيعمل build لإيه | الناتج في Artifacts | الـ tag اللي بيعمل release |
| --- | --- | --- | --- |
| `hub-exe.yml` | برنامج الويندوز والـ installer | `OasisBot-Hub-windows` | `hub-v*` |
| `webbridge-plugin.yml` | بلجن البوت | `RSBot.WebBridge` | `plugin-v*` |
| `web.yml` | نسخة المتصفح (ملف HTML واحد) | `OasisBot-Hub-web` | مفيش |

كل workflow بيشتغل لوحده لما ملفاته تتغير، وكلهم بكاش.

## عايز تعدل إيه؟

| التعديل | المكان |
| --- | --- |
| الشكل والصفحات | `src/components`، وصفحات الإعدادات في `src/components/menus` |
| الأكونتات والبورتات | `src/hooks/use-accounts.ts` |
| الكلام مع البلجن | `src/lib/bridge/http-bridge.ts` |
| بيانات الـ Demo | `src/lib/bridge/mock-data.ts` و`mock-bridge.ts` |
| تشغيل البوت من الـ exe | `src-tauri/src/lib.rs` |
| اسم البرنامج والنافذة والـ installer | `src-tauri/tauri.conf.json` |
| أوامر البوت (start, stop, area...) | `bridge-plugin/RSBot.WebBridge/Services/BotCommandService.cs` |
| قراءة وحفظ إعدادات البوت | `bridge-plugin/RSBot.WebBridge/Services/BotConfigService.cs` |
| نسخة OasisBot اللي البلجن بيتبني عليها | `OASISBOT_REF` في `webbridge-plugin.yml` |

## التشغيل على جهازك

الـ Hub محتاج Node 22، والـ exe محتاج Rust كمان:

</div>

```bash
npm ci
npm run dev           # المتصفح، ببيانات Demo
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
