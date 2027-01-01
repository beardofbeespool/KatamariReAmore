The browser, Linux, and Android versions of Katamari Re-Amore, a fan port of Katamari Amore, the 2011 iOS game. This is a fork: the game is [Jon Anderson's work](https://github.com/heyjonanderson/KatamariReAmore), with artwork by NonnyJonny.

**Play it in the browser: https://beardofbeespool.github.io/KatamariReAmore/**

**No game files are included.** You need your own copy of the iOS app, version 1.3.2, as a decrypted IPA. The program asks for it the first time. Nothing is uploaded.

| File | For | How |
|---|---|---|
| `KatamariReAmore-x86_64.AppImage` | Linux | Allow it to run (right-click, Properties, or `chmod +x`), then double-click it |
| `KatamariReAmore-android.apk` | Android | Open it on the phone and allow installing from this source |
| `KatamariReAmore-web.zip` | Any browser, from your own computer | Unzip it, start `serve.bat` on Windows or `python3 serve.py`, and open the address it prints. It needs [Python](https://www.python.org/downloads/) |

**Updating the Android app:** the new one goes over the old one, and your save stays. If Android refuses, the old one was signed with a different key, for example because you built it yourself. Then export your save first, uninstall the old app, install this one, and import the save.

More in the [guide](https://github.com/beardofbeespool/KatamariReAmore/blob/main/docker/README.md).
