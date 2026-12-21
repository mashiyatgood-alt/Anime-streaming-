# soraka.tv APK v2.3.0 — Live-Synced Android App Project

এই ফোল্ডারের ভিতরে **soraka.tv** ওয়েবসাইটের সম্পূর্ণ **Live-Synced Android Studio / Gradle প্রজেক্ট** এবং **Cloud Auto-APK Builder** দেওয়া হয়েছে।

## v2.3.0-এ নতুন যা যা আপডেট হয়েছে
- **অটো স্মার্ট পুশ নোটিফিকেশন (`WorkManager`):** অ্যাপ বন্ধ থাকলেও ব্যাকগ্রাউন্ডে নতুন রিলিজ, Continue Watching রিমাইন্ডার, ট্রেন্ডিং পিক ও অ্যাডমিন ব্রডকাস্টের নোটিফিকেশন ফোনে যাবে—কোনো পেইড সার্ভার বা API কী ছাড়াই।
- **ডিপ-লিংক ও ৪টি নোটিফিকেশন চ্যানেল:** ট্যাপ করলেই সরাসরি সেই নির্দিষ্ট এপিসোড, চ্যাপ্টার বা পেজ ওপেন হবে (`Live Releases`, `Continue Watching`, `Trending Picks`, `Live Updates & Events`)।
- **অ্যান্টি-স্প্যাম সেফটি:** দৈনিক লিমিট (১–৫/দিন), রাতের Quiet Hours (১১ PM – ৮ AM) এবং ডুপ্লিকেট প্রিভেনশন।
- **v2.2.0-এর সব আপডেটসহ:** অ্যান্টি-ল্যাগ Cinema Focus Mode, Mature Ongoing Releases, নেটিভ Android PiP, Hardsub Mask, Moment Clips, মোবাইল ভার্টিকাল সোয়াইপ (ভলিউম/ব্রাইটনেস), RTL/Cover 1P মাঙ্গা রিডার, ও ভয়েস সার্চ (`RECORD_AUDIO`)।

---

## সাইট থেকে সরাসরি APK ডাউনলোড
- আমাদের ওয়েবসাইটের **Download APK** বাটনে ক্লিক করলেই সরাসরি `soraka.tv.apk` ডাউনলোড ও ইনস্টল করা যাবে (`/api/download-apk`)।
- **লাইভ OTA সিঙ্ক:** ওয়েবসাইটে যেকোনো নতুন আপডেট, ফিচার বা ব্রডকাস্ট নোটিফিকেশন যোগ করলে ফোনে ইনস্টল থাকা `soraka.tv.apk`-তেও অটোমেটিক চলে আসবে।

## নতুন নেটিভ বাইনারি (`v2.3.0`) কম্পাইল করতে (GitHub Actions / Android Studio)
এই কনটেইনারে Java JDK / Android SDK না থাকায় বর্তমান `soraka.tv.apk` ফাইলটি অক্ষত রাখা হয়েছে যাতে ডাউনলোড ও সিগনেচার না ভাঙে। নতুন `v2.3.0` নেটিভ `.apk` তৈরি করতে:
1. প্রজেক্ট GitHub-এ push করে **Actions → "Build soraka.tv APK"** রান করুন।
2. অথবা **Android Studio**-তে `soraka.tv APK` ফোল্ডার খুলে **Build → Build APK(s)** ক্লিক করুন (বা `./gradlew assembleDebug assembleRelease`)।
