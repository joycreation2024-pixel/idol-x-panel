IDOL X PANEL — UNLIMITED PANEL-WISE SPONSOR MANAGER
=================================================

এই ZIP-টি আপনার আগের Mandatory Sponsor Flow project-এর উপর ভিত্তি করে তৈরি। বর্তমান login, registration, panels collection, panel publish/edit/delete, direct advertisement manager, Google Analytics setup, sponsor countdown gate এবং existing website assets রাখা হয়েছে।

নতুন সুবিধা
-----------
1. Admin Dashboard-এ Panel-wise Sponsor Manager।
2. যত প্রয়োজন Sponsor document যোগ করা যাবে (Firestore-এর স্বাভাবিক quota/limit প্রযোজ্য)।
3. Sponsor name, animated logo direct URL (GIF / animated WebP / PNG), website URL, countdown 3–10 seconds, Active/Inactive।
4. একটি Sponsor একাধিক panel-এ assign করা যাবে; একই panel একসঙ্গে একাধিক active sponsor-এ assign করা যাবে না।
5. Public website-এ animated Sponsor logo marquee। Logo click করলে sponsor website খুলবে।
6. Download চাপলে ওই panel-এর assigned sponsor নতুন tab-এ খুলবে; countdown শেষে Continue চাপলে panel-এর আগের download URL-এ যাবে।
7. কোনো panel-এ panel-wise sponsor assign না থাকলে আগের global Download Sponsor setting fallback হিসেবে কাজ করবে।

গুরুত্বপূর্ণ নিরাপত্তা / ডেটা
-------------------------
- নতুন sponsors নামে আলাদা Firestore collection ব্যবহার করা হয়েছে।
- Existing panels এবং advertisements collection-এর কোনো document migrate/delete করা হয় না।
- Firebase project/config এবং Admin UID আগের মতো রাখা হয়েছে।
- ZIP-এর Firestore Rules-এ panels, advertisements, siteSettings-এর পুরোনো rule রাখা হয়েছে এবং sponsors-এর নতুন rule যোগ হয়েছে।
- Firestore-এ existing documents এই ZIP deploy করলেই মুছে যায় না।

DEPLOY করার আগে অবশ্যই
----------------------
1. Netlify-তে বর্তমানে live থাকা site-এর ZIP/Deploy backup রাখুন।
2. Firebase Console > Firestore Database > Rules-এর বর্তমান rules আলাদা করে কপি করে রাখুন।
3. ZIP extract করে সম্পূর্ণ project folder-এর contents Netlify-তে deploy করুন। শুধু ZIP-এর ভিতরের files replace করুন; Firebase Console-এর data delete করবেন না।
4. Firebase Console > Firestore Database > Rules-এ এই ZIP-এর firestore.rules-এর সঙ্গে আপনার বর্তমান custom rules মিলিয়ে তারপর Publish করুন। যদি অন্য collection-এর custom rules থাকে, সেগুলো বাদ দেবেন না।
5. Admin URL খুলে login করুন। Sponsor Manager-এ কোম্পানির logo-র direct image URL এবং website URL দিন; GIF/animated WebP URL হলে animation চলবে।
6. প্রথমে একটি test panel-এ sponsor assign করে incognito/private browser-এ download flow পরীক্ষা করুন। সব ঠিক থাকলে বাকি panel-এ assign করুন।

TEST CHECKLIST
--------------
- পুরোনো panels তালিকায় আছে কি না
- Admin login ও panel edit/publish কাজ করছে কি না
- Advertisement Manager আগের মতো কাজ করছে কি না
- Sponsor logo website-এ দেখাচ্ছে কি না
- assigned panel-এর Download sponsor URL খুলছে কি না
- Continue শেষে আগের download URL-এ যাচ্ছে কি না
- unassigned panel-এ global sponsor fallback বা direct download আগের setting অনুযায়ী কাজ করছে কি না

নোট: Sponsor website-এর ভেতরে আপনার website-এর popup দেখানো যায় না; Sponsor আলাদা tab-এ খুলবে এবং countdown/Continue আপনার website-এর tab-এ থাকবে। Popup blocker থাকলে sponsor tab নাও খুলতে পারে।


SPONSOR MEDIA UPDATE:
Sponsor Manager now supports direct GIF/WebP/PNG/JPG image URLs and direct MP4 URLs.
Choose Media type in Admin Panel. MP4 plays muted, inline, autoplay and loops in the Sponsor showcase.
The supplied sample media is in assets/sponsor-animation.gif and assets/sponsor-animation.mp4.
You may upload these files to a direct media host and paste the direct file URL in Sponsor Manager.
After updating Firestore Rules, the sponsors collection accepts mediaType = image or video.

FIREBASE RULES PUBLISH — মোবাইল থেকে ধাপে ধাপে
-----------------------------------------------
A. প্রথমে নিরাপত্তার জন্য Firebase Console-এর বর্তমান Rules পুরোটা কপি করে Notes-এ Backup রাখুন।
B. Chrome-এ https://console.firebase.google.com/ খুলুন।
C. আপনার idol-x-panel project নির্বাচন করুন।
D. বাম পাশের Build > Firestore Database নির্বাচন করুন।
E. উপরের Rules tab খুলুন।
F. এই ZIP-এর FIREBASE_RULES.txt অথবা firestore.rules ফাইল খুলে সম্পূর্ণ Rules কপি করুন।
G. Rules editor-এ Paste করুন।
H. Publish চাপুন এবং সফল হওয়ার confirmation দেখুন।
I. Admin Panel reload করে Sponsor Library-তে একটি test sponsor save করে পরীক্ষা করুন।

গুরুত্বপূর্ণ:
- এই ZIP-এ সম্পূর্ণ Rules ফাইল আছে। কিন্তু আপনার Firebase-এ যদি অন্য collection-এর custom rules থাকে, সেগুলো এই ফাইলে নেই—Publish করার আগে সেগুলোও merge করতে হবে।
- Firestore Rules Publish করলে database-এর documents মুছে যায় না।
- Netlify deploy এবং Firebase Rules Publish দুটি আলাদা কাজ।
- প্রথমে Netlify Deploy Preview বা আলাদা test site-এ পরীক্ষা করুন; সরাসরি live site overwrite করবেন না।

এই ZIP-এর ভিতরে sponsor-animation.gif এবং sponsor-animation.mp4 assets/ ফোল্ডারে আছে। একই GIF আলাদা করে ZIP-এর root-এও রাখা হয়েছে, যাতে সহজে পাওয়া যায়।
