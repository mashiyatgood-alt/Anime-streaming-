# soraka.tv APK — Live-Synced Android App Project

এই ফোল্ডারের ভিতরে **soraka.tv** ওয়েবসাইটের সম্পূর্ণ **Live-Synced Android Studio / Gradle প্রজেক্ট** এবং **Cloud Auto-APK Builder** দেওয়া হয়েছে।

## লাইভ সিঙ্ক কীভাবে কাজ করে? (Website-to-APK Auto-Sync)
- এই অ্যান্ড্রয়েড অ্যাপটি সরাসরি লাইভ `soraka.tv` ওয়েব প্ল্যাটফর্মের সাথে যুক্ত (`Live WebView + Service Worker Offline Vault`)।
- ওয়েবসাইটে আপনি **যেকোনো নতুন ফিচার, অ্যানিমে, মাঙ্গা বা ডিজাইন আপডেট করলে** ফোনে ইনস্টল থাকা **soraka.tv APK**-তেও সাথে সাথেই অটোমেটিক আপডেট হয়ে যাবে — নতুন করে বারবার APK বিল্ড বা ইনস্টল করতে হবে না!
- ইউজাররা যেসব **অফলাইন এপিসোড বা মাঙ্গা চ্যাপ্টার** সেভ করবে, সেগুলো **শুধুমাত্র ইউজারের ফোনের নিজস্ব স্টোরেজে (IndexedDB / CacheStorage)** সেভ থাকবে — আমাদের সার্ভারে বা Firestore-এ কোনো ভিডিও/চ্যাপ্টার জমা হবে না।

---

## ১-ক্লিকে Cloud থেকে APK বিল্ড ও ডাউনলোড করুন (GitHub Actions)
এই কনটেইনারে Java JDK / Android SDK না থাকায় সরাসরি এখানে `.apk` কম্পাইল করা যায় না, কিন্তু রেডি **GitHub Actions অটো-বিল্ডার** দেওয়া আছে:
1. আপনার প্রজেক্ট (বা এই `soraka.tv APK` ফোল্ডার) GitHub-এ push করুন।
2. GitHub-এ **Actions** ট্যাবে গিয়ে **"Build soraka.tv APK"** ওয়ার্কফ্লো রান করুন (বা প্রতি push-এ অটো চলবে)।
3. বিল্ড শেষ হলে **Artifacts -> `soraka.tv-debug-apk`** থেকে সরাসরি **`soraka.tv.apk`** ডাউনলোড করে মোবাইলে ইনস্টল করুন!

> চাইলে নিজের কাস্টম ডোমেইন দিয়ে বিল্ড করতে GitHub Workflow-তে `live_url` ইনপুট দিয়ে অথবা `soraka.config.json`-এর `liveSyncUrl` বদলে বিল্ড করতে পারবেন।

---

## অথবা পিসিতে Android Studio দিয়ে APK তৈরি করুন
1. **Android Studio** ওপেন করে **`soraka.tv APK`** ফোল্ডারটি সিলেক্ট করুন।
2. Gradle সিঙ্ক সম্পন্ন হলে মেনু থেকে **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** ক্লিক করুন।
3. টার্মিনাল থেকে সরাসরি বিল্ড করতে:
   ```bash
   ./gradlew assembleDebug
   # আউটপুট: app/build/outputs/apk/debug/soraka.tv-v1.0.0-debug.apk
   ```
