export type PolicySection = { title: string; text?: string; points?: string[] };

/** Say only what the software does. The answers on Google Play and in the Microsoft Store repeat this page. */
export const privacyPolicy: Record<"en" | "am", { intro: string; updated: string; sections: PolicySection[] }> = {
  en: {
    updated: "Last changed on 25 December 2026",
    intro:
      "Zemen Stock is stock and sales software for shops and warehouses. This page says what the website, the phone app and the Windows app keep about people, and why.",
    sections: [
      {
        title: "Who decides about the information",
        text: "Each business that uses Zemen Stock owns the records it enters and decides who on its staff can see them. We store them for the business and use them only to run the service. For the login accounts themselves, Zemen Stock decides.",
      },
      {
        title: "What we keep",
        points: [
          "Your account: name, email address, phone number and password. The password is stored only in a scrambled form that we cannot read.",
          "Your sign-ins: when you signed in, and the internet address and kind of device used, to keep accounts safe.",
          "Your business: its name, address, products, stock, sales, purchases, payments, expenses and settings.",
          "People your business deals with: the names, phone numbers, emails and balances of customers and suppliers, and the attendance, leave and pay of staff, when the business enters them.",
          "Files you add: product photos and payment slips.",
        ],
      },
      {
        title: "What the apps use on your device",
        points: [
          "Camera: only while the barcode scanner is open, to read a barcode. No picture or video is saved or sent.",
          "Files: only a file you choose yourself, such as a payment slip or a list to import.",
          "Storage: a copy of the stock's records, so you can work without internet. Signing out removes it.",
          "Internet: to send and receive your records.",
        ],
      },
      {
        title: "What we do not do",
        points: [
          "We do not sell information or show advertisements.",
          "The apps do not track you in other apps or websites, and do not ask for your location, contacts or microphone.",
        ],
      },
      {
        title: "Who else receives it",
        text: "The staff of your business, as far as their role allows. The company that hosts our servers stores the information for us. We also share it when the law requires it. Nobody else receives it.",
      },
      {
        title: "How it is protected",
        text: "Information travels encrypted between your device and our servers. The records of each business are kept apart from every other business, and staff see only what their role allows.",
      },
      {
        title: "How long we keep it, and how to delete it",
        text: "We keep the records for as long as the account exists. You can delete your account in the app under More, or on the page linked below. Deleting the account of an owner deletes the business and all its records at once. Copies in our nightly backups disappear within 30 days. A phone or computer that stays offline keeps its own copy until someone signs out or removes the app.",
      },
      {
        title: "Your rights",
        text: "You can see and correct your information in the app, export the records of your business, and delete them. If a business has your details as a customer, supplier or member of staff, ask that business first. You can also write to us.",
      },
      { title: "Children", text: "Zemen Stock is for businesses. It is not meant for children, and we do not knowingly keep accounts of anyone under 18." },
      { title: "Changes", text: "When this page changes, the date at the top changes too. We tell account owners before a change that matters to them." },
    ],
  },
  am: {
    updated: "ለመጨረሻ ጊዜ የተቀየረው ታኅሣሥ 16 ቀን 2019 ዓ.ም. (25 December 2026)",
    intro:
      "ዘመን ስቶክ ለሱቆች እና ለመጋዘኖች የክምችት እና የሽያጭ ሶፍትዌር ነው። ይህ ገጽ ድረ ገጹ፣ የስልክ መተግበሪያው እና የዊንዶውስ መተግበሪያው ስለ ሰዎች ምን እንደሚይዙ እና ለምን እንደሆነ ይገልጻል።",
    sections: [
      {
        title: "ስለ መረጃው የሚወስነው ማን ነው",
        text: "ዘመን ስቶክን የሚጠቀም እያንዳንዱ ንግድ የሚያስገባቸው መዝገቦች ባለቤት ነው፤ ከሰራተኞቹ ማን እንደሚያያቸውም ይወስናል። እኛ ለንግዱ እናስቀምጣቸዋለን፤ የምንጠቀምባቸውም አገልግሎቱን ለመስጠት ብቻ ነው። ስለ መግቢያ መለያዎቹ የሚወስነው ዘመን ስቶክ ነው።",
      },
      {
        title: "የምንይዘው መረጃ",
        points: [
          "መለያዎ፦ ስም፣ ኢሜይል፣ ስልክ ቁጥር እና የይለፍ ቃል። የይለፍ ቃሉ እኛ ልናነበው በማንችለው መልክ ብቻ ይቀመጣል።",
          "መግቢያዎችዎ፦ መቼ እንደገቡ፣ የኢንተርኔት አድራሻው እና የመሣሪያው ዓይነት፤ ይህም የመለያዎችን ደኅንነት ለመጠበቅ ነው።",
          "ንግድዎ፦ ስሙ፣ አድራሻው፣ እቃዎች፣ ክምችት፣ ሽያጮች፣ ግዢዎች፣ ክፍያዎች፣ ወጪዎች እና ቅንብሮች።",
          "ንግድዎ የሚገናኛቸው ሰዎች፦ ንግዱ ሲያስገባቸው የደንበኞች እና የአቅራቢዎች ስም፣ ስልክ፣ ኢሜይል እና ቀሪ ሂሳብ፤ እንዲሁም የሰራተኞች መገኘት፣ ፈቃድ እና ደመወዝ።",
          "የሚያክሏቸው ፋይሎች፦ የእቃ ፎቶዎች እና የክፍያ ደረሰኞች።",
        ],
      },
      {
        title: "መተግበሪያዎቹ በመሣሪያዎ ላይ የሚጠቀሙት",
        points: [
          "ካሜራ፦ የባርኮድ መቃኛው ክፍት ሲሆን ባርኮድ ለማንበብ ብቻ። ምንም ፎቶ ወይም ቪዲዮ አይቀመጥም፣ አይላክም።",
          "ፋይሎች፦ እርስዎ ራስዎ የመረጡት ፋይል ብቻ፤ ለምሳሌ የክፍያ ደረሰኝ ወይም የሚያስገቡት ዝርዝር።",
          "ማከማቻ፦ ያለ ኢንተርኔት መሥራት እንዲችሉ የክምችቱ መዝገቦች ቅጂ። ሲወጡ ይጠፋል።",
          "ኢንተርኔት፦ መዝገቦችዎን ለመላክ እና ለመቀበል።",
        ],
      },
      {
        title: "የማናደርገው",
        points: [
          "መረጃ አንሸጥም፤ ማስታወቂያም አናሳይም።",
          "መተግበሪያዎቹ በሌሎች መተግበሪያዎች ወይም ድረ ገጾች ላይ አይከታተሉዎትም፤ ያሉበትን ቦታ፣ የስልክ ማውጫዎን ወይም ማይክሮፎንዎን አይጠይቁም።",
        ],
      },
      {
        title: "ሌላ ማን ይደርሰዋል",
        text: "የንግድዎ ሰራተኞች፣ ሚናቸው በፈቀደው መጠን። ሰርቨሮቻችንን የሚያስተናግደው ድርጅት መረጃውን ለእኛ ያስቀምጣል። ሕግ ሲያስገድድም እናካፍላለን። ከእነዚህ ውጭ ለማንም አይደርስም።",
      },
      {
        title: "እንዴት ይጠበቃል",
        text: "መረጃ በመሣሪያዎ እና በሰርቨሮቻችን መካከል ተመስጥሮ ይጓዛል። የእያንዳንዱ ንግድ መዝገቦች ከሌሎች ንግዶች ተለይተው ይቀመጣሉ፤ ሰራተኞችም ሚናቸው የሚፈቅደውን ብቻ ያያሉ።",
      },
      {
        title: "ለምን ያህል ጊዜ እንደምንይዘው እና እንዴት እንደሚሰረዝ",
        text: "መለያው እስካለ ድረስ መዝገቦቹን እንይዛለን። መለያዎን በመተግበሪያው “ተጨማሪ” ውስጥ ወይም ከታች በተያያዘው ገጽ መሰረዝ ይችላሉ። የባለቤት መለያ ሲሰረዝ ንግዱ እና መዝገቦቹ ሁሉ ወዲያውኑ ይሰረዛሉ። በየሌሊቱ በምንይዛቸው ቅጂዎች ውስጥ ያለው በ30 ቀናት ውስጥ ይጠፋል። ከኢንተርኔት ውጭ የሆነ ስልክ ወይም ኮምፒውተር አንድ ሰው እስኪወጣ ወይም መተግበሪያውን እስኪያስወግድ የራሱን ቅጂ ይይዛል።",
      },
      {
        title: "መብቶችዎ",
        text: "መረጃዎን በመተግበሪያው ውስጥ ማየት እና ማረም፣ የንግድዎን መዝገቦች ማውረድ እና መሰረዝ ይችላሉ። አንድ ንግድ እንደ ደንበኛ፣ አቅራቢ ወይም ሰራተኛ መረጃዎን ከያዘ መጀመሪያ ያንን ንግድ ይጠይቁ። ለእኛም መጻፍ ይችላሉ።",
      },
      { title: "ልጆች", text: "ዘመን ስቶክ ለንግዶች ነው። ለልጆች የታሰበ አይደለም፤ ከ18 ዓመት በታች የሆነን ሰው መለያ እያወቅን አንይዝም።" },
      { title: "ለውጦች", text: "ይህ ገጽ ሲቀየር ከላይ ያለው ቀንም ይቀየራል። ለመለያ ባለቤቶች አስፈላጊ የሆነ ለውጥ ከመደረጉ በፊት እናሳውቃለን።" },
    ],
  },
};
